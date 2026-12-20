import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchEngine } from '../src/engine/engine.js';
import { SpellRegistry } from '../src/engine/registry.js';
import { DEFAULT_CONFIG, DEV_LOADOUT, STARTER_PASSIVES, STARTER_SPELLS } from '../src/engine/spells.js';
import type { CastCommand, EngineConfig, GameEvent, PassiveDef, PlayerConfig, PlayerId, SpellDef } from '../src/engine/types.js';
import { commandFromDetection } from '../src/input/adapter.js';
import { simulateBotMatches } from '../src/modes/simulation.js';

const registry = new SpellRegistry(STARTER_SPELLS, STARTER_PASSIVES);
const noPassives: PlayerConfig = { activeLoadout: DEV_LOADOUT.activeLoadout, passiveLoadout: [], manaPolicy: 'WAIT' };
const skip: PlayerConfig = { ...noPassives, manaPolicy: 'SKIP' };
const bloodPact: PlayerConfig = { ...noPassives, passiveLoadout: ['blood_pact'] };

function active(id: string, overrides: Partial<SpellDef> = {}): SpellDef {
  return {
    id, name: id, incantation: id, kind: 'active', tags: ['test'],
    manaCost: 0, castMs: 20, cooldownMs: 0, stability: 60,
    effects: [], unlock: 'test', description: id,
    presentation: { category: 'utility', color: '#fff', glyph: '*' },
    ...overrides,
  };
}

function engineWith(spells: SpellDef[], options: {
  red?: PlayerConfig; blue?: PlayerConfig; passives?: PassiveDef[]; config?: Partial<EngineConfig>; seed?: number;
} = {}): MatchEngine {
  const customRegistry = new SpellRegistry(spells, options.passives ?? []);
  const engine = new MatchEngine({
    matchId: `test-${options.seed ?? 1}`, seed: options.seed ?? 1, registry: customRegistry,
    config: { ...structuredClone(DEFAULT_CONFIG), ...options.config },
  });
  const defaultLoadout: PlayerConfig = { activeLoadout: spells.map((spell) => spell.id), passiveLoadout: [], manaPolicy: 'WAIT' };
  const normalize = (config: PlayerConfig): PlayerConfig => {
    const filtered = config.activeLoadout.filter((spellId) => customRegistry.spells.has(spellId));
    return {
      ...config,
      activeLoadout: config.activeLoadout.length > 0 && filtered.length === 0 ? spells.map((spell) => spell.id) : filtered,
    };
  };
  engine.start({ red: normalize(options.red ?? defaultLoadout), blue: normalize(options.blue ?? defaultLoadout) });
  return engine;
}

function makeCommand(engine: MatchEngine, playerId: PlayerId, spellId: string, sourceSeq: number, commandId = `${playerId}-${sourceSeq}`): CastCommand {
  return {
    commandId, matchId: engine.matchId, playerId, spellId,
    sourceId: `test-${playerId}`, sourceSeq, confidence: 1,
  };
}

function submit(engine: MatchEngine, playerId: PlayerId, spellId: string, sourceSeq: number, commandId = `${playerId}-${sourceSeq}`): CastCommand {
  const command = makeCommand(engine, playerId, spellId, sourceSeq, commandId);
  const ack = engine.submit(command);
  assert.equal(ack.accepted, true, `${spellId}: ${ack.reason}`);
  return command;
}

function events(engine: MatchEngine, type: GameEvent['type'], playerId?: PlayerId): GameEvent[] {
  return engine.events.filter((event) => event.type === type && (playerId === undefined || event.playerId === playerId));
}

