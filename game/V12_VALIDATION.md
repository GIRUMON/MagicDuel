# MagicDuel V1.2 视听升级 · 实际验收记录

日期：2026-12-18。分支：`dev/game`。默认渲染：**Canvas 2D**；PixiJS v8 为 `?renderer=pixi` 隔离实验后端。未修改引擎、`perception/`、`shared/` 或外部协议，未合并/推送 `main`。

## 执行结果

| 检查 | 实际结果 |
|---|---|
| 类型检查 | `npm run typecheck` 通过 |
| 自动测试 | `npm test` **53/53 通过，0 失败**（原 47 项 + 6 项演出测试） |
| 生产构建 | `npm run build` / `npm run test:browser` / `npm run test:av` 均通过；Pixi 按 URL 懒加载，不进入默认首包 |
| 原浏览器冒烟 | 1366×768：配置、双键盘、距离置灰、HUD、暂停冻结、F2、Bot、真实 WS 服务 + fake peer、击退反馈、无浏览器错误 |
| 视听浏览器验收 | 1920×1080、DPR 1：Canvas/Pixi 各 6 个状态截图 + 八招综合；13 个音频全部解码、7 张运行时纹理全部加载，0 失败 |
| 素材校验 | `npm run assets:check`：25 个本地资产，1,650,184 bytes，SHA-256/格式/许可文件全部通过 |
| 回退 | 禁用 WebGL 后 Pixi 初始化失败并自动回退 Canvas；阻断全部音频文件后仍可玩，程序化 SFX 备用生效 |
| PTT | 模拟 P1 按下 → P2 按下 → P1 松开仍 ducking → P2 松开恢复；浏览器与单元测试通过。未做真实麦克风/ASR 避让测量 |

所有截图和机器可读报告位于被忽略的 `game/test-output/v12/`，核心报告为 `report.json`。运行 `npm run test:av` 可重新生成。

## 渲染 A/B（最终代码实测）

环境：Windows / Node 26.8.1 / Chrome 158 无头；1920×1080，DPR 1；GPU 报告为 ANGLE + Intel Iris Xe (Direct3D11)。同一真实引擎 `all` 轨迹、同一 Canvas 尺寸、同一资产和音频；预热 3 秒，随后 30 秒 × 3 轮。这里测的是 RAF 帧间隔，不是独立 GPU profiler。

| 后端 | 轮次 | FPS | P50 ms | P95 ms | 最大 ms | JS heap 起→止 MB |
|---|---:|---:|---:|---:|---:|---:|
| Canvas | 1 | 59.63 | 16.7 | 16.8 | 49.9 | 11.74→8.32 |
| Canvas | 2 | 59.83 | 16.7 | 16.8 | 33.5 | 8.32→8.34 |
| Canvas | 3 | 59.62 | 16.7 | 16.9 | 33.5 | 7.69→8.49 |
| Pixi | 1 | 59.80 | 16.7 | 16.9 | 50.0 | 9.86→13.30 |
| Pixi | 2 | 59.82 | 16.7 | 16.9 | 33.3 | 14.62→17.93 |
| Pixi | 3 | 59.89 | 16.7 | 17.0 | 33.7 | 18.75→22.47 |

决策：两者均达到 60Hz 工程目标，Pixi 没有可复现的帧时间优势；默认首包约 90.3KB，Pixi 实验 chunk 约 303.8KB（gzip 94.5KB），且 Pixi 的 JS heap 在本样本中持续增长。**保留 Canvas 为默认**，不混跑两个 renderer。该结果只代表此机和无头浏览器，不代表投影机、现场音响或真实视频流下的性能；`performance.memory` 精度有限，未据此宣称存在或消除泄漏。

## 三招与八招实际演出

- **铁甲护身**：0.4s 真实施法；盾与 1.2s 反射状态分别由快照绘制。回放中火焰熊熊造成 11 点反射、剩余 11 点按双倍消耗 22 点盾耐久；随后钻心剜骨周期伤害真实破盾，HP 96。截图：`canvas-protego-shield.png`、`canvas-shield-break-real.png`。
- **火焰熊熊**：0.7s 真实施法；火流、亮芯、火星、盾吸收与真实 HP 数字分开。没有把护盾吸收显示成 HP 伤害。
- **阿瓦达索命**：3.5s 绿光蓄力、持续 inward 粒子与循环音；成功时真实 55 穿盾伤害，护盾不被摧毁；除你武器真实打断后立即移除蓄力/循环音，不播放成功束。截图：`canvas-avada-charge.png`、`canvas-avada-release.png`、`canvas-avada-interrupted.png`。
- **八招**：bolt/shield/spiral/heal/flame/coil/mist/beam 八种配方，复用同一 charge/release/impact/shield/reflect/status 模板；哑火、治疗、净化、持续状态、后退预警、风暴与终局由权威事件驱动。
- **整局**：90/120s 风暴环境与音频滤波阶段来自权威事件；`canvas-storm-finale.png` 为 120s 阶段。无全屏高频闪白；HTML HUD/视频槽仍在透明特效层之上。

## AV01–AV20 覆盖情况

“通过”仅指所列自动/无头模拟范围；“部分”表示仍有现场项未验证。

