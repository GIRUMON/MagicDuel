# MagicDuel 项目进度

## 2026-12-20 · 最终版发布验收

- 完成即时施法与冲突提示、真人手柄键位大字显示、TokenDance 余额计费复盘流程及介绍材料归档。新增六页现场上手页和项目介绍 PPTX/PDF 与逐页源文件。
- 验证：TypeScript 类型检查通过，自动化测试 76/76 通过，Vite 生产构建通过，`git diff --check` 通过。
- 本轮验收为本地自动化和构建结果。未重新验证摄像头真机画面、投影效果或 TokenDance 真实扣费。

## 2026-12-20 · 取消施法序列

- 咒语冷却就绪后，按键立即提交。玩家仍在施法时再次按咒语，引擎返回 `CAST_CONFLICT`，不扣 MP、不启动新冷却；该咒语自身仍在冷却时返回 `COOLDOWN_ACTIVE`。键盘和真人模式共用此引擎入口，真人界面显示中文冲突提示。
- 移除大屏 HUD 的排队与“下一招”显示，并将开始页、根 README 和游戏 README 改为即时施法说明。内部施法记录仍保留引擎现有条目结构，用于完成施法及回放事件。
- 真人模式使用左手柄方向键和右手柄 ABXY 标注，投影大字卡片布局保留。键位依据游戏端映射静态核对，未在本轮连接真机验收。
- 验证：`npm.cmd run build` 和 `npm.cmd run typecheck` 通过，`npm.cmd test` 76/76 通过，覆盖无队列快速连点、冲突无 MP/CD 消耗、施法完成后再次提交及对波。`git diff --check` 通过。`npm.cmd run test:arena` 完成构建后因本机缺少 `C:\Program Files\Google\Chrome\Application\chrome.exe` 未能启动浏览器。真机按键识别延迟与现场提示可读性仍需实机确认。

## 2026-12-20 · 六页现场上手与双人新手练习

- 按用户反馈将 `游玩介绍/tutorial.html` 扩展为六页：第 1 页大字 Joy-Con 键位总览，第 2 页对局循环，第 3/4 页分别解释 P1/P2 四招战术，第 5 页大屏提示和距离选择，第 6 页双人新手练习。
- 第 6 页要求 P1 左柄四个方向键与 P2 右柄 X/A/B/Y 各自完成一次；支持点击模拟和教程页键盘模拟，每次按键显示对应技能用法、近远距离和进度，两边八键全部完成后显示可开始决斗。
- `游玩介绍/README.md` 同步为六页介绍说明。静态检查确认六页、六个页码点、八个练习键和内嵌脚本语法正确；本次仅改教学介绍，练习页不会发送真实对局施法，尚未做投影/显示器现场可读性验收。


## 2026-12-20 · 重做现场一分钟游玩介绍

- 重写 `游玩介绍/tutorial.html` 的现场导览文案，按胜利目标、Joy-Con 实体键位、两边魔法用途、近远距离与出手流程讲解。P1 左柄映射 ↑昏昏倒地、→铁甲护身、↓除你武器、←愈合如初；P2 右柄映射 X火焰熊熊、A黑雾笼罩、B钻心剜骨、Y阿瓦达索命。明确按下提交一次、长按不连发，并提醒大屏结果与引擎裁定。
- 清理旧版键盘键位、按数字切近中远、PTT 念咒及未启用对波等误导内容；修正五段时间轴与跳转圆点一致。同步更新 `游玩介绍/README.md` 现场键位表。
- 校验：五个场景对应五个圆点，八个键位标签齐全，旧说法扫描无命中，内嵌 JavaScript `node --check` 通过。未做浏览器真机视觉验收。


## 2026-12-19 · A · 松果落脚点与手柄大字提示

- 两段现场录像复盘发现，脚踝在鞋底上方，窄场地远线附近容易误判出界。仅在松果双人及其回放中，根据可见膝踝高度的 20% 估算偏移，限制在图高的 4% 以内，向近边线递减。保持双踝可见、出界和身份检查，青色短线标记补偿位置。未改录像及标定。
- 真实素材离线逐帧比较，按原始时间、标定和姿态重新计算双人绑定。第一段全片 1332 帧中有效帧 29 → 430，40.1 秒至结束的 338 帧中 29 → 337。第二段全片 1074 帧中 401 → 402，24.16–35.78 秒交战片段 232 → 233，该片段均为中距离。第一段 20–37 秒、第二段 37–45 秒共 721 帧均未输出有效双人距离。以上是绑定帧数，未标注真实距离，不能作为定位精度或新真机对战结果。
- 感知侧本机网页按原引擎快照、游戏页面技能状态和只读回执显示双柄按键、当前施法、下一招、伤害和失败原因。H 切换原布局。队友工作树与共享协议无改动。Python 17 项通过。Edge 1280×720 模拟交战验证中距离回血失败、靠近与拉远提示、排队、扣血、H 切换及 F2 重开。
- 现场重新启动，松果 CAM 与两柄均已连接，页面已加载新版提示。接下来验证真人靠后站位、跨档及远处读字。现有录像无法覆盖所有身高与机位，手柄长时间稳定性、清队列支持仍待确认。

## 2026-12-19 · A · 现场第一版游戏联调与走位回放

- `duel.cmd` 联接松果 CAM、四键 Joy-Con、队友原版 `dev/game@82e8d59` 引擎和网页。游戏保存在独立工作树，无改动。通过本地适配器按浏览器连接建立对局，转发距离和施法，接收快照、施法回执、震动及生命灯指示。短暂缺帧不补旧值，持续丢失交由引擎暂停。未修改共享协议。
- 感知面板 F8 主动录制，最多 60 秒，无音频。原始 JPEG、姿态时间序列、场地标定只写入 Git 忽略的 `.local/recordings/`。`replay.cmd` 循环最近一段走位，手柄实时操作。重复使用板端识别结果，可复查绑定、距离及丢失，不能评估更换模型后的识别率。
- 自动及模拟测试通过。Python 15 项，队友游戏 55 项，构建及 33 个资源检查通过。模拟摄像头经面板录制 14 帧并读回。Edge 无头浏览器用 160 帧合成双人片段进入真实感知页，1.80 米显示 MID，模拟左柄 ↑ 触发游戏结算，P2 从 100 HP 降至 82，F2 重开恢复 100。另测无效距离暂停与恢复、模拟手柄反馈路由。均不算真人对战验收。
- 现场真机启动观察见本机 `.local/lab.log`，17:01 起。松果 CAM 登录及收帧成功，左右 Joy-Con 均曾上线。左柄多次输入超时并尝试自动重连，已有恢复记录，稳定性待查。尚未验证真人双人对战、实际游戏震感、真机录像回放与长测。
- 下一步两人同框录一段远中近、短暂遮挡、出画返回，检查左柄掉线和施法回执。队友此版队列只追加，尚未支持 CLEAR_QUEUE，网页仍显示语音教学，硬件模式暂停按钮无远程控制。请双方确认清队列规则及距离 ratio 口径后再调整协议。现场沿用地面距离除以场地对角线。

## 2026-12-19 · 现场窄场地适配

用户确认按键正常。保留原四角并备份本地标定，将 4×3 米修正为实测 3.2×0.8 米。松果双人分界暂设 1.4 / 2.2 米。双人模式按双踝中心判定入场，纵深留 15 厘米容差，分左右半场自动恢复，面板细化无效原因。13 项自动测试通过，模拟面板 1.1、1.8、2.5 米分别显示近中远。现场另取 240 帧，112 帧无人、127 帧单人、1 帧双人，未获得双人有效站位。下一步需两人全身同框复测。

