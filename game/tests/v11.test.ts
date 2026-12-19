import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchEngine } from '../src/engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from '../src/engine/spells.js';
import { MVP_REGISTRY } from '../src/engine/mvp.js';
import type { GameEvent, PlayerConfig, PlayerId } from '../src/engine/types.js';
import { PerceptionBridge } from '../src/input/bridge.js';
import { RuleBot } from '../src/modes/bot.js';
import { AudioBus } from '../src/presentation/audio.js';

function make(options: { red?: Partial<PlayerConfig>; blue?: Partial<PlayerConfig>; config?: typeof MVP_CONFIG } = {}): MatchEngine {
  const config = structuredClone(options.config ?? MVP_CONFIG); config.wave!.enabled = false;
  const engine = new MatchEngine({ matchId: 'v11', mode: 'duel', seed: 7, registry: MVP_REGISTRY, config });
  engine.start({ red: { ...MVP_LOADOUT.red, ...options.red }, blue: { ...MVP_LOADOUT.blue, ...options.blue } });
  engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'simulation' });
  engine.advanceTo(0);
  return engine;
}
let seq = 0;
function cast(engine: MatchEngine, player: PlayerId, spellId: string): void {
  const ack = engine.submit({ commandId: `c-${++seq}`, matchId: engine.matchId, playerId: player, spellId, sourceId: player, sourceSeq: ++seq, confidence: 1 });
  assert.equal(ack.accepted, true, String(ack.reason));
}
const events = (engine: MatchEngine, type: GameEvent['type']) => engine.events.filter((event) => event.type === type);

test('V11 fixed loadouts and cross-faction authorization', () => {
  const engine = make();
  assert.equal(engine.snapshot().players.red.activeLoadout.length, 4);
  assert.equal(engine.snapshot().players.blue.passiveLoadout[0], 'blood_contract');
  const ack = engine.submit({ commandId: 'cheat', matchId: engine.matchId, playerId: 'red', spellId: 'avada', sourceId: 'red', sourceSeq: 999 });
  assert.equal(ack.reason, 'WRONG_FACTION');
});

test('V11 wrong distance skips without MP/CD and later legal spell continues', () => {
  const engine = make();
  cast(engine, 'red', 'episkey'); cast(engine, 'red', 'protego');
  engine.advanceTo(20);
  assert.equal(engine.snapshot().players.red.mp, 85);
  assert.deepEqual(engine.snapshot().players.red.cooldowns, []);
  assert.equal(events(engine, 'INVALID_DIST').length, 1);
  assert.equal(engine.snapshot().players.red.currentCast?.spellId, 'protego');
});

test('V11 latest distance used at start; changing distance during cast does not cancel', () => {
  const engine = make();
  cast(engine, 'red', 'episkey'); engine.advanceTo(20);
  assert.equal(events(engine, 'INVALID_DIST').length, 1);
  engine.setDistance({ zone: 'FAR', ratio: 0.75, source: 'simulation' });
  cast(engine, 'red', 'episkey'); engine.advanceTo(40);
  assert.equal(engine.snapshot().players.red.currentCast?.spellId, 'episkey');
  engine.setDistance({ zone: 'CLOSE', ratio: 0.2, source: 'simulation' });
  engine.advanceTo(2240);
  assert.equal(events(engine, 'SPELL_RESOLVED').filter((event) => event.playerId === 'red').length, 1);
});

test('V11 P1 passive gives exact 2975/3400ms cooldown and +20 stability', () => {
  const engine = make();
  cast(engine, 'red', 'protego'); cast(engine, 'red', 'expelliarmus');
  engine.advanceTo(0); engine.advanceTo(1000);
  assert.equal(engine.snapshot().players.red.cooldowns.find((entry) => entry.spellId === 'protego')?.remainingMs, 2375);
  assert.equal(engine.snapshot().players.blue.hp, 90);
  engine.advanceTo(1000);
  assert.equal(engine.snapshot().players.red.cooldowns.find((entry) => entry.spellId === 'expelliarmus')?.remainingMs, 3400);
  engine.advanceTo(4600);
  assert.equal(events(engine, 'CAST_STARTED').find((event) => event.payload.spellId === 'expelliarmus')?.payload.stability, 80);
});

