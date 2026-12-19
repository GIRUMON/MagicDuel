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

    def project(self, point, padding=0.0001):
        x, y, scale = self.transform @ [*point, 1.0]
        if abs(scale) < 1e-8:
            return None
        x, y = float(x / scale), float(y / scale)
        if (
            -padding <= x <= self.width + padding
            and -padding <= y <= self.depth + padding
        ):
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
    """One SSH session owns the board camera. No public video listener."""

    def __init__(self, host, password):
        import paramiko
        import base64

        self.ssh = paramiko.SSHClient()
        self.ssh.load_system_host_keys()
        self.channel = None
        self.jpeg = b""
        self.frame = None
        try:
            self.ssh.connect(
                host,
                username="root",
                password=password,
                timeout=6,
                allow_agent=False,
                look_for_keys=False,
            )
            source = Path(__file__).with_name("pinea_board.py").read_bytes()
            code = base64.b64encode(source).decode("ascii")
            self.channel = self.ssh.get_transport().open_session(window_size=65536)
            self.channel.settimeout(6)
            self.channel.exec_command(
                f"""python3 -u -c "import base64;exec(base64.b64decode('{code}'))" """
            )
        except Exception:
            self.close()
            raise

    def _read(self, size):
        result = bytearray()
        while len(result) < size:
            chunk = self.channel.recv(size - len(result))
            if not chunk:
                error = self.channel.recv_stderr(65536).decode(errors="replace")
                raise OSError("松果 CAM 断开 " + error[-220:])
            result.extend(chunk)
        return result

    def read(self):
        import struct

        meta, size = struct.unpack("!II", self._read(8))
        if meta > 65536 or size > 2000000:
            raise OSError("松果 CAM 数据帧异常")
        self.meta = json.loads(self._read(meta))
        if size:
            self.jpeg = self._read(size)
            self.frame = cv2.imdecode(
                np.frombuffer(self.jpeg, np.uint8), cv2.IMREAD_COLOR
            )
            if self.frame is None:
                raise OSError("松果 CAM JPEG 解码失败")
        if self.frame is None:
            raise OSError("松果 CAM 尚未发送首张画面")
        return self.frame.copy()

    def close(self):
        if self.channel and not self.channel.closed:
            self.channel.shutdown_write()
        self.ssh.close()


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


def ground_points(landmarks, floor, *, compensate=False):
    """Return observed ankles, with a bounded far-edge correction for MaixCAM."""
    if not floor or len(landmarks) < 29:
        return None
    ankles = landmarks[27:29]
    if not all(map(visible, ankles)):
        return None
    points = [(p.x, p.y) for p in ankles]
    if not compensate:
        return points
    # On the 0.8 m stage, an ankle 12 px above the shoe can miss the
    # far line by 30 cm. Fade the correction towards the near line so
    # we never push players out when they approach the camera.
    # Estimate the far-edge weight even when both observed feet are already
    # beyond the stage. The stance projection below still applies its tighter
    # acceptance bounds after this correction.
    center = floor.project(tuple((a + b) / 2 for a, b in zip(*points)), padding=2.0)
    if center is None:
        return points
    weight = min(1, max(0, 1 - center[1] / floor.depth))
    for i, knee in enumerate(landmarks[25:27]):
        x, y = points[i]
        if visible(knee) and knee.y < y:
            offset = min(0.04, 0.40 * (y - knee.y)) * weight
            if y + offset <= 1:
                points[i] = (x, y + offset)
    return points


def locate(landmarks, floor, *, stance=False, compensate=False):
    points = ground_points(landmarks, floor, compensate=compensate)
    if not points:
        return None
    feet = [floor.project(p, padding=0.6 if stance else 0.0001) for p in points]
    if None in feet:
        return None
    x, y = ((a + b) / 2 for a, b in zip(*feet))
    if stance and not (0 <= x <= floor.width and -0.15 <= y <= floor.depth + 0.15):
        return None
    return x, y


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
