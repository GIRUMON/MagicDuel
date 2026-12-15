# 统一事件协议草案

草案版本为 `0.1`，待 A、B 确认。消息是 UTF-8 JSON 对象。模拟 CLI 每行输出一个事件，正式联调的传输方式待定，事件含义独立于传输。

## 公共字段

| 字段 | 含义 |
| --- | --- |
| `version` | 字符串，当前为 `"0.1"` |
| `event_id` | UUID 字符串，事件唯一 ID。同一事件重发时沿用原 ID |
| `type` | `cast`、`battle_state`、`feedback` 或 `device_status` |
| `timestamp` | 事件产生时的 UTC 时间，ISO 8601，带毫秒及 `Z` 后缀 |
| `source` | `perception`、`game` 或 `simulator` |
| `match_id` | 引擎分配的对局 ID。全局设备状态可填 `null` |
| `cast_window_id` | 引擎分配的施法窗口 ID。无关联窗口时填 `null` |
| `payload` | 事件专属 JSON 对象 |

字段均须出现。双方联调时使用引擎分配的 ID。模拟启动示例允许用自定义 ID 生成样本。

## 事件

| 事件 | 发布 → 消费 | 对局与窗口 | 载荷 |
| --- | --- | --- | --- |
| `cast` | 感知或模拟 → 引擎 | 均必填 | `player_id`（`p1` 或 `p2`）、`spell_id`（识别到的咒语 ID）；可选 `confidence`（0–1，具体含义待确认） |
| `battle_state` | 引擎 → 大屏、感知 | 对局必填，有开放窗口时填窗口 ID | `phase`（对局阶段）、`window_closes_at`（开放窗口的 UTC 截止时间，否则为 `null`）、`players`（按玩家 ID 索引的对象，每位玩家含 `hp`）、`winner_id`（未决出单一胜者时为 `null`） |
| `feedback` | 引擎 → 感知、大屏 | 对局必填，关联施法时填窗口 ID | `target`（`p1`、`p2` 或 `screen`）、`effect_id`（效果 ID）、可选 `cast_event_id`（触发该反馈的候选施法事件 ID） |
| `device_status` | 感知或模拟 → 引擎、诊断界面 | 对局可为 `null`，窗口为 `null` | `device_id`（不含硬件序列号的逻辑 ID）、`state`（`connected`、`disconnected` 或 `error`）、可选 `player_id` |

引擎开放窗口后，通过 `battle_state` 发送窗口 ID 和截止时间。感知将识别结果关联到该窗口。引擎根据当前对局、窗口、事件 ID 和规则决定是否接收施法，随后发布权威战况及反馈。时间戳可帮助排查延迟，最终裁定由引擎完成。未知版本和未知事件类型应记录为协议错误，且不得用于状态结算。

## 候选施法示例

```json
{
  "version": "0.1",
  "event_id": "de194e34-b111-4377-8818-8cf023a2bf8a",
  "type": "cast",
  "timestamp": "2026-12-15T06:00:00.125Z",
  "source": "simulator",
  "match_id": "demo-match",
  "cast_window_id": "demo-window",
  "payload": {"player_id": "p1", "spell_id": "demo_spell"}
}
```