## 2026-12-19 · 松果 CAM 自动登录

面板日志连续四次 SSH 密码认证失败。板子在线。加入 Windows 凭据管理器和更新凭据入口，独立进程读回凭据并从真机取得连续 90 帧 640×480 视频，约 27.1 FPS。11 项自动测试通过。设备更换 IP 或修改密码后需要重新验证登录。

## 2026-12-19 · A · 现场改用四键施法

用户确认手柄与视频识别可用，现场远距离拾音不足。单人和双人面板默认用四个面键施法，左 L、右 R 清队列，长按不连发。F11 显示双方键位。原语音实验可用 --mic 启动。11 项自动测试通过，模拟 HID 报文经原驱动解码和面板验证了八个施法键及两侧肩键。下一步用两只实物验证新映射和游戏端收包。联调用 --experimental 发送大写事件，AI 念咒配音留待后续。

## 2026-12-19 · A · 双柄试震与输入提示

现场日志显示右柄已连接，试震请求却指向离线的 P1 左柄。改为左右独立试震，离线按钮禁用，普通面板显示实时按键与最近请求。复查双柄均在线，左 977 帧、右 1138 帧，双短震指令分别进入运行再停止。监听期间未捕获实体按键，需现场确认按键及实际震感。10 项测试通过，另用后台面板模拟单右柄、双柄和 A 键，分侧路由及提示通过。

## 2026-12-19 · A · 松果 CAM 视频与双人位置绑定

MaixCAM2、MaixPy 4.12.6，板端 YOLO11n Pose 640×480，SSH 发送同帧 JPEG 与关键点。新增 pinea.cmd、独立标定、双人位置匹配、遮挡无效状态、B 重绑和清晰度提示。保留原单人模式。

真机采集解码 300 帧约 30.22 FPS，序号连续。接入面板采集线程后另取 600 帧约 30.12 FPS，板端检测及编码 P50 20.16 ms、P95 30.18 ms，598 帧无人、2 帧单人。加入预热后后台面板抽查 28.3 FPS。初始化有 AX_POOL 告警，采集成功，退出后 busy 标记已清除。现场预览失焦，地面未完整入镜。

板端双人拼接图测试返回两套 17 点，四个踝点有效。10 项自动测试通过，覆盖检测顺序变化、短时丢失、候选歧义、超时及脚踝无效。待现场手动对焦、四点标定、双人走位、遮挡恢复与手柄归属验收。未验证快速穿行时的身份连续性。

## 2026-12-18 · A · 单人实测反馈

用户反馈面板已可用。现场日志记录到 P1 扳机按下、松开及松键处理，P1 和 P2 均有防御施法和清队列请求。日志未见语音命中记录，震动体感也待单独确认。下一步用非防御咒语验证从喊咒到松键提交的完整链路。

## 2026-12-17 · A · 远距离查看与手柄复核

用户反馈单人标定、跟踪可用，远处难以阅读小屏。新增 F11 大字模式、按手柄切换显示玩家、麦克风输入数据检查与原生采样率回退。实机通过原驱动读到左柄 327 帧、右柄 328 帧。当前会话无默认输入，试开 13 号麦克风无音频回调。模拟站位和施法请求在后台 Tk 界面显示正确，48 kHz 合成“除你武器”回放命中，8 项自动测试通过。下一步在实际站位检查可读性，测试两柄按钮、短震和真人 PTT。

## 2026-12-17 · A · P0.3 单人感知实验室

新增 lab.cmd、四点标定、双踝定位、虚拟对手和分档面板，复用手柄和语音驱动接入 PTT、两套词表、快捷键及反馈。0.1 与 V1.1 本地实验输出分开。详见 [测试记录和协议提案](P03.md)。

HD Webcam 运行 600.016 秒，18,283 帧，约 30.47 FPS。另测本机面板约 9.97 Hz，未标定，均为无效距离。自动测试 8 项通过，合成语音复测 8/8。当前无默认麦克风，未检测到两只手柄。下一步完成真人标定与走位、挥剑、手柄语音闭环和全设备长测，并与 B 对齐协议。

## 2026-12-17 · A · 迁入手柄与语音实验

- 手柄代码在 `perception/joycon/`，语音在 `perception/audio/`。根目录保留两个 CMD 入口，优先使用项目 Python 3.12 环境。跨目录导入和旧电脑的录音、回放路径已适配。原始 [TEST.md](../perception/TEST.md) 保留两阶段实测记录，未找到单独的旧 README。
- 本机 Python 3.12.13 离线验证通过。两项模拟器测试通过，五条历史记录均能定位音频。旧词表在默认参数下八条合成样本各正确命中一次，对照零命中。手柄模块可导入。未复测蓝牙、马达体感、真人语音、摄像头及面板交互。
- [玩法 v1.1](玩法设计v1.1.md) 与旧实验仅共用“除你武器”一词。新词表、PTT、快捷防御和清队列待接入。v1.1 的 WebSocket 例子与 0.1 的事件名、玩家 ID、时间戳和施法窗口语义有差异，需双方确认。主分支审阅保护受当前套餐限制，按协作规范人工审阅。
- 下一步先用电脑摄像头验证两人躯干中心横向距离占画宽的比例，现场标定三档，测静止抖动、跨档延迟、遮挡恢复及 1.5 秒后退判定。杖尖追踪单独验证。感知只提供观测，由引擎判罚。

## 2026-12-15 · 初始化

建立项目目录、协作规范、设计草案、事件协议、72 小时路线图和 Git 忽略规则。模拟器可输出候选施法和设备状态。协议草案版本为 `0.1`，由双方确认后用于联调。

| 类别 | 项目 | 结果 |
| --- | --- | --- |
| 历史真机测试 | Python + HIDAPI 双 Joy-Con 通信、LED 控制、运动数据读取 | 原项目已验证，依据项目交接说明，本次未复测 |
| 本次模拟测试 | 候选施法的事件封装、UUID、UTC 时间；设备掉线状态的 CLI JSON 输出 | Python 3.9.7 下运行 `python -m unittest discover -s tests -v`，2 项通过；另实跑了 README 中的模拟施法命令 |
| 未验收 | Joy-Con 震动体感、蓝牙真实断线重连 | 待原件迁入并使用两只 Joy-Con 进行实机验收 |
| 未接入 | 电脑摄像头和麦克风、松果 CAM、正式游戏和大屏 | 当前阶段预留模块边界，松果 CAM 尚未到手 |

已创建并绑定 GitHub 私有仓库 `GIRUMON/MagicDuel`，在 README 中加入双人协作步骤。首次发布以同一提交建立 `main`、`dev/perception` 和 `dev/game`。发布前重新运行两项模拟测试，均通过。队友访问权限和主分支保护待核对。

Joy-Con 原项目仅在家用电脑，待取得原件后完整迁入 `perception/joycon/`。迁入时保留目录布局、源代码、原 README、TEST 和启动所需文件，确认无凭证及私人采集数据后核对清单，并从迁入路径复核原启动方式。取得历史报告后可补充测试环境和结果。

下一步由 A 取回原 Joy-Con 项目，B 接入模拟事件搭建最小状态机，双方确认玩法和协议。

## 2026-12-17 · 游戏端独立闭环（dev/game，未合并 main）

本轮以 `GAME_DESIGN.md` V1.0 为权威基线，在 `game/` 内新增 TypeScript + Vite 工程；保留工作区原有未提交改动，未修改 `perception/`、`shared/` 或既有协议文件，未推送、未合并 `main`。

### 变更