| ID | 状态 | 证据 / 限制 |
|---|---|---|
| AV01 | 通过 | 引擎文件未改；53 项规则回归；共享场景回放前后 authority snapshot/events 深比较一致 |
| AV02 | 通过 | Canvas/Pixi 三招截图与八招综合；实际解码音频；未人工听音评分 |
| AV03 | 通过 | 单测验证 11 反射、盾/反射独立、真实 depleted 破盾；截图 |
| AV04 | 通过 | 单测保留 V1.1 的双倍耐久消耗与剩余 HP 伤害规则；回放验证 22 耐久消耗 |
| AV05 | 通过 | 3.5s 成功与中途打断两组真实引擎轨迹；打断无 avada DAMAGE/SPELL_RESOLVED |
| AV06 | 部分 | 同刻公平/双杀/反射/净化原规则测试通过；未做现场双人同刻视频验收 |
| AV07 | 通过 | 八招综合 + INVALID_DIST 哑火单元/原规则测试；其余五招有独立形态与声色 |
| AV08 | 通过 | crucio tick、dark_mist、episkey 净化/治疗原规则测试；状态由 snapshot 同步 |
| AV09 | 通过 | 原击退规则测试 + fake WS 反馈；HTML 1.5s 倒计时保留 |
| AV10 | 通过 | 风暴截图、阶段重置测试/诊断；音乐为同一原创循环的滤波/节奏层，不是三首外部曲目 |
| AV11 | 通过（模拟） | 浏览器 PTT 交错 + 单元测试；真实 ASR 避让未测 |
| AV12 | 通过（自动） | 用户手势解锁、13 样本解码、compressor、缺文件合成备用；未测现场峰值/回授 |
| AV13 | 部分 | 归一化坐标单次镜像/500ms 回退单测；1080p DPR1 截图；真实 object-fit 裁切未测 |
| AV14 | 部分 | WAND_POS null/过期回退单测；距离故障原规则测试通过；真实视频断流未测 |
| AV15 | 部分 | 暂停冻结、reset 清理、renderer dispose、WebGL 回退通过；未做连续 10 次真机重开 |
| AV16 | 通过（本机） | 30s×3×2 上表；仅此 GPU/无头环境 |
| AV17 | 通过 | WebGL 禁用自动 Canvas 回退；音频缺失合成备用 |
| AV18 | 部分 | 1080p 截图 HUD 清楚、低闪动 CSS；未投影/真人可读性验收 |
| AV19 | 部分 | 原 fake WS 四报文与出站反馈通过；真实 Joy-Con/ASR/摄像头未测 |
| AV20 | 通过 | 本地 manifest、25 文件 SHA-256、许可文本、13 音频 + 7 纹理解码；无运行时 CDN |

## 资产实际清单

完整字段、SHA-256 和许可见 `game/assets/manifest.json`。

- Kenney Particle Pack 1.1，作者 Kenney Vleugels，CC0-1.0；本地 `game/assets/vfx/`，来源 <https://kenney.nl/assets/particle-pack>。使用 12 张精选 PNG，运行时只调色/缩放。
- Kenney Impact Sounds / Digital Audio，作者 Kenney Vleugels，CC0-1.0；本地 `game/assets/sfx/`，来源 <https://kenney.nl/assets/impact-sounds>、<https://kenney.nl/assets/digital-audio>。使用 12 个 OGG。
- `game/assets/bgm/duel-original.wav`：本项目原创程序化暗黑奇幻循环（确定性 Python 合成，无第三方采样/旋律），16 秒、22.05kHz 单声道；说明 `game/assets/LICENSES/ORIGINAL-AUDIO.txt`。
- Effekseer 未导出：本环境没有可用 GUI/离线导出工作流，选择直接可复用的 CC0 PNG，未引入 Effekseer WASM 第二运行时。
- Qvantor/lentikula/Pixabay 候选未入库：下载、再分发或 Content ID 无法在本轮核实，不冒充已下载。没有使用影视/商业游戏原声或素材。

## 复现

```bash
cd game
npm install
npm run dev
# 正式默认 Canvas
http://127.0.0.1:5173/
# 低特效
http://127.0.0.1:5173/?fx=low
# 隔离 Pixi 实验
http://127.0.0.1:5173/?demo=1&renderer=pixi
# 开发回放（仅 ?demo=1 显示控制）
http://127.0.0.1:5173/?demo=1
# 风暴快速检查，只加速开发回放，不修改正式 90/120s
http://127.0.0.1:5173/?demo=1&speed=20
npm test
npm run test:browser
npm run assets:check
npm run test:av
```

## 未完成 / 现场风险

- 全部真实硬件、ASR、单麦重叠、Joy-Con LED/震动、现场音量回授、真实摄像头镜像/距离阈值、投影与连续 10 局彩排均**未验收**。
- 视觉为无头浏览器截图审阅，未做真人试看评分；音频已实际解码但未做人工试听和声压级测量。
- 中央真人媒体流仍沿用既有独立视频槽；本轮未修改感知端，也未将实验特效冒充成真实视频定位验收。
- 性能仅 90 秒/后端，不能证明长时间内存稳定；Pixi 的 heap 增长需要后续 10 分钟以上复测。
- 正式模式未暴露开发回放按钮；`?demo=1` 仅用于开发/验收，不应作为现场输入通道。
