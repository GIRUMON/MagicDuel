export type PlayerId = 'red' | 'blue';
export type Faction = 'harry' | 'voldemort';
export type DistanceZone = 'CLOSE' | 'FAR';
export interface DistanceSample { zone: DistanceZone; ratio: number; receivedAtMs: number; source: 'simulation' | 'hardware'; }
export type ManaPolicy = 'SKIP' | 'WAIT';
export type MatchPhase = 'SETUP' | 'RUNNING' | 'PAUSED' | 'FINISHED' | 'ABORTED';
export type MatchMode = 'duel' | 'practice' | 'bot' | 'hardware';
export type Target = 'SELF' | 'OPPONENT';
export type Stacking = 'INDEPENDENT' | 'REFRESH' | 'REPLACE' | 'STACK_VALUE' | 'REJECT';

export type EffectDef =
  | { type: 'damage'; amount: number; interruptPower?: number; bypassShield?: boolean; reflectable?: boolean; shieldDamageMultiplier?: number; retreatOnHit?: boolean }
  | { type: 'retreatCheck'; delayMs: number; ratioThreshold: number; damage: number }
  | { type: 'heal'; amount: number; cleanse?: boolean }
  | { type: 'restoreMana'; amount: number }
  | { type: 'shield'; amount: number; durationMs?: number; nextHit?: boolean; priority?: number; stackKey?: string; stacking?: Stacking; maxStacks?: number; stackLimit?: number }
  | { type: 'reduction'; amount: number; durationMs: number; stackKey?: string; stacking?: Stacking }
  | { type: 'reflect'; ratio: number; maxReflected: number; durationMs: number; charges?: number; stackKey?: string; stacking?: Stacking }
  | { type: 'interrupt'; amount: number; bypassShield?: boolean; chance?: number; force?: boolean }
  | { type: 'applyStatus'; status: StatusEffectDef; target?: Target }
  | { type: 'periodicDamage'; amount: number; intervalMs: number; durationMs: number; stackKey?: string; stacking?: Stacking; maxStacks?: number; initialDelayMs?: number }
  | { type: 'periodicHeal'; amount: number; intervalMs: number; durationMs: number; stackKey?: string; stacking?: Stacking; maxStacks?: number }
  | { type: 'periodicMana'; amount: number; intervalMs: number; durationMs: number; stackKey?: string; stacking?: Stacking; maxStacks?: number }
  | { type: 'dispel'; tags: string[]; target?: Target }
  | { type: 'shieldBreak'; ratio: number };

export type StatusEffectDef =
  | { kind: 'periodicDamage'; label: string; amount: number; intervalMs: number; durationMs: number; tags?: string[]; stackKey?: string; stacking?: Stacking; maxStacks?: number; initialDelayMs?: number }
  | { kind: 'periodicHeal'; label: string; amount: number; intervalMs: number; durationMs: number; tags?: string[]; stackKey?: string; stacking?: Stacking; maxStacks?: number }
  | { kind: 'periodicMana'; label: string; amount: number; intervalMs: number; durationMs: number; tags?: string[]; stackKey?: string; stacking?: Stacking; maxStacks?: number }
  | { kind: 'stability'; label: string; amount: number; durationMs: number; tags?: string[]; stackKey?: string; stacking?: Stacking; multiplier?: number };

export interface PresentationDef {
  category: 'attack' | 'defense' | 'recovery' | 'control' | 'utility';
  color: string;
  glyph: string;
}

export interface SpellDef {
  id: string;
  name: string;
  incantation: string;
  aliases?: string[];
  kind: 'active' | 'passive';
  tags: string[];
  base?: boolean;
  faction?: Faction;
  validDistances?: DistanceZone[];
  manaCost?: number;
  castMs?: number;
  cooldownMs?: number;
  interruptedCooldownMs?: number;
  stability?: number;
  effects: EffectDef[];
  unlock: string;
  description: string;
  presentation?: PresentationDef;
}

export interface PassiveModifiers {
  hpPerMana?: number;
  manaRegenMultiplier?: number;
  stabilityAdd?: number;
  shieldMultiplier?: number;
  cooldownMultiplier?: number;
  cooldownMultiplierSpells?: string[];
}

export interface PassiveDef {
  id: string;
  name: string;
  description: string;
  modifiers: PassiveModifiers;
}

export interface PlayerConfig {
  activeLoadout: string[];
  passiveLoadout: string[];
  manaPolicy: ManaPolicy;
}

export interface EngineConfig {
  configVersion: string;
  tickMs: number;
  maxHp: number;
  maxMp: number;
  maxActiveSpells: number;
  maxPassives: number;
  recovery: { casting: number; waiting: number; idle: number };
  storm: {
    recoveryStartMs: number;
    defenseStartMs: number;
    lethalStartMs: number;
    recoveryScales: [number, number, number, number];
    healScales: [number, number, number, number];
    shieldScales: [number, number, number, number];
    baseDps: number;
    dpsRampPerSecond: number;
  };
  minConfidence: number;
  lowHpThreshold: number;
  lowMpThreshold: number;
  distance?: { staleMs: number; autoPause: boolean; retreatRatioThreshold: number; retreatDamage: number; retreatDelayMs: number };
  wave?: { enabled: boolean; pressWindowMs: number; durationMs: number };
}

