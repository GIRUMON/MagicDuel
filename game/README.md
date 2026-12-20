# MagicDuel 游戏端 · V1.3 影视化试演

**V1.3 尚未完成电影级验收。** 当前默认 Canvas 2D 使用 27 段 CGHEVEN CC0 素材转换的透明 PNG 动画图集作为唯一魔法视觉；粒子、程序化光波、冲击环和 PixiJS 实验路径已删除。音效仍为 V1.2 Kenney CC0 样本与原创合成 BGM。素材阻碍、测试结果与未完成项见 [`V13_VALIDATION.md`](V13_VALIDATION.md)。

## V1.3 快速开始

```bash
npm install
npm run dev
# 独立 VFX Showcase（不连接真实引擎）
http://127.0.0.1:5173/showcase.html
# 正式默认 Canvas
http://127.0.0.1:5173/
```

Showcase：方向键/WASD 移动蓝/红人体，IJKL/TFGH 移动杖尖，X 切换坐标丢失；可预览八招、护盾碰撞/反弹/破碎、阿瓦达打断、哑火、多重并存及双人 PTT。素材缺失时仅保留透明特效层与完整 HUD/规则，不用程序化特效冒充。

## TokenPay 余额不足演示

启动本机游戏后，在地址末尾加 `?tokenpay-demo=insufficient`，例如 `http://127.0.0.1:5173/?tokenpay-demo=insufficient`。完成一场对决后，结算页的 TokenPay 面板会显示“模拟余额不足，查看充值提示”。点击后可看到充值面板，再点“模拟充值到账，继续”查看续跑成功和回放解锁。

该地址参数只用于本地演示流程，不连接 TokenDance、不调用模型，也不会扣费。移除参数即可恢复正常余额计费流程。

```bash
npm run typecheck
npm test              # 76 项
npm run assets:check  # 41 个本地资产/哈希/许可
npm run test:browser  # 原规则/浏览器/fake WS 回归
npm run test:v13      # Showcase 八招、事件、PTT、1080p 样本
npm run test:av       # 原 V1.2 视听截图/A/B/降级
```

可选坐标字段未改变旧协议：`WAND_POS` 可附 `body_x/body_y`，也可新增 `BODY_POS {player,x,y}`；仅游戏端读取，未修改感知端。

---

# MagicDuel 游戏端 · V1.2 视听升级（历史记录）

V1.2 在 V1.1 规则/接口不变的前提下升级演出。默认使用 Canvas 2D + 本地 Kenney CC0 粒子/音效 + 原创 BGM；PixiJS v8 为隔离实验后端。完整实测、许可证与 AV01–AV20 覆盖见 [`V12_VALIDATION.md`](V12_VALIDATION.md)。

## V1.2 快速开始

```bash
npm install
npm run dev
# 默认 Canvas；低特效：/?fx=low
# 开发演出预演：/?demo=1
# PixiJS A/B：已删除；?renderer=pixi 不再存在，统一 Canvas 2D
# 风暴快速预演（仅开发回放加速）：/?demo=1&speed=20
```

开发预演提供铁甲护身/真实破盾、阿瓦达成功/打断、八招综合、90/120 秒风暴。全部轨迹由真实 `MatchEngine` 生成，正式对局不显示这些按钮。任一 PTT active 时 BGM/非关键 SFX 两 bus 降至 30%，关键警报独立；缺音频时程序化 SFX 备用，WebGL 不可用时回退 Canvas。

```bash
npm run typecheck
npm test              # 53 项
npm run assets:check  # 25 个本地资产/哈希/许可
npm run test:browser  # V1.1 冒烟 + fake WS
npm run test:av       # 三招/八招截图 + 1080p×3轮 A/B + 降级
```

---

## V1.1 规则与闭环（保留）

复用 V1.0 纯 TypeScript 引擎，未重写核心规则。当前默认 UI 只暴露 V1.1 固定 4+1 双阵营；旧 13+4、Beta、成长代码保留为隔离资源，不在本轮 UI 展示。

## 启动

环境：Node.js 20+、Chrome（仅浏览器冒烟需要）。当前 WSL 环境实际使用 Node 20.20.2；若 `npm` 的 shebang 失效，可直接调用 `node node_modules/vite/bin/vite.js`。

```bash
cd game
npm install
npm run dev
# 构建
npm run build
npm exec vite preview -- --host 127.0.0.1 --port 4173
# 独立 Bot 模拟（不依赖浏览器）
npm run simulate:v11 -- --matches 100
```

规则说明书位于 `/rules.html`（源文件 `game/rules.html`），开始页底部也有入口；构建后同样位于 `dist-web/rules.html`。

## 操作与模式

- P1 哈利派：`Q W E R`；P2 伏地魔派：`U I O P`。
- 真实感知模式显示实体手柄键位：P1 左柄 `↑ → ↓ ←`，P2 右柄 `X A B Y`；四张大卡按各自手柄的施法顺序排列。
- `1/2`：近/远全局模拟距离（CLOSE/FAR，工程默认 ratio 0.25/0.70）。
- 按任一方的咒语键，大屏显示对应杖法动作和循环示意；提示出现不代表动作已被 IMU 识别。
- 双方输入时间差不超过 100ms 时进入 3 秒对波，游戏端比较现有 `MOTION_SAMPLE` 的陀螺仪稳度。胜者咒语按原施法时间结算，败方咒语无费用失效；稳度平手或 IMU 数据不足时双方正常施法。
- `Enter` 开始，`Space` 暂停/继续，`F2` 重开，`Esc` 返回配置。
- 开始页可选键盘双人、人机练习、真实感知。Bot 只读公开快照并通过 `MatchEngine.submit` 施法。
- 咒语冷却就绪后，按键立即提交。玩家施法期间再次按咒语会收到冲突提示，不扣魔力、不启动新冷却。
- 决斗页显示真实 CD/MP、距离置灰、当前施法读条、状态、HP 四灯、“后退！”、阿瓦达绿色预警与风暴。

