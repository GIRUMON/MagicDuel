"""Match two calibrated floor positions to Joy-Con slots, never detector order."""

import math
from itertools import permutations
from types import SimpleNamespace


# COCO pose to MediaPipe indices for the existing ankle projection and drawing.
INDEX = (0, 2, 5, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)
EDGES = (
    (11, 12),
    (11, 13),
    (13, 15),
    (12, 14),
    (14, 16),
    (11, 23),
    (12, 24),
    (23, 24),
    (23, 25),
    (25, 27),
    (24, 26),
    (26, 28),
)


def landmarks(raw, width, height):
    if len(raw) != 34:
        raise ValueError("YOLO pose 关键点数量异常")
    hidden = SimpleNamespace(x=-1, y=-1, visibility=0, presence=0)
    result = [hidden] * 33
    for i, idx in enumerate(INDEX):
        x, y = raw[2 * i : 2 * i + 2]
        if 0 <= x < width and 0 <= y < height:
            result[idx] = SimpleNamespace(
                x=x / width, y=y / height, visibility=1, presence=1
            )
    return result


class Pair:
    def __init__(self):
        self.last = None
        self.previous = None
        self.since = None
        self.locked_out = False
        self.status = "两人分开站定，画面左 P1 / 右 P2"

    def update(self, now, positions, width=None):
        if not self.locked_out and self.last is not None and now - self.last > 0.8:
            self.locked_out = True
            self.since = None
        candidates = [i for i, p in enumerate(positions) if p is not None]
        if self.previous is None or self.locked_out:
            if len(candidates) != 2:
                self.since = None
                self.status = "多人入场" if len(candidates) > 2 else "请露出双脚"
                return None
            a, b = sorted(candidates, key=lambda i: positions[i][0])
            if self.locked_out and (
                width is None or not positions[a][0] < width / 2 < positions[b][0]
            ):
                self.since = None
                self.status = "回左右半场"
                return None
            if positions[b][0] - positions[a][0] < 0.45:
                self.since = None
                self.status = "请左右分开站定"
                return None
            if self.since is None:
                self.since = now
            if now - self.since < 0.4:
                self.status = "正在绑定"
                return None
            self.locked_out = False
            self.since = None
        else:
            gate = min(1.1, 0.24 + 3 * (now - self.last))
            options = []
            for a, b in permutations(candidates, 2):
                delta = [
                    math.dist(self.previous[j], positions[i])
                    for j, i in enumerate((a, b))
                ]
                if max(delta) <= gate:
                    options.append((sum(delta), a, b))
            options.sort()
            if not options or (
                len(options) > 1 and options[1][0] - options[0][0] < 0.18
            ):
                self.status = "等待恢复"
                return None
            _, a, b = options[0]
            if (
                positions[a][0] >= positions[b][0]
                or math.dist(positions[a], positions[b]) < 0.28
            ):
                self.locked_out = True
                self.status = "站位交叉，按 B 重绑"
                return None
        self.last = now
        self.previous = (positions[a], positions[b])
        self.status = "双人已绑定 · B 重新绑定"
        return a, b