export interface CastCommand {
  commandId: string;
  matchId: string;
  playerId: PlayerId;
  spellId: string;
  sourceId: string;
  sourceSeq: number;
  confidence?: number;
  mode?: MatchMode;
  transcript?: string;
  /** Optional estimated match-clock input time, used only for simultaneous-wave matching. */
  inputAtMs?: number;
  /** Optional motion result bound to this single cast. Invalid values are ignored. */
  motion?: unknown;
}

export type RejectReason =
  | 'INVALID_MESSAGE' | 'WRONG_MATCH' | 'MATCH_NOT_RUNNING' | 'UNKNOWN_PLAYER'
  | 'UNKNOWN_SPELL' | 'NOT_EQUIPPED' | 'MODE_MISMATCH' | 'LOW_CONFIDENCE'
  | 'STALE_SEQUENCE' | 'WRONG_FACTION' | 'CAST_CONFLICT' | 'COOLDOWN_ACTIVE';

export interface CastAck {
  commandId: string;
  accepted: boolean;
  reason?: RejectReason;
  queueEntryId?: string;
  gameTimeMs: number;
}

export interface QueueEntrySnapshot {
  id: string;
  spellId: string;
  state: 'QUEUED' | 'CASTING' | 'WAIT_COOLDOWN' | 'WAIT_MANA' | 'WAIT_WAVE';
}

export interface CurrentCastSnapshot {
  spellId: string;
  startedAtMs: number;
  completesAtMs: number;
  disturbance: number;
  stability: number;
  quality?: number;
  qualityTier?: 'BASE' | 'PERFECT';
}

export interface StatusSnapshot {
  id: string;
  kind: string;
  label: string;
  sourceSpellId: string;
  value: number;
  ratio?: number;
  charges?: number;
  capRemaining?: number;
  expiresAtMs: number | null;
  nextTickAtMs?: number;
  tags: string[];
  stabilityMultiplier?: number;
  priority: number;
}

export interface PlayerSnapshot {
  playerId: PlayerId;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  manaPolicy: ManaPolicy;
  activeLoadout: string[];
  passiveLoadout: string[];
  state: 'IDLE' | 'CASTING' | 'WAIT_COOLDOWN' | 'WAIT_MANA' | 'WAIT_WAVE' | 'DEAD';
  queue: QueueEntrySnapshot[];
  currentCast: CurrentCastSnapshot | null;
  cooldowns: { spellId: string; remainingMs: number }[];
  statuses: StatusSnapshot[];
  stats: {
    damageDealt: number;
    damageTaken: number;
    healed: number;
    castsCompleted: number;
    castsInterrupted: number;
    castsSkipped: number;
  };
}

export interface GameSnapshot {
  protocolVersion: '0.1';
  configVersion: string;
  matchId: string;
  mode: MatchMode;
  seed: number;
  timeMs: number;
  phase: MatchPhase;
  stormStage: number;
  winner: PlayerId | 'draw' | null;
  distance: DistanceSample | null;
  retreatWarning: { target: PlayerId; dueAtMs: number } | null;
  players: Record<PlayerId, PlayerSnapshot>;
}

export type GameEventType =
  | 'MATCH_STARTED' | 'MATCH_PAUSED' | 'MATCH_RESUMED' | 'MATCH_ENDED' | 'MATCH_ABORTED'
  | 'WAVE_STARTED' | 'WAVE_RESOLVED' | 'WAVE_UNRESOLVED' | 'SPELL_WAVE_LOSS'
  | 'SPELL_QUEUED' | 'CAST_STARTED' | 'WAIT_COOLDOWN' | 'WAIT_MANA' | 'SPELL_RESOLVED'
  | 'SPELL_INTERRUPTED' | 'CAST_SKIPPED' | 'DAMAGE_APPLIED' | 'SHIELD_BROKEN'
  | 'REFLECT_TRIGGERED' | 'HEAL_APPLIED' | 'MANA_RESTORED' | 'STATUS_APPLIED'
  | 'STATUS_EXPIRED' | 'STORM_STAGE_CHANGED' | 'LOW_HP_ENTER' | 'LOW_HP_EXIT'
  | 'LOW_MANA_ENTER' | 'LOW_MANA_EXIT'
  | 'INVALID_DIST' | 'DISTANCE_UNKNOWN' | 'DISTANCE_RESTORED' | 'RETREAT_WARNING'
  | 'RETREAT_CHECK_SUCCEEDED' | 'RETREAT_CHECK_CANCELED' | 'PERFECT_RELEASE';

export interface GameEvent {
  eventId: string;
  seq: number;
  timeMs: number;
  type: GameEventType;
  playerId?: PlayerId;
  payload: Record<string, unknown>;
}
