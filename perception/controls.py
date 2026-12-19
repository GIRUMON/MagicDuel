"""Direct Joy-Con casts by default, with the previous PTT mode available for testing."""

import math
import queue
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "joycon"))
from controller import EVENTS, Controller

ALL = ("CLOSE", "MID", "FAR")
SPELLS = {
    "哈利派": {
        "昏昏倒地": ("stupify", ALL[1:]),
        "铁甲护身": ("protego", ALL),
        "除你武器": ("expelliarmus", ALL[:2]),
        "愈合如初": ("episkey", ("FAR",)),
    },
    "伏地魔派": {
        "火焰熊熊": ("incendio", ALL[:2]),
        "钻心剜骨": ("crucio", ("CLOSE",)),
        "黑雾笼罩": ("dark_mist", ALL),
        "阿瓦达索命": ("avada", ALL[1:]),
    },
}
BUTTONS = {"P1": ("ZL", "Right", "Down"), "P2": ("ZR", "A", "B")}
FACE = {"P1": ("Up", "Right", "Down", "Left"), "P2": ("X", "A", "B", "Y")}
LABELS = {"P1": ("↑", "→", "↓", "←"), "P2": FACE["P2"]}
SHOULDER = {"P1": "L", "P2": "R"}
SLOTS = {
    "哈利派": ("昏昏倒地", "铁甲护身", "除你武器", "愈合如初"),
    "伏地魔派": ("火焰熊熊", "黑雾笼罩", "钻心剜骨", "阿瓦达索命"),
}


class Keys:
    def __init__(self, emit, listen=None, log=None):
        self.emit, self.listen, self.log = emit, listen, log
        self.factions = dict(zip(BUTTONS, SPELLS))
        self.down = {p: set() for p in BUTTONS}
        self.owner = None

    def update(self, player, keys, online=True):
        pressed = keys - self.down[player]
        self.down[player] = keys
        if self.listen is None:
            if not online:
                return
            if SHOULDER[player] in pressed:
                self.emit("CLEAR_QUEUE", player=player)
            faction = self.factions[player]
            for button, name in zip(FACE[player], SLOTS[faction]):
                if button in pressed:
                    self.emit(
                        "SPELL_CAST", player=player, spell_id=SPELLS[faction][name][0]
                    )
            return
        trigger, guard, clear = BUTTONS[player]
        if self.owner == player and (not online or trigger not in keys):
            self.owner = None
            self.emit("PTT_STATE", player=player, active=False)
            self.listen("release" if online else "cancel", player, None)
        if not online:
            return
        faction = self.factions[player]
        if trigger in pressed:
            if self.owner:
                self.log("单麦忙，请松开后重按 " + player)
            else:
                self.owner = player
                self.listen("start", player, faction)
                self.emit("PTT_STATE", player=player, active=True)
        if guard in pressed:
            spell = "protego" if faction == "哈利派" else "dark_mist"
            self.emit("SPELL_CAST", player=player, spell_id=spell)
        if clear in pressed:
            self.emit("CLEAR_QUEUE", player=player)


class SpeechSession:
    def __init__(self, emit, log):
        self.emit, self.log = emit, log
        self.active = None
        self.hit = None

    def begin(self, player, faction, now):
        self.active = player, faction, now
        self.hit = None

    def accept(self, word, now):
        if self.active and not self.hit:
            player, faction, start = self.active
            if word in SPELLS[faction]:
                self.hit = SPELLS[faction][word][0]
                self.log(f"{player} {word} 按下至命中 {(now - start) * 1000:.1f} ms")

    def end(self, release):
        if self.active and release and self.hit:
            self.emit("SPELL_CAST", player=self.active[0], spell_id=self.hit)
        self.active = self.hit = None


def build_model(speech, faction):
    threshold, score = (0.15, 1.5) if faction == "伏地魔派" else (0.25, 1.0)
    return speech.Spotter(list(SPELLS[faction]), threshold, score)