test('T01 start/restart: full resources, empty queue, passives active, old match rejected', () => {
  const engine = new MatchEngine({ matchId: 'm1', registry });
  engine.start({ red: DEV_LOADOUT, blue: DEV_LOADOUT });
  const start = engine.snapshot();
  assert.equal(start.players.red.hp, 100);
  assert.equal(start.players.red.mp, 100);
  assert.deepEqual(start.players.red.queue, []);
  assert.deepEqual(start.players.red.cooldowns, []);
  const command = submit(engine, 'red', 'quick_fire', 1);
  engine.advanceTo(0);
  assert.equal(engine.snapshot().players.red.currentCast?.stability, 80);

  const restarted = new MatchEngine({ matchId: 'm2', registry });
  restarted.start();
  assert.equal(restarted.submit(command).reason, 'WRONG_MATCH');
  assert.equal(restarted.snapshot().players.red.hp, 100);
});

test('T02 both players can cast at once; a second click during a cast has no effect', () => {
  const engine = new MatchEngine({ matchId: 'm2', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'red', 'quick_fire', 1);
  submit(engine, 'blue', 'quick_fire', 1);
  engine.advanceTo(0);
  assert.equal(engine.snapshot().players.red.state, 'CASTING');
  assert.equal(engine.snapshot().players.blue.state, 'CASTING');
  const redBefore = engine.snapshot().players.red;
  const blueBefore = engine.snapshot().players.blue;
  assert.equal(engine.submit(makeCommand(engine, 'red', 'flash_shield', 2)).reason, 'CAST_CONFLICT');
  assert.equal(engine.submit(makeCommand(engine, 'blue', 'heal', 2)).reason, 'CAST_CONFLICT');
  assert.equal(engine.snapshot().players.red.mp, redBefore.mp);
  assert.equal(engine.snapshot().players.blue.mp, blueBefore.mp);
  assert.deepEqual(engine.snapshot().players.red.cooldowns, redBefore.cooldowns);
  assert.deepEqual(engine.snapshot().players.blue.cooldowns, blueBefore.cooldowns);
  assert.deepEqual(engine.snapshot().players.red.queue.map((entry) => entry.spellId), ['quick_fire']);
  assert.deepEqual(engine.snapshot().players.blue.queue.map((entry) => entry.spellId), ['quick_fire']);
});

test('T03 rapid clicks do not build a queue or consume extra mana', () => {
  const engine = new MatchEngine({ matchId: 'm3', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'red', 'quick_fire', 1);
  for (let index = 2; index <= 2000; index++) {
    assert.equal(engine.submit(makeCommand(engine, 'red', 'quick_fire', index)).reason, 'CAST_CONFLICT');
  }
  assert.equal(engine.snapshot().players.red.mp, 100);
  engine.advanceTo(0);
  assert.equal(engine.snapshot().players.red.mp, 90);
  assert.equal(engine.snapshot().players.red.queue.length, 1);
  assert.equal(engine.snapshot().players.red.queue[0]?.spellId, 'quick_fire');
});

test('T04 1s fireball + 3s cooldown executes at 0–1, 4–5, 8–9 seconds', () => {
  const engine = new MatchEngine({ matchId: 'm4', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'red', 'quick_fire', 1);
  engine.advanceTo(0);
  engine.advanceTo(1000);
  const readyAt = engine.snapshot().players.red.cooldowns.find((entry) => entry.spellId === 'quick_fire')?.remainingMs;
  const beforeRejectedClick = engine.snapshot().players.red;
  assert.equal(readyAt, 3000);
  assert.equal(engine.submit(makeCommand(engine, 'red', 'quick_fire', 2)).reason, 'COOLDOWN_ACTIVE');
  assert.equal(engine.snapshot().players.red.mp, beforeRejectedClick.mp);
  assert.deepEqual(engine.snapshot().players.red.cooldowns, beforeRejectedClick.cooldowns);
  engine.advanceTo(4020);
  submit(engine, 'red', 'quick_fire', 3);
  engine.advanceTo(5020);
  engine.advanceTo(8040);
  submit(engine, 'red', 'quick_fire', 4);
  engine.advanceTo(9060);
  assert.deepEqual(events(engine, 'CAST_STARTED', 'red').map((event) => event.payload.startedAtMs), [0, 4040, 8060]);
  assert.deepEqual(events(engine, 'SPELL_RESOLVED', 'red').map((event) => event.timeMs), [1000, 5040, 9060]);
});

test('T05 a different spell can be clicked after the current cast completes', () => {
  const engine = new MatchEngine({ matchId: 'm5', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'red', 'quick_fire', 1);
  engine.advanceTo(0);
  const beforeConflict = engine.snapshot().players.red;
  assert.equal(engine.submit(makeCommand(engine, 'red', 'flash_shield', 2)).reason, 'CAST_CONFLICT');
  assert.equal(engine.snapshot().players.red.mp, beforeConflict.mp);
  assert.deepEqual(engine.snapshot().players.red.cooldowns, beforeConflict.cooldowns);
  engine.advanceTo(1000);
  submit(engine, 'red', 'flash_shield', 3);
  engine.advanceTo(1800);
  const starts = events(engine, 'CAST_STARTED', 'red');
  assert.deepEqual(starts.map((event) => event.payload.spellId), ['quick_fire', 'flash_shield']);
  assert.deepEqual(starts.map((event) => event.payload.startedAtMs), [0, 1020]);
});

test('T06 mana policies apply when a later spell is clicked after the first cast', () => {
  const drain = active('drain', { manaCost: 100, castMs: 20, cooldownMs: 20 });
  const skipped = engineWith([drain], { red: skip, blue: skip });
  submit(skipped, 'red', 'drain', 1);
  assert.equal(skipped.submit(makeCommand(skipped, 'red', 'drain', 2)).reason, 'CAST_CONFLICT');
  assert.equal(skipped.snapshot().players.red.mp, 100);
  assert.deepEqual(skipped.snapshot().players.red.cooldowns, []);
  skipped.advanceTo(0);
  assert.equal(skipped.snapshot().players.red.mp, 0);
  skipped.advanceTo(40);
  submit(skipped, 'red', 'drain', 3);
  skipped.advanceTo(40);
  assert.equal(events(skipped, 'CAST_SKIPPED', 'red').length, 1);
  assert.equal(events(skipped, 'CAST_STARTED', 'red').length, 1);

  const waiting = engineWith([drain], { red: noPassives, blue: noPassives });
  submit(waiting, 'red', 'drain', 1);
  waiting.advanceTo(0);
  waiting.advanceTo(40);
  submit(waiting, 'red', 'drain', 2);
  waiting.advanceTo(40);
  assert.equal(waiting.snapshot().players.red.state, 'WAIT_MANA');
  waiting.advanceTo(22_000);
  assert.equal(events(waiting, 'CAST_STARTED', 'red').length, 2);
});

test('T07 life pact is passive-only, atomic, and cannot kill its owner', () => {
  const drain = active('drain', { manaCost: 100, castMs: 20, cooldownMs: 20 });
  const costly = active('costly', { manaCost: 30, castMs: 20, cooldownMs: 20 });
  const normal = engineWith([drain, costly], { red: skip, blue: skip });
  submit(normal, 'red', 'drain', 1);
  normal.advanceTo(0);
  normal.advanceTo(20);
  submit(normal, 'red', 'costly', 2);
  normal.advanceTo(20);
  assert.equal(events(normal, 'CAST_SKIPPED', 'red').length, 1);

  const pact = engineWith([drain, costly], { red: bloodPact, blue: noPassives, passives: STARTER_PASSIVES });
  submit(pact, 'red', 'drain', 1);
  pact.advanceTo(0);
  pact.advanceTo(20);
  submit(pact, 'red', 'costly', 2);
  pact.advanceTo(20);
  assert.equal(pact.snapshot().players.red.hp, 40);
  assert.ok(pact.snapshot().players.red.mp < 0.1);
  assert.equal(events(pact, 'CAST_STARTED', 'red').length, 2);

  const unsafe = engineWith([drain, active('fatal', { manaCost: 100 })], { red: { ...bloodPact, manaPolicy: 'SKIP' }, blue: noPassives, passives: STARTER_PASSIVES });
  submit(unsafe, 'red', 'drain', 1);
  unsafe.advanceTo(0);
  unsafe.advanceTo(20);
  submit(unsafe, 'red', 'fatal', 2);
  unsafe.advanceTo(20);
  assert.equal(unsafe.snapshot().players.red.hp, 100);
  assert.equal(events(unsafe, 'CAST_SKIPPED', 'red').length, 1);
});

test('T08 casting/waiting/idle mana recovery is 2/5/8 MP per second', () => {
  const drain = active('drain', { manaCost: 100, castMs: 2000, cooldownMs: 2000 });
  const casting = engineWith([drain], { red: noPassives, blue: noPassives });
  submit(casting, 'red', 'drain', 1);
  casting.advanceTo(0);
  casting.advanceTo(1000);
  assert.equal(casting.snapshot().players.red.mp, 2);

  const waiting = engineWith([active('drain', { manaCost: 100, castMs: 20, cooldownMs: 20 })], { red: noPassives, blue: noPassives });
  submit(waiting, 'red', 'drain', 1);
  waiting.advanceTo(0);
  waiting.advanceTo(40);
  submit(waiting, 'red', 'drain', 2);
  waiting.advanceTo(40);
  waiting.advanceTo(1040);
  assert.equal(waiting.snapshot().players.red.mp, 5);

  const idle = engineWith([active('drain', { manaCost: 100, castMs: 20, cooldownMs: 2000 })], { red: noPassives, blue: noPassives });
  submit(idle, 'red', 'drain', 1);
  idle.advanceTo(0);
  idle.advanceTo(1020);
  assert.equal(idle.snapshot().players.red.mp, 8);
});

test('T09 damage chain reflects 60, reduces 20%, absorbs 100, and applies 12 HP', () => {
  const attack = active('big_attack', { castMs: 1000, effects: [{ type: 'damage', amount: 200, interruptPower: 0 }] });
  const mirror = active('mirror_test', { effects: [{ type: 'reflect', ratio: 0.3, maxReflected: 1000, durationMs: 10_000 }] });
  const reduction = active('reduction_test', { effects: [{ type: 'reduction', amount: 0.2, durationMs: 10_000 }] });
  const shield = active('shield_test', { effects: [{ type: 'shield', amount: 100 }] });
  const engine = engineWith([attack, mirror, reduction, shield], {
    red: { ...noPassives, activeLoadout: ['big_attack'] },
    blue: { ...noPassives, activeLoadout: ['mirror_test', 'reduction_test', 'shield_test'] },
    config: { maxHp: 500 },
  });
  submit(engine, 'red', 'big_attack', 1);
  engine.advanceTo(0);
  submit(engine, 'blue', 'mirror_test', 1);
  engine.advanceTo(20);
  engine.advanceTo(40);
  submit(engine, 'blue', 'reduction_test', 2);
  engine.advanceTo(40);
  engine.advanceTo(60);
  submit(engine, 'blue', 'shield_test', 3);
  engine.advanceTo(60);
  engine.advanceTo(80);
  engine.advanceTo(1000);
  const damage = events(engine, 'DAMAGE_APPLIED', 'blue').find((event) => event.payload.sourceSpellId === 'big_attack');
  assert.equal(damage?.payload.reflected, 60);
  assert.equal(damage?.payload.reduced, 28);
  assert.equal(damage?.payload.absorbed, 100);
  assert.equal(damage?.payload.hpDamage, 12);
  assert.equal(engine.snapshot().players.blue.hp, 488);
  assert.equal(engine.snapshot().players.red.hp, 440);
  assert.equal(events(engine, 'REFLECT_TRIGGERED').length, 1);
});

test('T10 shields consume by priority then creation order and emit break events', () => {
  const attack = active('attack', { castMs: 100, effects: [{ type: 'damage', amount: 100 }] });
  const low = active('low', { effects: [{ type: 'shield', amount: 30, priority: 10 }] });
  const high = active('high', { effects: [{ type: 'shield', amount: 40, priority: 20 }] });
  const engine = engineWith([attack, low, high], {
    red: { ...noPassives, activeLoadout: ['attack'] }, blue: { ...noPassives, activeLoadout: ['low', 'high'] },
  });
  submit(engine, 'blue', 'low', 1); engine.advanceTo(0); engine.advanceTo(20);
  submit(engine, 'blue', 'high', 2); engine.advanceTo(20); engine.advanceTo(40);
  submit(engine, 'red', 'attack', 1); engine.advanceTo(40); engine.advanceTo(140);
  const damage = events(engine, 'DAMAGE_APPLIED', 'blue').find((event) => event.payload.sourceSpellId === 'attack');
  assert.equal(damage?.payload.absorbed, 70);
  assert.equal(damage?.payload.hpDamage, 30);
  assert.equal(events(engine, 'SHIELD_BROKEN', 'blue').length, 2);
});

test('T11 ordinary disturbance accumulates only after HP damage; full shield causes none', () => {
  const engine = new MatchEngine({ matchId: 'm11', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'blue', 'flash_shield', 1);
  engine.advanceTo(0);
  engine.advanceTo(820);
  submit(engine, 'blue', 'fire_storm', 2);
  engine.advanceTo(820);
  submit(engine, 'red', 'quick_fire', 1);
  assert.equal(engine.submit(makeCommand(engine, 'red', 'quick_fire', 2)).reason, 'CAST_CONFLICT');
  engine.advanceTo(820);
  engine.advanceTo(6000);
  assert.equal(events(engine, 'SPELL_INTERRUPTED', 'blue').length, 0);
  assert.equal(engine.snapshot().players.blue.currentCast?.disturbance, 0);
});

test('T12 special interrupt bypasses shields; clicks made during the cast stay invalid', () => {
  const engine = new MatchEngine({ matchId: 'm12', registry });
  engine.start({ red: noPassives, blue: noPassives });
  submit(engine, 'blue', 'eternal_wall', 1);
  engine.advanceTo(4020);
  submit(engine, 'blue', 'fire_storm', 2);
  const blueBeforeConflict = engine.snapshot().players.blue;
  assert.equal(engine.submit(makeCommand(engine, 'blue', 'quick_fire', 3)).reason, 'CAST_CONFLICT');
  assert.equal(engine.snapshot().players.blue.mp, blueBeforeConflict.mp);
  assert.deepEqual(engine.snapshot().players.blue.cooldowns, blueBeforeConflict.cooldowns);
  engine.advanceTo(4020);
  submit(engine, 'red', 'mind_shock', 1);
  engine.advanceTo(7040);
  assert.equal(events(engine, 'SPELL_INTERRUPTED', 'blue').length, 1);
  assert.equal(engine.snapshot().players.blue.queue.length, 0);
  assert.equal(events(engine, 'CAST_STARTED', 'blue').some((event) => event.payload.spellId === 'quick_fire'), false);
});

test('T13 interrupted cooldown override works and mana is not refunded', () => {
  const long = active('long', { manaCost: 40, castMs: 10_000, cooldownMs: 3000, interruptedCooldownMs: 500 });
  const force = active('force', { castMs: 1000, effects: [{ type: 'interrupt', amount: 1000, force: true }] });
  const engine = engineWith([long, force], {
    red: { ...noPassives, activeLoadout: ['long'] }, blue: { ...noPassives, activeLoadout: ['force'] },
  });
  submit(engine, 'red', 'long', 1);
  const redBeforeConflict = engine.snapshot().players.red;
  assert.equal(engine.submit(makeCommand(engine, 'red', 'long', 2)).reason, 'CAST_CONFLICT');
  assert.equal(engine.snapshot().players.red.mp, redBeforeConflict.mp);
  assert.deepEqual(engine.snapshot().players.red.cooldowns, redBeforeConflict.cooldowns);
  engine.advanceTo(0);
  submit(engine, 'blue', 'force', 1);
  engine.advanceTo(0);
  engine.advanceTo(1000);
  assert.equal(events(engine, 'SPELL_INTERRUPTED', 'red').length, 1);
  assert.ok(engine.snapshot().players.red.mp >= 60, 'interrupt must not refund the 40 MP cost');
  engine.advanceTo(1500);
  submit(engine, 'red', 'long', 3);
  engine.advanceTo(1500);
  assert.equal(events(engine, 'CAST_STARTED', 'red')[1]?.payload.startedAtMs, 1500);
});

test('T14 same-tick shield precedes damage and same-tick dispel removes the new shield', () => {
  const attack = active('attack', { castMs: 1000, effects: [{ type: 'damage', amount: 30 }] });
  const shield = active('shield', { effects: [{ type: 'shield', amount: 50 }] });
  const dispel = active('dispel', { castMs: 1000, effects: [{ type: 'dispel', target: 'SELF', tags: ['test'] }] });
  const shielded = engineWith([attack, shield], {
    red: { ...noPassives, activeLoadout: ['attack'] }, blue: { ...noPassives, activeLoadout: ['shield'] },
  });
  submit(shielded, 'red', 'attack', 1); submit(shielded, 'blue', 'shield', 1);
  shielded.advanceTo(0);
  shielded.advanceTo(1000);
  assert.equal(shielded.snapshot().players.blue.hp, 100);

  const cleansed = engineWith([attack, shield, dispel], {
    red: { ...noPassives, activeLoadout: ['attack'] }, blue: { ...noPassives, activeLoadout: ['dispel'] },
  });
  // Give the defender a real tagged shield, then cleanse and attack on the same tick.
  const taggedShield = active('tagged_shield', { effects: [{ type: 'shield', amount: 50, stackKey: 'tagged' }], tags: ['test'] });
  const taggedRegistry = new SpellRegistry([attack, taggedShield, dispel], []);
  const engine = new MatchEngine({ matchId: 'tagged', registry: taggedRegistry });
  engine.start({ red: { ...noPassives, activeLoadout: ['attack'] }, blue: { ...noPassives, activeLoadout: ['tagged_shield', 'dispel'] } });
  submit(engine, 'blue', 'tagged_shield', 1); engine.advanceTo(0); engine.advanceTo(20);
  submit(engine, 'red', 'attack', 1); submit(engine, 'blue', 'dispel', 2); engine.advanceTo(20); engine.advanceTo(1020);
  assert.equal(engine.snapshot().players.blue.hp, 70);
  assert.equal(engine.snapshot().players.blue.statuses.length, 0);
  void cleansed;
});

test('T15 simultaneous lethal damage is a draw; completed spells cannot be interrupted', () => {
  const lethal = active('lethal', { castMs: 1000, effects: [{ type: 'damage', amount: 200 }] });
  const engine = engineWith([lethal], {
    red: { ...noPassives, activeLoadout: ['lethal'] }, blue: { ...noPassives, activeLoadout: ['lethal'] },
  });
  submit(engine, 'red', 'lethal', 1); submit(engine, 'blue', 'lethal', 1);
  engine.advanceTo(0);
  engine.advanceTo(1000);
  assert.equal(engine.snapshot().winner, 'draw');
  assert.equal(events(engine, 'SPELL_INTERRUPTED').length, 0);
  assert.equal(events(engine, 'SPELL_RESOLVED').length, 2);
});

test('T16 periodic effects tick without other completions, expire, and cap independent stacks', () => {
  const dot = active('dot', { effects: [{ type: 'applyStatus', target: 'OPPONENT', status: { kind: 'periodicDamage', label: '腐蚀', amount: 4, intervalMs: 1000, durationMs: 6000, tags: ['negative'], stackKey: 'dot', stacking: 'INDEPENDENT', maxStacks: 2 } }] });
  const engine = engineWith([dot], {
    red: { ...noPassives, activeLoadout: ['dot'] }, blue: { ...noPassives, activeLoadout: ['dot'] },
  });
  submit(engine, 'red', 'dot', 1);
  engine.advanceTo(0); engine.advanceTo(20);
  submit(engine, 'red', 'dot', 2); engine.advanceTo(20); engine.advanceTo(40);
  submit(engine, 'red', 'dot', 3); engine.advanceTo(40); engine.advanceTo(60);
  assert.equal(engine.snapshot().players.blue.statuses.filter((status) => status.kind === 'periodicDamage').length, 2);
  engine.advanceTo(10_000);
  assert.equal(engine.snapshot().players.blue.statuses.filter((status) => status.kind === 'periodicDamage').length, 0);
  assert.equal(engine.snapshot().players.blue.hp, 52);
});

test('T17 storm stages reduce recovery and eventually force a finite match', () => {
  const engine = new MatchEngine({ matchId: 'm17', registry });
  engine.start({ red: noPassives, blue: noPassives });
  engine.advanceTo(180_000);
  assert.equal(engine.snapshot().stormStage, 1);
  engine.advanceTo(241_000);
  assert.equal(engine.snapshot().stormStage, 3);
  assert.equal(engine.snapshot().players.red.hp, 95);
  engine.advanceTo(260_000);
  assert.equal(engine.snapshot().phase, 'FINISHED');
  assert.equal(engine.snapshot().winner, 'draw');
  assert.equal(events(engine, 'STORM_STAGE_CHANGED').length, 3);
});

test('T18 duplicate, stale, unknown, unequipped, low confidence, and old-match inputs are rejected', () => {
  const engine = new MatchEngine({ matchId: 'm18', registry });
  engine.start({ red: { ...noPassives, activeLoadout: [] }, blue: noPassives });
  const command = submit(engine, 'red', 'quick_fire', 1);
  assert.equal(engine.submit(command).accepted, true);
  assert.equal(engine.submit({ ...command, commandId: 'other', sourceSeq: 1 }).reason, 'STALE_SEQUENCE');
  assert.equal(engine.submit({ ...command, commandId: 'unknown', sourceSeq: 2, spellId: 'nope' }).reason, 'UNKNOWN_SPELL');
  assert.equal(engine.submit({ ...command, commandId: 'unequipped', sourceSeq: 3, spellId: 'fire_storm' }).reason, 'NOT_EQUIPPED');
  assert.equal(engine.submit({ ...command, commandId: 'low', sourceSeq: 4, confidence: 0.1 }).reason, 'LOW_CONFIDENCE');
  engine.advanceTo(0);
  assert.equal(engine.snapshot().players.red.queue.length, 1);
});

test('candidate perception adapter maps strict transcripts and rejects mismatches', () => {
  const envelope = {
    protocolVersion: '0.1', type: 'cast_detected', messageId: 'evt-1', matchId: 'm',
    sourceId: 'speech-red', sourceSeq: 1, playerId: 'red',
    payload: { transcript: '烈焰疾行', confidence: 0.96 },
  };
  const result = commandFromDetection(envelope, registry);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.command.spellId, 'quick_fire');
  assert.deepEqual(commandFromDetection({ ...envelope, payload: { spellId: 'quick_fire', transcript: '微光守护' } }, registry), { ok: false, reason: 'INVALID_MESSAGE' });
});

test('T20 identical command sequences and seeds produce identical snapshots and events', () => {
  const run = () => {
    const engine = new MatchEngine({ matchId: 'replay', seed: 99, registry });
    engine.start({ red: noPassives, blue: noPassives });
    submit(engine, 'red', 'quick_fire', 1); submit(engine, 'blue', 'flash_shield', 1);
    engine.advanceTo(1000);
    engine.advanceTo(1020);
    submit(engine, 'red', 'corrosion', 2); submit(engine, 'blue', 'quick_fire', 2);
    engine.advanceTo(5000);
    return { snapshot: engine.snapshot(), events: engine.events };
  };
  assert.deepEqual(run(), run());
});

test('T22 pause freezes time and rejects input; resume and restart leave no old state', () => {
  const engine = new MatchEngine({ matchId: 'pause', registry });
  engine.start({ red: noPassives, blue: noPassives });
  engine.advanceTo(1000);
  engine.pause();
  const command: CastCommand = { commandId: 'paused', matchId: 'pause', playerId: 'red', spellId: 'quick_fire', sourceId: 'test-red', sourceSeq: 1 };
  assert.equal(engine.submit(command).reason, 'MATCH_NOT_RUNNING');
  engine.advanceTo(5000);
  assert.equal(engine.snapshot().timeMs, 1000);
  engine.resume(); engine.advanceTo(2000);
  assert.equal(engine.snapshot().timeMs, 2000);
  const restarted = new MatchEngine({ matchId: 'new', registry }); restarted.start();
  assert.equal(restarted.submit(command).reason, 'WRONG_MATCH');
  assert.equal(restarted.snapshot().timeMs, 0);
});

test('T23 loadout limits and unknown passives are validated', () => {
  assert.throws(() => new MatchEngine({ matchId: 'slots', registry }).start({
    red: { ...noPassives, activeLoadout: Array(21).fill('quick_fire') }, blue: noPassives,
  }), /too many/);
  assert.throws(() => new MatchEngine({ matchId: 'passives', registry }).start({
    red: { ...noPassives, passiveLoadout: ['blood_pact', 'mana_affinity', 'iron_will', 'shield_master'] }, blue: noPassives,
  }), /too many/);
  assert.throws(() => new MatchEngine({ matchId: 'unknown', registry }).start({
    red: { ...noPassives, passiveLoadout: ['unknown'] }, blue: noPassives,
  }), /Unknown passive/);
});

test('T24 registry rejects excessive cost, forbidden mechanics, and invalid active data', () => {
  assert.throws(() => new SpellRegistry([active('expensive', { manaCost: 101 })], []), /manaCost/);
  assert.throws(() => new SpellRegistry([active('silence', { tags: ['silence'] })], []), /forbidden/);
  assert.throws(() => new SpellRegistry([active('zero', { castMs: 0 })], []), /castMs/);
  assert.throws(() => new SpellRegistry([active('conflict-a', { incantation: 'same' }), active('conflict-b', { incantation: 'same' })], []), /conflict/);
  const illegal = active('illegal');
  (illegal.effects as unknown as { type: string }[]).push({ type: 'queue_modify' });
  assert.throws(() => new SpellRegistry([illegal], []), /unsupported effect/);
});

test('same-tick resolution is symmetric when red/blue roles are swapped', () => {
  const attack = active('attack', { castMs: 1000, effects: [{ type: 'damage', amount: 30 }] });
  const shield = active('shield', { effects: [{ type: 'shield', amount: 50 }] });
  const run = (attacker: PlayerId) => {
    const defender = attacker === 'red' ? 'blue' : 'red';
    const engine = engineWith([attack, shield], {
      red: { ...noPassives, activeLoadout: attacker === 'red' ? ['attack'] : ['shield'] },
      blue: { ...noPassives, activeLoadout: attacker === 'blue' ? ['attack'] : ['shield'] },
    });
    submit(engine, attacker, 'attack', 1);
    submit(engine, defender, 'shield', 1);
    engine.advanceTo(0);
    return engine.advanceTo(1000);
  };
  const redAttacks = run('red');
  const blueAttacks = run('blue');
  assert.equal(redAttacks.players.blue.hp, 100);
  assert.equal(blueAttacks.players.red.hp, 100);
  assert.equal(redAttacks.players.red.hp, blueAttacks.players.blue.hp);
  assert.equal(redAttacks.players.blue.hp, blueAttacks.players.red.hp);
});

test('100 seeded Bot matches complete through the same engine without cheating or deadlock', () => {
  const { summary } = simulateBotMatches({ matches: 100, seed: 20261217, maxDurationMs: 300_000, reactionMs: 500 });
  assert.equal(summary.matches, 100);
  assert.equal(summary.finished, 100);
  assert.equal(summary.aborted, 0);
  assert.equal(summary.redWins + summary.blueWins + summary.draws, 100);
  assert.ok(summary.maxDurationMs <= 300_000);
  assert.ok(summary.averageQueueLength < 10);
});