## 候选 WebSocket 联调

```bash
npm run bridge
# 默认 ws://127.0.0.1:8765；HOST/PORT 可覆盖，仅本机/LAN 使用
npm run dev
# 打开 http://127.0.0.1:5173/?mode=hardware&ws=ws://127.0.0.1:8765
```

`src/input/bridge.ts` 实现队友原始大写报文 `SPELL_CAST`、`DISTANCE_ZONE`、`WAND_POS`、`PTT_STATE` 和 `MOTION_SAMPLE`。出站 `CAST_ACK/FEEDBACK/PLAYER_STATE/MATCH_*` 是 INTERFACE_SPEC 候选提案。对旧感知端输出的 `MID`，游戏暂按 ratio 0.475 映射为 CLOSE/FAR。真实模式必须持续收到有效距离（工程默认 500ms 过期自动暂停）；开局无距离时保持暂停。WAND_POS 仅用于演出，坐标水平映射一次，500ms 后回固定点。视频是独立媒体通道，本仓库只提供镜像视频槽和坐标适配，没有实现 ASR/摄像头采集。硬件语音在 ASR 返回后才提交 SPELL_CAST，因此对波的 100ms 输入配对精度仍待实机时间同步。

### 大屏坐标接入（候选 additive 字段，待双方确认）

- 大屏战场全屏铺底，顶部为双方 HP/MP 和当前施法，两侧显示四招。没有法师占位图或空视频框。
- 杖尖：`{"type":"WAND_POS","player":"P1"|"P2","x":0..1,"y":0..1}`。
- 躯干：优先独立消息 `{"type":"BODY_POS","player":"P1"|"P2","x":0..1,"y":0..1}`；也兼容 `WAND_POS` 附 `body_x`/`body_y`。
- `x/y` 当前按原始采集画面归一化坐标解释，游戏端只做一次水平镜像 `1-x`；`y` 不翻转。请感知端确认坐标系、视频裁切与镜像是否已应用，避免二次镜像。
- 杖尖用于蓄力/发射起点，蓄力期间持续跟随；躯干用于受击、护盾、状态与治疗落点。坐标不参与伤害或胜负计算。
- 当前 500ms 未更新后，杖尖回退模拟固定点、躯干保持最后位置；正式演示需持续发送坐标。字段及过期策略尚未写入共享协议，本轮未改 `shared/` 或感知端。

## 验证命令

```bash
npm run typecheck
npm test
npm run test:browser
npm run test:arena
npm run simulate:v11 -- --matches 100
```

- `npm test`：V1.0 回归 + V1.1 规则 + fake WebSocket + PTT 集合 + Bot 多局。
- `npm run test:browser`：构建后用本机 Chrome 验证键盘、距离、HUD、暂停、重开、Bot，并启动真实 WS 服务与 fake perception peer 验证传输和击退反馈；截图在 `test-output/`。规则页 `rules.html` 纳入 Vite 多页构建，已验证桌面/390px 移动端无横向溢出、无浏览器错误。
- `npm run test:arena`：验证 1920×1080 / 1366×768 战场全屏、顶部 HUD、无滚动溢出、键盘施法、距离置灰、暂停与重开；截图在 `test-output/arena/`。
- 100 局 V1.1 模拟：偶数局红方使用明确标注的 `simple` 演示 Bot（只用基础攻击），奇数局使用完整规则 Bot；两种 profile 都走同一输入与规则路径。该混合模拟不是阵营胜率平衡结论。

## 默认值与未验证项

固定 100HP/100MP、2/5/8 恢复、默认 SKIP；90s 回蓝/治疗 ×0.5；120s 起 5HP/s，每秒 +0.2；P1 稳定性 +20、protego/expelliarmus CD ×0.85；P2 1MP=1.5HP、最低留 1HP；除你武器阈值 ratio +0.05、额外 15 伤害。以上未确认工程默认均集中在 `MVP_CONFIG`/`MVP_SPELLS`/`MVP_PASSIVES`。

已验证的是引擎、模拟、浏览器与 fake WS 端。**尚未真机验证**：ASR 延迟/误识别/单麦重叠归属、双 PTT、Joy-Con HP LED/震动、摄像头镜像与距离阈值、杖尖跟踪、现场音量/回授、网络断连恢复。完整对局 Bot 的 50/50 结果来自不同 Bot profile，不代表人类阵营平衡；完整 Bot 对局仍偏 P1，需要试玩调整 Bot 或数值（不得暗改已确认规则）。

## 现场应急

1. 摄像头/ASR/距离故障：按 Space 暂停，切回键盘双人或人机练习；不要用旧距离继续结算。
2. WS 断连：PTT 状态清理，页面提示未连接；重开页面重新连接。硬件模式的管理员重开协议尚未对齐，当前 F2 只重建页面连接，不冒充服务器新局。
3. 大屏异常：使用无头预览地址与键盘；规则和时钟不依赖视频。
4. 重开优先用 F2；确认双方 100/100、没有正在施法且距离有效后再开始。
