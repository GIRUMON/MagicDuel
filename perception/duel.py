"""Local integration adapter for the unmodified dev/game build."""

import base64
import json
import subprocess
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4

from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve

from .controls import LABELS, SLOTS, SPELLS

GAME = Path(__file__).resolve().parents[1] / "game"


class FieldSite(SimpleHTTPRequestHandler):
    """Add the local Joy-Con display to the served page without editing dev/game."""

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/" and "mode=hardware" in self.path:
            site = Path(self.directory)
            index = (site / "index.html").read_text(encoding="utf8")
            layout = {
                player: [
                    [key, word, *SPELLS[faction][word]]
                    for key, word in zip(LABELS[player], SLOTS[faction])
                ]
                for player, faction in (("P1", "哈利派"), ("P2", "伏地魔派"))
            }
            overlay = (
                '<link rel="stylesheet" href="/pads.css">'
                f'<script type="application/json" id="pad-layout">{json.dumps(layout)}</script>'
                '<script type="module" src="/pads.js"></script>'
            )
            body = index.replace("</head>", overlay + "</head>").encode("utf8")
            mime = "text/html"
        elif path in ("/pads.js", "/pads.css"):
            body = Path(__file__).with_name(path[1:]).read_bytes()
            mime = "text/javascript" if path.endswith(".js") else "text/css"
        else:
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class GameWire:
    def __init__(self, port, log, controls, game=GAME):
        self.game, self.log, self.controls = game, log, controls
        self.lock = threading.Lock()
        self.observers = set()
        self.process = self.client = None
        self.camera_frame_seq = 0
        site = game / "dist-web"
        if (
            not (site / "index.html").is_file()
            or not (game / "dist/src/input/bridge.js").is_file()
        ):
            raise FileNotFoundError("缺少游戏构建，请运行 duel.cmd")
        handler = partial(FieldSite, directory=str(site))
        for http_port in range(5173, 5190):
            try:
                self.http = ThreadingHTTPServer(("127.0.0.1", http_port), handler)
                break
            except OSError:
                if http_port == 5189:
                    raise
        origin = f"http://127.0.0.1:{self.http.server_port}"
        try:
            self.server = serve(
                self.handle, "127.0.0.1", port, origins=[origin], max_size=65536
            )
        except OSError:
            self.http.server_close()
            raise
        self.url = f"{origin}/?mode=hardware&ws=ws://127.0.0.1:{self.server.socket.getsockname()[1]}"

    def start(self, browser=True):
        for server in (self.http, self.server):
            threading.Thread(target=server.serve_forever, daemon=True).start()
        self.log("浏览器按 Enter 开局 · " + self.url)
        if browser:
            webbrowser.open(self.url)

    def handle(self, client):
        # Read-only copy of the existing game receipts. Opening this connection
        # must never start a match or displace the authoritative game client.
        if client.request.path == "/pads":
            with self.lock:
                self.observers.add(client)
            try:
                for _ in client:
                    pass
            except ConnectionClosed:
                pass
            finally:
                with self.lock:
                    self.observers.discard(client)
            return
        # F2 reconnects the display, so retire the old session before routing input.
        with subprocess.Popen(
            ["node", str(Path(__file__).with_name("game_bridge.mjs").resolve())],
            cwd=self.game,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf8",
            bufsize=1,
        ) as process:
            with self.lock:
                old = self.client
                self.client, self.process = client, process
                self.controls.stop_feedback()
            if old:
                old.close()
            reader = threading.Thread(
                target=self.forward, args=(process, client), daemon=True
            )
            reader.start()
            try:
                # The display consumes snapshots. Only the lab can submit input.
                for _ in client:
                    pass
            except ConnectionClosed:
                pass
            finally:
                with self.lock:
                    if self.client is client:
                        self.client = self.process = None
                        self.controls.stop_feedback()
                        self.log("大屏已断开")
                process.stdin.close()
                try:
                    process.wait(2)
                except subprocess.TimeoutExpired:
                    process.kill()
                reader.join(2)

    def forward(self, process, client):
        try:
            for line in process.stdout:
                event = json.loads(line)
                with self.lock:
                    if self.process is not process:
                        return
                    self.controls.game_event(event)
                    observers = ()
                    if event["type"] in ("HELLO_ACK", "CAST_ACK", "FEEDBACK"):
                        self.log("游戏 " + line.strip())
                        observers = tuple(self.observers)
                client.send(line)
                for observer in observers:
                    try:
                        observer.send(line)
                    except ConnectionClosed:
                        continue
        except ConnectionClosed:
            return
        finally:
            if self.client is client:
                self.log("游戏引擎已退出，请在大屏按 F2 重开")
                client.close()

    def send(self, event):
        if event["type"] == "DEVICE_STATUS":
            return
        # No measurement during the short dropout grace period. Do not refresh
        # the game clock's distance timestamp with an old or fabricated sample.
        if event["type"] == "DISTANCE_ZONE" and event.get("status") == "held":
            return
        with self.lock:
            if not self.process:
                if event["type"] == "SPELL_CAST":
                    self.log("尚未开局，请在大屏按 Enter")
                return
            if event["type"] == "SPELL_CAST":
                event = dict(event, event_id=str(uuid4()))
            try:
                self.process.stdin.write(json.dumps(event, allow_nan=False) + "\n")
            except OSError:
                self.log("游戏进程断开")

    def send_camera_frame(self, jpeg):
        """Forward a presentation-only local JPEG preview to the game screen."""
        if not jpeg:
            return
        with self.lock:
            client = self.client
            if not client:
                return
            self.camera_frame_seq += 1
            event = {
                "type": "CAMERA_FRAME",
                "seq": self.camera_frame_seq,
                "mime": "image/jpeg",
                "data": base64.b64encode(jpeg).decode("ascii"),
            }
            try:
                client.send(json.dumps(event, separators=(",", ":")))
            except (OSError, ConnectionClosed):
                self.log("camera preview stream disconnected")

    def close(self):
        self.server.shutdown()
        client = self.client
        if client:
            client.close()
        with self.lock:
            observers = tuple(self.observers)
        for observer in observers:
            observer.close()
        self.http.shutdown()
        self.http.server_close()
