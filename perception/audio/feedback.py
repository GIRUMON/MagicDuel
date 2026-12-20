"""Observe the existing Controller's first rumble write without altering its driver."""
import time
import threading
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "joycon"))
from controller import Controller
from joycon import OFF


class ObservedPort:
    def __init__(self, port, owner):
        self.port = port
        self.owner = owner

    def __getattr__(self, name):
        return getattr(self.port, name)

    @property
    def wave(self):
        return self.port.wave

    @wave.setter
    def wave(self, value):
        self.port.wave = value

    def send(self):
        if self.wave == OFF:
            return self.port.send()
        with self.owner.lock:
            item = self.owner.pending
            start = time.perf_counter()
            self.port.send()
            end = time.perf_counter()
            if item is not None:
                item.update(send_t=start, returned_t=end, feedback='写入返回',
                            send_ms=round(1000*(start-item['t']),2))
                self.owner.pending = None


class Wand(Controller):
    def __init__(self, side):
        super().__init__(side)
        self.lock = threading.Lock()
        self.pending = None

    def session(self, port):
        try:
            super().session(ObservedPort(port,self))
        finally:
            with self.lock:
                if self.pending is not None:
                    self.pending['feedback'] = '断开或写失败'
                    self.pending = None

    def pulse(self, item):
        with self.lock:
            if self.pending or self.state.get('running'):
                item['feedback'] = '忙'
            elif self.submit('施法成功'):
                self.pending = item
                item['feedback'] = '已排队'
            else:
                item['feedback'] = '离线或队满'
