# MagicDuel V1.2 · 现成开源模块与素材候选
使用原则：优先可直接复用的通用特效和音效，减少手写；保持原创舞台风格。以下是已讨论的候选入口，不表示已经下载、试听、试运行或完成再分发授权核验。资产业务由 Codex 实际检查可获取性、文件类型与许可，不能把候选页的标题当成每个文件都已授权。

## 1. 首选工具与模块
| 项目 | 官方入口 | 本轮用途 | 决策 |
|---|---|---|---|
| PixiJS | https://pixijs.com/8.x/guides/components/scene-objects/particle-container | 高效2D粒子、透明WebGL画布、sprite atlas | 只在PoC比较后决定默认后端 |
| pixi-filters | https://github.com/pixijs/filters ; https://pixijs.io/filters/docs/index.html | Glow/Bloom、局部冲击环等现成滤镜 | 核实对应 PixiJS 主版本；v8与v6 filters兼容；仅引入必要滤镜 |
| Effekseer | https://effekseer.github.io/en/ ; https://effekseer.github.io/en/introduction.html | 通用粒子特效素材、离线编辑与导出动画序列 | 优先导出透明 sprite sheet / PNG，不要求运行第二引擎 |
| EffekseerForWeb | https://github.com/effekseer/EffekseerForWeb | .efkefc浏览器播放 runtime | 仅备选；若试验无法导出或明显获益再评估，不是P0依赖 |
| Web Audio API | 已有原生实现 | 本地音频解码、音量bus、循环、淡入淡出 | 保留 |
| Howler.js | https://github.com/goldfire/howler.js | 音频封装 | 不默认引入；当前 Web Audio 足够 |
| Phaser/Unity | 不需要 | 完整游戏框架 | 本轮不迁移 |

Pixi v8 ParticleContainer API 不能直接套用 v7 Sprite 示例；按已锁定依赖实际文档测试。不能因为模块安装成功就宣称特效已完成。Effekseer 导出教程：https://effekseer.github.io/Helps/17x/Tool/en/ToolTutorial/01.html 。本地导出时确认透明背景/alpha、帧率、atlas 切分和边缘；如无编辑器或自动化不可行，优先采用已授权的通用透明图或自制程序粒子，不能长时间卡在工具安装上。

## 2. 特效素材候选（按优先级）
| 资源 | 链接 | 适合 |
|---|---|---|
| Effekseer Sample Effects | https://effekseer.github.io/en/contribute.html | 首选官方或通用 CC0 贡献包；火焰、能量、护盾、冲击、蓄力等，逐包检查实际授权 |
| Kenney Particle Pack | https://kenney.nl/assets/particle-pack ; https://github.com/Calinou/kenney-particle-pack | 通用80种粒子/光影纹理（仓库含 CC0 许可文本），直接复用所需 PNG，不引入 Godot |
| 自建小型纹理与矢量/Canvas绘制 | 本项目 | 符文环、径向光、冲击环、条带尾迹、遮罩、清晰HUD提示 |

注意：Effekseer 页面有旧许可专区及来自具体游戏的示例。只选明确允许独立再利用、修改和随游戏分发的**通用素材**，避开旧许可、具体既有游戏或影视专属素材。不要直接使用某个商业游戏的专属特效、图像、角色、音乐或复刻镜头。选择非像素风、细腻亮芯和透明粒子更契合真人画面。不能只下载一整个几百MB包而不筛选。优先收集小组可覆盖多招的通用粒子、能量环、爆发与烟雾素材，调色与参数化复用。

## 3. 音效和音乐候选
| 资源 | 链接 | 建议用法 |
|---|---|---|
| Magic SFX: Spells, Sparkles, Teleports & Portals (Qvantor) | https://qvantor.itch.io/magic-sfx-spells-sparkles-teleports-portals | 发布者标注21种CC0魔法音效；候选盾、暗咒、治疗、闪光、施法 |
| Basic Spell Impacts (lentikula) | https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx | 发布者标注20种CC0命中音，适合火焰、闪电、冲击 |
| Epic Battle Music (Tunetank) | https://pixabay.com/music/adventure-epic-battle-music-347288/ | 史诗战斗高潮候选；实际试听、审核许可及Content ID |
| Fantasy War Epic Music Loop (Cyberwave-Orchestra) | https://pixabay.com/music/main-title-fantasy-war-epic-music-loop-289669/ | 史诗战争管弦循环候选；注意许可和Content ID可能影响录屏发布 |
| 现有原创 Web Audio合成 | 本项目 | BGM缺失、加载失败、授权不确定时保底，亦可制作自有鼓层/短警报 |

优先免费且明确可用于游戏、线下公开展演、随构建打包分发的素材；具体许可检查后才进入仓库。Pixabay“可免费使用”不等于CC0，检查实际许可及音乐作者页面，无法确认可随项目分发时选择更明确的CC0/自有音轨。若含 Content ID，记录风险或换曲。拒绝提取已有影视/商业游戏原声、素材网站试听水印、盗版资产、未经授权的付费包。若素材需要人工登录/付费，不冒充用户购买、不绕过限制，不把流程卡在下载；用可替代授权资源或原创占位。

## 4. 资产落地与验收证据
按照现有项目目录调整，建议组织方式：
```text
assets/
  vfx/             # 精选纹理、透明序列、atlas
  sfx/             # 施法、命中、格挡、状态、预警、终局
  bgm/             # local loops/stages
  LICENSES/        # 源许可、归属和授权说明
  manifest.json    # 资源元数据、相对路径与用途
presentation/
  recipes/         # spellId -> 阶段 / 动画 / 颜色 / 声音
```
每个外部素材记录：asset_id, local_path, author, source_url, license_name, license_url_or_file, verified_date, modification, sha256（可选）、用途。标注已核验（实际许可文件/页面证据）、候选未验、占位/自制。保留许可文件及需署名信息；即使 CC0 可不署名也建议统一列出来源。manifest 校验所有文件存在、可解码、大小合理；对未下载/失效资源不能伪造来源或路径。不要把模型生成的声音冒充已下载的第三方素材。锁定依赖版本，保留实际素材文件和构建产物，禁止线上 CDN、远程流媒体供现场临时加载。
建议初始预算：精选纹理与 atlas 规模适合当前 GPU，大图集不盲目超过 2048²；短音效 0.1–2秒，持续/音乐独立，压缩可用 OGG/MP3（验证目标浏览器/保留原始许可证）。首选少量可复用资源，具体包体以实际机器测量，不能将预算硬性化为砍掉核心特效。