- 纯引擎：20ms 固定逻辑刻度、双人连续实时、无限 FIFO/仅追加、同时吟唱、完整冷却、战前 SKIP/WAIT、2/5/8 MP/s 差异恢复、被动限定透支、伤害链、持久盾、减伤、反射、普通/特殊干扰、持续状态、驱散、破盾、同刻分阶段结算、双杀平局与魔力风暴。
- 内容：13 主动 / 4 被动测试咒语，全部数值外置；开发预设直接可用，正式规则仍限制 20 主动 / 3 被动。
- 输入与 Bot：键盘双人和规则型 Bot 共用 `MatchEngine.submit`；候选 `cast_detected` adapter 实现严格词表、局号、置信度、序列与幂等校验，未改共享协议。
- 浏览器：配置/教学、双人与 Bot、公共 HUD、完整队列/冷却/状态、暂停/重开、Canvas 事件演出、Web Audio 合成音效与采集闪避、可选摄像头及无视频降级、JSON 记录导出。
- Beta：独立 registry + practice 对局，确定性长短音规则；实验魔咒无法进入正式决斗。
- 成长：版本化本地档案与按 matchId/profileId 幂等奖励模块；开发预设 UI 明确不计正式奖励。商城、抽奖未实现。

### 实际验证

| 类别 | 命令 / 环境 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm --prefix game run typecheck`；Node 26.8.1 / TypeScript 5.9 / Vite 6.4.6 | 通过 |
| 引擎与模块自动测试 | `npm --prefix game test` | 30 项通过，0 失败；覆盖 T01–T18、T20、T22–T24、同刻红蓝对称、Beta 隔离、档案幂等、固定刻度帧率无关与 100 场 Bot 对战 |
| 生产构建 | `npm --prefix game run build` | 通过，13 modules transformed |
| 浏览器模拟冒烟 | `npm --prefix game run test:browser`；Windows Chrome 158 无头、1366×768 | 通过：配置渲染、双人键盘入队、HUD、暂停冻结、F2 重开、Bot 活动、Beta 隔离 UI、无浏览器错误 |
| seeded Bot 模拟 | `npm --prefix game run simulate -- --matches 100 --seed 20261217 --max-seconds 300` | 100/100 正常结束，0 中止；红胜 14、蓝胜 18、平局 68；最长 163.02s，平均队列 2.67 |
| 既有 Python 模拟测试 | `python3 -m unittest discover -s tests -v` | 2 项通过 |

浏览器截图位于被忽略的 `game/test-output/`。以上均为自动测试、无头浏览器模拟或 Bot 模拟，不是真实硬件验收。

### 已知问题 / 待办

- 数值未平衡；68% 对局进入风暴平局，说明恢复/治疗/环境伤害需要试玩校准。
- 未进行真实双人语音、说话人分离、Joy-Con 灯/震动、摄像头坐标、松果 CAM、WebSocket 或现场麦克风音效污染测试。
- 待双方确认：实际 transport、协议字段最终版、词表与别名、延迟/重复/乱序处理、视频镜像映射、反馈优先级与设备能力。
- 现场流程已具备配置→教学→决斗→结算→重开，但尚需真实大屏与连续 10 场人工彩排；商城、抽奖、正式奖励 UI 未实现。

下一步：与 A 确认接口后接入真实感知 adapter；基于试玩调整风暴与治疗数值；补现场连续对局、断连/噪声和真实设备验收。

## 2026-12-18 · V1.1 黑客松 MVP 游戏闭环（dev/game，未合并 main）

本轮完整阅读 V1.1 七份指定文档，以 V1.1 为权威基线。审计后**复用并增量扩展 V1.0 引擎**，没有重写 FIFO/冷却/打断/防御链/同刻结算。保留工作区已有未提交内容，未修改 `perception/`、`shared/`、协议或队友模块，未提交、未推送、未合并 `main`。

### 实际完成

- 引擎增量：全局 CLOSE/MID/FAR 与 ratio 输入；队首起手前距离校验，失败 `INVALID_DIST` 跳过且不扣 MP/不进 CD；起手后距离变化不撤销；真实距离 500ms 过期故障暂停，模拟距离不过期；阵营二次鉴权。
- V1.1 内容：固定双阵营 8 主动 + 2 被动，P1 稳定性 +20、指定两招 CD ×0.85；P2 血契 1MP=1.5HP、最低留 1HP。短反射、双倍盾耐久消耗、avada 绕盾不绕反射/减伤、crucio 四跳与净化、dark_mist 稳定性乘数、除你武器 1.5s ratio 挑战、90/120s 风暴均接入通用效果/状态调度。
- 输入：键盘 QWER/UIOP、1/2/3 距离、规则 Bot 共用 `MatchEngine.submit`；Bot 新增显式 `simple` 演示 profile，仍只走同一规则入口。
- WebSocket：`game/src/input/bridge.ts` 实现队友原始四种大写报文和候选出站 ACK/FEEDBACK/PLAYER_STATE/SNAPSHOT/MATCH_*；真实模式无有效距离保持暂停，PTT 用双人 Set，断连/重开清理。出站仍是待双方确认提案，未假称已对齐。
- 大屏与声音：替换默认 UI 为 V1.1 阵营/四招/教学/决斗/结算；HP/MP、距离置灰、CD/MP 分提示、真实读条、完整队列、状态、HP 四灯、后退预警、阿瓦达绿光、风暴；Canvas 杖尖坐标单次镜像与 500ms 固定点回退；原创合成音效与 BGM，任一 PTT active 时总 gain ×0.3。
- 旧 13+4、Beta、成长模块保留为隔离资源，默认 UI 不展示；未新增 P2 经济/构筑/抽奖/Beta 业务或 RGB/光剑控制。

### 实际验证（2026-12-18，本机）

| 类别 | 命令 / 环境 | 结果 |
| --- | --- | --- |
| 类型检查 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit`；Node 20.20.2 / TS 5.9 / Vite 6.4.6 | 通过 |
| 自动测试 | 编译后 `node --test dist/tests/v11.test.js dist/tests/engine.test.js dist/tests/beta-profile.test.js` | **47/47 通过，0 失败**；含 V1.0 回归、V1.1 规则、fake WS、PTT、10 局 V1.1 Bot |
| 生产构建 | `node node_modules/vite/bin/vite.js build` | 通过，12 modules transformed |
| 浏览器模拟 | `node tests/browser-smoke.mjs`；Windows Chrome 无头 1366×768 | 通过：setup、双键盘、距离置灰、HUD、暂停冻结、重开、Bot、真实 WS 服务 + fake perception peer、击退反馈、无浏览器错误 |
| V1.1 多局模拟 | `node dist/src/cli/simulate-v11.js --matches 100` | 100/100 结束，0 中止；红 50 / 蓝 50 / 平 0；最长 12.22s，平均 11.02s |
| V1.0 多局回归 | 原 `engine.test.js` 内 100 seeded Bot matches | 通过 |

说明：V1.1 的 50/50 是**偶数局红方 simple Bot、奇数局完整 Bot** 的混合结果，不能作为人类阵营平衡结论；完整 Bot 对固定距离脚本仍偏 P1。数值与 Bot 平衡明显未完成试玩。

浏览器测试期间 C: 系统 TEMP 卷报 `ENOSPC`（201GB 已满，D: 有 277GB 空闲）。未删除用户文件；冒烟脚本改为将 Chrome profile/cache 放到被忽略的 `game/test-output/browser-tmp/`，随后不依赖 C: TEMP 复跑通过。截图仍在 `game/test-output/`。

### 已知问题 / 未完成 P0

