"""Independent Bluetooth HID sessions. One owner thread per Port."""
import sys
from pathlib import Path
from time import monotonic, sleep
import struct
import threading
import queue
import logging

sys.path.insert(0, str(Path(__file__).resolve().parent / 'vendor'))
import hid

PID = {'L': 0x2006, 'R': 0x2007}
KEYS = ('Y X B A SR-R SL-R R ZR - + RS LS HOME CAP -unused grip '
        'Down Up Right Left SR-L SL-L L ZL').split()
OFF = bytes.fromhex('00 01 40 40') * 2

def detect(side):
    return [x for x in hid.enumerate(0x057e, PID[side])
            if x['bus_type'] == 2 and x['usage'] == 5]

def vibration(side, power):
    if not power:
        return OFF
    level = max(1, min(98, round(power * .98)))
    wave = bytes([0, 1 + level*2, 64 + 128*(level%2), 64 + level//2])
    return wave + OFF[:4] if side == 'L' else OFF[:4] + wave

def decode(data):
    bits = int.from_bytes(data[3:6], 'little')
    return dict(battery=data[2] >> 5, charging=bool(data[2] & 16),
                keys=' '.join(k for i,k in enumerate(KEYS) if bits & (1<<i) and i != 14),
                imu=struct.unpack_from('<6h', data, 37))

class Port:
    def __init__(self, side, info):
        self.side = side
        self.device = hid.device()
        self.device.open_path(info['path'])
        self.seq = self.frames = 0
        self.sample = None
        self.last = monotonic()
        self.wave = OFF

    def send(self, tail=b''):
        packet = bytes([1 if tail else 16, self.seq]) + self.wave + tail
        self.seq = (self.seq + 1) % 16
        n = self.device.write(packet.ljust(49, b'\0'))
        if n < len(packet):
            raise IOError(f'write {n}')

    def read(self, ms=5):
        data = bytes(self.device.read(64, ms))
        if len(data) >= 49 and data[0] == 0x30:
            self.sample = decode(data)
            self.frames += 1
            self.last = monotonic()
        return data

    def command(self, cmd, *args):
        for _ in range(3):
            self.send(bytes([cmd, *args]))
            until = monotonic() + .35
            while monotonic() < until:
                d = self.read(15)
                if len(d) >= 16 and d[0] == 33 and d[14] == cmd:
                    if d[13] & 128:
                        return d[15:]
                    raise IOError(f'NACK {cmd:02X}')
        raise TimeoutError(f'无应答 {cmd:02X}')

    def init(self):
        self.command(3, 0x30)
        self.command(0x40, 1)
        self.command(0x48, 1)
        self.collect(.18)
        if not self.frames:
            raise IOError('无实时输入')

    def collect(self, duration):
        until = monotonic() + duration
        while monotonic() < until:
            self.read()

    def lights(self, mask):
        self.command(0x30, mask)
        return self.command(0x31)[0]

    def stop(self):
        self.wave = OFF
        self.send()

    def close(self):
        try:
            self.stop()
        finally:
            self.device.close()
