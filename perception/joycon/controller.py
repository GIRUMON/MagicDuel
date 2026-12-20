from joycon import Port, detect, vibration, monotonic, threading, queue, logging

EVENTS = {'施法成功': (45,90,1,100), '受到攻击': (95,260,1,100),
          '护盾生效': (60,85,2,110), '被缴械': (75,95,3,100),
          '恢复魔力': None, '重置': None, '停止': None}

class Controller(threading.Thread):
    def __init__(self, side):
        super().__init__(daemon=True)
        self.side = side
        self.quit = threading.Event()
        self.jobs = queue.Queue(32)
        self.state = {'status':'搜索中'}
        self.target = 15
        self.sessions = 0

    def submit(self, event, value=None):
        if event == '重置':
            self.target = 15
        if not self.state.get('online'):
            return False
        if event in ('重置','停止'):
            self.clear()
        try:
            self.jobs.put_nowait((event,value))
            return True
        except queue.Full:
            return False

    def clear(self):
        while True:
            try:
                self.jobs.get_nowait()
            except queue.Empty:
                return

    def run(self):
        while not self.quit.is_set():
            try:
                devices = detect(self.side)
                if len(devices) != 1:
                    raise IOError('等待蓝牙连接' if not devices else '同侧设备过多')
                p = Port(self.side, devices[0])
                try:
                    p.init()
                    self.clear()
                    self.sessions += 1
                    self.session(p)
                finally:
                    p.close()
            except Exception as exc:
                self.state = {'status':str(exc)}
                logging.warning('%s %s', self.side, exc)
                self.quit.wait(1)
        self.state = {'status':'已关闭'}

    def session(self,p):
        actual = p.lights(self.target)
        logging.info('%s session=%d LED=%02x', self.side, self.sessions, actual)
        note = '已连接'
        pattern = None
        while not self.quit.is_set():
            p.read()
            now = monotonic()
            if now - p.last > 1:
                raise IOError('输入超时，重新连接')
            try:
                event, value = self.jobs.get_nowait()
            except queue.Empty:
                event = None
            if event:
                if pattern:
                    p.stop()
                    pattern = None
                note = event
                if event == '灯光':
                    self.target = value
                elif event == '切灯':
                    bit = 1 << value
                    if self.target & bit:
                        self.target ^= bit | (bit << 4)
                    elif self.target & (bit << 4):
                        self.target ^= bit << 4
                    else:
                        self.target |= bit
                elif event == '受到攻击':
                    lit = (self.target | self.target >> 4) & 15
                    if lit:
                        bit = 1 << (lit.bit_length()-1)
                        self.target &= ~(bit | bit<<4)
                elif event == '被缴械':
                    self.target = 0
                elif event in ('恢复魔力','重置'):
                    self.target = 15
                if event in ('灯光','切灯','受到攻击','被缴械','恢复魔力','重置'):
                    actual = p.lights(self.target)
                pattern = value if event == '试震' else EVENTS.get(event)
                if pattern:
                    power, duration, count, gap = pattern
                    duration = max(30,min(1500,duration))/1000
                    gap = max(40,min(800,gap))/1000
                    count = max(1,min(6,count))
                    active = False
                    deadline = 0
                logging.info('%s %s %s LED=%02x/%02x', self.side,event,value,self.target,actual)
            now = monotonic()
            if pattern:
                if now >= deadline:
                    if active:
                        p.stop()
                        count -= 1
                        if not count:
                            pattern = None
                        deadline = now + gap
                    else:
                        p.wave = vibration(self.side, power)
                        p.send()
                        deadline = now + duration
                        refresh = now + .04
                    active = not active
                elif active and now >= refresh:
                    p.send()
                    refresh = now + .04
            self.state = dict(p.sample, online=True, frames=p.frames, session=self.sessions,
                              leds=actual, target=self.target, status=note,
                              running=bool(pattern and active))