- **真机全部未测**：ASR 延迟/误识别/单麦重叠、双 PTT、Joy-Con HP LED/震动、摄像头镜像/距离阈值/杖尖、松果 CAM、现场音量回授。本轮只有模拟与 fake WS 验证。
- 视频层具备镜像槽和坐标适配，但未接入真实媒体流；需要与队友确认独立视频通道和 object-fit 裁切。
- 硬件模式 F2 当前只重建页面连接，服务器新局/管理员重开协议尚未对齐；不宣称已完成硬件重开。
- 真实距离自动暂停后的管理员确认恢复、WS 重连补发最新状态、协议版本/事件 ID 最终字段仍需双方确认。
- 完整 Bot 偏 P1；简单 Bot 与完整 Bot 的混合胜率不可用于平衡验收。除你武器 +0.05 阈值、90/120s 风暴曲线、音量与 LED 滞回需现场试玩。
- 尚未进行真实大屏投影、连续 10 局人工彩排和 3 分钟路演计时。

启动、快捷键、WS 拓扑、测试命令和现场应急见 `game/README.md`。下一步优先与 A 对齐候选协议并做真机联调，再根据试玩调整 Bot/未确认数值；不得把 mock 结果写成硬件验收。

### 同日追加：规则说明书

新增 `game/rules.html` 桌游说明书式单页：圆润中文字体栈、胜利条件、双方距离差语义、起手距离校验、8 招 + 2 被动图鉴、资源恢复、7 个规则例子、完整流程与键盘操作。开始页底部增加入口，Vite 配置改为 index/rules 双页构建。实际用 Chrome 验证 1366px 桌面与 390px 移动端：均无横向溢出、无浏览器错误；截图保存在被忽略的 `game/test-output/rules*.png`。规则页不依赖外部字体或网络资源。


## 2026-12-18 · V1.2 视听演出升级（dev/game，未合并 main）

完整阅读 V1.2 交接包全部 Markdown 后实施。保留工作区原有未提交内容；未修改 `perception/`、`shared/`、外部协议、引擎或玩法数值，未提交、推送或合并 `main`。

### 实际完成

- 素材：实际下载并筛选 Kenney Particle Pack / Impact Sounds / Digital Audio 的 CC0 文件，12 张 PNG + 12 个 OGG，保存包内许可文本；新增项目原创 16 秒程序化暗黑奇幻 BGM。`game/assets/manifest.json` 记录来源、作者、许可、路径、SHA-256；共 25 个资产、1,650,184 bytes。Effekseer 因无可用 GUI/离线导出流程未引入 WASM；授权/Content ID 不确定的候选音乐未下载、未冒充已获取。
- 演出：新增 `recipes.ts` 数据驱动八招配方、`scene.ts` 共享单向演出状态、`effects.ts` Canvas 生产后端、`pixi-effects.ts` PixiJS v8 + pixi-filters v6 隔离实验后端。仅一个 renderer 运行，HUD/视频仍为 HTML。覆盖蓄力、释放、真实命中/吸盾/反射、破盾、治疗、净化、持续状态、哑火、打断、后退、风暴和终局。
- 音频：保留原生 Web Audio，新增本地解码缓存、BGM/SFX/关键警报三 bus、compressor、双人 PTT 集合 ducking（前两 bus ×0.3）、阶段滤波、阿瓦达循环蓄力音与中断清理；缺文件时合成 SFX 备用，WebGL 不可用自动回退 Canvas。
- 开发验收：`?demo=1` 才显示真实引擎轨迹回放；支持 Canvas/Pixi、低特效、风暴加速（仅回放）。新增 `presentation.test.ts`、`check-assets.mjs`、`av-browser.mjs` 与 `game/V12_VALIDATION.md`。

### 实际验证（本机，2026-12-18）

| 类别 | 命令/环境 | 结果 |
|---|---|---|
| 规则与演出单测 | `npm --prefix game test`；Node 26.8.1 | **53/53 通过，0 失败**（原 47 + 新 6） |
| 类型检查/构建 | `npm --prefix game run typecheck`、`build` | 通过；Pixi 懒加载实验 chunk |
| 原浏览器回归 | `npm --prefix game run test:browser`；Chrome 158 无头 1366×768 | 通过：键盘、HUD、距离、暂停、F2、Bot、真实 WS 服务 + fake perception、击退、0 浏览器错误 |
| 视听浏览器验收 | `npm --prefix game run test:av`；1920×1080 DPR1 | 通过：Canvas/Pixi 各 6 状态截图 + 八招综合，13 音频解码、7 纹理加载、0 失败；PTT 交错、WebGL 回退、缺音频备用通过 |
| 资产校验 | `npm --prefix game run assets:check` | 25 文件存在、格式/SHA-256/许可齐全；1,650,184 bytes |
| 渲染 A/B | 同轨迹/分辨率/DPR/素材，预热 3s，30s×3 | Canvas 59.62–59.83 FPS、P95 16.8–16.9ms；Pixi 59.80–59.89 FPS、P95 16.9–17.0ms。**Canvas 保留默认**：无可复现性能优势、首包更小、样本中 Pixi JS heap 增长更多 |

证据：`game/test-output/v12/report.json` 与截图（目录被忽略，可用 `npm run test:av` 重建）。三招验证了真实 11 点反射/双倍耗盾/后续破盾、阿瓦达 55 穿盾与真实打断；演出回放不修改 authority snapshot/events。

### 已知问题 / 未验证

- **真机全部未测**：ASR、单麦重叠、双 PTT 现场避让、Joy-Con LED/震动、摄像头镜像/裁切/距离阈值、杖尖、投影、音响回授、连续 10 局彩排。
- 音频已实际解码但未人工试听/声压级测量；视觉为无头截图审阅，未真人试看评分。
- 性能仅本机 Intel Iris Xe + Chrome 无头 90 秒/后端；`performance.memory` 精度有限，不据此宣称长时间内存稳定。
- 真实视频媒体流仍由感知侧独立提供；本轮未修改队友模块，也未将模拟坐标冒充真机定位。
- 原 V1.1 已确认工程默认和待联调协议偏差保持不变，详见 `game/V12_VALIDATION.md` 的 AV01–AV20 覆盖表。

下一步：与 A 做真实感知/视频/音频联调；在比赛电脑和投影上复测 A/B、听感与连续 10 次重开；根据试玩反馈仅调整演出参数，不借 V1.2 修改规则。

## 2026-12-18 · V1.3 影视化试演（dev/game，未完成验收）

保留工作区原有未提交内容；未修改 `perception/`、`shared/`、引擎、规则数值或旧 WebSocket 契约，未提交、推送或合并 `main`。

### 实际完成

- 素材调查并下载 8 段 CGHEVEN CC0 本地 WebM：五种能量爆发、冲击波、护盾碰撞、传送门；逐页确认 Free CC0 Public Domain，实际查看预览。运行时黑边去底、调色、旋转/镜像/缩放与加色合成；旧粒子降至约 28% 辅助。资产清单共 33 文件、5,505,803 bytes，含来源/许可/用途/播放参数/SHA-256。
- 三招标杆与其余五招接入真实事件演出；阿瓦达蓄力影视层随打断/施法消失立即清理，支持双方同时蓄力。主体不再使用单发光线条或程序几何形状。
- 新增 `/showcase.html` 独立演出预览：八招生命周期、护盾格挡/反弹/破碎、阿瓦达打断、哑火、多重并存、双人人体与杖尖键盘模拟、坐标丢失/恢复、PTT 交错。与真实引擎隔离。
- 可选兼容坐标：`WAND_POS` 附 `body_x/body_y` 或 `BODY_POS {player,x,y}`；旧报文不变，人体平滑跟随，丢失时保持最后位置。未修改感知端。
- 音频补充痛苦/黑雾蓄力循环、护盾碰撞、破盾与反弹分层；保留 PTT ducking、总线、压缩限幅和本地缓存。