class Voice(threading.Thread):
    def __init__(self, emit, log, mic):
        super().__init__(daemon=True)
        self.mic = mic
        self.emit, self.log = emit, log
        self.inputs = queue.Queue()
        self.status = "加载中"

    def command(self, action, player, faction):
        if self.status == "就绪" or action == "quit":
            self.inputs.put((action, player, faction, time.perf_counter()))
        elif action == "start":
            self.log("麦克风尚不可用，本次 PTT 无法识别")

    def run(self):
        try:
            from .audio import speech

            models = {f: build_model(speech, f) for f in SPELLS}
            self.process(speech, models)
        except Exception as error:
            self.status = "不可用"
            self.log("语音异常 " + str(error))
            self.emit("DEVICE_STATUS", device_id="mic", state="error")

    def process(self, speech, models):
        session = SpeechSession(self.emit, self.log)
        model = None
        rate = speech.RATE
        device = speech.sd.query_devices(self.mic, "input")
        try:
            speech.sd.check_input_settings(
                device=self.mic, channels=1, samplerate=rate, dtype="float32"
            )
        except speech.sd.PortAudioError:
            rate = int(device["default_samplerate"])
        last_audio = time.perf_counter()
        started = threading.Event()

        def audio(data, frames, timing, status):
            nonlocal last_audio
            last_audio = time.perf_counter()
            started.set()
            if session.active:
                self.inputs.put(
                    ("block", data[:, 0].copy(), status, time.perf_counter())
                )

        with speech.sd.InputStream(
            device=self.mic,
            channels=1,
            samplerate=rate,
            blocksize=round(rate * speech.STEP / speech.RATE),
            dtype="float32",
            callback=audio,
        ) as stream:
            if not started.wait(2) or not stream.active:
                raise OSError("麦克风未启动，请检查录音设备")
            self.status = "就绪"
            self.emit("DEVICE_STATUS", device_id="mic", state="connected")
            while True:
                if not stream.active or time.perf_counter() - last_audio > 2:
                    raise OSError("麦克风无数据，请检查设备或使用 --mic 指定编号")
                try:
                    action, value, detail, stamp = self.inputs.get(timeout=0.25)
                except queue.Empty:
                    continue
                if action == "quit":
                    return
                if action == "start":
                    player, faction = value, detail
                    model = models[faction]
                    model.stream = model.k.create_stream()
                    model.previous.clear()
                    model.frames = 0
                    session.begin(player, faction, stamp)
                elif action == "block":
                    samples, status = value, detail
                    if status:
                        self.log("音频缓冲异常 " + str(status))
                    if session.active and not session.hit:
                        for hit in model.feed(samples, rate):
                            session.accept(hit["word"], time.perf_counter())
                elif action == "release" and session.active:
                    if not session.hit:
                        for hit in model.feed(speech.np.zeros(rate // 2, "f"), rate):
                            session.accept(hit["word"], time.perf_counter())
                    session.end(True)
                    self.log(
                        f"{value} 松键处理 {(time.perf_counter() - stamp) * 1000:.1f} ms"
                    )
                else:
                    session.end(False)


class Controls:
    def __init__(self, emit, log, mic=None):
        self.emit, self.log = emit, log
        self.pads = {p: Controller(side) for p, side in zip(BUTTONS, "LR")}
        self.voice = Voice(emit, log, mic) if mic is not None else None
        self.keys = Keys(emit, self.voice.command if self.voice else None, log)
        self.stop = threading.Event()
        self.lock = threading.Lock()
        self.leds = {}

    def start(self):
        for pad in self.pads.values():
            pad.start()
        if self.voice:
            self.voice.start()
        threading.Thread(target=self.poll, daemon=True).start()

    def assign(self, player, faction):
        with self.lock:
            if self.keys.owner:
                owner = self.keys.owner
                self.keys.update(owner, set(), False)
                self.keys.down[owner] = set(
                    self.pads[owner].state.get("keys", "").split()
                )
            other = "P2" if player == "P1" else "P1"
            self.keys.factions = {
                player: faction,
                other: next(f for f in SPELLS if f != faction),
            }

    def poll(self):
        online = {}
        while not self.stop.wait(0.008):
            with self.lock:
                for player, pad in self.pads.items():
                    state = pad.state
                    ready = bool(state.get("online"))
                    if online.get(player) != ready:
                        online[player] = ready
                        self.emit(
                            "DEVICE_STATUS",
                            device_id="joycon-" + pad.side,
                            player=player,
                            state="connected" if ready else "disconnected",
                        )
                        if ready and player in self.leds:
                            pad.submit("灯光", self.leds[player])
                    self.keys.update(player, set(state.get("keys", "").split()), ready)

    def summary(self):
        return "  ".join(
            f"{p}/{pad.side} {self.keys.factions[p]} · "
            + (
                f"在线 {pad.state.get('keys') or '待机'}"
                if pad.state.get("online")
                else pad.state["status"]
            )
            for p, pad in self.pads.items()
        ) + ("  麦克风 " + self.voice.status if self.voice else "  L / R 清队列")

    def rumble(self, player, effect="施法成功"):
        pattern = EVENTS.get(effect)
        if not pattern:
            self.log("未映射震动 " + str(effect))
        elif not self.pads[player].submit("试震", pattern):
            self.log(player + " 离线或队列满")

    def stop_feedback(self):
        self.leds.clear()
        for pad in self.pads.values():
            pad.submit("停止")

    def game_event(self, event):
        player = event.get("player")
        if player not in self.pads:
            return
        if event["type"] == "PLAYER_STATE":
            count = event["hp_leds"]
            if type(count) is int and 0 <= count <= 4:
                mask = (1 << count) - 1
                if self.leds.get(player) != mask:
                    self.leds[player] = mask
                    self.pads[player].submit("灯光", mask)
        elif event["type"] == "FEEDBACK":
            effect = {
                "SPELL_RESOLVED": "施法成功",
                "DAMAGE_APPLIED": "受到攻击",
                "REFLECT_TRIGGERED": "护盾生效",
                "SPELL_INTERRUPTED": "被缴械",
                "RETREAT_WARNING": "被缴械",
            }.get(event["event"])
            if effect:
                self.rumble(player, effect)

    def receive(self, kind, payload):
        if kind == "battle_state":
            for player, pad in self.pads.items():
                hp = payload["players"][player.lower()]["hp"]
                mask = (1 << max(0, min(4, math.ceil(hp / 25)))) - 1
                if self.leds.get(player) != mask:
                    self.leds[player] = mask
                    pad.submit("灯光", mask)
        elif kind == "feedback" and payload["target"] in ("p1", "p2"):
            self.rumble(payload["target"].upper(), payload["effect_id"])

    def close(self):
        self.stop.set()
        if self.voice:
            self.voice.command("quit", None, None)
        for pad in self.pads.values():
            pad.quit.set()
        for pad in self.pads.values():
            pad.join(1.5)
        if self.voice:
            self.voice.join(1)
