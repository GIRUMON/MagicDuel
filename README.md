# MagicDuel · 魔法对决

MagicDuel 是一个 72 小时双人黑客松项目。松果 CAM 识别真人走位，玩家用 Joy-Con 四键施法。默认无需麦克风。大屏展示战况，游戏端决定施法是否生效。

## 游戏端独立试玩

已合入 `dev/game` 的完整游戏端、素材和验证脚本。没有硬件时可直接运行：

```powershell
cd game
npm ci
npm run dev
```

打开 `http://127.0.0.1:5173/`，选择键盘双人或人机练习，按 `Enter` 开始；`QWER` 控制 P1，`UIOP` 控制 P2，`1/2` 模拟近/远距离，按咒语键后跟随大屏动作提示。两人 100ms 内出手会对波 3 秒，陀螺仪稳度较高一方的咒语继续结算。`Space` 暂停，`F2` 重开。规则说明在 `/rules.html`，独立演出预览在 `/showcase.html`。完整验证命令和硬件模式说明见 [`game/README.md`](game/README.md)。

## 现场联机试玩

**大屏看自己这一侧。** 浏览器 F11 全屏，开局后默认展示手柄大字提示，按 H 可切回原界面。P1 看左侧方向键，P2 看右侧字母键。绿色表示当前距离、冷却和魔力允许，黄框标记刚按的键，大字显示实际施法或最近结果。排队期间看「下一招」，等引擎确认后再判断是否放出。「靠近 / 拉远」指两人之间的距离。窗口小于 901×520 CSS 像素时保留原布局。

1. 关闭旧感知面板。双击 `duel.cmd`，等松果画面和两只手柄上线。浏览器已预选「真实感知」。如果网页没打开，点面板「打开游戏大屏」。
2. 想留一段走位供调试时，先征得入镜者同意，在**感知面板**按 **F8**，看到红色录像标记后切回浏览器。再按一次 F8 可提前停止，最多 60 秒。默认关闭，只存松果原始画面、同帧姿态、时间和四角标定，不录音、不录屏。
3. 在**游戏网页**按 **Enter**。两人按画面左 P1、右 P2 站定，双脚入镜，间隔约 1.8 米。确认显示近距或远距后先试左柄 ↑ 和右柄 X，再试靠近、拉远、离场和返回。短暂遮挡时停止送新距离，持续丢失发空距离，引擎暂停，双人恢复后继续。网页 F2 重开。每次新开大屏连接都会开始新局，只保留一个游戏页。
4. 结束后关闭感知面板和旧网页。双击 `replay.cmd` 循环播放最近一次走位，网页按 Enter 开局，手柄继续实时施法。指定片段可用 `.\replay.cmd .local\recordings\时间目录`。每轮重新绑定，场地与姿态取自录像，滑块可重调。回放用于复查站位与距离，不重跑板端模型、不重放按键或战果。素材位于 `.local/recordings/`，调试完可删除对应目录，已排除在 Git 外。

联调固定使用队友 `dev/game@82e8d59`。首次启动需 Git 私库权限、Node.js 和 npm，以及下文的 Python 环境。脚本在 `.local/teammate` 建立独立工作树、安装锁定依赖并构建，后续可离线启动。网页由本机 5173–5189 中的空闲端口提供，WS 使用 8765。每局由 `perception/game_bridge.mjs` 调用队友的 `PerceptionBridge`，只在运行中推进时间。无需另开 `npm run bridge` 或 `pinea.cmd`。仅服务本机，不传视频到游戏。实际日志见 `.local/lab.log`。

**本版限制**　网页仍显示队友的语音教学，现场以四键为准。游戏固定 P1、P2 阵营，当前队列只追加，L/R 清队列请求不生效。网页暂停按钮未接入硬件模式，失去追踪时由引擎自动暂停。共享协议仍为草案，联调只在本地使用游戏端候选事件。

## 现场四键施法

| 位置 | P1 左柄 · 哈利派 | P2 右柄 · 伏地魔派 |
| --- | --- | --- |
| 上 | ↑ 昏昏倒地 | X 火焰熊熊 |
| 右 | → 铁甲护身 | A 黑雾笼罩 |
| 下 | ↓ 除你武器 | B 钻心剜骨 |
| 左 | ← 愈合如初 | Y 阿瓦达索命 |
| 肩键 | L 请求清队列（引擎暂不支持） | R 请求清队列（引擎暂不支持） |

按下一次请求一次，长按不连发。独立实验面板允许切换阵营。面板 F11 同时显示两套按键，✓ 表示距离可用。手柄 B 是施法键，面板键盘 B 用于视觉重绑。`.\pinea.cmd --experimental` 仅供检查原始感知事件，游戏大屏还需引擎输出的战况快照，请使用 `duel.cmd`。默认协议 0.1 只能在开放窗口内发 cast，清队列仅本地记录。