### 实际验证

| 类别 | 命令/环境 | 结果 |
|---|---|---|
| 类型检查 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` | 通过 |
| 规则与演出单测 | 编译后 engine/beta-profile/v11/presentation 四文件 | **55/55 通过，0 失败**（原 53 + 人体跟随/影视层清理 2） |
| 资产校验 | `node tests/check-assets.mjs` | 33 文件、5,505,803 bytes，路径/大小/SHA-256/许可/WebM 魔数通过 |
| 构建 | Vite 生产构建 | 通过；新增 showcase 多页入口，Canvas 默认路径保留 |
| 原浏览器回归 | `node tests/browser-smoke.mjs` | 键盘/HUD/距离/暂停/F2/Bot/fake WS 通过，0 页面错误 |
| V1.3 Showcase | `node tests/v13-browser.mjs`；1920×1080 DPR1 | 8/8 视频加载、13 音频解码、八招截图、事件/PTT 通过，0 页面错误 |
| 1080p 短样本 | Showcase 10 秒 RAF | 60.09 FPS，P95 16.8ms，最大 16.9ms；仅本机无头 Chrome，非目标设备或持续压力验收 |

证据：`game/test-output/v13/report.json` 与八招/事件截图；完整记录见 `game/V13_VALIDATION.md`。已实际查看素材和截图，确认黑边去除、护盾/火焰/冲击可见；没有真人试看、录像、人工听音或声压测量。

### 阻碍 / 未完成

- ActionVFX 免费包 HTTP 429；lentikula 20 个 CC0 录音冲击音页面许可明确，但 13MB 包多次 CDN 超时/续传失败，未取得可校验 ZIP；Unity Labs 请求超时。未下载付费/Pro 素材。
- 当前火焰是风格化 CG 火焰能量，不是写实翻卷火焰+烟雾；专业音效与史诗 BGM 未完成，仍有程序合成报警/备用音。
- 真机 ASR、摄像头镜像/裁切/杖尖、双 PTT 避让、Joy-Con、投影、音响回授、连续 10 局彩排均未验收。
- PixiJS 仍是旧粒子实验后端，不播放新增影视视频层；不得作为 V1.3 影视验收证据。

下一步：解决素材下载/许可与写实火焰来源，进行真人摄像头画面合成、观看试听和目标设备压力测试；未完成前不得宣称电影级通过或合并 main。

## 2026-12-19 · dev/game 上传检查

整理游戏端、测试和交接文档，保留 README 协作说明，放行 21 个被忽略的配乐、音效和特效文件。33 个媒体文件逐字节核对暂存区通过。未调整玩法数值、共享协议或感知端。

Python unittest 2/2、TypeScript 编译、Node 测试 55/55、素材检查 33/33、Vite 构建及 browser-smoke、v13-browser、av-browser 均通过。NVM 因 npm 脚本身份变化阻止执行，使用 Node 直接调用已安装的项目工具，本次未验证全新安装。

浏览器使用模拟输入。下一步在可信 Node 环境验证 npm ci，再进行真机 ASR、Joy-Con、摄像头和现场音响联调。未合并 main。

## 2026-12-19 · WB · 合入现场集成分支

- 将 `origin/dev/game` 的游戏引擎、大屏、规则页、演出预览、音频/视频素材、许可文件和测试脚本合入 `integration/onsite`，基线为 `82e8d59`。保留现场感知与 Joy-Con 改动；根目录 README 冲突合并为现场联调说明 + 无硬件试玩入口。
- 当前合并已完成本地提交，尚未推送远程；未修改 `perception/`、`shared/` 或协议字段。无硬件试玩入口为 `game/` 下的 Vite 应用，支持键盘双人、人机练习、规则页和独立演出预览。
- 验证结果：`npm --prefix game ci` 安装 32 个依赖且无漏洞；类型检查通过；游戏单元/集成测试 55/55 通过；素材检查 33/33、5,505,803 bytes 通过；生产构建通过。修复了自包含 `rules.html` 被 Vite 当多页入口处理导致构建失败的问题，改为构建后复制到 `dist-web/rules.html`。
- 浏览器验证：页面构建和预览服务可访问，Edge 无头手动检查了首页、`rules.html`、`showcase.html`，以及首页开局、键盘输入、F2 重开；页面功能检查通过。仓库自带 `test:browser` 仍受环境 `spawn ... node.exe ENOENT` 阻塞，原因是脚本通过 `process.execPath` 启动子进程时当前 WorkBuddy Node 路径不可被 Windows 子进程解析；不属于产品代码失败。未进行真机 ASR、Joy-Con、摄像头或投影验收。

## 2026-12-19 · WB · Windows 本地试玩恢复

- 用户在 PowerShell 执行 `npm ci` 时因 `game/node_modules/@esbuild/win32-x64/esbuild.exe` 被占用报 `EPERM unlink`。定位到残留的游戏预览 Node 进程 PID 312、21944 及 esbuild 服务 PID 24760；停止这三个游戏相关进程后重新执行 `npm --prefix game ci` 成功，安装 32 个依赖且无漏洞。
- 启动 `npm --prefix game run dev -- --host 127.0.0.1 --port 5173` 成功。Edge 无头实测首页进入决斗、P1/P2 键盘输入、F2 重开，`arena-page` 正常出现、时钟重置为 `00:00`、0 个页面错误。当前服务保持运行，地址为 `http://127.0.0.1:5173/`。
- 本次仍属于键盘模拟试玩；真机 ASR、Joy-Con、摄像头、松果 CAM、投影和现场音响尚未验收。

## 2026-12-19 · WB · 校正现场大屏启动入口

- 用户指出独立 `npm run dev` 页面不是队友分支的现场大屏。审计确认：独立入口服务当前工作树 `game/`；现场入口 `duel.cmd` 固定使用 `.local/teammate` 的 `dev/game@82e8d59` 工作树，并由 `perception/duel.py` 注入 `pads.css` / `pads.js` 现场手柄大字层，再通过 `game_bridge.mjs` 连接队友引擎。
- 停止独立 Vite 服务，改用 `duel.cmd` 启动。日志确认加载 `/pads.css`、`/pads.js`、队友 `dist-web` 的资源和音频；`http://127.0.0.1:5173/?mode=hardware&ws=ws://127.0.0.1:8765` 返回现场注入页面，当前进程保持运行。
- 当前未修改游戏规则、协议或感知代码；之后现场试玩应使用 `duel.cmd`，不要把根目录 `game/npm run dev` 当作硬件大屏入口。
## 2026-12-19 · 本机 Codex CLI 维护

Windows 终端切换到 Codex CLI 0.179.0，Orca 原先使用的可执行文件路径指向同一份新版安装。旧独立安装和重复 npm 包移出命令搜索入口，作为回滚副本保留。已备份 148 份会话、38 份归档会话和 Orca 会话数据，SQLite 备份通过完整性检查。终端和 Orca 原路径的版本检查均通过，新版成功列出已有会话和归档会话。

NVM 仍留有受文件权限保护的旧代理入口。Orca 更新界面的自动更新流程尚未复验。下次升级用 npm 更新同一安装目录，再核对 Orca 入口版本。本次仅验证开发环境工具。


## 2026-12-19 · V1.4 动作奖励与双阵营 PERFECT（dev/game，未合并 main）

完整阅读 V1.4 交接包指定文档，并在保留工作区未提交内容的前提下只修改游戏端。未修改 `perception/`、`shared/`、端口或既有媒体素材，未提交、推送或合并 `main`。

### 实际完成

