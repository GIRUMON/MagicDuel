import { MatchEngine } from '../engine/engine.js';
import { SpellRegistry } from '../engine/registry.js';
import type { EffectDef, GameSnapshot, SpellDef } from '../engine/types.js';

export type RhythmSegment = 'short' | 'long';
export interface LabFeatures {
  rhythm: RhythmSegment[];
  pausesMs?: number[];
  seed?: number;
}

export interface BetaDefinition {
  id: string;
  name: string;
  rule: string;
  description: string;
  features: LabFeatures;
  spell: SpellDef;
}

export interface BetaCastResult {
  snapshot: GameSnapshot;
  events: string[];
}

const RULES: Record<string, { name: string; description: string; effects: EffectDef[] }> = {
  'short-long': { name: '短长·焰芯', description: '短短长音的对照规则：基础攻击强化。', effects: [{ type: 'damage', amount: 20, interruptPower: 15 }] },
  'long-short': { name: '长短·薄膜', description: '长短节奏生成一次性护盾。', effects: [{ type: 'shield', amount: 25, durationMs: 4000, nextHit: true }] },
  'short-short-long': { name: '短短长·裂响', description: '三段节奏生成高伤害与独立干扰。', effects: [{ type: 'damage', amount: 35 }, { type: 'interrupt', amount: 20, force: true }] },
  'long-long': { name: '长长·回响', description: '双长音生成恢复效果。', effects: [{ type: 'heal', amount: 20 }] },
  'short-short': { name: '短短·涌泉', description: '双短音生成魔力恢复。', effects: [{ type: 'restoreMana', amount: 15 }] },
};

function hash(value: string): string {
  let result = 2166136261;
  for (let index = 0; index < value.length; index++) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return (result >>> 0).toString(16).padStart(8, '0');
}

/** Deterministic, isolated Beta generator. It never writes the formal registry or loadout. */
export class BetaLab {
  private counter = 0;
  private engine: MatchEngine | null = null;
  private definition: BetaDefinition | null = null;
  private sequence = 0;

  generate(features: LabFeatures): BetaDefinition {
    if (!Array.isArray(features.rhythm) || features.rhythm.length < 2 || features.rhythm.length > 8) throw new Error('节奏需要 2–8 个长短音段');
    if (features.rhythm.some((segment) => segment !== 'short' && segment !== 'long')) throw new Error('只支持 short / long');
    if (features.pausesMs?.some((pause) => !Number.isFinite(pause) || pause < 0 || pause > 5000)) throw new Error('停顿必须在 0–5000ms');
    const signature = features.rhythm.join('-');
    const rule = RULES[signature];
    if (!rule) throw new Error('暂不支持该节奏组合');
    const seed = features.seed ?? 1;
    const id = `beta_${hash(`${signature}:${seed}`)}`;
    const spell: SpellDef = {
      id,
      name: rule.name,
      incantation: `实验音轨 ${signature}`,
      kind: 'active',
      tags: ['beta', 'experimental'],
      manaCost: 0,
      castMs: 500,
      cooldownMs: 0,
      stability: 100,
      effects: structuredClone(rule.effects),
      unlock: 'beta_only',
      description: rule.description,
      presentation: { category: rule.effects.some((effect) => effect.type === 'damage') ? 'attack' : 'utility', color: '#c792ff', glyph: '✧' },
    };
    this.definition = { id, name: rule.name, rule: `beta-rules-0.1:${signature}`, description: rule.description, features: structuredClone(features), spell };
    return this.definition;
  }

  cast(): BetaCastResult {
    if (!this.definition) throw new Error('先生成一个实验魔咒');
    const registry = new SpellRegistry([this.definition.spell], [], `beta-${this.definition.id}`);
    const matchId = `lab-${Date.now()}-${++this.counter}`;
    this.engine = new MatchEngine({ matchId, mode: 'practice', seed: this.definition.features.seed ?? 1, registry });
    this.engine.start({
      red: { activeLoadout: [this.definition.id], passiveLoadout: [], manaPolicy: 'WAIT' },
      blue: { activeLoadout: [], passiveLoadout: [], manaPolicy: 'WAIT' },
    });
    const ack = this.engine.submit({
      commandId: `lab-cmd-${++this.sequence}`, matchId, playerId: 'red', spellId: this.definition.id,
      sourceId: 'lab-simulator', sourceSeq: this.sequence, confidence: 1, mode: 'practice',
    });
    if (!ack.accepted) throw new Error(`Beta cast rejected: ${ack.reason}`);
    this.engine.advanceTo(0);
    const snapshot = this.engine.advanceTo(1000);
    return { snapshot, events: this.engine.events.map((event) => `${event.timeMs}ms ${event.type} ${event.playerId ?? ''}`.trim()) };
  }
}
