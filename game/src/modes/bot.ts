import type { MatchEngine } from '../engine/engine.js';
import type { GameSnapshot, PlayerId } from '../engine/types.js';

export interface BotOptions {
  playerId: PlayerId;
  reactionMs?: number;
  maxQueued?: number;
  seed?: number;
  /** Explicit demo handicap: same rules/input path, but only uses the basic attack. */
  simple?: boolean;
}

interface BotState {
  nextDecisionAt: number;
  sequence: number;
  randomState: number;
}

/** Rule-based bot: reads only the public snapshot and submits through MatchEngine.submit. */
export class RuleBot {
  readonly playerId: PlayerId;
  private readonly reactionMs: number;
  private readonly maxQueued: number;
  private readonly simple: boolean;
  private state: BotState;

  constructor(options: BotOptions) {
    this.playerId = options.playerId;
    this.reactionMs = options.reactionMs ?? 500;
    this.maxQueued = options.maxQueued ?? 3;
    this.simple = options.simple ?? false;
    this.state = { nextDecisionAt: 0, sequence: 0, randomState: options.seed ?? 17 };
  }

  update(engine: MatchEngine, snapshot: GameSnapshot = engine.snapshot()): void {
    if (snapshot.phase !== 'RUNNING' || snapshot.timeMs < this.state.nextDecisionAt) return;
    this.state.nextDecisionAt = snapshot.timeMs + this.reactionMs;
    const me = snapshot.players[this.playerId];
    const opponent = snapshot.players[this.playerId === 'red' ? 'blue' : 'red'];
    if (me.hp <= 0 || me.queue.length >= this.maxQueued) return;

    const queued = new Set(me.queue.map((entry) => entry.spellId));
    const cooldown = new Map(me.cooldowns.map((entry) => [entry.spellId, entry.remainingMs]));
    const canQueue = (spellId: string, manaCost: number): boolean => {
      const spell = engine.registry.spells.get(spellId);
      return Boolean(spell && spell.kind === 'active' && (spell.base || me.activeLoadout.includes(spellId)) && !queued.has(spellId) && (cooldown.get(spellId) ?? 0) <= 0 && me.mp >= manaCost);
    };
    const submit = (spellId: string): boolean => {
      const ack = engine.submit({
        commandId: `bot-${engine.matchId}-${this.playerId}-${++this.state.sequence}`,
        matchId: engine.matchId,
        playerId: this.playerId,
        spellId,
        sourceId: `bot-${this.playerId}`,
        sourceSeq: this.state.sequence,
        confidence: 1,
        mode: engine.mode,
      });
      return ack.accepted;
    };

    const mvp = this.playerId === 'red'
      ? ['stupify', 'protego', 'expelliarmus', 'episkey']
      : ['incendio', 'crucio', 'dark_mist', 'avada'];
    const isMvp = mvp.every((id) => me.activeLoadout.includes(id));
    const distance = engine.distanceStatus().zone;
    const zoneAllows = (id: string): boolean => {
      const valid = engine.registry.spells.get(id)?.validDistances;
      return !valid || (distance !== null && valid.includes(distance));
    };
    const baseCanQueue = canQueue;
    const available = (id: string): boolean => isMvp ? baseCanQueue(id, engine.registry.spells.get(id)?.manaCost ?? 0) && zoneAllows(id) : baseCanQueue(id, 0);
    const choose = (id: string): boolean => available(id) && submit(id);
    if (isMvp) {
      if (this.simple) { if (choose('stupify')) return; return; }
      if (this.playerId === 'blue') {
        if (!me.statuses.some((status) => status.kind === 'reduction') && choose('dark_mist')) return;
        const enemyReflect = opponent.statuses.some((status) => status.kind === 'reflect');
        const enemyShield = opponent.statuses.some((status) => status.kind === 'shield');
        if ((enemyReflect || enemyShield) && choose('incendio')) return;
        if (!enemyReflect && choose('avada')) return;
        if (opponent.currentCast && choose('crucio')) return;
        if (choose('incendio')) return;
        if (choose('avada')) return;
        return;
      }
      // Demo bot leaves healing to human tactical judgement instead of maximizing uptime.
      if (opponent.currentCast?.spellId === 'avada' && choose('expelliarmus')) return;
      if (opponent.currentCast && choose('expelliarmus')) return;
      if (!me.statuses.some((status) => status.kind === 'shield') && choose('protego')) return;
      if (choose('stupify')) return;
      return;
    }

    // Stabilize before committing to a long cast when the opponent can threaten it.
    if (opponent.currentCast && me.currentCast && me.currentCast.completesAtMs - snapshot.timeMs > 2000 && canQueue('focus', 15)) {
      if (submit('focus')) return;
    }
    if (me.hp <= 45 && canQueue('heal', 25)) {
      if (submit('heal')) return;
    }
    if (me.mp <= 30 && canQueue('mana_restore', 0)) {
      if (submit('mana_restore')) return;
    }
    const enemyShield = opponent.statuses.some((status) => status.kind === 'shield');
    if (enemyShield && canQueue('shield_break', 20)) {
      if (submit('shield_break')) return;
    }
    const hasDefense = me.statuses.some((status) => status.kind === 'shield' || status.kind === 'reduction' || status.kind === 'reflect');
    if (!hasDefense && canQueue('flash_shield', 10)) {
      if (submit('flash_shield')) return;
    }
    if (opponent.currentCast && opponent.currentCast.completesAtMs - snapshot.timeMs <= 2200 && canQueue('mind_shock', 18)) {
      if (submit('mind_shock')) return;
    }
    if (opponent.statuses.some((status) => status.tags.includes('negative')) && canQueue('cleanse', 15)) {
      if (submit('cleanse')) return;
    }
    if (canQueue('quick_fire', 10)) {
      if (submit('quick_fire')) return;
    }
    // Deterministic varied follow-up without hidden information or rule bypasses.
    this.state.randomState = (this.state.randomState + 0x6d2b79f5) >>> 0;
    let random = this.state.randomState;
    random = Math.imul(random ^ (random >>> 15), random | 1);
    random ^= random + Math.imul(random ^ (random >>> 7), random | 61);
    const roll = ((random ^ (random >>> 14)) >>> 0) / 4294967296;
    if (roll < 0.25 && canQueue('fire_storm', 45)) {
      if (submit('fire_storm')) return;
    }
    if (canQueue('corrosion', 18)) {
      if (submit('corrosion')) return;
    }
  }
}