- 新增 `game/src/engine/motion.ts`：动作输入校验、0.85 PERFECT 阈值、短动作覆盖判断、阿瓦达按 CAST_STARTED 到完成窗口的加权稳度与覆盖计算。无效、低覆盖、迟到或未来异常样本回退基础值；重复 seq 幂等丢弃。
- `MatchEngine` 将短动作绑定到唯一 FIFO 条目，并在起手时派生本次 SpellDef 副本；阿瓦达在完成点锁定动作分。八招奖励分别作用于对应效果参数，持续效果冻结快照，不修改全局 registry。
- 桥接继续使用原 `8765` WebSocket 和大写旧消息；`SPELL_CAST.motion` 为可选字段，新增 `MOTION_SAMPLE` 仅作为兼容消费。动作坏包不会丢弃合法施法。
- 新增 `PERFECT_RELEASE` 权威事件和出站反馈。前端增加两个独立 `md-perfect` 叠层与阵营名牌标记：P1 冰蓝银白、P2 绯红暖白、双方同时保留各自边缘光；中央透明，低闪/减少动画遵循系统设置。没有重绘或生成魔法素材。

### 实际验证（本机模拟/浏览器）

| 类别 | 命令 / 环境 | 结果 |
|---|---|---|
| V1.4 纯引擎 | `node game/node_modules/typescript/bin/tsc -p game/tsconfig.json`；`node --test dist/tests/v14.test.js` | 4/4 通过：0.8499、0.85、短动作绑定、阿瓦达 70 段与缺尾回退 |
| 完整自动回归 | `node --test dist/tests/engine.test.js dist/tests/beta-profile.test.js dist/tests/v11.test.js dist/tests/v14.test.js dist/tests/presentation.test.js` | 59/59 通过 |
| 生产构建 | `cd game && node node_modules/vite/bin/vite.js build` | 通过，22 modules transformed |
| 浏览器冒烟 | `node game/tests/browser-smoke.mjs`；无头 Chrome | 通过：键盘双人、HUD、暂停、F2、Bot、fake perception WS、后退反馈、0 浏览器错误 |
| 影视浏览器回归 | `node game/tests/v13-browser.mjs`；无头 Chrome 1920×1080 | 通过：八招 9 个场景、27 个视频、13 个音频，60.09 FPS，P95 17ms |
| Orca 内置浏览器 | `http://127.0.0.1:5173/?demo=1` | 页面加载；实查 2 个 `.md-perfect` 和 2 个名牌节点，叠层 z-index=4 |

以上均为模拟、自动化或无头浏览器结果，不是真实动作识别、Joy-Con、摄像头、投影或现场音频验收。真实感知端尚未提供 V1.4 motion-v1 实测样本；动作阈值和覆盖首测值仍需双方联调校准。

### 2026-12-19 追加：删除粒子/光波，改用透明影视图集

- 按用户要求彻底删除旧粒子、程序化光波、冲击环、Canvas 绘制光束及 PixiJS 实验路径；移除 PixiJS 依赖和旧粒子 PNG。魔法视觉只保留 CC0 影视素材与 HUD 文字。
- 新下载并实际预览 21 段 CGHEVEN CC0 素材（魔法束、循环光环、火焰、地面火焰、护盾、漩涡），逐页核验 CC0；连同已有素材，运行时注册 27 段。
- 发现 Chrome 对预览 VP9 Alpha 解码不稳定，运行时去底使主游戏降至 34–49 FPS。改用 FFmpeg 离线去底为 256px/12fps/8 列透明 PNG 图集后，主游戏 1080p 两轮 30 秒为 **59.98/60.02 FPS，P95 16.8/16.9ms**；Showcase 60.03 FPS。图集动画本身为 12fps，不冒充 60fps 法术采样。
- 阿瓦达改为绿色漩涡蓄力+影视爆发；铁甲护身使用银蓝正面护盾；火焰使用 CC0 火焰图集。素材缺失时只保留透明层与 HUD/规则，不再用程序化特效冒充。
- 资产清单更新为 41 文件、31,161,298 bytes；类型检查、55/55 单测、资产校验、原浏览器回归、Showcase、主游戏视听回归均通过，0 页面错误。证据在 `game/test-output/v13/` 与 `game/test-output/v12/`。
- 仍未完成：专业音效/BGM、写实电影级火焰、真实摄像头合成、真人观看试听、投影及目标设备长时压测。未提交、未推送、未合并 main。

## 2026-12-19 · V1.5 全屏魔法场地大屏

按用户最新要求收敛展示层，未修改引擎规则、队友 `perception/`、`shared/` 或既有协议；未提交、推送或合并 main。

### 变更

- `game/src/arena.css`：魔法城堡/浮空场地背景全屏铺底；双方 HP/MP 移到顶部两侧，时钟居中；移除侧栏栅格，施法/状态/队列变为两侧浮层，四招置于底部，距离控件置于中央。无法师占位人物、无空视频框、无 VS 装饰。
- `game/src/main.ts`：重构决斗页 DOM 为全屏 overlay，保留原有 HUD ID 与操作；导入新大屏样式。
- `game/src/presentation/scene.ts`：蓄力特效持续跟随最新杖尖，不再固定在起手坐标；发射仍读取当时杖尖，躯干仍用于受击/护盾/状态/治疗落点。
- 删除本轮生成的 `game/src/duelists.png` 法师占位图；背景改用已有 `game/src/sky-temple.png`。
- `game/README.md` 补充候选 `WAND_POS` / `BODY_POS` 坐标语义、一次镜像、500ms 回退与待确认项；`package.json` 增加 `test:arena`。

### 实际验证（模拟/无头浏览器，非真机）

