import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchEngine } from '../src/engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from '../src/engine/spells.js';
import { MVP_REGISTRY } from '../src/engine/mvp.js';
import type { GameEvent } from '../src/engine/types.js';

function make(): MatchEngine {
  const config = structuredClone(MVP_CONFIG); config.wave!.enabled = false;
  const engine = new MatchEngine({ matchId: 'v14', mode: 'duel', seed: 14, registry: MVP_REGISTRY, config });
  engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
  engine.setDistance({ zone: 'FAR', ratio: 0.7, source: 'simulation' });
  engine.advanceTo(0);
  return engine;
}
const events = (engine: MatchEngine, type: GameEvent['type']) => engine.events.filter((event) => event.type === type);

test('V1.4 short motion freezes a perfect reward on the queue entry', () => {
  const engine = make();
  const accepted = engine.submit({ commandId: 'perfect-stupify', matchId: engine.matchId, playerId: 'red', spellId: 'stupify', sourceId: 'p1', sourceSeq: 1, motion: { quality: 0.9, coverage: 1 } });
  assert.equal(accepted.accepted, true);
  engine.advanceTo(0);
  engine.advanceTo(800);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'stupify');
  assert.equal(damage?.payload.originalAmount, 21);
  assert.equal(events(engine, 'PERFECT_RELEASE').length, 1);
});

test('V1.4 threshold and invalid motion fall back to the base spell', () => {
  const engine = make();
  engine.submit({ commandId: 'base-stupify', matchId: engine.matchId, playerId: 'red', spellId: 'stupify', sourceId: 'p1', sourceSeq: 1, motion: { quality: 0.8499, coverage: 1 } });
  engine.advanceTo(0); engine.advanceTo(800);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'stupify');
  assert.equal(damage?.payload.originalAmount, 18);
  assert.equal(events(engine, 'PERFECT_RELEASE').length, 0);
});

test('V1.4 Avada scores only the CAST_STARTED to completion window', () => {
  const engine = make();
  engine.setDistance({ zone: 'FAR', ratio: 0.75, source: 'simulation' });
  engine.submit({ commandId: 'perfect-avada', matchId: engine.matchId, playerId: 'blue', spellId: 'avada', sourceId: 'p2', sourceSeq: 1 });
  engine.advanceTo(0);
  for (let index = 0; index < 70; index++) { engine.advanceTo(index * 50 + 50); assert.equal(engine.addMotionSample({ matchId: engine.matchId, playerId: 'blue', seq: index, startMs: index * 50, endMs: index * 50 + 50, steadiness: 0.95, poseValid: true }), true); }
  engine.advanceTo(3520);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'avada');
  assert.equal(damage?.payload.originalAmount, 60);
  assert.equal(events(engine, 'PERFECT_RELEASE').length, 1);
});

test('V1.4 Avada missing tail coverage uses the base reward', () => {
  const engine = make();
  engine.setDistance({ zone: 'FAR', ratio: 0.75, source: 'simulation' });
  engine.submit({ commandId: 'base-avada', matchId: engine.matchId, playerId: 'blue', spellId: 'avada', sourceId: 'p2', sourceSeq: 1 });
  engine.advanceTo(0);
  for (let index = 0; index < 62; index++) { engine.advanceTo(index * 50 + 50); assert.equal(engine.addMotionSample({ matchId: engine.matchId, playerId: 'blue', seq: index, startMs: index * 50, endMs: index * 50 + 50, steadiness: 0.95, poseValid: true }), true); }
  engine.advanceTo(3520);
  const damage = events(engine, 'DAMAGE_APPLIED').find((event) => event.payload.sourceSpellId === 'avada');
  assert.equal(damage?.payload.originalAmount, 55);
  assert.equal(events(engine, 'PERFECT_RELEASE').length, 0);
});