## 松果 CAM 双人视觉

画面中的橙点是脚踝，青色短线是估计落脚点。松果双人模式及其回放根据可见小腿长度补偿脚踝与地面的高度差，越靠近画面下方的场地前沿，补偿越小。仍需两人双踝可见。换机位后请重新点瓶底四角。

Windows 上首次成功登录后，面板按板子 IP 将密码存入当前账户的 Windows 凭据管理器。之后双击 `pinea.cmd` 自动连接，默认通过 USB 虚拟网卡连接板端 10.121.193.1（电脑端示例为 10.121.193.100）。密码变更时点“更新凭据”重连。要取消保存，在 Windows 凭据管理器的普通凭据中删除对应的 `MagicDuel/PineaCam/root@板子IP` 条目。

本机双击 `pinea.cmd`。换电脑时先按下文安装 Python 3.12 和依赖，并在终端用 `ssh root@10.121.193.1` 核对主机指纹、登录后退出。换 IP 时用 `.\lab.cmd --pinea 新IP --dual`。本机摄像头双人测试用 `.\lab.cmd --dual`。关闭板上其他占用摄像头的应用，保留桌面启动器。

1. 对准地面和全身。固定画面后轻转镜头，比较清晰度数值并观察远处轮廓。同一场景下越高通常越清晰。先对焦，再标定。
2. 输入矩形宽、深，按远左、远右、近右、近左点四个地面角。松果 CAM 的标定与电脑摄像头分开保存。
3. 画面左侧玩家拿左柄 P1，右侧拿右柄 P2，左右间隔至少 0.45 米。场内仅两人且双脚可见约 0.4 秒后绑定。俯视图显示两位真人。持续丢失超过 0.8 秒后，两人回到原先左右半场站定约 0.4 秒自动重绑，也可以按键盘 B 手动重绑。F11 进入大字模式，Esc 返回。

现场松果双人模式默认宽 3.2 米、深 0.8 米。距离按两人站位中心的地面直线距离计算，分界暂定 1.4 米和 2.2 米。双脚踝都要可见，允许单脚跨线，站位中心纵深容差 0.15 米。分档含 8 厘米滞后和约 200 毫秒确认。

身份依据标定区和位置连续性推断。快速换位、路人顶替或遮挡交叉可能误绑，现场请保持各自左右半场。摄像头断开时点击“打开 / 重试”。关闭面板释放设备。面板按需经 SSH 运行 `perception/pinea_board.py`，板载 YOLO11n Pose NPU 识别，视频与关键点走同一 SSH 连接。板端无需安装 PC 的依赖。共享 WebSocket 仍按原协议运行。

## P0.3 单人感知实验室

本机双击 `lab.cmd`。先关闭单独的手柄和语音面板，避免抢占设备。没有手柄或麦克风也可以练走位。左侧摄像头画面不镜像，右侧拖动橙点设置虚拟对手。面板只根据距离提示技能范围。

1. 固定摄像头，能看到头、双脚和四个地面参照物。用四个瓶底标出矩形。选择摄像头编号并点“打开 / 重试”。
2. 输入实测宽度和纵深（米）。按画面中的**远左、远右、近右、近左**点瓶底与地面的接触点。标定按来源及分辨率保存。机位、镜头、裁切或尺寸变化时点“重新标定”。
3. 站在矩形内，观察青色站位点、米数、分档和四个技能提示。双脚都要在画面和场地内。拖动两个阈值，默认 1.2 和 2.4 米。无效数据不参与判罚。
4. 按上表测试技能和清队列。旧语音实验仅在显式传入 `--mic 编号` 时启用，该模式恢复 ZL / ZR 按住说话、右方向键 / A 防御、下方向键 / B 清队列。

### 安装与联调

新电脑按下方“Joy-Con 和语音实验”配置 Python 3.12、依赖和语音模型。另下载 [MediaPipe Pose Landmarker Lite](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task)，在仓库根目录创建 `.local` 文件夹，保存为 `.local/pose.task`。SHA256 为 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`。

在仓库根目录运行。以下为不同的启动选项，同一时间运行一个面板。

```powershell
.\lab.cmd --camera 0
.\lab.cmd --video "D:\recordings\test.mp4"
.\.venv\Scripts\python.exe -X utf8 -c "from perception.audio.speech import microphones; print(microphones())"
.\lab.cmd --mic 13
.\lab.cmd --experimental
```

按 F11 或点“大字 F11”进入全屏，按 Esc 返回。全屏显示距离、手柄和麦克风状态、最近一次输入请求，以及当前距离可用的咒语。操作另一只手柄时自动切换显示玩家。请求是否生效由引擎决定。普通面板可分别点击 P1 左柄、P2 右柄试震；离线按钮变灰，唤醒对应手柄后自动恢复。

麦克风编号 13 仅为示例。默认设备不可用时用上面的命令查实际编号。程序优先请求 16 kHz，设备不支持时尝试设备原生采样率。若麦克风未就绪，先在 Windows 声音设置中确认输入音量条随说话变化，再重开面板。

面板在 `ws://127.0.0.1:8765` 等待一个本机客户端。另开 PowerShell 运行 `.\.venv\Scripts\python.exe -m perception.check_ws --pulse p1`，模拟引擎发送 P1 75 HP、P2 100 HP、一个 10 分钟窗口和 P1 短震请求。去掉 `--pulse p1` 可跳过震动。Ctrl+C 结束客户端。