| 类别 | 命令 / 环境 | 结果 |
| --- | --- | --- |
| 类型检查 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` | 通过 |
| 自动测试 | 编译后 engine/beta-profile/v11/v14/presentation 五文件 | 60/60 通过，0 失败；新增蓄力跟随实时杖尖测试 |
| 生产构建 | `node node_modules/vite.js build`（实际为 `node_modules/vite/bin/vite.js build`） | 通过，23 modules transformed |
| 大屏浏览器回归 | `node tests/arena-browser.mjs`；无头 Chrome 1920×1080 / 1366×768 | 通过：战场与视口完全重合、无横纵溢出、HUD 在顶部、键盘入队、距离置灰、暂停/继续、F2 清空队列、0 页面错误 |
| 截图审阅 | `game/test-output/arena/arena-1920x1080.png` | 已实际查看：背景铺满、顶部资源条与底部四招可读，无人物占位 |
| HUD 布局修正 | 同上，修正后复跑 `node tests/arena-browser.mjs` | 通过：显式指定左 P1／中计时／右 P2，两侧等宽、计时水平居中、无重叠；1920×1080 与 1366×768 均通过 |

环境注意：`npm` shim 指向不存在的 `/tmp/magicduel-bin/node`，因此本轮测试使用 `node node_modules/...` 直接执行，未修改用户环境。

### 已知问题 / 下一步

- 杖尖与躯干字段是游戏端候选兼容接口，尚未与队友确认坐标系、视频裁切、镜像责任及最终消息格式，未声称完成真机联调。
- 无坐标时仍使用旧模拟固定点保证开发可运行；正式硬件演示应持续上报，500ms 杖尖过期后的回退策略待联调确认。
- 未进行投影、真人站位、松果 CAM 或现场大屏测试；背景与特效仍需目标设备实际观看验收。
## 2026-12-19 - Integrated V1.4 game screen

- Merged teammate `dev/game@c31e7b7` into `integration/onsite`. The existing perception bridge, Joy-Con, Pinea CAM, and local replay adapter remain in place. The game screen now includes the V1.4 full-screen arena, motion rewards, PNG sequence presentation, and arena browser regression script.
- Resolved the README and progress merge conflicts. The shared `docs/PROTOCOL.md` was not changed.
- Code synthesis is complete. Type checking, unit tests, asset checks, build, and browser smoke tests are still pending. No real hardware or onsite browser acceptance is claimed yet.

## 2026-12-19 - Integrated build verification

- Passed `npm run typecheck` and `npm run assets:check` with 41 local assets and 31,161,298 bytes.
- Passed `npm test` with 60 tests, including V1.4 motion reward coverage.
- Passed `npm run build`.
- Passed `npm run test:browser`, `npm run test:arena`, `npm run test:v13`, and `npm run test:av` using Microsoft Edge headless at `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`. The arena check passed at 1920x1080 and 1366x768. Canvas演出载入27个片段，无资源或浏览器错误。AV benchmark reached about 165 FPS with P95 frame time about 6.1 ms.
- Browser test scripts now use `fileURLToPath` so they work from this Chinese Windows workspace path. The default Chrome path is unavailable here, so Edge was supplied through `CHROME_PATH`.

## 2026-12-19 - Local camera preview integration

- Added a presentation-only `CAMERA_FRAME` path from the perception lab to the connected game screen. The lab downsizes frames to 480px wide, JPEG encodes them, and sends at most about 8 FPS. The game displays the latest frame as a low-opacity mirrored stage background.
- Distance, wand, PTT, spell, HP, and win/loss messages continue through their existing paths. Camera frames never enter the authority engine and are not part of `shared/PROTOCOL.md`.
- Validation passed with `.venv` Python syntax checks, 17 perception tests, 60 game tests, production build, and browser smoke using Edge headless. Real Pinea CAM to browser preview remains untested until `duel.cmd` is run with the board connected.

## 2026-12-19 - Unified duel launcher

- `duel.cmd` and `perception.duel.GameWire` now use the checked-in `game/` build from the integration branch. The old `.local/teammate` worktree is no longer selected, so the launcher loads the V1.4 arena and camera preview code together.
- The candidate bridge on port 8765 was stopped before real `duel.cmd` use. Only one of `npm run bridge` or `duel.cmd` should run at a time.

## 2026-12-19 - Projection light theme

- Reworked the setup page, full-screen arena, and VFX showcase with a light projection theme. Panels use white surfaces, dark text, blue and red accents, stronger borders, and reduced background opacity for readable projected HUD elements.
- Preserved the red and blue faction distinction, warning colors, distance states, HP/MP bars, queue cards, and camera preview layer.
- Passed type checking, production build, browser smoke, and arena viewport checks at 1920x1080 and 1366x768. Visual review used the generated 1920x1080 arena screenshot. Real projector brightness and color calibration remain untested.

## 2026-12-19 · V1.5 两档距离、动作提示与陀螺仪对波（候选）

- 在隔离工作树 `codex/wand-wave`（基于 `integration/onsite@ed61f5f`）修改游戏设计和游戏端。距离只保留 CLOSE/FAR，键盘用 `1/2` 模拟，魔咒范围按近/远重新分组。旧感知 `MID` 由游戏 adapter 暂按 ratio 0.475 二分；`perception/` 与 `shared/PROTOCOL.md` 未修改。
- 按键提交后，大屏展示该招的动作文字和循环图示。键盘模式在按键确认后立即显示；硬件语音需等 ASR 回执，因此提示会晚于 PTT 动作。
- 双方输入时差 ≤100ms 时进入 3 秒稳度对波。使用既有 MOTION_SAMPLE 时间段求平均稳度，首测完整覆盖要求 90%、尾缺不超过 120ms。较稳者的魔咒在队列中继续并按原施法时间结算；败方条目保留 FIFO 顺序，到队首时无费用哑火。稳度相同或 IMU 样本不完整时，两边正常结算，避免传感器缺失造成误判。
- 重整早期冲突的 `docs/PROGRESS.md`，保留 HEAD 与另一侧已有的所有进度段并移除冲突标记。

### 验证（本地模拟和 Edge 无头浏览器）

- `node game/node_modules/typescript/bin/tsc -p game/tsconfig.json` 通过。
- 游戏引擎、V1.1/V1.4、演出及新增对波测试共 63/63 通过。
- Vite 生产构建通过，21 个模块转换。
- `node tests/arena-browser.mjs` 使用 Microsoft Edge 无头验证 1920×1080 与 1366×768 全屏布局，并检查按键动作提示及对波横幅，通过且无页面错误。
- `node tests/browser-smoke.mjs` 使用 Microsoft Edge 无头验证键盘双人、人机、候选 WebSocket、旧 MID 输入兼容、暂停、重开和反馈，通过且无页面错误。
- 以上均为模拟或自动化检查。未接摄像头、Joy-Con、陀螺仪真机数据、贴纸识别或投影，未声称硬件联调完成。

### 待联调与默认值

- 近/远键盘 ratio 为 0.25/0.70，旧 MID 分界为 0.475。这些只是工程默认，现场相机需按实际场地标定；感知端仍输出 MID。
- 100ms/3000ms 为本次规则默认。当前语音 `SPELL_CAST` 只在 ASR 后到达，桥接以接收时刻近似按键时刻，无法保证真机 PTT 识别时延误差小于 100ms。应由 A/B 实际联调时间映射。
- 白色剑头建议贴固定红色/P1 与绿色/P2 标记，橙色作为替代色校准。需要感知端按颜色追踪并结合人体归属输出既有 WAND_POS；本轮未实现视觉识别。
- 对波任一方动作覆盖不足或稳度相同会回退双方正常结算。具体稳度滤波、覆盖阈值及标记在相机光照下的可靠性仍需试玩校准。
- 未提交、未推送、未合并 `main`。

## 2026-12-19 · V1.5 大屏动作提示位置修正

- 根据截图将动作提示卡向下调整，避免与近/远距离标尺重叠。
- 前一轮的 63 项自动测试、TypeScript 检查、生产构建和 Edge 无头浏览器检查已通过，属于模拟验证。

## 2026-12-20 · 回放支付、音效、角色动画与 USB 启动默认

- 接入 TokenDance 回放支付、100ms 快照和事件录制，以及结算页支付解锁和回放播放。价格暂为 ¥1。支付需 TokenDance 授权与网络，真实扣款尚未验证。
- 加入 8 种咒语语音、3 段 BGM 和 8 条中文解说。解说文件按音频播放器使用的事件名整理到 `game/public/assets/audio/commentary/`。
- 加入哈利与伏地魔的 idle、cast、block、hit、KO 姿态，以及呼吸、前冲、受击闪白抖动、盾牌和接地阴影。
- `pinea.cmd` 默认通过 USB 虚拟网卡连接 `10.121.193.1`，沿用现有 SSH over IP 通道。USB 板卡和现场地址尚未验证。游戏界面和规则保持近/远两档，旧感知 `MID` 仍由游戏 adapter 映射到近或远。

### 本轮验证

- `npm run build`：通过，TypeScript 编译和 Vite 生产构建完成。
- `git diff --check`：通过；仅提示两份现有文件会在 Git 写入时转换行尾。
- 未运行完整测试套件、无头浏览器或真实投影检查。

### 已知限制

- TokenDance 真实支付、USB CAM、摄像头视频、ASR 时间映射和投影效果未做真机验证。
- 解说与素材在打包目录中可用；浏览器音频仍需用户手势解锁。
- 当前工作在 `codex/wand-wave`，未提交、未推送、未合并 `main`。

下一步：现场接入 USB 板卡与 TokenDance 账户，确认设备地址、真实付款和投影可读性。

## 2026-12-20 · 无 Python 环境启动降级

- `duel.cmd` 和 `pinea.cmd` 在检测不到 `.venv\Scripts\python.exe` 时自动启动游戏键盘模式并打开 `http://127.0.0.1:5173/`，避免无硬件电脑被 Python 环境检查阻塞。
- 有 Python 3.12 环境时仍保留松果 CAM USB 联机启动路径。

