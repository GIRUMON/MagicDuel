import type { EngineConfig, PassiveDef, SpellDef, StatusEffectDef, EffectDef } from './types.js';
import { DEFAULT_CONFIG } from './spells.js';

const FORBIDDEN_TAGS = new Set(['silence', 'slow', 'haste', 'queue_control', 'queue_modify', 'element_counter']);

function assertFinite(value: unknown, label: string): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be finite`);
}

function validateStatus(status: StatusEffectDef, spellId: string): void {
  assertFinite(status.amount, `${spellId}.status.amount`);
  if (status.amount < 0 && status.kind !== 'stability') throw new Error(`${spellId}: status amount cannot be negative`);
  if ('intervalMs' in status) {
    assertFinite(status.intervalMs, `${spellId}.status.intervalMs`);
    if (status.intervalMs <= 0) throw new Error(`${spellId}: status interval must be positive`);
  }
  assertFinite(status.durationMs, `${spellId}.status.durationMs`);
  if (status.durationMs <= 0) throw new Error(`${spellId}: status duration must be positive`);
  if (status.tags?.some((tag) => FORBIDDEN_TAGS.has(tag))) throw new Error(`${spellId}: forbidden status tag`);
}

function validateEffect(effect: EffectDef, spellId: string, maxMp: number, tickMs: number): void {
  switch (effect.type) {
    case 'damage':
      assertFinite(effect.amount, `${spellId}.damage`);
      if (effect.amount < 0) throw new Error(`${spellId}: damage cannot be negative`);
      if (effect.interruptPower !== undefined) assertFinite(effect.interruptPower, `${spellId}.interruptPower`);
      break;
    case 'heal':
    case 'restoreMana':
      assertFinite(effect.amount, `${spellId}.${effect.type}`);
      if (effect.amount < 0) throw new Error(`${spellId}: amount cannot be negative`);
      break;
    case 'shield':
      assertFinite(effect.amount, `${spellId}.shield`);
      if (effect.amount <= 0) throw new Error(`${spellId}: shield must be positive`);
      if (effect.durationMs !== undefined && effect.durationMs <= 0) throw new Error(`${spellId}: shield duration must be positive`);
      if (effect.maxStacks !== undefined && effect.maxStacks < 1) throw new Error(`${spellId}: maxStacks must be >= 1`);
      break;
    case 'reduction':
      assertFinite(effect.amount, `${spellId}.reduction`);
      if (effect.amount < 0 || effect.amount > 1) throw new Error(`${spellId}: reduction must be in [0,1]`);
      if (effect.durationMs <= 0) throw new Error(`${spellId}: reduction duration must be positive`);
      break;
    case 'reflect':
      assertFinite(effect.ratio, `${spellId}.reflect.ratio`);
      assertFinite(effect.maxReflected, `${spellId}.reflect.maxReflected`);
      if (effect.ratio < 0 || effect.ratio > 1 || effect.maxReflected < 0 || effect.durationMs <= 0) throw new Error(`${spellId}: invalid reflect values`);
      break;
    case 'interrupt':
      assertFinite(effect.amount, `${spellId}.interrupt`);
      if (effect.amount < 0) throw new Error(`${spellId}: interrupt cannot be negative`);
      if (effect.chance !== undefined && (effect.chance < 0 || effect.chance > 1)) throw new Error(`${spellId}: invalid interrupt chance`);
      break;
    case 'applyStatus':
      validateStatus(effect.status, spellId);
      break;
    case 'periodicDamage':
    case 'periodicHeal':
    case 'periodicMana':
      assertFinite(effect.amount, `${spellId}.${effect.type}`);
      if (effect.amount < 0 || effect.intervalMs <= 0 || effect.durationMs <= 0) throw new Error(`${spellId}: invalid periodic effect`);
      break;
    case 'dispel':
      if (!Array.isArray(effect.tags) || effect.tags.length === 0) throw new Error(`${spellId}: dispel requires tags`);
      break;
    case 'shieldBreak':
      assertFinite(effect.ratio, `${spellId}.shieldBreak`);
      if (effect.ratio < 0 || effect.ratio > 1) throw new Error(`${spellId}: shieldBreak must be in [0,1]`);
      break;
    default: {
      throw new Error(`${spellId}: unsupported effect`);
    }
  }
  void maxMp;
  void tickMs;
}

export function validateConfig(config: EngineConfig): void {
  if (!Number.isInteger(config.tickMs) || config.tickMs <= 0) throw new Error('tickMs must be a positive integer');
  if (config.maxHp <= 0 || config.maxMp <= 0) throw new Error('max HP/MP must be positive');
  if (!Number.isInteger(config.maxActiveSpells) || config.maxActiveSpells < 1) throw new Error('maxActiveSpells must be positive');
  if (!Number.isInteger(config.maxPassives) || config.maxPassives < 0) throw new Error('maxPassives must be non-negative');
  if (config.wave && (typeof config.wave.enabled !== 'boolean' || !Number.isInteger(config.wave.pressWindowMs) || config.wave.pressWindowMs < 0 || !Number.isInteger(config.wave.durationMs) || config.wave.durationMs <= 0)) throw new Error('wave timing must use non-negative integer milliseconds');
  for (const rate of Object.values(config.recovery)) {
    assertFinite(rate, 'recovery rate');
    if (rate < 0) throw new Error('recovery rates cannot be negative');
  }
  const scales = [...config.storm.recoveryScales, ...config.storm.healScales, ...config.storm.shieldScales];
  if (scales.some((scale) => !Number.isFinite(scale) || scale < 0)) throw new Error('storm scales must be non-negative');
}

export class SpellRegistry {
  readonly spells = new Map<string, SpellDef>();
  readonly passives = new Map<string, PassiveDef>();
  readonly version: string;
  private readonly incantations = new Map<string, string>();

  constructor(spells: readonly SpellDef[], passives: readonly PassiveDef[], version = 'starter-0.1') {
    this.version = version;
    for (const spell of spells) this.addSpell(spell, DEFAULT_CONFIG.maxMp, DEFAULT_CONFIG.tickMs);
    for (const passive of passives) this.addPassive(passive);
  }

  addSpell(spell: SpellDef, maxMp = DEFAULT_CONFIG.maxMp, tickMs = DEFAULT_CONFIG.tickMs): void {
    if (!spell.id || this.spells.has(spell.id) || this.passives.has(spell.id)) throw new Error(`Duplicate or invalid spell id: ${spell.id}`);
    if (spell.tags.some((tag) => FORBIDDEN_TAGS.has(tag))) throw new Error(`${spell.id}: forbidden tag`);
    if (spell.kind === 'active') {
      if (spell.manaCost === undefined || spell.castMs === undefined || spell.cooldownMs === undefined || spell.stability === undefined) {
        throw new Error(`${spell.id}: active spells require manaCost/castMs/cooldownMs/stability`);
      }
      assertFinite(spell.manaCost, `${spell.id}.manaCost`);
      assertFinite(spell.castMs, `${spell.id}.castMs`);
      assertFinite(spell.cooldownMs, `${spell.id}.cooldownMs`);
      assertFinite(spell.stability, `${spell.id}.stability`);
      if (spell.manaCost < 0 || spell.manaCost > maxMp) throw new Error(`${spell.id}: manaCost must be in [0,maxMp]`);
      if (spell.castMs < tickMs || !Number.isInteger(spell.castMs)) throw new Error(`${spell.id}: castMs must be an integer >= tickMs`);
      if (spell.cooldownMs < 0 || spell.stability <= 0) throw new Error(`${spell.id}: invalid cooldown/stability`);
      if (spell.interruptedCooldownMs !== undefined && spell.interruptedCooldownMs < 0) throw new Error(`${spell.id}: invalid interrupted cooldown`);
      if (!spell.presentation) throw new Error(`${spell.id}: presentation category is required`);
    } else if (spell.kind === 'passive') {
      throw new Error(`${spell.id}: passives must use PassiveDef`);
    }
    for (const effect of spell.effects) validateEffect(effect, spell.id, maxMp, tickMs);
    for (const text of [spell.incantation, ...(spell.aliases ?? [])]) {
      const key = text.trim().toLocaleLowerCase();
      if (!key) throw new Error(`${spell.id}: empty incantation`);
      const existing = this.incantations.get(key);
      if (existing && existing !== spell.id) throw new Error(`Incantation conflict: ${text}`);
      this.incantations.set(key, spell.id);
    }
    this.spells.set(spell.id, spell);
  }

  addPassive(passive: PassiveDef): void {
    if (!passive.id || this.passives.has(passive.id) || this.spells.has(passive.id)) throw new Error(`Duplicate or invalid passive id: ${passive.id}`);
    for (const [key, value] of Object.entries(passive.modifiers)) {
      if (key === 'cooldownMultiplierSpells') {
        if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) throw new Error(`${passive.id}: invalid cooldown spell list`);
        continue;
      }
      assertFinite(value, `${passive.id}.${key}`);
      if (key !== 'stabilityAdd' && key !== 'shieldMultiplier' && key !== 'manaRegenMultiplier' && key !== 'cooldownMultiplier' && value! < 0) throw new Error(`${passive.id}: invalid modifier`);
    }
    if ((passive.modifiers.manaRegenMultiplier ?? 1) < 0 || (passive.modifiers.shieldMultiplier ?? 1) < 0) throw new Error(`${passive.id}: invalid multiplier`);
    this.passives.set(passive.id, passive);
  }

  resolveTranscript(transcript: string): string | null {
    return this.incantations.get(transcript.trim().toLocaleLowerCase()) ?? null;
  }
}