默认执行 [协议 0.1](docs/PROTOCOL.md)，窗口外施法及协议未定义的输入仅在本地记录。单独启动 `--experimental` 可观察五类大写实验消息。详细口径、待确认事项、日志及真人验收步骤见 [P0.3 测试报告](docs/P03.md)。

## 无硬件启动

在仓库根目录使用 Python 3.9 或更新版本，无需安装第三方包。

```powershell
python -m perception.simulator cast --match-id demo-match --window-id demo-window --player p1 --spell demo_spell
python -m perception.simulator device-status --device-id demo-camera --state disconnected
python -m unittest discover -s tests -p test_simulator.py -v
```

每次模拟命令向标准输出写一行 JSON。游戏端可以逐行解析，或在 Python 中直接导入 `perception.simulator` 的事件构造函数。联调时传入游戏端当前的对局和施法窗口 ID，示例中的 ID 和咒语名只供模拟。包含视觉和通信的完整测试使用 `.\.venv\Scripts\python.exe -m unittest discover -s tests -v`。

## Joy-Con 和语音实验

在 Windows 项目根目录双击 `start.cmd` 打开手柄面板，双击 `voice.cmd` 打开语音面板。两者优先使用项目的 `.venv`。新电脑可用 64 位 Python 3.12 创建环境并安装依赖。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r perception/requirements.txt
```

语音还需要从原机复制 `perception/audio/sherpa-onnx-kws-zipformer-wenetspeech-3.3M-2024-01-01/`，包含 tokens.txt 和 encoder、decoder、joiner 三个非 int8 ONNX 文件。模型、原机二进制依赖、日志和真人试录保存在本地。

在激活环境后进入 `perception/audio/`，运行 `python -X utf8 speech_check.py` 可复测旧词表的八条合成咒语及一条对照。原报告中的语音脚本以此目录为工作目录，手柄脚本在 `perception/joycon/` 运行。历史验证见 [原始报告](perception/TEST.md)。

[玩法设计 v1.1](docs/玩法设计v1.1.md) 是早期八词与三档距离草案，V1.5 已改为两档距离并增加对波。统一事件协议仍是 0.1 草案，现场桥接使用游戏端候选事件，仍需双方联调。

## 双人协作

仓库所有者在 GitHub 的 Settings → Collaborators 中邀请队友。队友接受邀请后，在自己的电脑上执行以下命令。已有工作副本的电脑直接进入项目目录。

```powershell
git clone https://github.com/GIRUMON/MagicDuel.git
cd MagicDuel
```

每次开工先用 `git status` 确认上次的工作已保存。A 使用 `git switch dev/perception`，B 使用 `git switch dev/game`。然后在自己的开发分支同步最新代码。

```powershell
git pull --ff-only
git fetch origin
git merge origin/main
```

完成一个小任务后，在 docs/PROGRESS.md 追加一条进度，写明负责人、变更、测试和遗留问题。以下以 B 为例，A 将 `game assets` 换成 `perception`。只暂存本次相关文件，根据实际改动填写提交说明。

```powershell
python -m unittest discover -s tests -v
git status
git add -- game assets docs/PROGRESS.md
git diff --cached
git commit -m "接入模拟施法事件"
git push
```

在 GitHub 的 Pull requests → New pull request 中，选择 base 为 `main`，compare 为自己的开发分支，写明改动和验证方法。队友检查后用 Create a merge commit 合并，保留两条长期开发分支。双方下次开工时按上面步骤同步。

如果合并出现冲突，用 `git status` 查看冲突文件。进度文档要保留双方记录，协议冲突先共同确认。解决后用 `git add` 暂存已处理的文件，执行 `git merge --continue` 完成合并，再运行测试。

## 开发文档

- [协作规范](AGENTS.md)
- [游戏与模块设计](docs/DESIGN.md)
- [统一事件协议](docs/PROTOCOL.md)
- [72 小时路线图](docs/ROADMAP.md)
- [当前进度和验收记录](docs/PROGRESS.md)

## V1.4 integrated game screen

The current integration branch includes teammate `dev/game@c31e7b7`, with the V1.4 full-screen arena and motion rewards merged into the existing onsite perception bridge. Use the independent game commands above for a hardware-free playtest. Hardware mode remains available through the existing local bridge.
