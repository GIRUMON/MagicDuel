"""Floor geometry. Image coordinates are normalized, unmirrored x,y."""

import json
import math
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np


class Floor:
    def __init__(self, points, width, depth):
        quad = np.array(points, np.float32)
        if (
            quad.shape != (4, 2)
            or not np.isfinite(quad).all()
            or quad.min() < 0
            or quad.max() > 1
            or not cv2.isContourConvex(quad)
            or cv2.contourArea(quad, oriented=True) < 0.005
        ):
            raise ValueError("请依次点击远左、远右、近右、近左，避免交叉或过小")
        if not (0 < width <= 100 and 0 < depth <= 100):
            raise ValueError("场地边长应在 0 到 100 米之间")
        self.points = points
        self.width, self.depth = width, depth
        self.diagonal = math.hypot(width, depth)
        corners = np.float32([[0, 0], [width, 0], [width, depth], [0, depth]])
        self.transform = cv2.getPerspectiveTransform(quad, corners)

    def project(self, point):
        x, y, scale = self.transform @ [*point, 1.0]
        if abs(scale) < 1e-8:
            return None
        x, y = float(x / scale), float(y / scale)
        if -0.0001 <= x <= self.width + 0.0001 and -0.0001 <= y <= self.depth + 0.0001:
            return x, y
        return None

    def save(self, path):
        path.parent.mkdir(exist_ok=True, parents=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(
            json.dumps(dict(points=self.points, width=self.width, depth=self.depth))
        )
        tmp.replace(path)

    @classmethod
    def load(cls, path):
        return cls(**json.loads(path.read_text()))


class DesktopCamera:
    def __init__(self, index):
        self.capture = cv2.VideoCapture(index, cv2.CAP_DSHOW)
        if not self.capture.isOpened():
            self.capture = cv2.VideoCapture(index)

    def read(self):
        ok, frame = self.capture.read()
        if not ok:
            raise OSError("摄像头不可用或视频结束")
        return frame

    def close(self):
        self.capture.release()


class RecordedCamera(DesktopCamera):
    def __init__(self, filename):
        self.capture = cv2.VideoCapture(str(filename))


class PineACamera:
    def read(self):
        raise NotImplementedError("松果 CAM 尚未适配")

    def close(self):
        pass


class Pose:
    def __init__(self, model=Path(".local/pose.task"), people=1):
        if not model.is_file():
            raise FileNotFoundError(
                "缺少 .local/pose.task，按 README 下载姿态模型后重试"
            )
        import mediapipe as mp

        self.mp = mp
        vision = mp.tasks.vision
        options = vision.PoseLandmarkerOptions(
            base_options=mp.tasks.BaseOptions(model_asset_buffer=model.read_bytes()),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=people,
        )
        self.detector = vision.PoseLandmarker.create_from_options(options)
        self.edges = mp.solutions.pose.POSE_CONNECTIONS

    def detect(self, frame, millis):
        image = self.mp.Image(
            image_format=self.mp.ImageFormat.SRGB,
            data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB),
        )
        return self.detector.detect_for_video(image, millis).pose_landmarks

    def close(self):
        self.detector.close()


def visible(point):
    return (
        min(point.visibility, point.presence) >= 0.6
        and 0 <= point.x <= 1
        and 0 <= point.y <= 1
    )


def locate(landmarks, floor):
    if not floor or len(landmarks) < 29:
        return None
    ankles = landmarks[27:29]
    if not all(map(visible, ankles)):
        return None
    feet = [floor.project((p.x, p.y)) for p in ankles]
    if None in feet:
        return None
    return tuple((a + b) / 2 for a, b in zip(*feet))


@dataclass
class SimulatedPlayer:
    x: float = 0.8
    y: float = 0.5

    def position(self, floor):
        return self.x * floor.width, self.y * floor.depth


class Distance:
    def __init__(
        self, near=1.2, far=2.4, margin=0.08, confirm=0.2, hold=0.35, smoothing=0.08
    ):
        if not (0 <= margin < near and near + 2 * margin < far):
            raise ValueError("远阈值须比近阈值大两倍滞后量以上")
        self.near, self.far = near, far
        self.margin, self.confirm = margin, confirm
        self.hold, self.smoothing = hold, smoothing
        self.zone = self.pending = self.last = self.filtered = None

    def update(self, now, position, opponent, diagonal):
        if self.last is None or now - self.last > self.hold:
            self.zone = self.pending = self.filtered = None
        if position is None:
            self.pending = None
            return dict(
                valid=False,
                status="held" if self.zone else "lost",
                position=None,
                meters=None,
                ratio=None,
                zone=None,
            )
        raw = math.dist(position, opponent)
        if self.filtered is None:
            self.filtered = raw
        else:
            alpha = (
                1 - math.exp(-(now - self.last) / self.smoothing)
                if self.smoothing
                else 1
            )
            self.filtered += alpha * (raw - self.filtered)
        self.last = now
        a, b = self.near, self.far
        if self.zone:
            a += self.margin if self.zone == "CLOSE" else -self.margin
            b += -self.margin if self.zone == "FAR" else self.margin
        candidate = (
            "CLOSE" if self.filtered < a else "FAR" if self.filtered > b else "MID"
        )
        if self.zone is None or candidate == self.zone:
            self.zone, self.pending = candidate, None
        elif candidate != self.pending:
            self.pending, self.since = candidate, now
        elif now - self.since >= self.confirm:
            self.zone, self.pending = candidate, None
        return dict(
            valid=True,
            status="tracked",
            position=position,
            meters=round(raw, 3),
            ratio=round(raw / diagonal, 4),
            zone=self.zone,
        )
