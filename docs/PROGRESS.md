# MagicDuel 项目进度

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
