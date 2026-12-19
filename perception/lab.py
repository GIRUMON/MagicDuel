"""P0.3 single-player perception bench."""

import argparse
import json
import logging
import queue
import threading
import time
import tkinter as tk
from pathlib import Path
from tkinter import simpledialog, ttk

import cv2
from PIL import Image, ImageTk

from .clips import LIMIT, Recorder, latest, replay
from .credentials import password_for, remember
from .pair import EDGES, Pair, landmarks
from .vision import (
    DesktopCamera,
    Distance,
    Floor,
    PineACamera,
    Pose,
    RecordedCamera,
    SimulatedPlayer,
    ground_points,
    locate,
    visible,
)

logger = logging.getLogger(__name__)


def capture(
    source,
    stop,
    frames,
    info,
    dual=False,
    board=None,
    password=None,
    recorder=None,
    clip=None,
):
    camera = detector = None
    cycle = None
    try:
        if clip:
            playback = replay(clip, stop)
        elif board:
            camera = PineACamera(board, password)
            remember(board, password)
        else:
            camera = (
                DesktopCamera(source)
                if isinstance(source, int)
                else RecordedCamera(source)
            )
            detector = Pose(people=3 if dual else 1)
        previous = 0
        while not stop.is_set():
            if clip:
                frame, meta, cycle = next(playback)
            else:
                frame = camera.read()
            now = time.perf_counter()
            if stop.is_set():
                break
            if board:
                meta = camera.meta
                if recorder:
                    recorder.add(now, camera.jpeg, meta)
            stamp = max(previous + 1, int(now * 1000))
            previous = stamp
            height, width = frame.shape[:2]
            if board or clip:
                people = [landmarks(p, width, height) for p in meta["poses"]]
            else:
                people = detector.detect(frame, stamp)
            for points in people:
                for a, b in EDGES if board or clip else detector.edges:
                    if visible(points[a]) and visible(points[b]):
                        coords = [
                            (int(points[i].x * width), int(points[i].y * height))
                            for i in (a, b)
                        ]
                        cv2.line(frame, *coords, (50, 220, 120), 2)
                for point in points[27:29]:
                    if visible(point):
                        cv2.circle(
                            frame,
                            (int(point.x * width), int(point.y * height)),
                            7,
                            (0, 180, 255),
                            -1,
                        )
            latency = (
                meta["ms"] if board or clip else (time.perf_counter() - now) * 1000
            )
            if frames.full():
                try:
                    frames.get_nowait()
                except queue.Empty:
                    pass
            frames.put_nowait((now, frame, people, latency, cycle))
            if isinstance(source, str):
                stop.wait(
                    max(
                        0,
                        1 / (camera.capture.get(cv2.CAP_PROP_FPS) or 30)
                        - latency / 1000,
                    )
                )
    except StopIteration:
        pass
    except Exception as error:  # noqa: BLE001 - report device/SDK failures to the UI
        info.put(str(error))
    finally:
        if camera:
            camera.close()
        if detector:
            detector.close()