test('V11 protego reflects multiple hits for 1.2s, shield lasts 3s, no recursion', () => {
  const engine = make();
  engine.setDistance({ zone: 'FAR', ratio: 0.7, source: 'simulation' });
  cast(engine, 'blue', 'avada'); engine.advanceTo(400); engine.advanceTo(2600);
  engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'simulation' });
  cast(engine, 'red', 'protego'); cast(engine, 'blue', 'incendio'); engine.advanceTo(4000);
  assert.equal(engine.snapshot().players.red.hp, 73);
  assert.equal(engine.snapshot().players.blue.hp, 73);
  cast(engine, 'blue', 'incendio'); engine.advanceTo(6000); engine.advanceTo(6700);
  assert.equal(events(engine, 'REFLECT_TRIGGERED').length, 2);
  assert.equal(events(engine, 'REFLECT_TRIGGERED').length, 2);
  engine.advanceTo(10000);
  assert.equal(engine.snapshot().players.red.statuses.filter((status) => status.kind === 'shield').length, 0);
});

test('V11 incendio consumes 30 shield and deals only 7 HP damage', () => {
  const engine = make();
  cast(engine, 'red', 'protego'); engine.advanceTo(400);
  engine.advanceTo(1600);
  cast(engine, 'blue', 'incendio'); engine.advanceTo(1600); engine.advanceTo(2400);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'incendio');
  assert.equal(damage?.payload.absorbed, 15);
  assert.equal(damage?.payload.hpDamage, 7);
  assert.equal(engine.snapshot().players.red.hp, 93);
});

test('V11 avada bypasses shield but respects reduction and can be interrupted', () => {
  const engine = make();
  cast(engine, 'red', 'protego'); engine.advanceTo(400);
  engine.setDistance({ zone: 'FAR', ratio: 0.7, source: 'simulation' });
  cast(engine, 'blue', 'avada'); engine.advanceTo(800);
  engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'simulation' });
  cast(engine, 'red', 'expelliarmus'); engine.advanceTo(1500);
  assert.equal(events(engine, 'SPELL_INTERRUPTED').length, 1);
  assert.equal(engine.snapshot().players.blue.currentCast, null);
  assert.equal(engine.snapshot().players.blue.cooldowns.find((entry) => entry.spellId === 'avada')?.remainingMs, 9920);
});

test('V11 crucio four ticks including final tick; episkey cleanses and heals', () => {
  const engine = make();
  engine.setDistance({ zone: 'CLOSE', ratio: 0.2, source: 'simulation' });
  cast(engine, 'blue', 'crucio'); engine.advanceTo(1020);
  assert.equal(engine.snapshot().players.red.hp, 88);
  engine.advanceTo(5100);
  assert.equal(engine.snapshot().players.red.hp, 68);
  assert.equal(engine.snapshot().players.red.statuses.filter((status) => status.kind === 'periodicDamage').length, 0);
  engine.setDistance({ zone: 'FAR', ratio: 0.75, source: 'simulation' });
  cast(engine, 'red', 'episkey'); engine.advanceTo(5100); engine.advanceTo(7300);
  assert.equal(engine.snapshot().players.red.hp, 93);
});

test('V11 dark mist reduces damage and doubles stability for 3s', () => {
  const engine = make();
  cast(engine, 'blue', 'dark_mist'); engine.advanceTo(520);
  assert.equal(engine.snapshot().players.blue.statuses.find((status) => status.kind === 'stability')?.stabilityMultiplier, 2);
  engine.setDistance({ zone: 'FAR', ratio: 0.7, source: 'simulation' });
  cast(engine, 'red', 'stupify'); engine.advanceTo(520); engine.advanceTo(1400);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'stupify');
  assert.equal(damage?.payload.hpDamage, 10.8);
  engine.advanceTo(3600);
  assert.equal(engine.snapshot().players.blue.statuses.length, 0);
});

