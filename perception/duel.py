"""Local integration adapter for the unmodified dev/game build."""

import json
import subprocess
import threading
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import uuid4

from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve

GAME = Path(".local/teammate/game")


class GameWire:
    def __init__(self, port, log, controls, game=GAME):
        self.game, self.log, self.controls = game, log, controls
        self.lock = threading.Lock()
        self.process = self.client = None
        site = game / "dist-web"
        if (
            not (site / "index.html").is_file()
            or not (game / "dist/src/input/bridge.js").is_file()
        ):
            raise FileNotFoundError("缺少游戏构建，请运行 duel.cmd")
        handler = partial(SimpleHTTPRequestHandler, directory=str(site))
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
                    if event["type"] in ("HELLO_ACK", "CAST_ACK", "FEEDBACK"):
                        self.log("游戏 " + line.strip())
                client.send(line)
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

    def close(self):
        self.server.shutdown()
        client = self.client
        if client:
            client.close()
        self.http.shutdown()
        self.http.server_close()
