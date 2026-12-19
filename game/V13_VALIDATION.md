# MagicDuel V1.3 · 纯影视素材试演验收记录

日期：2026-12-19。分支：`dev/game`。**尚未完成电影级验收，不是稳定版。** 未修改引擎规则、`perception/`、`shared/`；未合并/推送 `main`。

## 当前实现

- **彻底删除**旧粒子、程序化光波、冲击环、符文圆环、Canvas 绘制光束和 PixiJS 实验后端。生产路径只有 Canvas 2D + 本地影视素材图集 + HUD 文字。
- 27 段 CGHEVEN CC0 素材转换为透明 PNG 动画图集：256px 帧、12fps、8 列。包含能量爆发、魔法束、循环光环、火焰、地面火焰、护盾、传送门与冲击波。转换只做黑边去底、缩放、帧打包；护盾色相旋转为银蓝，没有生成新图像。
- 阿瓦达：绿色漩涡蓄力 → 绿/青影视能量爆发。铁甲护身：正面护盾、碰撞、反弹、破碎。火焰熊熊：真实 CC0 火焰动画。其余五招使用对应束、光环、紫火/黑雾素材。
- 持续状态由权威 snapshot 驱动，循环图层跟随人体；打断立即移除对应蓄力图层与循环音。演出不修改伤害时刻。
- 独立 `/showcase.html`：八招生命周期、护盾事件、阿瓦达打断、哑火、多重并存、双人人体/杖尖键盘模拟、坐标丢失/恢复、PTT。
- 音效阶段系统仍使用 V1.2 Kenney CC0 样本与原创合成 BGM；**专业录音级音效升级未完成**。

## 素材来源

全部视觉素材逐页核对为 **Free CC0 Public Domain**，页面链接 CC0 1.0。完整 28 个来源页（含未直接调用的素材库项）见 `assets/LICENSES/CGHEVEN-CC0.txt`，每项 SHA-256 见 `assets/manifest.json`。

- 主力：<https://cgheven.com/category/vfx/magic-effects-vfx>
- 新下载并实际预览 21 段，加上原 8 段，运行时注册 27 段图集。
- ActionVFX 免费页仍返回 429；lentikula CC0 录音包此前多次 CDN 超时，未入库；Unity Labs 请求超时。未购买或下载 Pro/付费素材。

## 实际验证

| 检查 | 结果 |
|---|---|
| 类型检查 | `node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit` 通过 |
| 回归与演出单测 | 四个测试文件 **55/55 通过，0 失败** |
| 资产校验 | 41 文件、31,161,298 bytes，路径/大小/SHA-256/许可/PNG 魔数通过 |
| 构建 | Vite 通过；showcase 多页入口；无 PixiJS 依赖 |
| 原浏览器回归 | 键盘/HUD/距离/暂停/F2/Bot/fake WS 通过，0 页面错误 |
| Showcase | 27/27 图集加载、13 音频解码、八招/事件/PTT 通过，0 页面错误 |
| 主游戏 1080p | 真实引擎 all 轨迹，1920×1080 DPR1，30s×2：**59.98 / 60.02 FPS，P95 16.8 / 16.9ms** |
| Showcase 1080p | 10s：**60.03 FPS，P95 16.9ms** |
| 降级 | 阻断素材后透明 VFX 层 + 完整 HUD/规则；没有程序化替身 |

证据：`game/test-output/v13/report.json`、八招截图；`game/test-output/v12/report.json`、主游戏真实引擎截图。已实际查看护盾、火焰、阿瓦达蓄力/释放、黑雾和主游戏合成截图，确认无黑方块。

## 性能决策

最初直接播放 WebM 时，Chrome 对预览 VP9 Alpha 支持不稳定，运行时去底导致主游戏仅 34–49 FPS。改为**离线透明 PNG 图集**后，主游戏恢复约 60 FPS，且不再需要逐帧 GPU readback。图集源为 12fps，因此法术动画本身是 12fps 影视采样，不是 60fps 模拟；这一点必须诚实区分。

## 未完成 / 不得宣称通过

- 没有真人摄像头画面合成、现场录像、投影观看、人工试听或声压级测量。
- 当前火焰是风格化 CG 火焰，不是写实电影级火焰；黑雾是紫火/烟雾风格化素材。
- 专业冲击音、持续状态录音、史诗 BGM 未完成；仍有程序合成报警和备用音。
- 真机 ASR、摄像头镜像/裁切/杖尖、双 PTT 避让、Joy-Con、音响回授、连续 10 局彩排均未验收。
- 性能仅本机无头 Chrome；未验证目标投影设备、10 分钟以上运行和真实双摄像头视频流。

## 复现

```bash
cd game
npm install
npm run dev
# http://127.0.0.1:5173/showcase.html
# http://127.0.0.1:5173/
npm run typecheck
npm test
npm run assets:check
npm run test:browser
npm run test:v13
npm run test:av
```

下一步：优先补充专业音效与 BGM，然后在真实摄像头画面和投影设备上评估尺度、曝光、遮挡、可读性和听感；未完成前不得合并 main 或标记电影级通过。
