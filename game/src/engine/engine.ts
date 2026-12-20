import { SeededRandom } from './rng.js';
import { normalizeShortMotion, rewardSpell, scoreMotionWindow, type MotionSample, type MotionScore } from './motion.js';
import type { SpellRegistry } from './registry.js';
import { validateConfig } from './registry.js';
import { DEV_LOADOUT, DEFAULT_CONFIG } from './spells.js';
import type {
  CastAck, CastCommand, CurrentCastSnapshot, EffectDef, EngineConfig, GameEvent,
  GameEventType, GameSnapshot, ManaPolicy, MatchMode, MatchPhase, PassiveDef,
  PlayerConfig, PlayerId, PlayerSnapshot, QueueEntrySnapshot, RejectReason,
  SpellDef, StatusEffectDef, DistanceSample, DistanceZone, StatusSnapshot,
} from './types.js';

interface QueueEntry {
  id: string;
  spellId: string;
  state: QueueEntrySnapshot['state'];
  order: number;
  motion?: MotionScore;
  pressedAtMs: number;
  wavePending?: boolean;
  waveId?: string;
  waveLost?: boolean;
}

interface CurrentCast {
  entry: QueueEntry;
  spell: SpellDef;
  startedAtMs: number;
  completesAtMs: number;
  disturbance: number;
}

interface StatusInstance {
  id: string;
  kind: string;
  label: string;
  sourceSpellId: string;
  target: PlayerId;
  startedAtMs: number;
  expiresAtMs: number | null;
  value: number;
  ratio: number | null;
  charges: number | null;
  stabilityMultiplier?: number | undefined;
  capRemaining: number | null;
  priority: number;
  tags: string[];
  stackKey: string;
  stacking: string;
  maxStacks: number | null;
  nextTickAtMs: number | null;
  intervalMs: number | null;
  initialDelayMs: number | null;
  createdOrder: number;
}

interface PlayerState {
  id: PlayerId;
  hp: number;
  mp: number;
  manaPolicy: ManaPolicy;
  activeLoadout: Set<string>;
  passiveLoadout: string[];
  passives: PassiveDef[];
  queue: QueueEntry[];
  queueIndex: number;
  currentCast: CurrentCast | null;
  state: PlayerSnapshot['state'];
  cooldowns: Map<string, number>;
  statuses: StatusInstance[];
  stormCarry: number;
  lowHp: boolean;
  lowMana: boolean;
  stats: PlayerSnapshot['stats'];
}

interface PendingCommand {
  command: CastCommand;
  entry: QueueEntry;
  receivedAtMs: number;
}

interface WaveContest {
  id: string;
  startedAtMs: number;
  endsAtMs: number;
  entries: Record<PlayerId, QueueEntry>;
}

interface DamageSource {
  sourcePlayer: PlayerId;
  targetPlayer: PlayerId;
  originalAmount: number;
  amount: number;
  interruptPower: number;
  bypassShield: boolean;
  reflectable: boolean;
  canReflect: boolean;
  kind: 'spell' | 'periodic' | 'reflect' | 'storm';
  order: number;
  effectIndex: number;
  reflected: number;
  reduced: number;
  absorbed: number;
  hpDamage: number;
  shieldDamageMultiplier: number;
  sourceSpellId: string;
}

const EPSILON = 1e-9;

