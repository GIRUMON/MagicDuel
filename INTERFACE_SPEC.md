# MagicDuel V1.2 · 双端 WebSocket 契约（继承 V1.1）
V1.2 不改变外部协议、消息名、端口或双方职责；以已有双方确认的实际契约优先，本文件原 V1.1 草案仅作为回归参照。基于队友提供的4种感知→游戏报文。原文 game→perception 未提供，下面为**建议补充**，必须与队友对齐；不要把草案当成已完成联调。保留其最小字段和大写 type，不另建互斥旧协议。若 V1.0 已实现内部事件总线，用 adapter 映射，不重写引擎。

## 1. 传输与会话
- 建议本地/LAN WebSocket JSON UTF-8；开发默认 game bridge 监听 127.0.0.1:8765（可配置，仅提案；若队友已有服务器/端口则复用并记录拓扑）。局域网需要时显式绑定地址、限定可信设备；不暴露公网。视频独立媒体通道；不要把 base64 视频塞控制通道。
- P1=哈利派、P2=伏地魔派，由开局绑定保持稳定，不随画面左右移动交换。所有 JSON 消息独立发送，不含 JS 注释。
- 游戏权威时间、matchId 与玩家状态。感知端捕获 ts 仅用于诊断；游戏按接受时刻排入队列，不回滚。推荐每个施法消息携带 match_id、event_id、seq；同一消息重发使用同一 event_id；一个玩家的多个咒语按实际确认顺序发送。
- 兼容原始最小 MVP 报文作本机演示，缺 event_id 时无法保证可靠重传幂等，缺 match_id 无法充分识别迟到旧局事件。正式联调应补齐；如果遗留端无法补齐，重开前清空采集/待处理任务并重建连接，明确降低可靠性，禁止盲重发。不要用固定的短时间窗口吞掉玩家合法重复吟唱。

## 2. 感知 → 游戏（队友原始四种消息）
### SPELL_CAST：稳定识别结果，提交咒语
最小：
```json
{"type":"SPELL_CAST","player":"P1","spell_id":"expelliarmus","ts":1734420000123}
```
推荐增强（双方确认）：
```json
{"type":"SPELL_CAST","player":"P1","spell_id":"expelliarmus","ts":1734420000123,"match_id":"duel-001","event_id":"p1-0007","seq":7,"ptt_id":"p1-003"}
```
- PTT 按下开始采集、松开提交 ASR；只发送最终稳定结果，禁止 partial 重复入队。游戏允许松开后才收到 SPELL_CAST，不要求接收当刻 PTT=true。
- 阵营词表 disjoint，P1=stupify/protego/expelliarmus/episkey；P2=incendio/crucio/dark_mist/avada。游戏二次鉴权，不允许对方咒语、未知词或非法身份。确认玩家身份的职责仍在感知端。
- 同一次 PTT 可以识别多个词，若感知支持须按顺序单独发事件（可复用 ptt_id 但 event_id 不同）；MVP 30秒教学建议一按一咒，不能因此给队列加长度限制。
- 单麦两个玩家同时按 PTT 时，词表能帮助分阵营，但**不能保证重叠语音解混，也不能仅凭词表判断是谁在喊**。一个 PTT 活跃时，以扳机持有者为候选玩家，只匹配己方词；双方 active 且语音重叠时只在可可靠归属时发送，否则提示重念，不能编造事件。采集窗口与词表交叉校验，防误归属；两手机独立音频是队友备选，底层引擎仍允许同时提交。感知侧负责串台/降级处理，不靠游戏规则制造固定回合。若后续增强 ptt_id，需与已知采集会话对应，不因识别延迟错拒合法结果。

### DISTANCE_ZONE：全局距离，约10 Hz
```json
{"type":"DISTANCE_ZONE","zone":"MID","ratio":0.45}
```
zone 枚举 CLOSE/MID/FAR；ratio 默认源画面两人横向距离除以源画面宽度，范围[0,1]；实际点位、尺度、阈值、平滑/滞回在感知端校准，不能把投影距离误当物理米数。游戏不重新根据 ratio 分类；ratio 用于除你武器检查。建议附 ts、seq；监控逆序与数据过期，乱序拒绝。没有可靠双人定位时可发 {"type":"DISTANCE_ZONE","zone":null,"ratio":null} 或停止发送，不能发虚假区间。
工程默认 staleMs=500（约5帧，待实测）。真实模式开局前必须收到有效距离；短丢帧保持最近值、过期明显标记 UNKNOWN，管理员暂停或显式切模拟模式（建议默认自动故障暂停；恢复需确认，不继续误罚/无声切换）。在模拟模式键盘1/2/3生成同语义数据，使用持久在线模拟值，不因没有10Hz硬件帧失效。

### WAND_POS：演出定位
```json
{"type":"WAND_POS","player":"P1","x":0.25,"y":0.60}
```
默认从原始未镜像源画面归一化，左上原点，x/y ∈ [0,1]。建议附 mirrored:false、frame_width、frame_height、frame_id 或 ts；视频横向镜像时对坐标只变换一次。丢失发 x/y:null 或停止发送，建议500ms过期后回归固定发射点。不可用坐标不影响规则，不能错误指定受击或阵营归属。

### PTT_STATE：说话状态，仅控制采集语义/音量
```json
{"type":"PTT_STATE","player":"P1","active":true}
{"type":"PTT_STATE","player":"P1","active":false}
```
可附 match_id、ptt_id、seq。任一 active 音量下降70%；都松开恢复。断连/暂停/重开清理；长时间异常 active 由设备状态/心跳容错，不影响战斗中正常的长按。游戏端不直接录音，也不把 active 当成施法成功。