class Lab:
    def __init__(self, root, args):
        from .controls import SPELLS, Controls
        from .wire import Wire

        self.root = root
        self.spells = SPELLS
        self.logs = queue.Queue()
        self.actions = queue.SimpleQueue()
        self.controls = Controls(self.emit, self.logs.put, args.mic)
        self.game = getattr(args, "game", False)
        self.clip = getattr(args, "replay", None)
        self.cycle = None
        self.recorder = Recorder(self.logs.put) if args.pinea else None
        if self.game:
            from .duel import GameWire

            self.wire = GameWire(args.port, self.logs.put, self.controls)
        else:
            self.wire = Wire(
                args.port, args.experimental, self.logs.put, self.controls.receive
            )
        self.floor = None
        self.opponent = SimulatedPlayer()
        self.points = []
        self.stop = threading.Event()
        self.distance = Distance()
        self.last_frame = self.sent = self.count = self.fps = 0
        self.body_positions_valid = False
        self.start = time.perf_counter()
        self.video = args.video
        self.board = args.pinea
        self.password = args.password
        self.dual = args.dual
        self.partner = None
        self.sharpness = 0
        self.source = tk.IntVar(value=args.camera)
        self.player = tk.StringVar(value="P1")
        self.faction = tk.StringVar(value="哈利派")
        self.status = tk.StringVar()
        self.device = tk.StringVar()
        self.readout = tk.StringVar()
        self.skills = tk.StringVar()
        self.hint = tk.StringVar()
        root.title("MagicDuel   /   单人感知实验室")
        if self.dual:
            root.title("MagicDuel · 双人视觉 · " + (self.board or "本机"))
            root.bind("<b>", self.rebind)
            root.bind("<B>", self.rebind)
        left = ttk.Frame(root, padding=8)
        left.pack(side="left", anchor="n")
        right = ttk.Frame(root, padding=8)
        right.pack(side="left", anchor="n")
        bar = ttk.Frame(left)
        bar.pack(fill="x")
        if self.clip:
            root.title("MagicDuel · 走位回放 · " + self.clip.name)
            ttk.Label(bar, text="循环回放 · 实时手柄").pack(side="left")
        elif self.board:
            ttk.Label(bar, text="松果 CAM").pack(side="left")
            ttk.Button(bar, text="更新凭据", width=8, command=self.change_login).pack(
                side="left"
            )
        else:
            ttk.Label(bar, text="摄像头").pack(side="left")
            ttk.Spinbox(bar, from_=0, to=20, textvariable=self.source, width=4).pack(
                side="left"
            )
        ttk.Button(bar, text="打开 / 重试", command=self.open).pack(side="left")
        self.size = []
        self.stage = bool((self.board or self.clip) and self.dual)
        for label, default in [
            ("宽 m", 3.2 if self.stage else 4),
            ("深 m", 0.8 if self.stage else 3),
        ]:
            ttk.Label(bar, text=label).pack(side="left")
            field = ttk.Entry(bar, width=6)
            field.insert(0, default)
            field.pack(side="left")
            self.size.append(field)
        if not self.clip:
            ttk.Button(bar, text="重新标定", command=self.reset).pack(side="right")
        ttk.Button(bar, text="大字 F11", command=self.toggle_large).pack(side="right")
        self.canvas = tk.Canvas(
            left, width=640, height=420, bg="#141924", highlightthickness=0
        )
        self.canvas.pack(pady=5)
        self.canvas.bind("<Button-1>", self.click)
        for var in (self.hint, self.status, self.device):
            ttk.Label(left, textvariable=var, wraplength=640).pack(anchor="w")
        self.log = tk.Text(left, height=8, width=86, state="disabled", wrap="none")
        self.log.pack()
        ttk.Label(
            right, textvariable=self.readout, font=("Microsoft YaHei", 16, "bold")
        ).pack()
        self.map = tk.Canvas(
            right, width=355, height=200, bg="#132431", highlightthickness=0
        )
        self.map.pack()
        self.map.bind("<Button-1>", self.move)
        self.map.bind("<B1-Motion>", self.move)
        if self.dual:
            ttk.Button(
                right, text="左 P1 · 右 P2   重新绑定 (B)", command=self.rebind
            ).pack()
        else:
            ttk.Label(right, text="点击或拖动俯视图设置虚拟对手（橙色）").pack()
        if self.recorder:
            self.record_button = ttk.Button(
                right, text="录制走位 F8", command=self.toggle_record
            )
            self.record_button.pack()
            root.bind("<F8>", self.toggle_record)
        self.thresholds = []
        for name, start in [
            ("近 / 中  · 米", 1.4 if self.stage else 1.2),
            ("中 / 远  · 米", 2.2 if self.stage else 2.4),
        ]:
            slider = tk.Scale(
                right,
                from_=0.1,
                to=8,
                resolution=0.05,
                length=340,
                orient="horizontal",
                label=name,
            )
            slider.set(start)
            slider.pack()
            self.thresholds.append(slider)
        for var, options in [(self.player, ["P1", "P2"]), (self.faction, list(SPELLS))]:
            box = ttk.Combobox(
                right, values=options, state="readonly", textvariable=var
            )
            box.pack(pady=2)
            if self.game and var is self.faction:
                box.configure(state="disabled")
            if var is self.player:
                box.bind(
                    "<<ComboboxSelected>>",
                    lambda _: self.faction.set(
                        self.controls.keys.factions[self.player.get()]
                    ),
                )
            else:
                box.bind("<<ComboboxSelected>>", self.select)
        ttk.Label(right, textvariable=self.skills, font=("Microsoft YaHei", 12)).pack(
            pady=6
        )
        pad_bar = ttk.Frame(right)
        pad_bar.pack()
        self.pad_buttons = {}
        for player in self.controls.pads:
            button = ttk.Button(pad_bar, command=lambda p=player: self.test_pad(p))
            button.pack(side="left", padx=3)
            self.pad_buttons[player] = button
        self.last_action = tk.StringVar(value="等待按键")
        ttk.Label(
            right, textvariable=self.last_action, font=("Microsoft YaHei", 12, "bold")
        ).pack()
        self.link = tk.StringVar(
            value=f"ws://127.0.0.1:{args.port}   "
            + ("V1.1 实验" if args.experimental else "协议 0.1")
        )
        ttk.Label(
            right,
            textvariable=self.link,
        ).pack()
        if self.game:
            import webbrowser

            ttk.Button(
                right,
                text="打开游戏大屏",
                command=lambda: webbrowser.open(self.wire.url),
            ).pack()
        self.large = tk.Frame(root, bg="#0b1422")
        unit = min(root.winfo_screenwidth() // 32, root.winfo_screenheight() // 20)

        def banner(size, color, height):
            label = tk.Label(
                self.large,
                bg="#0b1422",
                fg=color,
                font=("Microsoft YaHei", -int(unit * size), "bold"),
            )
            label.place(relx=0.5, rely=height, anchor="center")
            return label

        self.hardware = banner(1, "#deeaff", 0.08)
        self.range_label = banner(3.1, "#58ecbc", 0.29)
        self.action = banner(1.65, "#ffd778", 0.51)
        self.action.configure(
            text="按住 ZL / ZR 喊咒，松开提交"
            if self.controls.voice
            else "按下任一魔法键施法"
        )
        self.available = banner(1.15 if self.controls.voice else 0.9, "#ffffff", 0.74)
        banner(0.72, "#a7bbd8", 0.94).configure(
            text="左柄 方向右 / 下 · 右柄 A / B     防御 / 清队列      Esc 返回"
            if self.controls.voice
            else ("游戏暂不支持清队列" if self.game else "左柄 L / 右柄 R 清队列")
            + "     ✓ 距离可用     Esc 返回"
        )
        root.bind("<F11>", self.toggle_large)
        root.bind(
            "<Escape>",
            lambda _: self.toggle_large() if self.large.winfo_manager() else None,
        )
        self.wire.start()
        self.controls.start()
        self.open()
        self.tick()
        root.protocol("WM_DELETE_WINDOW", self.close)

    def toggle_record(self, event=None):
        if self.recorder.started is not None:
            self.recorder.stop()
        elif not self.floor or time.perf_counter() - self.last_frame > 0.4:
            self.hint.set("请先确认松果画面和地面标定，再按 F8")
        else:
            try:
                self.recorder.start(self.floor)
            except OSError as error:
                self.hint.set(f"无法录像 {error}")

    def test_pad(self, player):
        pad = self.controls.pads[player]
        if pad.submit("试震", (75, 200, 2, 120)):
            message = f"{player} 双短震已排队"
        else:
            message = f"{player} 离线或队列满"
        self.last_action.set(message)
        self.logs.put(message)

    def toggle_large(self, event=None):
        showing = bool(self.large.winfo_manager())
        self.root.attributes("-fullscreen", not showing)
        if showing:
            self.large.place_forget()
        else:
            self.large.place(x=0, y=0, relwidth=1, relheight=1)
            self.large.lift()

    def select(self, event):
        self.controls.assign(self.player.get(), self.faction.get())

    def emit(self, kind, **data):
        event = dict(type=kind, ts=time.time_ns() // 1000000, **data)
        if kind in ("PTT_STATE", "SPELL_CAST", "CLEAR_QUEUE"):
            self.actions.put(event)
        logger.info(json.dumps(event, ensure_ascii=False))
        self.wire.send(event)

    def change_login(self):
        password = simpledialog.askstring(
            "更新本机登录凭据",
            f"root@{self.board} 的 SSH 密码",
            show="*",
            parent=self.root,
        )
        if password:
            self.password = password
            self.open()

    def open(self):
        try:
            source = self.video or self.source.get()
        except tk.TclError:
            self.hint.set("请输入摄像头编号")
            return
        self.stop.set()
        if hasattr(self, "worker"):
            self.worker.join(timeout=1)
        self.stop = threading.Event()
        self.frames = queue.Queue(1)
        self.info = queue.Queue()
        self.key = None
        self.last_frame = 0
        self.sent = 0
        self.error = ""
        self.reset()
        self.canvas.delete("all")
        self.hint.set("正在打开视频并加载姿态模型…")
        self.emit("DEVICE_STATUS", device_id="camera", state="disconnected")
        self.worker = threading.Thread(
            target=capture,
            args=(
                source,
                self.stop,
                self.frames,
                self.info,
                self.dual,
                self.board,
                self.password,
                self.recorder,
                self.clip,
            ),
            daemon=True,
        )
        self.worker.start()
        self.source_id = (
            str(source) if isinstance(source, int) else "video-" + Path(source).stem
        )
        if self.board:
            self.source_id = "pinea-" + self.board

    def rebind(self, event=None):
        self.pair = Pair()
        self.reason = "等待双人"
        self.partner = None
        self.body_positions_valid = False
        self.distance = Distance()

    def reset(self):
        if self.recorder:
            self.recorder.stop()
        self.rebind()
        self.points = []
        self.floor = None
        self.distance = Distance()
        self.hint.set("按顺序点击地面矩形的远左 → 远右 → 近右 → 近左")

    def click(self, event):
        if (
            self.clip
            or not self.key
            or self.floor
            or time.perf_counter() - self.last_frame > 0.4
        ):
            return
        x, y, w, h = self.bounds
        if not (x <= event.x <= x + w and y <= event.y <= y + h):
            return
        self.points.append(((event.x - x) / w, (event.y - y) / h))
        if len(self.points) == 4:
            try:
                floor = Floor(self.points, *(float(field.get()) for field in self.size))
                floor.save(self.key)
                self.floor = floor
                self.hint.set("已保存标定，移动摄像头或更换场地后请重新标定")
            except (ValueError, OSError) as error:
                self.points = []
                self.hint.set(str(error) + "，重新点选四角")

    def move(self, event):
        if self.dual:
            return
        self.opponent.x = min(1, max(0, event.x / 355))
        self.opponent.y = min(1, max(0, event.y / 200))

    def draw(self, frame):
        height, width = frame.shape[:2]
        key = Path(".local") / f"floor-{self.source_id}-{width}x{height}.json"
        if self.clip:
            key = self.clip / "floor.json"
        if key != self.key:
            self.reset()
            self.key = key
            if key.exists():
                try:
                    self.floor = Floor.load(key)
                    self.points = self.floor.points
                    for field, value in zip(
                        self.size, (self.floor.width, self.floor.depth)
                    ):
                        field.delete(0, "end")
                        field.insert(0, value)
                    self.hint.set(
                        "录像回放 · 原始骨骼及标定 · 手柄实时操作"
                        if self.clip
                        else "已加载标定 · 确认四角仍对应地面参照物"
                    )
                except (ValueError, TypeError, OSError):
                    self.hint.set("标定文件异常，请重新点选四角")
        scale = min(640 / width, 420 / height)
        w, h = int(width * scale), int(height * scale)
        x, y = (640 - w) // 2, (420 - h) // 2
        self.bounds = x, y, w, h
        self.photo = ImageTk.PhotoImage(
            Image.fromarray(cv2.cvtColor(cv2.resize(frame, (w, h)), cv2.COLOR_BGR2RGB))
        )
        self.canvas.delete("all")
        self.canvas.create_image(x, y, image=self.photo, anchor="nw")
        corners = [(x + a * w, y + b * h) for a, b in self.points]
        if self.floor:
            self.canvas.create_polygon(corners, outline="cyan", fill="", width=2)
        for i, (a, b) in enumerate(corners):
            self.canvas.create_text(
                a, b, text=str(i + 1), fill="yellow", font=("Arial", 17, "bold")
            )

    def skill_labels(self, player):
        from .controls import LABELS, SLOTS

        faction = self.controls.keys.factions[player]
        if self.controls.voice:
            return [(word, zones) for word, (_, zones) in self.spells[faction].items()]
        return [
            (f"{key} {word}", self.spells[faction][word][1])
            for key, word in zip(LABELS[player], SLOTS[faction])
        ]

    def measure(self, now, position):
        near, far = [s.get() for s in self.thresholds]
        if (near, far) != (self.distance.near, self.distance.far):
            try:
                self.distance = Distance(near, far)
            except ValueError as error:
                position = None
                self.hint.set(str(error))
        floor = self.floor
        other = self.opponent.position(floor) if floor else (0, 0)
        if self.dual:
            other = self.partner
            if other is None:
                position = None
        sample = self.distance.update(
            now, position, other, floor.diagonal if floor else 1
        )
        zone = sample["zone"]
        reason = self.reason if self.dual else "请露出双脚"
        if not floor:
            reason = "请先标定"
        if now - self.last_frame > 0.4:
            reason = "等待视频"
        if self.large.winfo_manager():
            if zone:
                name, color = {
                    "CLOSE": ("近", "#ff927e"),
                    "MID": ("中", "#ffd778"),
                    "FAR": ("远", "#58ecbc"),
                }[zone]
                self.range_label.configure(
                    text=f"{name}   {sample['meters']:.2f} 米", fg=color
                )
            else:
                self.range_label.configure(text=reason, fg="#ff927e")
            if self.controls.voice:
                usable = [
                    word
                    for word, zones in self.skill_labels(self.player.get())
                    if zone in zones
                ]
                self.available.configure(
                    text=f"{self.player.get()}  {self.faction.get()}\n"
                    + ("   ".join(usable) or "暂无距离")
                )
            else:
                rows = []
                for player in self.controls.pads:
                    skills = [
                        label + ("✓" if zone in zones else "·")
                        for label, zones in self.skill_labels(player)
                    ]
                    rows.append(player + "   " + "  ".join(skills))
                self.available.configure(text="\n".join(rows))
        self.readout.set(
            f"{zone}   {sample['meters']:.2f} m   {sample['ratio']:.2f}"
            if zone
            else reason
        )
        self.map.delete("all")

        def dot(x, y, color, label):
            a, b = x * 355, y * 200
            b = min(193, max(7, b))
            self.map.create_oval(a - 7, b - 7, a + 7, b + 7, fill=color)
            self.map.create_text(a, b - 15, text=label, fill="white")

        if not self.dual:
            dot(self.opponent.x, self.opponent.y, "orange", "BOT")
        elif position:
            dot(other[0] / floor.width, other[1] / floor.depth, "orange", "P2")
        if position:
            dot(
                position[0] / floor.width,
                position[1] / floor.depth,
                "cyan",
                "P1" if self.dual else self.player.get(),
            )
        self.skills.set(
            "\n".join(
                f"{name}     " + ("可用" if zone in zones else "—")
                for name, zones in self.skill_labels(self.player.get())
            )
        )
        if now >= self.sent or self.previous_valid != sample["valid"]:
            if self.dual:
                self.emit(
                    "DISTANCE_ZONE",
                    player="P1",
                    partner_position=other if position else None,
                    **sample,
                )
            else:
                self.emit("DISTANCE_ZONE", player=self.player.get(), **sample)
            self.sent = self.sent + 0.1 if 0 <= now - self.sent < 0.1 else now + 0.1
        self.previous_valid = sample["valid"]

    previous_valid = None

    def tick(self):
        now = time.perf_counter()
        badge = "走位回放" if self.clip else ""
        if self.recorder:
            started = self.recorder.started
            if started is not None:
                if now - started >= LIMIT:
                    self.recorder.stop()
                else:
                    badge = f"● 录像 {int(now - started)} / {LIMIT}s"
            self.record_button.configure(
                text=f"{badge} · 停止 F8" if badge else "录制走位 60 秒 · F8"
            )
        if self.game:
            self.link.set(
                "大屏已连接 · 肩键暂不生效"
                if self.wire.client
                else "请在游戏大屏按 Enter 开局"
            )
        if not self.info.empty():
            self.error = self.info.get()
            if self.board and "Authentication failed" in self.error:
                self.error = "板子在线，SSH 密码认证失败，请点「更新凭据」"
            self.emit("DEVICE_STATUS", device_id="camera", state="error")
            self.hint.set(self.error)
        if not self.frames.empty():
            stamp, frame, people, ms, cycle = self.frames.get()
            if cycle != self.cycle:
                self.cycle = cycle
                self.rebind()
            if not self.last_frame:
                self.emit("DEVICE_STATUS", device_id="camera", state="connected")
            self.last_frame = stamp
            if self.board and self.count % 6 == 0:
                gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                self.sharpness = cv2.Laplacian(gray, cv2.CV_32F).var()
            self.draw(frame)
            if badge:
                self.canvas.create_text(
                    10,
                    10,
                    anchor="nw",
                    text=badge,
                    fill="#ff5555",
                    font=("Arial", 16, "bold"),
                )
            self.count += 1
            if now - self.start >= 1:
                self.fps = self.count / (now - self.start)
                self.start, self.count = now, 0
            positions = (
                [
                    locate(points, self.floor, stance=self.dual, compensate=self.stage)
                    for points in people
                ]
                if now - stamp < 0.4
                else []
            )
            position = positions[0] if positions else None
            if self.dual:
                if self.stage and self.floor:
                    x, y, w, h = self.bounds
                    for body in people:
                        for u, v in (
                            ground_points(body, self.floor, compensate=True) or []
                        ):
                            cx, cy = x + u * w, y + v * h
                            self.canvas.create_line(
                                cx - 5, cy, cx + 5, cy, width=3, fill="cyan"
                            )
                ids = (
                    self.pair.update(stamp, positions, self.floor.width)
                    if self.floor
                    else None
                )
                self.reason = self.pair.status
                if len(people) < 2:
                    self.reason = f"仅见{len(people)}人"
                elif sum(p is not None for p in positions) < 2:
                    feet_visible = sum(
                        all(visible(p) for p in body[27:29]) for body in people
                    )
                    self.reason = "请露出双脚" if feet_visible < 2 else "请回场内"
                position = self.partner = None
                if ids:
                    position, self.partner = [positions[i] for i in ids]
                    x, y, w, h = self.bounds
                    for i, name, color in zip(ids, ("P1", "P2"), ("cyan", "orange")):
                        feet = people[i][27:29]
                        self.canvas.create_text(
                            x + w * sum(p.x for p in feet) / 2,
                            y + h * sum(p.y for p in feet) / 2 - 26,
                            text=name,
                            fill=color,
                            font=("Arial", 22, "bold"),
                        )
                if self.game:
                    if ids:
                        for player, point in zip(("P1", "P2"), (position, self.partner)):
                            self.wire.send({
                                "type": "BODY_POS",
                                "player": player,
                                "x": point[0] / self.floor.width,
                                "y": point[1] / self.floor.depth,
                            })
                        self.body_positions_valid = True
                    elif self.body_positions_valid:
                        for player in ("P1", "P2"):
                            self.wire.send({"type": "BODY_POS", "player": player, "x": None, "y": None})
                        self.body_positions_valid = False
            coords = (
                f"X {position[0]:.2f} m  Y {position[1]:.2f} m"
                if position
                else "脚踝不可用或未标定"
            )
            self.status.set(
                (f"清晰度 {self.sharpness:.0f}   " if self.board else "")
                + f"{self.fps:.1f} FPS    处理 {ms:.1f} ms    检出 {len(people)} 人    "
                + (
                    (self.pair.status if position else self.reason)
                    if self.dual and self.floor
                    else coords
                )
            )
            self.measure(stamp, position)
        elif now - self.last_frame > 0.4 and now >= self.sent:
            self.measure(now, None)
            self.status.set("无新帧 · 请检查摄像头")
        self.device.set(self.controls.summary())
        for player, pad in self.controls.pads.items():
            state = pad.state
            online = bool(state.get("online"))
            label = "P1 左柄" if player == "P1" else "P2 右柄"
            status = "试震" if online else "离线"
            self.pad_buttons[player].configure(
                text=f"{label} · {status}", state="normal" if online else "disabled"
            )
        while not self.actions.empty():
            event = self.actions.get()
            player = event["player"]
            self.player.set(player)
            self.faction.set(self.controls.keys.factions[player])
            if event["type"] == "SPELL_CAST":
                result = next(
                    word
                    for spells in self.spells.values()
                    for word, (code, _) in spells.items()
                    if code == event["spell_id"]
                )
                message = "施法请求 · " + result
            elif event["type"] == "CLEAR_QUEUE":
                message = "本版游戏不支持清队列" if self.game else "清队列请求"
            elif not self.controls.voice or self.controls.voice.status != "就绪":
                message = "麦克风未就绪"
            else:
                message = "正在听…" if event["active"] else "已松开"
            self.action.configure(text=f"{player}   {message}")
            self.last_action.set(f"{player}   {message}")
        if self.large.winfo_manager():
            states = [
                "在线" if pad.state.get("online") else "离线"
                for pad in self.controls.pads.values()
            ]
            self.hardware.configure(
                text=f"{badge}   左柄 {states[0]}     右柄 {states[1]}     "
                + (
                    f"麦克风 {self.controls.voice.status}"
                    if self.controls.voice
                    else "四键施法"
                )
            )
        for _ in range(20):
            try:
                line = self.logs.get_nowait()
            except queue.Empty:
                break
            logger.info(line)
            self.log.config(state="normal")
            self.log.insert("end", line + "\n")
            self.log.delete("1.0", "end-100lines")
            self.log.see("end")
            self.log.config(state="disabled")
        self.root.after(12, self.tick)

    def close(self):
        self.stop.set()
        if self.recorder:
            self.recorder.stop()
        self.worker.join(timeout=2)
        self.wire.close()
        self.controls.close()
        self.root.destroy()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--camera", type=int, default=0)
    parser.add_argument("--mic", type=int)
    sources = parser.add_mutually_exclusive_group()
    sources.add_argument("--video")
    sources.add_argument("--pinea", type=str)
    sources.add_argument("--replay", nargs="?", const="latest")
    parser.add_argument("--game", action="store_true")
    parser.add_argument("--dual", action="store_true")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--experimental", action="store_true")
    args = parser.parse_args()
    if args.replay:
        try:
            args.replay = latest() if args.replay == "latest" else Path(args.replay)
            Floor.load(args.replay / "floor.json")
        except (ValueError, TypeError, OSError) as error:
            parser.error(str(error))
        args.dual = True
    if args.game and not args.dual:
        parser.error("游戏联调需使用 --dual 双人模式")
    Path(".local").mkdir(exist_ok=True)
    logging.basicConfig(
        filename=".local/lab.log",
        encoding="utf8",
        level=logging.INFO,
        format="%(asctime)s %(message)s",
    )
    root = tk.Tk()
    args.password = None
    if args.pinea:
        from ipaddress import IPv4Address

        args.pinea = str(IPv4Address(args.pinea))
        args.password = password_for(args.pinea) or simpledialog.askstring(
            "松果 CAM", f"root@{args.pinea} 的 SSH 密码", show="*", parent=root
        )
        if args.password is None:
            raise SystemExit
    logger.info("启动 game=%s replay=%s", args.game, args.replay)
    try:
        Lab(root, args)
    except OSError as error:
        if getattr(error, "winerror", None) == 10048:
            parser.error(f"端口 {args.port} 已占用，请先关闭旧感知面板")
        raise
    root.mainloop()