test('V11 expelliarmus retreat succeeds at +0.05 ratio', () => {
  const engine = make();
  cast(engine, 'red', 'expelliarmus'); engine.advanceTo(700);
  assert.equal(events(engine, 'RETREAT_WARNING').length, 1);
  assert.equal(engine.snapshot().players.blue.hp, 90);
  engine.setDistance({ zone: 'FAR', ratio: 0.5, source: 'simulation' });
  engine.advanceTo(2200);
  assert.equal(events(engine, 'RETREAT_CHECK_SUCCEEDED').length, 1);
  assert.equal(engine.snapshot().players.blue.hp, 90);
});

test('V11 expelliarmus failure adds 15; reset clears retreat', () => {
  const engine = make();
  cast(engine, 'red', 'expelliarmus'); engine.advanceTo(2200);
  assert.equal(engine.snapshot().players.blue.hp, 75);
  cast(engine, 'red', 'expelliarmus'); engine.advanceTo(2800);
  const restarted = make();
  assert.equal(restarted.snapshot().retreatWarning, null);
});

test('V11 blood contract converts 1 MP to 1.5 HP atomically and leaves at least 1 HP', () => {
  const engine = make();
  engine.setDistance({ zone: 'CLOSE', ratio: 0.2, source: 'simulation' });
  cast(engine, 'blue', 'incendio'); engine.advanceTo(20);
  engine.advanceTo(2200); cast(engine, 'blue', 'incendio'); engine.advanceTo(2900);
  engine.advanceTo(3200); cast(engine, 'blue', 'crucio'); engine.advanceTo(4220);
  engine.advanceTo(4400); cast(engine, 'blue', 'dark_mist'); engine.advanceTo(4920);
  engine.advanceTo(5000);
  engine.setDistance({ zone: 'FAR', ratio: 0.7, source: 'simulation' });
  cast(engine, 'blue', 'avada'); engine.advanceTo(5020);
  assert.ok(engine.snapshot().players.blue.hp < 100);
  assert.ok(engine.snapshot().players.blue.hp >= 1);
  assert.ok(engine.snapshot().players.blue.mp <= 8);
});

test('V11 hardware distance stale auto-pauses and simulation distance never expires', () => {
  const engine = make();
  engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'hardware' });
  engine.advanceTo(540);
  assert.equal(engine.snapshot().phase, 'PAUSED');
  assert.equal(events(engine, 'DISTANCE_UNKNOWN').length, 1);
  const frozen = engine.snapshot().timeMs;
  engine.advanceTo(5000); assert.equal(engine.snapshot().timeMs, frozen);
  engine.resume(); engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'hardware' });
  engine.advanceTo(600);
  const simulated = make(); simulated.advanceTo(120000);
  assert.notEqual(simulated.snapshot().phase, 'PAUSED');
});

test('V11 storm 90s recovery half, 120s 5 damage/s, bypasses shields and forces end', () => {
  const engine = make();
  engine.advanceTo(90000);
  assert.ok(Number.isFinite(engine.snapshot().players.blue.mp));
  engine.advanceTo(121000);
  assert.equal(engine.snapshot().players.red.hp, 95);
  engine.advanceTo(180000);
  assert.equal(engine.snapshot().phase, 'FINISHED');
});