## 2026-12-20 · 移除高频命中解说

- 删除“正面命中！这波攻势太猛了，血线告急！”的解说映射、触发逻辑和两个音频副本。
- 其他开场、风暴、低血量、对波、胜利和回放解说保留。

## 2026-12-20 · 松果 CAM 切换 USB 虚拟网卡

- 根据现场提供的网卡地址，将 `pinea.cmd` 默认 CAM 地址从旧的 `10.121.193.1` 改为 USB0 的 `10.156.45.1`；电脑 USB NCM 网卡当前为 `10.156.45.100/24`，两端处于同一子网。USB1 的 `10.156.46.1` 保留为备用地址信息，未作为默认入口。
- 通信仍沿用现有 SSH over IP 通道，未改松果 CAM 板端程序、共享协议或游戏规则。USB0 SSH 端口和完整 `duel.cmd` 真机链路待现场重新运行后确认。

## 2026-12-20 · 第二版根目录清理

- 根目录切换到已上传的 `codex/wand-wave` 第二版提交 `03a10e5`，启动脚本、游戏端、感知端和素材都从根目录读取。
- 删除旧的 `.local/wand-wave`、同级 `dev/game` 工作树、嵌套 `MagicDuel` 项目、旧实验素材、构建输出、日志和缓存。保留根目录 `.venv` 以及 `.local/pose.task` 作为本地硬件开发依赖。
- `duel.cmd`、`pinea.cmd` 和 README 不再指向 `.local` 工作树。当前清理只涉及工作区文件布局，没有修改共享协议或引擎规则。

## 2026-12-20 · TokenDance 余额复盘与回放解锁

- 将 TokenDance PKCE 连接入口放到开始页。结算页不会再弹出 OAuth；复盘指定付费模型 `kimi-k3.1-pro`，请求携带固定 `X-App-URL`，并按 TokenDance 平台模型价格从用户账户余额扣费。
- 移除游戏内 payment session、二维码、支付宝入口和固定 ¥1 回放订单。余额不足时打开 `https://tokendance.space/balance`；“已充值，继续”先查账户余额，余额为正才重试暂存的原始模型请求，余额为零或查询失败时不重试。
- 模型复盘成功后开放当前页面的本场回放并保留原播放接口。删除 `qrcode` 依赖。OAuth Key 只保存在当前页面运行时。
- 验证结果：`npm run typecheck` 通过；`npm test` 76/76 通过；`npm run test:tokenpay-browser` 和通用 `npm run test:browser` 通过。浏览器验证使用本机 Edge 和模拟 TokenDance 响应，覆盖 PKCE、归因请求头、余额不足与重试、无站内支付会话及回放播放模拟。

### 已知限制

- 浏览器自动化使用模拟 TokenDance 响应，未验证真实账户授权、余额扣款或充值到账；刷新页面后需重新连接。
- 回放授权状态只在当前浏览器页面生效，前端 gate 可被开发者工具绕过。需要服务端验证或受保护的回放交付，才能作为防篡改的生产付费墙。

## 2026-12-20 · TokenDance 复盘模型切换为 Kimi

- 按用户指定将复盘模型改为 MoonshotAI Kimi K3.1 Pro，API model ID 为 `kimi-k3.1-pro`。
- TokenDance 集成文件单独编译通过，相关 11 项单元测试通过；`npm run test:tokenpay-browser` 通过，确认请求使用新模型 ID。
- 全量 `npm test` 为 73/76。3 项失败位于 V11 冷却、阿瓦达打断和血契断言，TokenDance 相关测试通过。

## 2026-12-20 - Hardware screen matches keyboard HUD

- Hardware mode keeps the existing WebSocket, perception events, and game state flow. The legacy Joy-Con readout is hidden so the arena uses the same HUD as keyboard and bot modes.
- Camera frame and video containers are hidden on the projection surface. The courtyard fallback remains visible as the arena background.
- Validation for this pass is limited to the production build and `git diff --check`. No hardware or projector acceptance is claimed.

## 2026-12-20 - Smaller combat feedback and longer cooldowns

- Removed the large arena banners for retreat warnings, spell action cues, and the Avada release warning. Characters now show a compact cast name and progress bar above their heads while charging.
- Increased the eight V1.1 active spell cooldowns to 5 to 15 seconds. Existing cast durations, engine events, and interruption rules remain unchanged.
- Validation is limited to the production build and `git diff --check`. Balance values are a first playtest pass and still need an onsite match.

## 2026-12-20 · TokenDance 余额不足提示验证

- 查询 TokenDance 公开模型详情，确认 `kimi-k3.1-pro-highspeed` 支持当前使用的 `openai:chat-completions` 协议。输入和输出费率为 ¥26/百万 tokens 与 ¥136/百万 tokens，均为 `kimi-k3.1-pro` 的两倍。高价视频模型 `seedance-2.5` 使用 `seedance:generations` 协议，不能用于当前聊天请求。
- 保留用户指定的 `kimi-k3.1-pro`。切换到 Highspeed 只会在相同 token 数下提高约两倍费用，无法保证触发余额不足。
- 运行 `npm run test:tokenpay-browser` 通过。浏览器模拟 402 与 `top_up_balance`，验证余额不足提示、零余额不重试、正余额后重试原请求及成功解锁回放。
- 以上价格来自公开模型元数据读取，没有发起付费请求。真实 TokenDance 账户的余额不足响应和充值到账仍未真机验证。

## 2026-12-20 · TokenPay 手动余额不足演示

- 增加 `?tokenpay-demo=insufficient` 本地演示入口。结算页可模拟余额不足提示，再模拟充值到账、续跑成功和回放解锁。
- 演示模式跳过 TokenDance 连接检查、余额页链接和模型请求，不会产生真实扣费。移除 URL 参数后恢复原有授权和模型调用流程。
- `npm run test:tokenpay-browser` 通过。新增浏览器断言确认演示流程没有模型请求且能解锁回放。真实 TokenDance 余额不足与充值到账仍未真机验证。

## 2026-12-20 · WB · 项目介绍 PPT 与 PDF 总结

- 新增 `魔法对决项目介绍/魔法对决项目介绍.pptx`：11 页技术总结型项目介绍，覆盖总体架构、感知与设备接入、事件协议、纯引擎、视听呈现、故障降级、自动化验证及真机验收缺口；玩法仅作为技术上下文。
- 同目录提供逐页源文件 `slides/01.slide` 至 `slides/11.slide`。11 页均完成页面检查，无布局或留白错误。
- 内容依据 `docs/DESIGN.md`、`docs/PROTOCOL.md`、`game/README.md` 与截至 2026-12-20 的项目记录；明确区分模拟/自动化结果与未完成的真机验收。
- PDF 未生成：当前环境无可用 PowerPoint、LibreOffice 或本地 PDF 生成库；不以页面截图代替 PDF。可在具备办公软件导出能力的环境中从 PPTX 导出。

## 2026-12-20 - Clear Joy-Con bindings and cast order

- Hardware spell cards now match the direct Joy-Con layout. P1 uses the left pad arrows with L to clear, and P2 uses the right pad X/A/B/Y with R to clear. P2's cards are ordered to match the physical bindings.
- Enlarged hardware controls for projection and added a numbered live queue showing the exact FIFO cast order after rapid inputs.
- Validation for this change is limited to a production build and `git diff --check`. Physical controller and projector visibility still need an onsite check.
