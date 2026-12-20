import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock

import cv2
import numpy as np
from websockets.sync.client import connect

from perception.clips import LIMIT, Recorder, latest, replay
from perception.controls import Controls
from perception.duel import GAME, GameWire
from perception.vision import Floor


class ClipTests(unittest.TestCase):
    def test_opt_in_and_loop(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)
            recorder = Recorder(print, path)
            jpeg = cv2.imencode(".jpg", np.zeros((40, 60, 3), np.uint8))[1].tobytes()
            recorder.add(1, jpeg, {})
            with self.assertRaises(FileNotFoundError):
                latest(path)
            recorder.start(Floor([[0, 0], [1, 0], [1, 1], [0, 1]], 3.2, 0.8))
            for i in (0, 1, LIMIT * 100):
                recorder.add(recorder.started + i / 100, jpeg, {"seq": i, "poses": []})
            self.assertIsNone(recorder.started)
            clip = latest(path)
            self.assertEqual(Floor.load(clip / "floor.json").depth, 0.8)
            self.assertEqual((clip / "camera.mjpg").read_bytes(), jpeg * 2)
            stream = replay(clip, threading.Event())
            try:
                frames = [next(stream) for _ in range(3)]
                self.assertEqual([m["seq"] for _, m, _ in frames], [0, 1, 0])
                self.assertEqual(frames[0][0].shape, (40, 60, 3))
                self.assertNotEqual(frames[0][2], frames[2][2])
            finally:
                stream.close()


@unittest.skipUnless(
    (GAME / "dist/src/input/bridge.js").exists(), "需要先构建 dev/game"
)
class GameTests(unittest.TestCase):
    def test_pad_observer_is_read_only(self):
        wire = GameWire(0, Mock(), Mock())
        wire.start(browser=False)
        origin, ws = wire.url.split("/?mode=hardware&ws=")
        try:
            with connect(ws + "/pads", origin=origin) as observer:
                observer.send(
                    '{"type":"SPELL_CAST","player":"P1","spell_id":"protego"}'
                )
                with connect(ws, origin=origin) as screen:
                    hello = json.loads(screen.recv(timeout=3))
                    self.assertEqual(hello, json.loads(observer.recv(timeout=3)))
                    wire.send(
                        {"type": "SPELL_CAST", "player": "P2", "spell_id": "avada"}
                    )
                    ack = json.loads(observer.recv(timeout=3))
                    self.assertEqual((ack["type"], ack["player"]), ("CAST_ACK", "P2"))
                    self.assertEqual(ack["match_id"], hello["match_id"])
                    self.assertFalse(ack["accepted"])
        finally:
            wire.close()

    def test_game_bridge(self):
        controls = Controls(Mock(), Mock())
        controls.pads = {"P1": Mock(), "P2": Mock()}
        wire = GameWire(0, Mock(), controls)
        wire.start(browser=False)
        origin, ws = wire.url.split("/?mode=hardware&ws=")
        try:
            with connect(ws, origin=origin) as client:

                def wait_for(kind, **fields):
                    until = time.monotonic() + 3
                    while time.monotonic() < until:
                        data = json.loads(client.recv(timeout=3))
                        if data["type"] == kind and all(
                            data.get(k) == v for k, v in fields.items()
                        ):
                            return data
                    self.fail(f"未收到 {kind} {fields}")

                match = wait_for("HELLO_ACK")["match_id"]
                self.assertEqual(wait_for("SNAPSHOT")["snapshot"]["phase"], "PAUSED")
                sample = {"type": "DISTANCE_ZONE", "zone": "MID", "ratio": 0.5}
                wire.send(sample)
                wait_for("SNAPSHOT", match_id=match)
                wire.send({"type": "SPELL_CAST", "player": "P1", "spell_id": "stupify"})
                self.assertTrue(wait_for("CAST_ACK")["accepted"])
                for _ in range(5):
                    time.sleep(0.2)
                    wire.send(sample)
                wait_for("FEEDBACK", player="P2", event="DAMAGE_APPLIED")
                controls.pads["P2"].submit.assert_any_call("试震", (95, 260, 1, 100))
                controls.pads["P1"].submit.assert_any_call("灯光", 15)
                wire.send({"type": "DISTANCE_ZONE", "zone": None, "ratio": None})
                while (snap := wait_for("SNAPSHOT")["snapshot"])["phase"] == "RUNNING":
                    pass
                self.assertEqual(snap["phase"], "PAUSED")
                self.assertLess(snap["players"]["blue"]["hp"], 100)
                time.sleep(0.6)
                wire.send(sample)
                resumed = wait_for("SNAPSHOT")["snapshot"]
                self.assertEqual(resumed["phase"], "RUNNING")
                self.assertEqual(resumed["timeMs"], snap["timeMs"])
            with connect(ws, origin=origin) as client:
                self.assertNotEqual(wait_for("HELLO_ACK")["match_id"], match)
                self.assertEqual(
                    wait_for("SNAPSHOT")["snapshot"]["players"]["blue"]["hp"], 100
                )
        finally:
            wire.close()
