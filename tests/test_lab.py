import json
import struct
import tempfile
import threading
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from websockets.sync.client import connect

from perception.check_ws import messages
from perception.controls import Controls, Keys, SpeechSession
from perception.vision import Distance, Floor, PineACamera, SimulatedPlayer, locate
from perception.wire import Wire


class VisionTests(unittest.TestCase):
    def test_pinea_pose_packets_reuse_sparse_preview_jpeg(self):
        import cv2
        import numpy as np

        image = np.zeros((12, 16, 3), np.uint8)
        jpeg = cv2.imencode(".jpg", image)[1].tobytes()
        packets = bytearray()
        for seq, payload in ((1, jpeg), (2, b""), (3, b"")):
            metadata = json.dumps({"seq": seq, "poses": [], "ms": 20}).encode()
            packets.extend(struct.pack("!II", len(metadata), len(payload)))
            packets.extend(metadata)
            packets.extend(payload)

        class Channel:
            def recv(self, size):
                result = bytes(packets[:size])
                del packets[:size]
                return result

        camera = PineACamera.__new__(PineACamera)
        camera.channel = Channel()
        camera.jpeg = b""
        camera.frame = None
        frames = [camera.read() for _ in range(3)]
        self.assertEqual([camera.meta["seq"], camera.meta["ms"]], [3, 20])
        self.assertEqual([frame.shape for frame in frames], [(12, 16, 3)] * 3)
        self.assertEqual(camera.jpeg, jpeg)

    def test_floor_and_ankles(self):
        points = [[0.2, 0.2], [0.8, 0.2], [1, 1], [0, 1]]
        floor = Floor(points, 4, 3)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "floor.json"
            floor.save(path)
            floor = Floor.load(path)
        for point, expected in zip(points, [(0, 0), (4, 0), (4, 3), (0, 3)]):
            for actual, target in zip(floor.project(point), expected):
                self.assertAlmostEqual(actual, target, places=5)
        with self.assertRaises(ValueError):
            Floor([points[i] for i in [0, 2, 1, 3]], 4, 3)
        feet = [
            SimpleNamespace(x=x, y=0.5, visibility=0.9, presence=0.9)
            for x in (0.4, 0.6)
        ]
        self.assertAlmostEqual(locate([None] * 27 + feet, floor)[0], 2, places=5)
        feet[0].visibility = 0.1
        self.assertIsNone(locate([None] * 27 + feet, floor))
        self.assertIsNone(floor.project((0.1, 0.1)))
        self.assertEqual(SimulatedPlayer(0.5, 0.5).position(floor), (2, 1.5))

    def test_filter(self):
        distance = Distance(1, 2, smoothing=0)

        def sample(now, x):
            return distance.update(now, None if x is None else (x, 0), (0, 0), 5)

        self.assertEqual(sample(0, 0.8)["zone"], "CLOSE")
        for i, x in enumerate([1.05, 0.99, 1.02, 1.07]):
            self.assertEqual(sample((i + 1) * 0.1, x)["zone"], "CLOSE")
        self.assertEqual(sample(0.5, 1.2)["zone"], "CLOSE")
        self.assertEqual(sample(0.71, 1.2)["zone"], "MID")
        self.assertEqual(sample(0.8, 2.2)["zone"], "MID")
        self.assertEqual(sample(1.01, 2.2)["zone"], "FAR")
        self.assertFalse(sample(1.1, None)["valid"])
        self.assertEqual(sample(1.2, None)["status"], "held")
        self.assertEqual(sample(1.5, None)["status"], "lost")
        self.assertEqual(sample(1.6, 0.5)["ratio"], 0.1)


