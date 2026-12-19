"""Opt-in local MaixCAM clips. Store original JPEGs with synchronized poses."""

import json
import threading
import time
from contextlib import ExitStack
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(".local/recordings")
LIMIT = 60


def latest(root=ROOT):
    paths = sorted(root.glob("*/complete"))
    if not paths:
        raise FileNotFoundError("还没有录像。请先启动 duel.cmd，在感知面板按 F8 录制。")
    return paths[-1].parent


class Recorder:
    def __init__(self, log, root=ROOT):
        self.lock = threading.RLock()
        self.log, self.root = log, root
        self.started = None

    def start(self, floor):
        with self.lock:
            if self.started is not None:
                return
            self.path = self.root / datetime.now().strftime("%Y%m%d-%H%M%S-%f")
            self.path.mkdir(parents=True)
            floor.save(self.path / "floor.json")
            with ExitStack() as files:
                self.video = files.enter_context((self.path / "camera.mjpg").open("wb"))
                self.poses = files.enter_context(
                    (self.path / "poses.jsonl").open("w", encoding="utf8")
                )
                self.files = files.pop_all()
            self.count = 0
            self.started = time.perf_counter()
            self.log("开始本地录像 · 不录音")

    def add(self, stamp, jpeg, meta):
        with self.lock:
            if self.started is None or stamp < self.started:
                return
            elapsed = stamp - self.started
            if elapsed >= LIMIT:
                self.stop()
                return
            try:
                self.video.write(jpeg)
                self.poses.write(
                    json.dumps({"t": elapsed, "size": len(jpeg), "meta": meta}) + "\n"
                )
                self.count += 1
            except OSError as error:
                self.log(f"录像写入失败 {error}")
                self.stop()

    def stop(self):
        with self.lock:
            if self.started is None:
                return
            self.started = None
            try:
                self.files.close()
                if self.count >= 2:
                    (self.path / "complete").touch()
                    self.log(f"已保存 {self.count} 帧 · {self.path}")
                else:
                    self.log("有效帧不足，未生成回放")
            except OSError as error:
                self.log(f"录像保存失败 {error}")


def replay(path, stop):
    """Replay on the original timeline. A new loop starts a fresh binding."""
    while not stop.is_set():
        start = time.perf_counter()
        with (
            (path / "camera.mjpg").open("rb") as video,
            (path / "poses.jsonl").open(encoding="utf8") as poses,
        ):
            count = 0
            for line in poses:
                row = json.loads(line)
                data = video.read(row["size"])
                if len(data) != row["size"]:
                    raise ValueError("录像不完整")
                frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
                if frame is None:
                    raise ValueError("录像帧损坏")
                if stop.wait(max(0, start + row["t"] - time.perf_counter())):
                    return
                yield frame, row["meta"], start
                count += 1
            if not count:
                raise ValueError("录像为空")
        if stop.wait(0.1):
            return
