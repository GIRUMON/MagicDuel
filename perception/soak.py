"""Real-time camera soak; save numeric telemetry only."""

import argparse
import json
import time
from pathlib import Path

import numpy as np
import psutil

from .vision import DesktopCamera, Distance, Floor, Pose, locate


def run(camera_id, seconds):
    camera = DesktopCamera(camera_id)
    detector = Pose()
    process = psutil.Process()
    path = Path(".local/soak.jsonl")
    floor = None
    distance = Distance()
    last = -1
    start = bucket = time.monotonic()
    frames = events = detected = valid = 0
    delay = []
    with path.open("w", encoding="utf8") as log:
        try:
            while time.monotonic() - start < seconds:
                image = camera.read()
                now = time.monotonic()
                if not frames:
                    h, w = image.shape[:2]
                    key = Path(f".local/floor-{camera_id}-{w}x{h}.json")
                    floor = Floor.load(key) if key.exists() else None
                people = detector.detect(image, int(now * 1000))
                pos = locate(people[0], floor) if people else None
                detected += bool(people)
                valid += pos is not None
                distance.update(now, pos, (0, 0), floor.diagonal if floor else 1)
                if now - last >= 0.095:
                    events += 1
                    last = now
                frames += 1
                end = time.monotonic()
                delay.append((end - now) * 1000)
                if end - bucket >= 10 or end - start >= seconds:
                    row = dict(
                        elapsed=round(end - start, 3),
                        frames=frames,
                        poses=detected,
                        calibrated=bool(floor),
                        valid=valid,
                        sampled=events,
                        fps=round(len(delay) / (end - bucket), 2),
                        p95_ms=round(float(np.percentile(delay, 95)), 2),
                        max_ms=round(max(delay), 2),
                        rss_mb=round(process.memory_info().rss / 1048576, 2),
                    )
                    print(json.dumps(row), file=log, flush=True)
                    delay.clear()
                    bucket = end
        finally:
            detector.close()
            camera.close()
    print(row)


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--camera", type=int, default=0)
    args.add_argument("--seconds", type=int, default=600)
    options = args.parse_args()
    run(options.camera, options.seconds)