## 3. 游戏 → 感知（补充草案，供队友确认）
统一消息带 type、player（若适用）、match_id、event_id（瞬时事件）、game_time_ms。建议最小实现如下：
```json
{"type":"CAST_ACK","player":"P1","spell_id":"expelliarmus","accepted":true,"command_id":"p1-0007","match_id":"duel-001","game_time_ms":15800}
{"type":"FEEDBACK","player":"P1","event":"INVALID_DIST","priority":"normal","match_id":"duel-001","event_id":"f-12","game_time_ms":15900}
{"type":"FEEDBACK","player":"P2","event":"SPELL_INTERRUPTED","priority":"high","match_id":"duel-001","event_id":"f-13","game_time_ms":16500}
{"type":"PLAYER_STATE","player":"P1","hp":74,"max_hp":100,"mp":18,"max_mp":100,"low_hp":false,"low_mp":true,"cast_state":"CASTING","match_id":"duel-001","game_time_ms":17000}
{"type":"MATCH_STARTED","match_id":"duel-001","mode":"hardware","players":{"P1":"harry","P2":"voldemort"}}
{"type":"MATCH_ENDED","match_id":"duel-001","winner":"P1","reason":"HP_ZERO"}
{"type":"MATCH_RESET","old_match_id":"duel-001","match_id":"duel-002"}
```
- CAST_ACK 仅确认入队/拒绝，不是技能生效。失败 reason：UNKNOWN_SPELL/WRONG_FACTION/INVALID_PLAYER/WRONG_MATCH/DUPLICATE/INVALID_SEQ/NOT_RUNNING/INVALID_MESSAGE 等；重复消息返回同一结果，不重复入队。INVALID_DIST 是已入队后的执行事件，非入队拒绝；CAST_SKIPPED_MANA 也是执行事件。
- FEEDBACK 事件至少支持 SPELL_RESOLVED（成功）、SPELL_INTERRUPTED、INVALID_DIST（哑火短震）、CAST_SKIPPED_MANA、DAMAGE_APPLIED、SHIELD_BROKEN、REFLECT_TRIGGERED、RETREAT_WARNING、STORM_STAGE_CHANGED、MATCH_WON/MATCH_LOST/MATCH_DRAW。游戏按事件发布，设备可以选择支持的子集。可附 intensity/priority/duration_ms/spell_id；不得要求设备 RGB 或控制光剑独立开关。
- PLAYER_STATE 为可重建常态而非高频震动触发，建议状态变化+低频同步；重连必须收到最新状态。四颗LED约每损失25%最大HP熄一颗，默认 hp>0 时 ceil(4×hp/maxHP)，HP=0全灭；例如75→3、50→2、25→1、0→0，不表示施法类别。低HP、低MP分别低于或等于20%时警报（阈值可配置，退出滞回暂定5%）。低HP高频间歇、低MP低频间歇；事件震动短时优先于持续预警，终局/故障优先最高。设备端自行映射到安全可用的 HD rumble。
- 可选 MATCH_PAUSED / MATCH_RESUMED / MATCH_ABORTED、DEVICE_STATUS、HELLO/HELLO_ACK、HEARTBEAT、SNAPSHOT；真实联调至少有连接状态、开局/重开消息、断连清理及能力确认。GAME_STATE 不要求硬件知道战斗公式。
- 统一 P1/P2 状态复用同一个 authority snapshot；反馈应去重，重连不重放过期事件。收到比赛结束/重置停止持续警报、清除旧反馈。API 不传原始录音或声纹给游戏端。

## 4. 对齐检查（双方联调前必须确认）
1. WS 谁是 server、实际地址/端口、是否需要协议版本和事件 ID；双方兼容最小报文，确认增强字段。
2. PTT 与识别顺序、单麦重叠处理、错阵营拒绝、两手机备份；测 P50/P95 从松开到 SPELL_CAST 到入队的延迟、误识别、归属正确率。
3. zone 的分档阈值/滞回和 ratio 定义，固定相机移动或丢帧如何告警；除你武器阈值现场校准，安全边界内实测。
4. 视频接法、镜像标志、坐标映射、断流降级。拍摄方向/画面左右不能替代玩家ID。
5. FEEDBACK/PLAYER_STATE 的字段和事件名、LED四档、震动能力；局号及重复/旧局过滤。将协议确认结果写入仓库，不把这些假设隐藏成已确认事实。

## 5. V1.2 演出消费约定（仅内部，不新增外部报文）
- 已有 SPELL_CAST 仅请求入队；CAST_ACK 仅入队确认。不要拿这两个消息驱动成功施法和伤害。蓄力/命中/打断由已有权威业务事件触发。
- DISTANCE_ZONE 的规则用法保持不变，左/右四招高亮根据当前游戏状态；不得用渲染端推测的距离替代硬件或原模拟输入。
- WAND_POS 只消费已有标准，插值、防抖、过期退回固定点皆为演出能力，不能修改真实消息或判定；HUD 不新增玩家追踪身份。
- PTT_STATE 保持双玩家布尔/集合语义，传给原生音频 ducking；不引入新采集条件、不调整感知端。所有 BGM 与非关键SFX gain×0.3，关键警报独立。
- FEEDBACK/PLAYER_STATE 等已有回传照旧。音视频特效不产生额外设备请求，不令设备等待动画，不把 RGB 或光剑控制加入协议。新增内部 presentation cues 可由已有事件映射，不能标成感知协议。
