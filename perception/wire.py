"""Loopback only. Explicit opt-in for unratified V1.1 messages."""

import json
import threading
import time
from collections import deque
from datetime import datetime, timezone
from uuid import UUID

from websockets.exceptions import ConnectionClosed
from websockets.sync.server import serve

from shared.events import VERSION, make_event


class Wire:
    def __init__(self, port, experimental, log, receive):
        self.log, self.receive = log, receive
        self.experimental = experimental
        self.lock = threading.RLock()
        self.client = self.window = None
        self.seen = deque(maxlen=1024)
        self.server = serve(
            self.handle, "127.0.0.1", port, max_size=65536, compression=None
        )

    def start(self):
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def handle(self, client):
        with self.lock:
            if self.client:
                client.close(1008, "Single game connection")
                return
            self.client = client
        self.log("WS 已连接")
        try:
            for raw in client:
                try:
                    self.accept(json.loads(raw))
                except (
                    KeyError,
                    ValueError,
                    TypeError,
                    AttributeError,
                    OverflowError,
                ) as error:
                    self.log("拒收 " + str(error))
        except ConnectionClosed:
            pass
        finally:
            with self.lock:
                self.client = self.window = None
            self.log("WS 已断开")

    def accept(self, event):
        kind = event["type"]
        if (
            event["version"] != VERSION
            or event["source"] != "game"
            or kind not in ("battle_state", "feedback")
            or not event["match_id"]
        ):
            raise ValueError("协议版本、来源或类型错误")
        uid = str(UUID(event["event_id"]))
        stamp = datetime.fromisoformat(event["timestamp"])
        if stamp.tzinfo is None:
            raise ValueError("缺少时区")
        payload = event["payload"]
        window = event["cast_window_id"]
        with self.lock:
            if uid in self.seen:
                return
            if kind == "battle_state":
                until = payload["window_closes_at"]
                deadline = datetime.fromisoformat(until) if until else None
                if window and (not deadline or not deadline.tzinfo):
                    raise ValueError("缺少有效的窗口截止时间")
                for player in ("p1", "p2"):
                    hp = payload["players"][player]["hp"]
                    if not isinstance(hp, (float, int)) or not 0 <= hp < float("inf"):
                        raise ValueError("无效 HP")
                self.window = (event["match_id"], window, deadline) if window else None
            self.receive(kind, payload)
            self.seen.append(uid)
        self.log("接收 " + kind)

    def encode(self, event):
        if self.experimental:
            return event
        kind = event["type"]
        if kind == "DEVICE_STATUS":
            payload = dict(device_id=event["device_id"], state=event["state"])
            if "player" in event:
                payload["player_id"] = event["player"].lower()
            return make_event("device_status", source="perception", payload=payload)
        if kind == "SPELL_CAST":
            if self.window and datetime.now(timezone.utc) < self.window[2]:
                return make_event(
                    "cast",
                    source="perception",
                    match_id=self.window[0],
                    cast_window_id=self.window[1],
                    payload=dict(
                        player_id=event["player"].lower(), spell_id=event["spell_id"]
                    ),
                )
            self.log("0.1 无开放窗口，施法仅本地记录")
        return None

    def send(self, event):
        start = time.perf_counter()
        with self.lock:
            message = self.encode(event)
            if not self.client or not message:
                self.log("本地 " + json.dumps(event, ensure_ascii=False))
                return
            try:
                self.client.send(json.dumps(message, ensure_ascii=False))
                self.log(
                    f"发送 {(time.perf_counter() - start) * 1000:.2f} ms "
                    + json.dumps(message, ensure_ascii=False)
                )
            except ConnectionClosed:
                self.log("发送失败：连接关闭")

    def close(self):
        self.server.shutdown()
        if self.client:
            self.client.close()
