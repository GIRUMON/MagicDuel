# MagicDuel V1.3 · 影视化试演验收记录

日期：2026-12-18。分支：`dev/game`。**这是未完成的 V1.3 试演，不是电影级验收通过，也不是 V1.3 稳定版。** 未修改引擎、规则数值、`perception/`、`shared/`；未合并/推送 `main`。

## 实际完成

- 主体视觉由 8 段本地透明/黑边 WebM 影视动画替代旧程序光束：CGHEVEN CC0 能量爆发 ×5、冲击波、护盾碰撞、传送门。运行时进行黑边去底、调色、旋转、镜像、缩放、加色合成；旧粒子数量降至约 28%，仅作辅助。
- 三招标杆：铁甲护身（双屏障+碰撞+反弹+破碎）、火焰熊熊（橙红影视能量流）、阿瓦达索命（传送门蓄力+绿色爆发+打断立即移除蓄力）。其余五招复用同一事件驱动管线，但形态与声色不同。
- 新增 `/showcase.html` 独立预览：八招生命周期、格挡/反弹/破碎/哑火/打断、多重并存、双人人体与杖尖键盘模拟、坐标丢失/恢复、PTT 交错。此页不连接真实引擎。
- 可选兼容坐标：`WAND_POS` 可附 `body_x/body_y`，或接收 `BODY_POS {player,x,y}`。旧报文仍有效；人体平滑跟随，丢失时保持最后位置，恢复后继续跟随。未修改感知端。
- 音频：蓄力循环扩展到痛苦/黑雾；补充护盾碰撞、双层破盾、反弹分层。仍使用 V1.2 的 Kenney CC0 样本与原创合成 BGM；**没有完成专业录音级音效升级**。
- 资产注册表：33 文件、5,505,803 bytes，新增 8 项的来源、CC0、用途、播放参数、加载状态与 SHA-256。

## 素材调查与阻碍

| 来源 | 实际结果 |
|---|---|
| CGHEVEN Magic Effects | 逐页确认 8 项为 Free CC0 Public Domain，下载公开 alpha WebM 预览并实际查看；1K/2K 正片未下载。部分“写实木火”页标为 Pro 锁定，未使用。 |
| ActionVFX Free Spell Hits | 页面 HTTP 429，未取得文件；未入库。The Sorcerer's Vault / Magic Deflections 未完成下载与许可核验。 |
| lentikula Basic Spell Impacts | 页面明确 20 个录音冲击音、48kHz/24-bit、CC0、无生成式 AI。13MB 下载多次因 CDN 超时/续传失败，**未取得可校验 ZIP，未入库**。 |
| Effekseer EffectMaterials | 已存在 V1.2 调查记录；本轮未取得可用的离线导出流程，未引入第二运行时。 |
| Unity Labs VFX | 请求超时，未取得素材或许可证据。 |

因此火焰仍是有火焰形态的 CC0 风格化 CG 能量，不是写实翻卷火焰+烟雾；不得把当前结果称为真实影视级火焰通过。

## 实际测试

| 检查 | 结果 |
|---|---|
| 类型检查 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` 通过 |
| 回归与演出单测 | 编译后四个测试文件 **55/55 通过，0 失败**（原 53 + 人体跟随/影视层清理 2） |
| 资产校验 | `node tests/check-assets.mjs`：33 文件、5,505,803 bytes，路径/大小/SHA-256/许可/WebM 魔数全部通过 |
| 生产构建 | Vite 通过；新增 `showcase.html` 构建入口；默认首包仍为 Canvas |
| 原浏览器回归 | `node tests/browser-smoke.mjs` 通过；真实 WS 服务 + fake peer、键盘、HUD、暂停、F2、0 页面错误 |
| V1.3 Showcase | `node tests/v13-browser.mjs` 通过：8/8 视频加载、13 音频解码、八招截图、事件按钮、PTT 交错、0 页面错误 |
| 1080p 性能 | Showcase 1920×1080 DPR1，10 秒样本：**60.09 FPS，P95 16.8ms，最大 16.9ms，601 帧**。仅本机无头 Chrome，不代表目标投影设备；该样本不是持续多魔法压力测试。 |

证据：被忽略的 `game/test-output/v13/report.json`、`protego.png`、`incendio.png`、`avada.png` 等；V1.2 视听报告与截图由 `node tests/av-browser.mjs` 重建。

## 已实际观看 / 试听边界

- 已通过工具实际查看素材预览与 Showcase 截图：确认去底后无黑色方块，护盾碰撞、火焰能量、冲击与治疗可见。
- **没有真人试看、投影观看、现场录像、人工听音或声压级测量。** 自动解码不等于听感验收。
- 阿瓦达完整生命周期在真实引擎回放中已有打断回归；Showcase 为合成事件预览，二者严格区分。

## 未完成 / 不得宣称通过

- **P0 未完成**：写实火焰/烟雾、专业级八招统一美术、真实摄像头合成自然度、真人可读性、现场录像与试听。
- **P1 未完成**：lentikula 专业冲击音未下载；无完整分阶段录音库/史诗 BGM；仍含程序合成报警与备用音。
- **P2 部分完成**：规则回归通过；真实 ASR/摄像头/双 PTT/Joy-Con/视频 object-fit/距离故障全部未验收。
- **P3 部分完成**：本机短样本接近 60 FPS；未做目标设备、10 分钟以上、多人像视频+多魔法压力测试。
- PixiJS 仍是 V1.2 辅助粒子实验后端，**不播放新增影视视频层**；生产默认 Canvas 完整播放。不要将 Pixi 截图作为 V1.3 影视验收证据。

## 复现

```bash
cd game
npm install
npm run dev
# 独立 Showcase
http://127.0.0.1:5173/showcase.html
# 正式默认 Canvas
http://127.0.0.1:5173/
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
node node_modules/typescript/bin/tsc -p tsconfig.json
node --test dist/tests/engine.test.js dist/tests/beta-profile.test.js dist/tests/v11.test.js dist/tests/presentation.test.js
node tests/check-assets.mjs
node tests/browser-smoke.mjs
node tests/v13-browser.mjs
node tests/av-browser.mjs
```

下一步：先解决 ActionVFX/lentikula 下载与写实火焰许可，再由真人在摄像头画面前评估遮挡、尺度、曝光和音效；未完成前不得合并 main 或标记电影级通过。
