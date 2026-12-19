"""Run over SSH on MaixCAM2. Stdout carries framed JPEG + same-frame poses."""

import json
import os
import signal
import struct
import select
import time
from pathlib import Path


def terminate(*_):
    raise SystemExit


def main():
    output = os.fdopen(os.dup(1), "wb", buffering=0)
    os.dup2(2, 1)
    busy = Path("/maixapp/modelbest/run/busy")
    owner = str(os.getpid())
    for sig in (signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, terminate)
    with busy.open("x") as marker:
        marker.write(owner)
    cam = None
    try:
        from maix import camera, nn

        net = nn.YOLO11(model="/root/models/yolo11n_pose.mud", dual_buff=False)
        cam = camera.Camera(640, 480, net.input_format(), fps=30)
        for _ in range(10):
            cam.read()
        seq = 0
        last_jpeg = b""
        while not select.select([0], [], [], 0)[0]:
            image = cam.read()
            start = time.monotonic()
            objects = net.detect(image, conf_th=0.5, keypoint_th=0.5)
            poses = [list(obj.points) for obj in objects]
            seq += 1
            # Pose data drives distance and the SVG figures at camera rate.
            # JPEGs are only needed for the local perception window and F8 clips.
            if seq == 1 or seq % 6 == 0:
                last_jpeg = image.to_jpeg(65).to_bytes()
            jpeg = last_jpeg if seq == 1 or seq % 6 == 0 else b""
            meta = json.dumps(
                dict(
                    seq=seq, poses=poses, ms=round(1000 * (time.monotonic() - start), 2)
                )
            ).encode()
            packet = memoryview(struct.pack("!II", len(meta), len(jpeg)) + meta + jpeg)
            while packet:
                packet = packet[output.write(packet) :]
    except BrokenPipeError:
        pass
    finally:
        try:
            if cam is not None:
                cam.close()
        finally:
            if busy.exists() and busy.read_text() == owner:
                busy.unlink()


if __name__ == "__main__":
    main()