class InputTests(unittest.TestCase):
    def test_single_mic(self):
        emit, listen = Mock(), Mock()
        keys = Keys(emit, listen, Mock())
        keys.update("P1", {"ZL"})
        keys.update("P2", {"ZR"})
        keys.update("P1", {"ZL"})
        keys.update("P1", set())
        keys.update("P2", {"ZR"})
        self.assertEqual(
            [c.args[0] for c in listen.call_args_list], ["start", "release"]
        )
        keys.update("P2", set())
        keys.update("P2", {"ZR"})
        keys.update("P2", set(), False)
        self.assertEqual(listen.call_args.args[0], "cancel")

    def test_once(self):
        emit = Mock()
        session = SpeechSession(emit, Mock())
        session.accept("除你武器", 0)
        session.begin("P1", "哈利派", 0)
        for word in ["火焰熊熊", "昏昏倒地", "除你武器", "昏昏倒地"]:
            session.accept(word, 0.3)
        emit.assert_not_called()
        session.end(True)
        session.end(True)
        emit.assert_called_once_with("SPELL_CAST", player="P1", spell_id="stupify")

    def test_shortcuts_and_feedback(self):
        emit = Mock()
        controls = Controls(emit, Mock())
        controls.pads = {"P1": Mock(), "P2": Mock()}
        for player, buttons in [("P1", {"Right", "L"}), ("P2", {"A", "R"})]:
            for _ in range(3):
                controls.keys.update(player, buttons)
        self.assertEqual(
            [c.kwargs.get("spell_id") for c in emit.call_args_list],
            [None, "protego", None, "dark_mist"],
        )
        for event in messages("p2"):
            controls.receive(event["type"], event["payload"])
        controls.pads["P1"].submit.assert_called_once_with("灯光", 7)
        self.assertEqual(controls.pads["P2"].submit.call_args.args[0], "试震")

    def test_four_buttons(self):
        emit = Mock()
        controls = Controls(emit, Mock())
        self.assertIsNone(controls.voice)
        for player, buttons, spells in [
            (
                "P1",
                ["Up", "Right", "Down", "Left"],
                ["stupify", "protego", "expelliarmus", "episkey"],
            ),
            ("P2", ["X", "A", "B", "Y"], ["incendio", "dark_mist", "crucio", "avada"]),
        ]:
            for button, spell in zip(buttons, spells):
                for _ in range(3):
                    controls.keys.update(player, {button})
                controls.keys.update(player, set())
                emit.assert_called_once_with(
                    "SPELL_CAST", player=player, spell_id=spell
                )
                emit.reset_mock()
        controls.keys.update("P1", {"ZL"})
        controls.keys.update("P2", {"ZR"})
        emit.assert_not_called()
        controls.assign("P1", "伏地魔派")
        controls.keys.update("P1", {"Left"})
        emit.assert_called_once_with("SPELL_CAST", player="P1", spell_id="avada")

    def test_loopback(self):
        for experimental in (False, True):
            ready = threading.Event()
            calls = []

            def receive(kind, payload):
                calls.append(kind)
                ready.set()

            wire = Wire(0, experimental, lambda line: None, receive)
            wire.start()
            try:
                port = wire.server.socket.getsockname()[1]
                with connect(f"ws://127.0.0.1:{port}", proxy=None) as client:
                    state = next(messages(None))
                    client.send(json.dumps(state))
                    client.send(json.dumps(state))
                    self.assertTrue(ready.wait(2))
                    wire.send(dict(type="SPELL_CAST", player="P2", spell_id="crucio"))
                    result = json.loads(client.recv(timeout=2))
                    self.assertEqual(
                        result["type"], "SPELL_CAST" if experimental else "cast"
                    )
                    if not experimental:
                        self.assertEqual(result["cast_window_id"], "lab-1")
                        self.assertIsNone(wire.encode(dict(type="CLEAR_QUEUE")))
                    else:
                        for kind in [
                            "PTT_STATE",
                            "CLEAR_QUEUE",
                            "DISTANCE_ZONE",
                            "DEVICE_STATUS",
                        ]:
                            wire.send(dict(type=kind))
                            self.assertEqual(
                                json.loads(client.recv(timeout=2))["type"], kind
                            )
                self.assertEqual(calls, ["battle_state"])
            finally:
                wire.close()