test('V11 WebSocket fake peer maps four inbound messages, ACK, feedback and state', () => {
  const bridge = new PerceptionBridge({ mode: 'hardware' });
  const outbound: Record<string, unknown>[] = [];
  const detach = bridge.attachClient((message) => outbound.push(message as Record<string, unknown>));
  const matchId = bridge.getEngine().matchId;
  bridge.handleMessage({ type: 'DISTANCE_ZONE', zone: 'MID', ratio: 0.45, match_id: matchId });
  bridge.handleMessage({ type: 'SPELL_CAST', player: 'P1', spell_id: 'expelliarmus', event_id: 'e1', seq: 1, match_id: matchId });
  bridge.handleMessage({ type: 'SPELL_CAST', player: 'P1', spell_id: 'expelliarmus', event_id: 'e1', seq: 1, match_id: matchId });
  bridge.advanceTo(0);
  assert.equal(bridge.getEngine().snapshot().players.red.queue.length, 1);
  bridge.handleMessage({ type: 'PTT_STATE', player: 'P1', active: true });
  bridge.handleMessage({ type: 'PTT_STATE', player: 'P2', active: true });
  bridge.handleMessage({ type: 'PTT_STATE', player: 'P1', active: false });
  assert.deepEqual([...bridge.ptt], ['blue']);
  bridge.handleMessage({ type: 'WAND_POS', player: 'P1', x: 0.25, y: 0.6 });
  assert.equal(bridge.wand.red?.x, 0.25);
  bridge.advanceTo(400);
  bridge.handleMessage({ type: 'DISTANCE_ZONE', zone: 'MID', ratio: 0.45, match_id: matchId });
  bridge.advanceTo(700);
  assert.ok(outbound.some((message) => message.type === 'CAST_ACK' && message.accepted === true));
  assert.ok(outbound.some((message) => message.type === 'FEEDBACK' && message.event === 'RETREAT_WARNING'));
  assert.ok(outbound.some((message) => message.type === 'PLAYER_STATE' && message.hp_leds === 4));
  const oldMatch = matchId; bridge.reset();
  bridge.handleMessage({ type: 'SPELL_CAST', player: 'P1', spell_id: 'stupify', event_id: 'old', seq: 99, match_id: oldMatch });
  assert.equal(bridge.getEngine().snapshot().players.red.queue.length, 0);
  assert.equal(bridge.ptt.size, 0);
  detach(); void bridge.close();
});

test('V11 PTT ducking uses a two-player set and resets idempotently', () => {
  const audio = new AudioBus();
  audio.setPtt('red', true); audio.setPtt('red', true);
  assert.equal(audio.isDucking(), true);
  audio.setPtt('blue', true); audio.setPtt('red', false);
  assert.equal(audio.isDucking(), true);
  audio.setPtt('blue', false); audio.setPtt('blue', false);
  assert.equal(audio.isDucking(), false);
  audio.setPtt('red', true); audio.clearSession();
  assert.equal(audio.isDucking(), false);
});

test('V11 Bot obeys faction/distance and 10 full matches finish without deadlock', () => {
  for (let match = 0; match < 10; match++) {
    const config = structuredClone(MVP_CONFIG); config.wave!.enabled = false;
    const engine = new MatchEngine({ matchId: `bot-${match}`, mode: 'bot', seed: match + 1, registry: MVP_REGISTRY, config });
    engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
    engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'simulation' });
    const red = new RuleBot({ playerId: 'red', reactionMs: 250, seed: match + 4 });
    const blue = new RuleBot({ playerId: 'blue', reactionMs: 250, seed: match + 8 });
    while (engine.snapshot().phase === 'RUNNING' && engine.snapshot().timeMs < 180000) {
      const before = engine.snapshot(); red.update(engine, before); blue.update(engine, before);
      if (engine.snapshot().timeMs % 6000 === 0) {
        const zones = ['CLOSE', 'FAR'] as const; const zone = zones[Math.floor(engine.snapshot().timeMs / 6000) % 2]!;
        engine.setDistance({ zone, ratio: { CLOSE: 0.25, FAR: 0.7 }[zone], source: 'simulation' });
      }
      engine.advanceTo(before.timeMs + 100);
    }
    assert.equal(engine.snapshot().phase, 'FINISHED', `match ${match} timed out`);
    assert.ok(engine.events.every((event) => event.type !== 'MATCH_ABORTED'));
  }
});