function cloneConfig(config: EngineConfig): EngineConfig {
  return structuredClone(config);
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export class MatchEngine {
  readonly config: EngineConfig;
  readonly registry: SpellRegistry;
  readonly matchId: string;
  readonly mode: MatchMode;
  readonly seed: number;
  readonly events: GameEvent[] = [];

  private readonly rng: SeededRandom;
  private phase: MatchPhase = 'SETUP';
  private timeMs = 0;
  private stormStage = 0;
  private winner: PlayerId | 'draw' | null = null;
  private players: { red: PlayerState; blue: PlayerState };
  private pending: PendingCommand[] = [];
  private waveCandidates: PendingCommand[] = [];
  private waveContests = new Map<string, WaveContest>();
  private readonly commandResults = new Map<string, CastAck>();
  private readonly lastSourceSeq = new Map<string, number>();
  private readonly motionSamples: Record<PlayerId, MotionSample[]> = { red: [], blue: [] };
  private eventCounter = 0;
  private entryCounter = 0;
  private statusCounter = 0;
  private commandOrder = 0;
  private resolutionCounter = 0;
  private distance: DistanceSample | null = null;
  private distanceKnown = false;
  private retreat: { target: PlayerId; source: PlayerId; dueAtMs: number; baselineRatio: number; threshold: number; damage: number } | null = null;

  constructor(options: {
    matchId: string;
    mode?: MatchMode;
    seed?: number;
    config?: EngineConfig;
    registry: SpellRegistry;
  }) {
    this.matchId = options.matchId;
    this.mode = options.mode ?? 'duel';
    this.seed = options.seed ?? 1;
    this.config = cloneConfig(options.config ?? DEFAULT_CONFIG);
    validateConfig(this.config);
    this.registry = options.registry;
    for (const spell of this.registry.spells.values()) {
      if (spell.kind === 'active' && (spell.manaCost ?? 0) > this.config.maxMp) throw new Error(`${spell.id}: manaCost exceeds match maxMp`);
    }
    this.rng = new SeededRandom(this.seed);
    this.players = {
      red: this.createPlayer('red', { activeLoadout: [], passiveLoadout: [], manaPolicy: 'WAIT' }),
      blue: this.createPlayer('blue', { activeLoadout: [], passiveLoadout: [], manaPolicy: 'WAIT' }),
    };
  }

  private createPlayer(id: PlayerId, config: PlayerConfig): PlayerState {
    if (config.activeLoadout.length > this.config.maxActiveSpells) throw new Error(`${id}: too many active spells`);
    if (config.passiveLoadout.length > this.config.maxPassives) throw new Error(`${id}: too many passives`);
    if (new Set(config.activeLoadout).size !== config.activeLoadout.length) throw new Error(`${id}: duplicate active spell`);
    if (new Set(config.passiveLoadout).size !== config.passiveLoadout.length) throw new Error(`${id}: duplicate passive`);
    for (const spellId of config.activeLoadout) {
      const spell = this.registry.spells.get(spellId);
      if (!spell || spell.kind !== 'active') throw new Error(`${id}: unknown active spell ${spellId}`);
    }
    return {
      id, hp: this.config.maxHp, mp: this.config.maxMp, manaPolicy: config.manaPolicy,
      activeLoadout: new Set(config.activeLoadout), passiveLoadout: [...config.passiveLoadout],
      passives: config.passiveLoadout.map((passiveId) => {
        const passive = this.registry.passives.get(passiveId);
        if (!passive) throw new Error(`Unknown passive: ${passiveId}`);
        return passive;
      }),
      queue: [], queueIndex: 0, currentCast: null, state: 'IDLE', cooldowns: new Map(),
      statuses: [], stormCarry: 0, lowHp: false, lowMana: false,
      stats: { damageDealt: 0, damageTaken: 0, healed: 0, castsCompleted: 0, castsInterrupted: 0, castsSkipped: 0 },
    };
  }

  addMotionSample(sample: unknown): boolean {
    if (!sample || typeof sample !== 'object') return false;
    const input = sample as Record<string, unknown>;
    const playerId = input.playerId === 'red' || input.playerId === 'blue' ? input.playerId : null;
    if (!playerId || input.matchId !== this.matchId) return false;
    const parsed: MotionSample = { matchId: this.matchId, playerId, seq: Number(input.seq), startMs: Number(input.startMs), endMs: Number(input.endMs), steadiness: Number(input.steadiness), poseValid: input.poseValid === true, receivedAtMs: this.timeMs };
    if (!Number.isInteger(parsed.seq) || !Number.isFinite(parsed.startMs) || !Number.isFinite(parsed.endMs) || parsed.endMs <= parsed.startMs || parsed.endMs > this.timeMs + this.config.tickMs || !Number.isFinite(parsed.steadiness) || parsed.steadiness < 0 || parsed.steadiness > 1) return false;
    const samples = this.motionSamples[playerId];
    if (samples.some((item) => item.seq === parsed.seq)) return false;
    samples.push(parsed); samples.sort((a, b) => a.seq - b.seq);
    while (samples.length > 400) samples.shift();
    return true;
  }

  /** Distance is a game input, never inferred from rendering or coordinates. */
  setDistance(sample: Omit<DistanceSample, 'receivedAtMs'>): void {
    if (this.phase === 'SETUP' || this.phase === 'FINISHED' || this.phase === 'ABORTED') return;
    if (!Number.isFinite(sample.ratio) || sample.ratio < 0 || sample.ratio > 1 || !['CLOSE', 'FAR'].includes(sample.zone)) {
      this.distance = null;
      this.distanceKnown = false;
      this.emit('DISTANCE_UNKNOWN');
      if (this.phase === 'RUNNING' && this.config.distance?.autoPause) this.pause();
      return;
    }
    this.distance = { ...sample, receivedAtMs: this.timeMs };
    if (!this.distanceKnown) this.emit('DISTANCE_RESTORED', undefined, { sample: this.distance });
    this.distanceKnown = true;
  }

  distanceStatus(): { valid: boolean; zone: DistanceZone | null; ratio: number | null; source: string; stale: boolean } {
    const stale = this.distance?.source === 'hardware' && this.timeMs - this.distance.receivedAtMs > (this.config.distance?.staleMs ?? 500);
    return { valid: Boolean(this.distance) && !stale, zone: stale ? null : this.distance?.zone ?? null, ratio: stale ? null : this.distance?.ratio ?? null, source: this.distance?.source ?? 'none', stale: Boolean(stale) };
  }

  start(configs?: { red?: PlayerConfig; blue?: PlayerConfig }): void {
    if (this.phase !== 'SETUP') throw new Error('Match can only be started once; create a new engine to restart');
    const red = configs?.red ?? DEV_LOADOUT;
    const blue = configs?.blue ?? DEV_LOADOUT;
    this.players = { red: this.createPlayer('red', red), blue: this.createPlayer('blue', blue) };
    this.phase = 'RUNNING';
    this.emit('MATCH_STARTED', undefined, {
      mode: this.mode, seed: this.seed, configVersion: this.config.configVersion,
      players: [this.playerSnapshot('red'), this.playerSnapshot('blue')],
    });
  }

  pause(): void {
    if (this.phase !== 'RUNNING') return;
    if (this.pending.length > 0) this.processTick(this.timeMs);
    this.phase = 'PAUSED';
    this.emit('MATCH_PAUSED');
  }

  resume(): void {
    if (this.phase !== 'PAUSED') return;
    this.phase = 'RUNNING';
    this.emit('MATCH_RESUMED');
  }

  abort(reason = 'administrator'): void {
    if (this.phase === 'FINISHED' || this.phase === 'ABORTED') return;
    this.pending = [];
    this.waveCandidates = [];
    this.waveContests.clear();
    this.phase = 'ABORTED';
    this.emit('MATCH_ABORTED', undefined, { reason });
  }

  submit(command: CastCommand): CastAck {
    const reject = (reason: RejectReason): CastAck => ({ commandId: command.commandId, accepted: false, reason, gameTimeMs: this.timeMs });
    if (!command || typeof command.commandId !== 'string' || !command.commandId) return reject('INVALID_MESSAGE');
    const duplicate = this.commandResults.get(command.commandId);
    if (duplicate) return { ...duplicate };
    if (command.matchId !== this.matchId) return reject('WRONG_MATCH');
    if (this.phase !== 'RUNNING') return reject('MATCH_NOT_RUNNING');
    if (command.playerId !== 'red' && command.playerId !== 'blue') return reject('UNKNOWN_PLAYER');
    if (typeof command.sourceId !== 'string' || !command.sourceId || !Number.isInteger(command.sourceSeq) || command.sourceSeq < 0) return reject('INVALID_MESSAGE');
    const lastSeq = this.lastSourceSeq.get(command.sourceId);
    if (lastSeq !== undefined && command.sourceSeq <= lastSeq) return reject('STALE_SEQUENCE');
    const confidence = command.confidence ?? 1;
    if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return reject('INVALID_MESSAGE');
    if (confidence < this.config.minConfidence) return reject('LOW_CONFIDENCE');
    if (command.mode !== undefined && command.mode !== this.mode) return reject('MODE_MISMATCH');
    const spell = this.registry.spells.get(command.spellId);
    if (!spell || spell.kind !== 'active') return reject('UNKNOWN_SPELL');
    const player = this.players[command.playerId];
    const expectedFaction = command.playerId === 'red' ? 'harry' : 'voldemort';
    if (spell.faction && spell.faction !== expectedFaction) return reject('WRONG_FACTION');
    if (!spell.base && !player.activeLoadout.has(spell.id)) return reject('NOT_EQUIPPED');
    if (command.transcript !== undefined && command.transcript.trim() !== spell.incantation && !(spell.aliases ?? []).includes(command.transcript.trim())) {
      return reject('INVALID_MESSAGE');
    }
    if (player.currentCast || player.queueIndex < player.queue.length || this.pending.some((item) => item.command.playerId === player.id)) {
      return reject('CAST_CONFLICT');
    }
    if ((player.cooldowns.get(spell.id) ?? 0) > this.timeMs + EPSILON) return reject('COOLDOWN_ACTIVE');

    const inputAtMs = Number.isFinite(command.inputAtMs) ? Math.max(this.timeMs, Math.min(this.timeMs + this.config.tickMs, command.inputAtMs!)) : this.timeMs;
    const entry: QueueEntry = {
      id: `${this.matchId}-q-${++this.entryCounter}`,
      spellId: spell.id,
      state: 'QUEUED',
      order: ++this.commandOrder,
      pressedAtMs: inputAtMs,
      wavePending: this.config.wave?.enabled ?? false,
    };
    this.lastSourceSeq.set(command.sourceId, command.sourceSeq);
    const motion = normalizeShortMotion(command.motion);
    if (motion && motion.reliable !== false) entry.motion = { quality: motion.quality, coverage: motion.coverage ?? 1, perfect: motion.quality >= 0.85 && (motion.coverage ?? 0) >= 0.9, reliable: true };
    this.pending.push({ command, entry, receivedAtMs: this.timeMs });
    const ack: CastAck = { commandId: command.commandId, accepted: true, queueEntryId: entry.id, gameTimeMs: this.timeMs };
    this.commandResults.set(command.commandId, ack);
    return ack;
  }

  advanceTo(targetMs: number): GameSnapshot {
    if (!Number.isFinite(targetMs) || targetMs < this.timeMs) throw new Error(`Invalid target time ${targetMs}; current=${this.timeMs}`);
    if (this.phase !== 'RUNNING') return this.snapshot();
    // Render frames may arrive at arbitrary milliseconds. Only complete fixed logic ticks,
    // so frame rate and dropped frames cannot change the authoritative timeline.
    const targetTick = Math.floor(targetMs / this.config.tickMs) * this.config.tickMs;
    while (this.timeMs < targetTick && this.phase === 'RUNNING') {
      const next = Math.min(this.timeMs + this.config.tickMs, targetTick);
      this.processTick(next);
    }
    if (this.timeMs === targetMs && this.phase === 'RUNNING' && this.pending.length > 0) this.processTick(this.timeMs);
    return this.snapshot();
  }

  private processTick(nextTimeMs: number): void {
    const previousTime = this.timeMs;
    const dt = nextTimeMs - previousTime;
    const stageBefore = this.stageAt(previousTime);
    this.integrateResources(previousTime, nextTimeMs, stageBefore, dt);
    this.timeMs = nextTimeMs;
    this.updateStormStage();
    this.checkDistanceFreshness();
    if (this.phase !== 'RUNNING') return;
    this.collectPendingCommands();
    this.advanceWaves();

    const completions: { player: PlayerState; cast: CurrentCast }[] = [];
    for (const id of ['red', 'blue'] as const) {
      const player = this.players[id];
      const cast = player.currentCast;
      if (cast && cast.completesAtMs <= this.timeMs) completions.push({ player, cast });
    }
    completions.sort((a, b) => a.cast.entry.order - b.cast.entry.order || a.cast.startedAtMs - b.cast.startedAtMs);

    for (const { player, cast } of completions) {
      if (cast.spell.id === 'avada') {
        const score = scoreMotionWindow(this.motionSamples[player.id], cast.startedAtMs, cast.completesAtMs);
        if (score.perfect) cast.spell = this.deriveSpellForCast(cast.spell, score);
        cast.entry.motion = score;
      }
      player.currentCast = null;
      player.state = 'IDLE';
      player.queueIndex++;
      const cooldown = this.effectiveCooldown(player, cast.spell);
      player.cooldowns.set(cast.spell.id, this.timeMs + cooldown);
      player.stats.castsCompleted++;
      this.compactQueue(player);
    }

    const resolutions = completions.map(({ player, cast }) => ({
      player, cast, order: cast.entry.order,
    }));
    for (const resolution of resolutions) {
      const score = resolution.cast.spell.id === 'avada'
        ? scoreMotionWindow(this.motionSamples[resolution.player.id], resolution.cast.startedAtMs, resolution.cast.completesAtMs)
        : (resolution.cast.entry.motion ?? { quality: 0, coverage: 0, perfect: false, reliable: false });
      if (score.perfect) this.emit('PERFECT_RELEASE', resolution.player.id, { spellId: resolution.cast.spell.id, queueEntryId: resolution.cast.entry.id, quality: score.quality, coverage: score.coverage, qualityTier: 'PERFECT' });
    }
    this.resolveSimultaneous(resolutions);
    this.expireStatuses();
    for (const resolution of resolutions) {
      this.emit('SPELL_RESOLVED', resolution.player.id, {
        spellId: resolution.cast.spell.id, queueEntryId: resolution.cast.entry.id,
      });
    }

    this.updateLowStates();

    if (this.players.red.hp <= 0 || this.players.blue.hp <= 0) {
      const redDead = this.players.red.hp <= 0;
      const blueDead = this.players.blue.hp <= 0;
      this.winner = redDead && blueDead ? 'draw' : redDead ? 'blue' : 'red';
      this.phase = 'FINISHED';
      this.pending = [];
      for (const id of ['red', 'blue'] as const) {
        const player = this.players[id];
        player.state = player.hp <= 0 ? 'DEAD' : player.state;
      }
      this.emit('MATCH_ENDED', undefined, { winner: this.winner, timeMs: this.timeMs });
      return;
    }

    if (this.phase === 'RUNNING') {
      this.pumpQueue(this.players.red);
      this.pumpQueue(this.players.blue);
      this.updateLowStates();
      if (this.retreat) this.resolveRetreat();
      if (this.players.red.hp <= 0 || this.players.blue.hp <= 0) {
        const redDead = this.players.red.hp <= 0;
        const blueDead = this.players.blue.hp <= 0;
        this.winner = redDead && blueDead ? 'draw' : redDead ? 'blue' : 'red';
        this.phase = 'FINISHED';
        this.pending = [];
        for (const id of ['red', 'blue'] as const) this.players[id].state = this.players[id].hp <= 0 ? 'DEAD' : this.players[id].state;
        this.emit('MATCH_ENDED', undefined, { winner: this.winner, timeMs: this.timeMs });
      }
    }
  }

  private checkDistanceFreshness(): void {
    if (!this.config.distance || this.distance?.source !== 'hardware' || !this.distanceKnown) return;
    if (this.timeMs - this.distance.receivedAtMs > this.config.distance.staleMs) {
      this.distanceKnown = false;
      this.emit('DISTANCE_UNKNOWN', undefined, { reason: 'stale' });
      if (this.config.distance.autoPause) this.pause();
    }
  }

  private effectiveCooldown(player: PlayerState, spell: SpellDef): number {
    return (spell.cooldownMs ?? 0) * player.passives.reduce((scale, passive) =>
      !passive.modifiers.cooldownMultiplierSpells || passive.modifiers.cooldownMultiplierSpells.includes(spell.id)
        ? scale * (passive.modifiers.cooldownMultiplier ?? 1) : scale, 1);
  }

  private resolveRetreat(): void {
    if (!this.retreat || this.retreat.dueAtMs > this.timeMs) return;
    const retreat = this.retreat;
    this.retreat = null;
    const distance = this.distanceStatus();
    if (!distance.valid || distance.ratio === null) {
      this.emit('RETREAT_CHECK_CANCELED', retreat.target, { reason: 'distance_unavailable' });
      return;
    }
    if (distance.ratio + 1e-9 >= retreat.baselineRatio + retreat.threshold) {
      this.emit('RETREAT_CHECK_SUCCEEDED', retreat.target, { ratio: distance.ratio });
      return;
    }
    const source = this.makeDamageSource(retreat.source, retreat.target, retreat.damage, {
      interruptPower: 0, bypassShield: false, reflectable: true, canReflect: true,
      kind: 'spell', order: ++this.commandOrder, effectIndex: 0, sourceSpellId: 'expelliarmus',
    });
    const reflected: DamageSource[] = [];
    this.resolveDamage(source, reflected);
    for (const bounce of reflected) this.resolveDamage(bounce, []);
    const actual = Math.min(source.amount, this.players[retreat.target].hp);
    this.players[retreat.target].hp = Math.max(0, this.players[retreat.target].hp - actual);
    this.players[retreat.source].hp = Math.max(0, this.players[retreat.source].hp - reflected.reduce((sum, item) => sum + item.amount, 0));
    this.emit('DAMAGE_APPLIED', retreat.target, { sourcePlayer: retreat.source, sourceSpellId: 'expelliarmus', kind: 'retreat', originalAmount: retreat.damage, hpDamage: actual, reflected: source.reflected, reduced: source.reduced, absorbed: source.absorbed });
  }


  private integrateResources(previousMs: number, _nextMs: number, stage: number, dt: number): void {
    if (dt <= 0) return;
    const recoveryScale = this.config.storm.recoveryScales[stage] ?? 1;
    for (const id of ['red', 'blue'] as const) {
      const player = this.players[id];
      const baseRate = player.state === 'CASTING'
        ? this.config.recovery.casting
        : player.state === 'WAIT_COOLDOWN' || player.state === 'WAIT_MANA' || player.state === 'WAIT_WAVE'
          ? this.config.recovery.waiting
          : this.config.recovery.idle;
      const passiveMultiplier = player.passives.reduce((value, passive) => value * (passive.modifiers.manaRegenMultiplier ?? 1), 1);
      player.mp = round6(Math.min(this.config.maxMp, player.mp + baseRate * passiveMultiplier * recoveryScale * dt / 1000));
      if (this.timeMs >= this.config.storm.lethalStartMs || previousMs >= this.config.storm.lethalStartMs) {
        const elapsedSeconds = Math.max(0, previousMs - this.config.storm.lethalStartMs) / 1000;
        const dps = this.config.storm.baseDps + elapsedSeconds * this.config.storm.dpsRampPerSecond;
        player.stormCarry += dps * dt / 1000;
        const wholeDamage = Math.floor(player.stormCarry + EPSILON);
        if (wholeDamage > 0) {
          player.hp = Math.max(0, player.hp - wholeDamage);
          player.stormCarry -= wholeDamage;
          player.stats.damageTaken += wholeDamage;
          this.emit('DAMAGE_APPLIED', id, {
            sourcePlayer: null, sourceSpellId: 'mana_storm', kind: 'storm',
            originalAmount: wholeDamage, hpDamage: wholeDamage, absorbed: 0, reflected: 0, reduced: 0,
          });
        }
      }
    }
  }

  private stageAt(timeMs: number): number {
    if (timeMs >= this.config.storm.lethalStartMs) return 3;
    if (timeMs >= this.config.storm.defenseStartMs) return 2;
    if (timeMs >= this.config.storm.recoveryStartMs) return 1;
    return 0;
  }

  private updateStormStage(): void {
    const next = this.stageAt(this.timeMs);
    if (next === this.stormStage) return;
    const previous = this.stormStage;
    this.stormStage = next;
    this.emit('STORM_STAGE_CHANGED', undefined, { stage: next, previousStage: previous });
  }

  private expireStatuses(): void {
    for (const id of ['red', 'blue'] as const) {
      const player = this.players[id];
      const expired = player.statuses.filter((status) => status.expiresAtMs !== null && status.expiresAtMs <= this.timeMs);
      if (expired.length === 0) continue;
      player.statuses = player.statuses.filter((status) => status.expiresAtMs === null || status.expiresAtMs > this.timeMs);
      for (const status of expired) {
        if (status.kind === 'shield') this.emit('SHIELD_BROKEN', id, { sourceSpellId: status.sourceSpellId, reason: 'expired', remaining: 0 });
        this.emit('STATUS_EXPIRED', id, { statusId: status.id, kind: status.kind, label: status.label });
      }
    }
  }

  private collectPendingCommands(): void {
    if (this.pending.length === 0) return;
    const due = this.pending.filter((item) => item.receivedAtMs <= this.timeMs);
    this.pending = this.pending.filter((item) => item.receivedAtMs > this.timeMs);
    due.sort((a, b) => a.entry.pressedAtMs - b.entry.pressedAtMs || a.command.sourceSeq - b.command.sourceSeq || a.command.commandId.localeCompare(b.command.commandId));
    for (const { command, entry } of due) {
      const player = this.players[command.playerId];
      player.queue.push(entry);
      this.emit('SPELL_QUEUED', player.id, {
        commandId: command.commandId, queueEntryId: entry.id, spellId: entry.spellId,
        sourceId: command.sourceId, sourceSeq: command.sourceSeq,
      });
      if (this.config.wave?.enabled) this.registerWaveInput({ command, entry, receivedAtMs: this.timeMs });
    }
  }

  private registerWaveInput(input: PendingCommand): void {
    const rules = this.config.wave!;
    this.waveCandidates = this.waveCandidates.filter((candidate) => candidate.entry.wavePending && !candidate.entry.waveId && this.timeMs <= candidate.entry.pressedAtMs + rules.pressWindowMs);
    const opponent = input.command.playerId === 'red' ? 'blue' : 'red';
    const matchIndex = this.waveCandidates.findIndex((candidate) => candidate.command.playerId === opponent && Math.abs(candidate.entry.pressedAtMs - input.entry.pressedAtMs) <= rules.pressWindowMs);
    if (matchIndex < 0) {
      this.waveCandidates.push(input);
      return;
    }
    const [other] = this.waveCandidates.splice(matchIndex, 1);
    if (!other) return;
    const first = other.entry.pressedAtMs <= input.entry.pressedAtMs ? other : input;
    const startedAtMs = first.entry.pressedAtMs;
    const id = `${this.matchId}-wave-${++this.resolutionCounter}`;
    const entries = { [other.command.playerId]: other.entry, [input.command.playerId]: input.entry } as Record<PlayerId, QueueEntry>;
    for (const entry of Object.values(entries)) { entry.wavePending = false; entry.waveId = id; entry.state = 'WAIT_WAVE'; }
    const contest: WaveContest = { id, startedAtMs, endsAtMs: startedAtMs + rules.durationMs, entries };
    this.waveContests.set(id, contest);
    this.emit('WAVE_STARTED', undefined, {
      waveId: id, startedAtMs, endsAtMs: contest.endsAtMs, durationMs: rules.durationMs,
      redSpellId: entries.red.spellId, blueSpellId: entries.blue.spellId,
      redPressedAtMs: entries.red.pressedAtMs, bluePressedAtMs: entries.blue.pressedAtMs,
    });
  }

  private advanceWaves(): void {
    if (!this.config.wave?.enabled) return;
    const rules = this.config.wave;
    this.waveCandidates = this.waveCandidates.filter((candidate) => {
      if (this.timeMs < candidate.entry.pressedAtMs + rules.pressWindowMs) return true;
      candidate.entry.wavePending = false;
      if (candidate.entry.state === 'WAIT_WAVE') candidate.entry.state = 'QUEUED';
      return false;
    });
    for (const contest of [...this.waveContests.values()]) {
      if (this.timeMs < contest.endsAtMs) continue;
      const red = scoreMotionWindow(this.motionSamples.red, contest.startedAtMs, contest.endsAtMs);
      const blue = scoreMotionWindow(this.motionSamples.blue, contest.startedAtMs, contest.endsAtMs);
      const scores = { red: red.quality, blue: blue.quality };
      if (!red.reliable || !blue.reliable) {
        this.releaseWave(contest);
        this.emit('WAVE_UNRESOLVED', undefined, { waveId: contest.id, reason: 'motion_unavailable', scores, coverage: { red: red.coverage, blue: blue.coverage } });
      } else if (Math.abs(red.quality - blue.quality) <= EPSILON) {
        this.releaseWave(contest);
        this.emit('WAVE_UNRESOLVED', undefined, { waveId: contest.id, reason: 'tie', scores, coverage: { red: red.coverage, blue: blue.coverage } });
      } else {
        const winner: PlayerId = red.quality > blue.quality ? 'red' : 'blue';
        const loser: PlayerId = winner === 'red' ? 'blue' : 'red';
        const winEntry = contest.entries[winner]; const loseEntry = contest.entries[loser];
        delete winEntry.waveId;
        delete loseEntry.waveId; loseEntry.waveLost = true; loseEntry.state = 'QUEUED';
        this.waveContests.delete(contest.id);
        this.emit('WAVE_RESOLVED', winner, { waveId: contest.id, winner, loser, scores, coverage: { red: red.coverage, blue: blue.coverage }, winningSpellId: winEntry.spellId, lostSpellId: loseEntry.spellId });
      }
    }
  }

  private releaseWave(contest: WaveContest): void {
    for (const entry of Object.values(contest.entries)) { delete entry.waveId; entry.state = 'QUEUED'; }
    this.waveContests.delete(contest.id);
  }

  private resolveSimultaneous(resolutions: { player: PlayerState; cast: CurrentCast; order: number }[]): void {
    const stage = this.stormStage;
    const shieldScale = this.config.storm.shieldScales[stage] ?? 1;
    const healScale = this.config.storm.healScales[stage] ?? 1;

    // Phase 1: all defenses, reflection, and stability are established before any attacks.
    for (const resolution of resolutions) {
      for (const effect of resolution.cast.spell.effects) {
        if (effect.type === 'shield' || effect.type === 'reduction' || effect.type === 'reflect') {
          this.applySelfEffect(resolution.player, effect, resolution.cast.spell, shieldScale);
        }
      }
    }

    // Phase 2: dispels, shield breaks, and statuses can affect defenses created in phase 1.
    for (const resolution of resolutions) {
      for (const effect of resolution.cast.spell.effects) {
        if (effect.type === 'dispel' || effect.type === 'shieldBreak') {
          this.applyOpponentEffect(resolution.player, effect, resolution.cast.spell);
        } else if (effect.type === 'applyStatus') {
          const target = effect.target === 'OPPONENT'
            ? this.players[resolution.player.id === 'red' ? 'blue' : 'red']
            : resolution.player;
          this.applyStatus(target, effect.status, resolution.cast.spell);
        } else if (effect.type === 'periodicDamage' || effect.type === 'periodicHeal' || effect.type === 'periodicMana') {
          const target = effect.type === 'periodicDamage'
            ? this.players[resolution.player.id === 'red' ? 'blue' : 'red']
            : resolution.player;
          this.applyStatus(target, {
            kind: effect.type,
            label: resolution.cast.spell.name,
            amount: effect.amount,
            intervalMs: effect.intervalMs,
            durationMs: effect.durationMs,
            initialDelayMs: effect.type === 'periodicDamage' ? effect.initialDelayMs ?? 0 : 0,
            tags: [effect.type === 'periodicDamage' ? 'negative' : 'positive'],
            stackKey: effect.stackKey ?? resolution.cast.spell.id,
            stacking: effect.stacking ?? 'INDEPENDENT',
            maxStacks: effect.maxStacks ?? 1,
          }, resolution.cast.spell);
        }
      }
    }

    const damageSources: DamageSource[] = [];
    const healByPlayer: Record<PlayerId, number> = { red: 0, blue: 0 };
    const manaByPlayer: Record<PlayerId, number> = { red: 0, blue: 0 };
    const interruptEffects: { source: PlayerState; effect: Extract<EffectDef, { type: 'interrupt' }>; order: number }[] = [];
    const periodicDue: StatusInstance[] = [];
    for (const id of ['red', 'blue'] as const) {
      for (const status of this.players[id].statuses) {
        if (status.intervalMs === null || status.nextTickAtMs === null || status.nextTickAtMs > this.timeMs) continue;
          if (status.expiresAtMs !== null && this.timeMs >= status.expiresAtMs && !status.initialDelayMs) continue;
        periodicDue.push(status);
        status.nextTickAtMs += status.intervalMs;
      }
    }

    // Phase 3: attacks, reflections, healing, and MP effects. Order uses accepted command order, never player ID.
    for (const resolution of resolutions) {
      const opponentId = resolution.player.id === 'red' ? 'blue' : 'red';
      resolution.cast.spell.effects.forEach((effect, effectIndex) => {
        switch (effect.type) {
          case 'damage':
            damageSources.push(this.makeDamageSource(resolution.player.id, opponentId, effect.amount, {
              interruptPower: effect.interruptPower ?? 0,
              bypassShield: effect.bypassShield ?? false,
              reflectable: effect.reflectable ?? true,
              canReflect: true,
              kind: 'spell', order: resolution.order, effectIndex, sourceSpellId: resolution.cast.spell.id,
              shieldDamageMultiplier: effect.shieldDamageMultiplier ?? 1,
            }));
            break;
          case 'heal':
            if (effect.cleanse) {
              const removed = resolution.player.statuses.filter((status) => status.tags.includes('negative'));
              resolution.player.statuses = resolution.player.statuses.filter((status) => !removed.includes(status));
              for (const status of removed) this.emit('STATUS_EXPIRED', resolution.player.id, { statusId: status.id, kind: status.kind, label: status.label, reason: 'dispel' });
            }
            healByPlayer[resolution.player.id] += effect.amount * healScale;
            break;
          case 'restoreMana':
            manaByPlayer[resolution.player.id] += effect.amount;
            break;
          case 'interrupt':
            interruptEffects.push({ source: resolution.player, effect, order: resolution.order });
            break;
          default:
            break;
        }
      });
    }

    for (const id of ['red', 'blue'] as const) {
      const player = this.players[id];
      const periodicHeal = periodicDue.filter((status) => status.target === id && (status.kind === 'periodicHeal' || status.kind === 'periodicMana'));
      for (const status of periodicHeal) {
        if (status.kind === 'periodicHeal') healByPlayer[id] += status.value * healScale;
        if (status.kind === 'periodicMana') manaByPlayer[id] += status.value;
      }
      const periodicDamage = periodicDue.filter((status) => status.target === id && status.kind === 'periodicDamage');
      for (const status of periodicDamage) {
        const sourceId = status.target === 'red' ? 'blue' : 'red';
        damageSources.push(this.makeDamageSource(sourceId, id, status.value, {
          interruptPower: 0, bypassShield: false, reflectable: true, canReflect: false,
          kind: 'periodic', order: status.createdOrder, effectIndex: 0, sourceSpellId: status.sourceSpellId,
        }));
      }
    }

    damageSources.sort((a, b) => a.order - b.order || a.effectIndex - b.effectIndex);
    const reflectedSources: DamageSource[] = [];
    for (const source of damageSources) {
      this.resolveDamage(source, reflectedSources);
    }
    reflectedSources.sort((a, b) => a.order - b.order || a.effectIndex - b.effectIndex);
    for (const source of reflectedSources) this.resolveDamage(source, []);

    // Healing and damage share one simultaneous clamp; traversal order cannot win the tie.
    const available: Record<PlayerId, number> = { red: this.players.red.hp, blue: this.players.blue.hp };
    for (const source of [...damageSources, ...reflectedSources]) {
      const actual = Math.min(source.amount, Math.max(0, available[source.targetPlayer]));
      source.hpDamage = actual;
      available[source.targetPlayer] -= actual;
      this.emit('DAMAGE_APPLIED', source.targetPlayer, {
        sourcePlayer: source.kind === 'storm' ? null : source.sourcePlayer,
        sourceSpellId: source.sourceSpellId,
        kind: source.kind,
        originalAmount: round6(source.originalAmount),
        reflected: round6(source.reflected),
        reduced: round6(source.reduced),
        absorbed: round6(source.absorbed),
        hpDamage: round6(source.hpDamage),
      });
    }
    for (const id of ['red', 'blue'] as const) {
      const dealt = [...damageSources, ...reflectedSources]
        .filter((source) => source.sourcePlayer === id)
        .reduce((sum, source) => sum + source.hpDamage, 0);
      this.players[id].stats.damageDealt += dealt;
      this.players[id].hp = Math.max(0, round6(available[id]));
      this.players[id].stats.damageTaken += [...damageSources, ...reflectedSources]
        .filter((source) => source.targetPlayer === id)
        .reduce((sum, source) => sum + source.hpDamage, 0);
    }

    for (const id of ['red', 'blue'] as const) {
      const healed = Math.min(healByPlayer[id], Math.max(0, this.config.maxHp - available[id]));
      if (healed > 0) {
        available[id] += healed;
        this.players[id].stats.healed += healed;
        this.emit('HEAL_APPLIED', id, { amount: healed });
      }
      const restored = Math.min(manaByPlayer[id], Math.max(0, this.config.maxMp - this.players[id].mp));
      if (restored > 0) {
        this.players[id].mp = round6(this.players[id].mp + restored);
        this.emit('MANA_RESTORED', id, { amount: restored });
      }
    }

    for (const id of ['red', 'blue'] as const) {
      this.players[id].hp = Math.max(0, round6(available[id]));
    }

    // Ordinary disturbance only comes from direct damage that actually reached HP.
    for (const source of damageSources) {
      if (source.kind !== 'spell' || source.interruptPower <= 0 || source.hpDamage <= 0 || source.originalAmount <= 0) continue;
      const ratio = Math.max(0, Math.min(1, source.hpDamage / source.originalAmount));
      this.applyDisturbance(this.players[source.targetPlayer], source.interruptPower * ratio, source.sourcePlayer, false, false);
    }

    // Phase 4: special interrupts are independent of HP damage and can bypass shields.
    for (const item of interruptEffects) {
      if (!item.effect.force && item.effect.chance !== undefined && !this.rng.chance(item.effect.chance)) continue;
      const target = this.players[item.source.id === 'red' ? 'blue' : 'red'];
      this.applyDisturbance(target, item.effect.amount, item.source.id, item.effect.bypassShield ?? false, true);
    }
    // High-disturbance hits arm the distance challenge only when real HP damage landed.
    for (const source of damageSources) {
      if (source.hpDamage <= 0 || source.sourceSpellId !== 'expelliarmus') continue;
      const sample = this.distanceStatus();
      if (!sample.valid || sample.ratio === null || !this.config.distance) continue;
      this.retreat = { target: source.targetPlayer, source: source.sourcePlayer, dueAtMs: this.timeMs + this.config.distance.retreatDelayMs, baselineRatio: sample.ratio, threshold: this.config.distance.retreatRatioThreshold, damage: this.config.distance.retreatDamage };
      this.emit('RETREAT_WARNING', source.targetPlayer, { sourcePlayer: source.sourcePlayer, dueAtMs: this.retreat.dueAtMs, baselineRatio: sample.ratio });
    }
  }

  private makeDamageSource(
    sourcePlayer: PlayerId, targetPlayer: PlayerId, amount: number,
    options: {
      interruptPower: number; bypassShield: boolean; reflectable: boolean; canReflect: boolean;
      kind: DamageSource['kind']; order: number; effectIndex: number; sourceSpellId: string;
      shieldDamageMultiplier?: number;
    },
  ): DamageSource {
    return {
      sourcePlayer, targetPlayer, originalAmount: amount, amount,
      shieldDamageMultiplier: 1,
      ...options, reflected: 0, reduced: 0, absorbed: 0, hpDamage: 0,
    };
  }

  private resolveDamage(source: DamageSource, reflectedSources: DamageSource[]): void {
    const target = this.players[source.targetPlayer];
    if (source.amount <= 0) return;
    if (source.canReflect && source.reflectable) {
      const reflect = target.statuses.find((status) => status.kind === 'reflect' && (status.charges ?? 0) > 0 && (status.capRemaining ?? 0) > 0);
      if (reflect) {
        const reflected = Math.min(source.amount * (reflect.ratio ?? 0), reflect.capRemaining ?? 0);
        source.amount -= reflected;
        source.reflected += reflected;
        reflect.capRemaining = round6((reflect.capRemaining ?? 0) - reflected);
        reflect.charges = (reflect.charges ?? 1) - 1;
        if ((reflect.charges ?? 0) <= 0 || (reflect.capRemaining ?? 0) <= EPSILON) {
          target.statuses = target.statuses.filter((status) => status.id !== reflect.id);
        }
        this.emit('REFLECT_TRIGGERED', target.id, {
          sourcePlayer: source.sourcePlayer, reflected: round6(reflected), sourceSpellId: reflect.sourceSpellId,
        });
        reflectedSources.push(this.makeDamageSource(target.id, source.sourcePlayer, reflected, {
          interruptPower: 0, bypassShield: false, reflectable: false, canReflect: false,
          kind: 'reflect', order: source.order + 1_000_000, effectIndex: source.effectIndex,
          sourceSpellId: reflect.sourceSpellId,
        }));
      }
    }

    let amount = source.amount;
    const reduction = target.statuses
      .filter((status) => status.kind === 'reduction')
      .reduce((multiplier, status) => multiplier * (1 - Math.max(0, Math.min(1, status.ratio ?? 0))), 1);
    const afterReduction = amount * reduction;
    source.reduced = amount - afterReduction;
    amount = afterReduction;

    if (!source.bypassShield) {
      const shields = target.statuses
        .filter((status) => status.kind === 'shield' && status.value > 0)
        .sort((a, b) => b.priority - a.priority || a.createdOrder - b.createdOrder);
      for (const shield of shields) {
        if (amount <= 0) break;
        const absorbed = Math.min(amount, shield.value / (source.shieldDamageMultiplier ?? 1));
        shield.value = round6(shield.value - absorbed * (source.shieldDamageMultiplier ?? 1));
        amount = round6(amount - absorbed);
        source.absorbed += absorbed;
        if (shield.value <= EPSILON) {
          target.statuses = target.statuses.filter((status) => status.id !== shield.id);
          this.emit('SHIELD_BROKEN', target.id, { sourceSpellId: shield.sourceSpellId, reason: 'depleted', remaining: 0 });
        }
      }
    }
    source.amount = Math.max(0, amount);
  }

  private applySelfEffect(player: PlayerState, effect: Extract<EffectDef, { type: 'shield' | 'reduction' | 'reflect' }>, spell: SpellDef, shieldScale: number): void {
    const target = player.id;
    const key = 'stackKey' in effect ? effect.stackKey ?? spell.id : spell.id;
    const stacking = 'stacking' in effect ? effect.stacking ?? 'REPLACE' : 'REPLACE';
    const existing = player.statuses.filter((status) => status.kind === effect.type && status.stackKey === key);
    let status: StatusInstance;
    if (stacking === 'INDEPENDENT') {
      if (existing.length >= ('maxStacks' in effect ? effect.maxStacks ?? 1 : 1)) return;
      status = this.newStatus(player, effect.type, spell.name, spell.id, key, stacking, effect.type === 'shield' ? 'priority' in effect ? effect.priority ?? 0 : 0 : 0);
      player.statuses.push(status);
    } else {
      status = existing[0] ?? this.newStatus(player, effect.type, spell.name, spell.id, key, stacking, effect.type === 'shield' ? 'priority' in effect ? effect.priority ?? 0 : 0 : 0);
      if (!existing.length) player.statuses.push(status);
    }
    status.startedAtMs = this.timeMs;
    status.tags = [...spell.tags];
    status.expiresAtMs = effect.type === 'shield'
      ? effect.durationMs === undefined ? null : this.timeMs + effect.durationMs
      : this.timeMs + effect.durationMs;
    if (effect.type === 'shield') {
      const passiveMultiplier = player.passives.reduce((value, passive) => value * (passive.modifiers.shieldMultiplier ?? 1), 1);
      status.value = round6(effect.amount * shieldScale * passiveMultiplier);
      status.priority = effect.priority ?? 0;
    } else if (effect.type === 'reduction') {
      status.ratio = effect.amount;
      status.value = effect.amount;
    } else {
      status.ratio = effect.ratio;
      status.value = effect.maxReflected;
      status.charges = effect.charges ?? 1;
      status.capRemaining = effect.maxReflected;
    }
    this.emit('STATUS_APPLIED', target, { statusId: status.id, kind: status.kind, label: status.label, sourceSpellId: spell.id });
  }

  private applyOpponentEffect(player: PlayerState, effect: Extract<EffectDef, { type: 'dispel' | 'shieldBreak' }>, spell: SpellDef): void {
    const target = effect.type === 'dispel' && effect.target === 'SELF'
      ? player
      : this.players[player.id === 'red' ? 'blue' : 'red'];
    if (effect.type === 'dispel') {
      const removed = target.statuses.filter((status) => status.tags.some((tag) => effect.tags.includes(tag)));
      target.statuses = target.statuses.filter((status) => !removed.includes(status));
      for (const status of removed) this.emit('STATUS_EXPIRED', target.id, { statusId: status.id, kind: status.kind, label: status.label, reason: 'dispel' });
      return;
    }
    const shields = target.statuses.filter((status) => status.kind === 'shield').sort((a, b) => b.priority - a.priority || a.createdOrder - b.createdOrder);
    const total = shields.reduce((sum, shield) => sum + shield.value, 0);
    let remainingBreak = total * effect.ratio;
    for (const shield of shields) {
      const broken = Math.min(shield.value, remainingBreak);
      shield.value = round6(shield.value - broken);
      remainingBreak -= broken;
      if (broken > 0) this.emit('SHIELD_BROKEN', target.id, { sourceSpellId: shield.sourceSpellId, reason: 'shield_break', amount: round6(broken), casterSpellId: spell.id });
      if (shield.value <= EPSILON) target.statuses = target.statuses.filter((status) => status.id !== shield.id);
      if (remainingBreak <= EPSILON) break;
    }
  }

  private applyStatus(player: PlayerState, definition: StatusEffectDef, spell: SpellDef): void {
    const key = definition.stackKey ?? spell.id;
    const stacking = definition.stacking ?? 'REPLACE';
    const existing = player.statuses.filter((status) => status.kind === definition.kind && status.stackKey === key);
    let status: StatusInstance;
    if (stacking === 'INDEPENDENT') {
      if (existing.length >= ('maxStacks' in definition ? definition.maxStacks ?? 1 : 1)) return;
      status = this.newStatus(player, definition.kind, definition.label, spell.id, key, stacking, 0);
      player.statuses.push(status);
    } else {
      status = existing[0] ?? this.newStatus(player, definition.kind, definition.label, spell.id, key, stacking, 0);
      if (!existing.length) player.statuses.push(status);
    }
    if (stacking === 'STACK_VALUE') status.value = round6(status.value + definition.amount);
    else status.value = definition.amount;
    status.stabilityMultiplier = 'multiplier' in definition ? definition.multiplier : undefined;
    status.tags = definition.tags ?? [];
    status.startedAtMs = this.timeMs;
    status.expiresAtMs = this.timeMs + definition.durationMs;
    status.intervalMs = 'intervalMs' in definition ? definition.intervalMs : null;
    status.initialDelayMs = 'initialDelayMs' in definition ? definition.initialDelayMs ?? 0 : 0;
    status.nextTickAtMs = status.intervalMs === null ? null : this.timeMs + ('initialDelayMs' in definition ? definition.initialDelayMs ?? 0 : 0);
    this.emit('STATUS_APPLIED', player.id, { statusId: status.id, kind: status.kind, label: status.label, sourceSpellId: spell.id });
  }

  private newStatus(player: PlayerState, kind: string, label: string, spellId: string, key: string, stacking: string, priority: number): StatusInstance {
    return {
      id: `${this.matchId}-s-${++this.statusCounter}`, kind, label, sourceSpellId: spellId,
      target: player.id, startedAtMs: this.timeMs, expiresAtMs: null, value: 0,
      ratio: null, charges: null, capRemaining: null, priority, tags: [], stackKey: key,
      stacking, maxStacks: null, nextTickAtMs: null, intervalMs: null, initialDelayMs: null,
      createdOrder: ++this.resolutionCounter,
    };
  }

  private applyDisturbance(target: PlayerState, amount: number, sourcePlayer: PlayerId, _bypassShield: boolean, _special: boolean): void {
    const cast = target.currentCast;
    if (!cast || amount <= 0) return;
    cast.disturbance += amount;
    if (cast.disturbance + EPSILON >= this.effectiveStability(target, cast.spell)) {
      target.currentCast = null;
      target.queueIndex++;
      const cooldown = (cast.spell.interruptedCooldownMs === undefined ? this.effectiveCooldown(target, cast.spell) : cast.spell.interruptedCooldownMs);
      target.cooldowns.set(cast.spell.id, this.timeMs + cooldown);
      target.state = 'IDLE';
      target.stats.castsInterrupted++;
      this.compactQueue(target);
      this.emit('SPELL_INTERRUPTED', target.id, {
        spellId: cast.spell.id, queueEntryId: cast.entry.id, sourcePlayer,
        disturbance: cast.disturbance, stability: this.effectiveStability(target, cast.spell),
      });
    }
  }

  private effectiveStability(player: PlayerState, spell: SpellDef): number {
    const passive = player.passives.reduce((sum, item) => sum + (item.modifiers.stabilityAdd ?? 0), 0);
    const statusMultiplier = player.statuses.filter((item) => item.kind === 'stability' && item.stabilityMultiplier).reduce((multiplier, item) => multiplier * item.stabilityMultiplier!, 1);
    const status = player.statuses.filter((item) => item.kind === 'stability' && !item.stabilityMultiplier).reduce((sum, item) => sum + item.value, 0);
    return Math.max(1, (spell.stability ?? 1) + passive + status) * statusMultiplier;
  }

  private pumpQueue(player: PlayerState): void {
    let guard = 0;
    while (player.hp > 0 && player.queueIndex < player.queue.length && !player.currentCast && this.phase === 'RUNNING') {
      if (++guard > 100_000) throw new Error('Queue pump guard exceeded');
      const entry = player.queue[player.queueIndex]!;
      if (entry.wavePending && this.timeMs < entry.pressedAtMs + (this.config.wave?.pressWindowMs ?? 0)) {
        entry.state = 'WAIT_WAVE'; player.state = 'WAIT_WAVE'; return;
      }
      if (entry.waveId) { entry.state = 'WAIT_WAVE'; player.state = 'WAIT_WAVE'; return; }
      if (entry.waveLost) {
        player.queueIndex++; player.stats.castsSkipped++; entry.state = 'QUEUED';
        this.emit('SPELL_WAVE_LOSS', player.id, { spellId: entry.spellId, queueEntryId: entry.id });
        this.compactQueue(player); continue;
      }
      const spell = this.registry.spells.get(entry.spellId)!;
      const cooldownReady = player.cooldowns.get(spell.id) ?? 0;
      if (this.timeMs + EPSILON < cooldownReady) {
        entry.state = 'WAIT_COOLDOWN';
        player.state = 'WAIT_COOLDOWN';
        this.emit('WAIT_COOLDOWN', player.id, { spellId: spell.id, queueEntryId: entry.id, readyAtMs: cooldownReady });
        return;
      }
      const cost = spell.manaCost ?? 0;
      const distance = this.distanceStatus();
      if (spell.validDistances && (!distance.valid || !distance.zone || !spell.validDistances.includes(distance.zone))) {
        player.queueIndex++;
        player.stats.castsSkipped++;
        entry.state = 'QUEUED';
        this.emit('INVALID_DIST', player.id, { spellId: spell.id, queueEntryId: entry.id, required: spell.validDistances, actual: distance.zone, reason: distance.stale || !distance.valid ? 'distance_unavailable' : 'wrong_distance' });
        this.compactQueue(player);
        continue;
      }
      if (player.mp + EPSILON < cost) {
        const pact = player.passives.find((passive) => passive.modifiers.hpPerMana !== undefined);
        const missing = Math.ceil(cost - player.mp - EPSILON);
        const hpCost = missing * (pact?.modifiers.hpPerMana ?? Infinity);
        if (pact && player.hp - hpCost > 0) {
          player.hp = round6(player.hp - hpCost);
          player.mp = round6(player.mp + missing);
        } else {
          if (player.manaPolicy === 'SKIP' || !this.canEverMeetMana(player, cost)) {
            player.queueIndex++;
            entry.state = 'QUEUED';
            player.state = 'IDLE';
            player.stats.castsSkipped++;
            this.emit('CAST_SKIPPED', player.id, {
              spellId: spell.id, queueEntryId: entry.id,
              reason: player.manaPolicy === 'SKIP' ? 'insufficient_mana' : 'mana_unreachable',
            });
            this.compactQueue(player);
            continue;
          }
          entry.state = 'WAIT_MANA';
          player.state = 'WAIT_MANA';
          this.emit('WAIT_MANA', player.id, { spellId: spell.id, queueEntryId: entry.id, missing: round6(missing) });
          return;
        }
      }
      player.mp = round6(player.mp - cost);
      const castSpell = this.deriveSpellForCast(spell, entry.motion);
      player.currentCast = { entry, spell: castSpell, startedAtMs: this.timeMs, completesAtMs: this.timeMs + (spell.castMs ?? this.config.tickMs), disturbance: 0 };
      entry.state = 'CASTING';
      player.state = 'CASTING';
      this.emit('CAST_STARTED', player.id, {
        spellId: spell.id, queueEntryId: entry.id, startedAtMs: this.timeMs,
        completesAtMs: player.currentCast.completesAtMs, stability: this.effectiveStability(player, spell),
      });
      return;
    }
    if (!player.currentCast) player.state = player.hp <= 0 ? 'DEAD' : 'IDLE';
  }

  private deriveSpellForCast(spell: SpellDef, motion?: MotionScore): SpellDef {
    const derived = structuredClone(spell);
    if (!motion?.perfect || !motion.reliable) return derived;
    derived.effects = derived.effects.map((effect) => {
      if (effect.type === 'damage' && ['stupify', 'incendio', 'avada'].includes(spell.id)) return { ...effect, amount: rewardSpell(spell.id, true, effect.amount) };
      if (effect.type === 'damage' && spell.id === 'expelliarmus') return { ...effect, interruptPower: rewardSpell(spell.id, true, effect.interruptPower ?? 0) };
      if (effect.type === 'heal' && spell.id === 'episkey') return { ...effect, amount: rewardSpell(spell.id, true, effect.amount) };
      if (effect.type === 'shield' && spell.id === 'protego') return { ...effect, amount: rewardSpell(spell.id, true, effect.amount) };
      if (effect.type === 'periodicDamage' && spell.id === 'crucio') return { ...effect, amount: rewardSpell(spell.id, true, effect.amount) };
      if (effect.type === 'reduction' && spell.id === 'dark_mist') return { ...effect, amount: rewardSpell(spell.id, true, effect.amount) };
      return effect;
    });
    if (spell.id === 'crucio') {
      derived.effects = derived.effects.map((effect) => effect.type === 'applyStatus' && effect.status.kind === 'periodicDamage'
        ? { ...effect, status: { ...effect.status, amount: rewardSpell(spell.id, true, effect.status.amount) } } : effect);
    }
    return derived;
  }

  private canEverMeetMana(player: PlayerState, cost: number): boolean {
    if (this.stormStage < 3 && (this.config.recovery.casting > 0 || this.config.recovery.waiting > 0 || this.config.recovery.idle > 0)) return true;
    if ((this.config.storm.recoveryScales[3] ?? 0) > 0) return true;
    return player.passives.some((passive) => {
      const hpPerMana = passive.modifiers.hpPerMana;
      return hpPerMana !== undefined && player.hp - (cost - player.mp) * hpPerMana > 0;
    });
  }

  private compactQueue(player: PlayerState): void {
    if (player.queueIndex > 1024 && player.queueIndex * 2 >= player.queue.length) {
      player.queue = player.queue.slice(player.queueIndex);
      player.queueIndex = 0;
    }
  }

  private updateLowStates(): void {
    for (const id of ['red', 'blue'] as const) {
      const player = this.players[id];
      const lowHp = player.hp > 0 && player.hp <= this.config.maxHp * this.config.lowHpThreshold;
      const lowMana = player.mp <= this.config.maxMp * this.config.lowMpThreshold;
      if (lowHp !== player.lowHp) {
        player.lowHp = lowHp;
        this.emit(lowHp ? 'LOW_HP_ENTER' : 'LOW_HP_EXIT', id, { hp: player.hp });
      }
      if (lowMana !== player.lowMana) {
        player.lowMana = lowMana;
        this.emit(lowMana ? 'LOW_MANA_ENTER' : 'LOW_MANA_EXIT', id, { mp: round6(player.mp) });
      }
    }
  }

  private emit(type: GameEventType, playerId?: PlayerId, payload: Record<string, unknown> = {}): void {
    const event: GameEvent = {
      eventId: `${this.matchId}-e-${++this.eventCounter}`,
      seq: this.eventCounter,
      timeMs: this.timeMs,
      type,
      ...(playerId ? { playerId } : {}),
      payload,
    };
    this.events.push(event);
  }

  private statusSnapshot(status: StatusInstance): StatusSnapshot {
    return {
      id: status.id, kind: status.kind, label: status.label, sourceSpellId: status.sourceSpellId,
      value: round6(status.value),
      ...(status.ratio !== null ? { ratio: status.ratio } : {}),
      ...(status.charges !== null ? { charges: status.charges } : {}),
      ...(status.capRemaining !== null ? { capRemaining: round6(status.capRemaining) } : {}),
      expiresAtMs: status.expiresAtMs,
      ...(status.nextTickAtMs !== null ? { nextTickAtMs: status.nextTickAtMs } : {}),
      tags: [...status.tags], priority: status.priority,
      ...(status.stabilityMultiplier !== undefined ? { stabilityMultiplier: status.stabilityMultiplier } : {}),
    };
  }

  private playerSnapshot(id: PlayerId): PlayerSnapshot {
    const player = this.players[id];
    const queue = player.queue.slice(player.queueIndex).map((entry) => ({ id: entry.id, spellId: entry.spellId, state: entry.state }));
    const currentCast: CurrentCastSnapshot | null = player.currentCast ? {
      spellId: player.currentCast.spell.id,
      startedAtMs: player.currentCast.startedAtMs,
      completesAtMs: player.currentCast.completesAtMs,
      disturbance: round6(player.currentCast.disturbance),
      stability: this.effectiveStability(player, player.currentCast.spell),
      ...(player.currentCast.entry.motion ? { quality: player.currentCast.entry.motion.quality, qualityTier: player.currentCast.entry.motion.perfect ? 'PERFECT' as const : 'BASE' as const } : {}),
    } : null;
    return {
      playerId: id, hp: Math.max(0, Math.ceil(player.hp - EPSILON)), maxHp: this.config.maxHp,
      mp: Math.max(0, Math.floor(player.mp + EPSILON)), maxMp: this.config.maxMp,
      manaPolicy: player.manaPolicy, state: player.state, queue, currentCast,
      activeLoadout: [...player.activeLoadout], passiveLoadout: [...player.passiveLoadout],
      cooldowns: [...player.cooldowns.entries()]
        .map(([spellId, readyAt]) => ({ spellId, remainingMs: Math.max(0, Math.ceil(readyAt - this.timeMs)) }))
        .filter((cooldown) => cooldown.remainingMs > 0)
        .sort((a, b) => a.spellId.localeCompare(b.spellId)),
      statuses: player.statuses.map((status) => this.statusSnapshot(status)),
      stats: { ...player.stats },
    };
  }

  snapshot(): GameSnapshot {
    return {
      protocolVersion: '0.1', configVersion: this.config.configVersion, matchId: this.matchId,
      mode: this.mode, seed: this.seed, timeMs: this.timeMs, phase: this.phase,
      stormStage: this.stormStage, winner: this.winner,
      distance: this.distance, retreatWarning: this.retreat ? { target: this.retreat.target, dueAtMs: this.retreat.dueAtMs } : null,
      players: { red: this.playerSnapshot('red'), blue: this.playerSnapshot('blue') },
    };
  }
}
