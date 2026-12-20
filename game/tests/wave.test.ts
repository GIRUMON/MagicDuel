import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchEngine } from '../src/engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from '../src/engine/spells.js';
import { MVP_REGISTRY } from '../src/engine/mvp.js';
import type { GameEvent, PlayerId } from '../src/engine/types.js';

function make(): MatchEngine {
  const engine = new MatchEngine({ matchId: 'wave-test', mode: 'duel', seed: 314, registry: MVP_REGISTRY, config: structuredClone(MVP_CONFIG) });
  engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
  engine.setDistance({ zone: 'CLOSE', ratio: 0.25, source: 'simulation' });
  engine.advanceTo(0);
  return engine;
}

function submit(engine: MatchEngine, playerId: PlayerId, spellId: string, at: number, seq: number): void {
  const ack = engine.submit({ commandId: `${playerId}-${seq}`, matchId: engine.matchId, playerId, spellId, sourceId: playerId, sourceSeq: seq, inputAtMs: at });
  assert.equal(ack.accepted, true, String(ack.reason));
}

function events(engine: MatchEngine, type: GameEvent['type']): GameEvent[] {
  return engine.events.filter((event) => event.type === type);
}

function addSteadiness(engine: MatchEngine, playerId: PlayerId, value: number): void {
  for (let seq = 0; seq < 60; seq++) {
    const startMs = seq * 50;
    engine.advanceTo(Math.max(engine.snapshot().timeMs, startMs + 40));
    assert.equal(engine.addMotionSample({ matchId: engine.matchId, playerId, seq, startMs, endMs: startMs + 50, steadiness: value, poseValid: true }), true);
  }
}

test('input timestamps within 100ms start a three second wave and the steadier spell alone resolves', () => {
  const engine = make();
  submit(engine, 'red', 'expelliarmus', 0, 1);
  engine.advanceTo(0);
  assert.equal(engine.snapshot().players.red.state, 'WAIT_WAVE');
  submit(engine, 'blue', 'incendio', 80, 1);
  engine.advanceTo(80);
  assert.equal(events(engine, 'WAVE_STARTED').length, 1);
  addSteadiness(engine, 'red', 0.9);
  addSteadiness(engine, 'blue', 0.5);
  engine.advanceTo(3000);
  assert.equal(events(engine, 'WAVE_RESOLVED')[0]?.payload.winner, 'red');
  assert.equal(events(engine, 'SPELL_WAVE_LOSS').length, 1);
  assert.equal(events(engine, 'CAST_STARTED').filter((event) => event.playerId === 'blue').length, 0);
  engine.advanceTo(3600);
  assert.equal(events(engine, 'SPELL_RESOLVED').filter((event) => event.playerId === 'red').length, 1);
  assert.equal(events(engine, 'DAMAGE_APPLIED').filter((event) => event.payload.sourceSpellId === 'expelliarmus').length, 1);
  assert.equal(events(engine, 'DAMAGE_APPLIED').filter((event) => event.payload.sourceSpellId === 'incendio').length, 0);
});

test('equal or incomplete gyro data never gives either player an arbitrary wave win', () => {
  const tied = make();
  submit(tied, 'red', 'expelliarmus', 0, 1); tied.advanceTo(0);
  submit(tied, 'blue', 'incendio', 50, 1); tied.advanceTo(50);
  addSteadiness(tied, 'red', 0.8); addSteadiness(tied, 'blue', 0.8);
  tied.advanceTo(3000);
  assert.equal(tied.events.find((event) => event.type === 'WAVE_UNRESOLVED')?.payload.reason, 'tie');
  assert.equal(events(tied, 'SPELL_WAVE_LOSS').length, 0);
  assert.equal(events(tied, 'CAST_STARTED').length, 2);

  const missing = make();
  submit(missing, 'red', 'expelliarmus', 0, 1); missing.advanceTo(0);
  submit(missing, 'blue', 'incendio', 50, 1); missing.advanceTo(50);
  missing.advanceTo(3000);
  assert.equal(missing.events.find((event) => event.type === 'WAVE_UNRESOLVED')?.payload.reason, 'motion_unavailable');
  assert.equal(events(missing, 'SPELL_WAVE_LOSS').length, 0);
  assert.equal(events(missing, 'CAST_STARTED').length, 2);
});

test('inputs outside the 100ms window cast normally', () => {
  const engine = make();
  submit(engine, 'red', 'expelliarmus', 0, 1); engine.advanceTo(100);
  submit(engine, 'blue', 'incendio', 120, 1); engine.advanceTo(220);
  assert.equal(events(engine, 'WAVE_STARTED').length, 0);
  assert.equal(events(engine, 'CAST_STARTED').length, 2);
});
