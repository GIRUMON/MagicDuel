"""Local mock game. Open a test window and optionally request a physical pulse."""

import argparse
import json
from datetime import datetime, timedelta, timezone

from websockets.sync.client import connect

from shared.events import make_event


def messages(target):
    deadline = datetime.now(timezone.utc) + timedelta(minutes=10)
    fields = dict(source="game", match_id="lab", cast_window_id="lab-1")
    yield make_event(
        "battle_state",
        **fields,
        payload=dict(
            phase="active",
            window_closes_at=deadline.isoformat(timespec="milliseconds").replace(
                "+00:00", "Z"
            ),
            players={"p1": {"hp": 75}, "p2": {"hp": 100}},
            winner_id=None,
        ),
    )
    if target:
        yield make_event(
            "feedback", **fields, payload=dict(target=target, effect_id="施法成功")
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--pulse", choices=["p1", "p2"])
    args = parser.parse_args()
    with connect(f"ws://127.0.0.1:{args.port}", proxy=None) as ws:
        for message in messages(args.pulse):
            ws.send(json.dumps(message))
        print("测试窗口已打开 10 分钟。Ctrl+C 退出。")
        for raw in ws:
            print(raw)
