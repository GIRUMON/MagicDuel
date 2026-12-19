# MagicDuel · 魔法对决

MagicDuel 是一个 72 小时双人黑客松项目。玩家面对面挥动魔杖、喊出咒语，由感知模块识别施法意图。Joy-Con 提供个人震动反馈，公共大屏展示战况和魔法特效。游戏端已支持键盘模拟和 Bot 对战，真机联调待验收。

## 游戏端启动

进入 `game` 目录，首次运行 `npm ci`，然后运行 `npm run dev`。操作方式见[游戏说明](game/README.md)，试演结果见 [V1.3 验证记录](game/V13_VALIDATION.md)。

## 无硬件启动

在仓库根目录使用 Python 3.9 或更新版本，无需安装第三方包。

```powershell
python -m perception.simulator cast --match-id demo-match --window-id demo-window --player p1 --spell demo_spell
python -m perception.simulator device-status --device-id demo-camera --state disconnected
python -m unittest discover -s tests -v
```

每次模拟命令向标准输出写一行 JSON。游戏端可以逐行解析，或在 Python 中直接导入 `perception.simulator` 的事件构造函数。联调时传入游戏端当前的对局和施法窗口 ID，示例中的 ID 和咒语名只供模拟。本阶段未实现正式游戏入口。

## Joy-Con 原项目

原项目在家用电脑，当前仓库的 `perception/joycon/` 已预留迁入位置。取得原件后保留子目录布局、原 README、TEST 和启动方式，再按原 README 安装依赖和启动。当前工作区没有可运行的手柄入口。历史实测与待验收项目见 [进度](docs/PROGRESS.md)。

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

## MagicDuel V1.2 · 视听演出增量交接包
面向现有 dev/game。V1.2 是演出升级，不是新版规则、重写引擎或更换技术栈。此包保留 V1.1 权威玩法和协议用于回归，自身未实测游戏代码或硬件。优先实现3个代表性魔咒、比较Canvas2D与PixiJS、使用现成授权素材，再完成八招和现场节奏。

| 文件 | 用途 |
|---|---|
| GAME_DESIGN.md | V1.1 完整玩法基线＋V1.2 演出边界 |
| TECHNICAL_SPEC.md | 权威引擎边界、渲染接口、坐标、时序、音频；旧规则只供回归 |
| PRESENTATION_SPEC.md | 八招视觉与声音、三招PoC、整场演出节奏 |
| ASSET_CATALOG.md | 可复用模块与素材候选、许可与落地规范 |
| INTERFACE_SPEC.md | 继承V1.1外部协议、V1.2只读演出消费 |
| DEVELOPMENT_PLAN.md | 渲染选型验收门、20项演出回归 |
| AGENTS.md | Codex设计原则和修改权限 |
| CHANGELOG.md | 变更与工程默认/待实测 |
| CODEX_START.md | 主开发提示词（你自己的Codex，首选直接执行） |
| CODEX_ASSET_SYNC.md | 可选素材与演出专项提示词，同一分支顺序执行 |
| CODEX_VALIDATION.md | 可选独立验收提示词，主开发后实际执行 |

使用：解压到项目的文档目录（已有 AGENTS.md 合并约束，不覆盖）；归档旧版冲突提示词并明确 V1.2只覆盖演出。给 dev/game Codex 发 CODEX_START.md 全文或让它读后直接执行；它应尽可能完成素材、实现、验证一轮闭环。专项和验收词只是用于主任务中未完成的部分，不要求另外开代理并行改同一文件。感知队友继续按已确认 V1.1 契约工作，V1.2无需重新开发其感知系统。
