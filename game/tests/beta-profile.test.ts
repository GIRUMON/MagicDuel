import { STARTER_PASSIVES, STARTER_SPELLS } from '../src/engine/spells.js';
import { commandFromDetection } from '../src/input/adapter.js';
import { BetaLab } from '../src/modes/beta.js';
import { SpellRegistry } from '../src/engine/registry.js';
import { ProfileStore } from '../src/progression/profile.js';
import { MatchEngine } from '../src/engine/engine.js';
import assert from 'node:assert/strict';
import test from 'node:test';

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length(): number { return this.values.size; }
  clear(): void { this.values.clear(); }
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string): void { this.values.delete(key); }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}

test('T19 Beta generation is deterministic and isolated from formal spells', () => {
  const lab = new BetaLab();
  const first = lab.generate({ rhythm: ['short', 'long'], pausesMs: [120], seed: 7 });
  const second = lab.generate({ rhythm: ['short', 'long'], pausesMs: [120], seed: 7 });
  assert.deepEqual(first, second);
  const formal = new SpellRegistry(STARTER_SPELLS, STARTER_PASSIVES);
  assert.equal(formal.spells.has(first.id), false);
  assert.throws(() => lab.generate({ rhythm: ['long'] }), /2–8/);
  assert.throws(() => lab.generate({ rhythm: ['short', 'long', 'short', 'long'] }), /不支持/);
});

test('T19 Beta cast reuses the engine in an isolated practice match', () => {
  const lab = new BetaLab();
  lab.generate({ rhythm: ['short', 'long'], seed: 1 });
  const result = lab.cast();
  assert.equal(result.snapshot.mode, 'practice');
  assert.equal(result.snapshot.players.blue.hp, 80);
  assert.ok(result.events.some((event) => event.includes('SPELL_RESOLVED')));
});

test('T23 profile settlement is local, validated, and idempotent', () => {
  const storage = new MemoryStorage();
  const store = new ProfileStore(storage);
  const first = store.settle({ matchId: 'match-1', winner: 'red', profileId: 'red' });
  const duplicate = store.settle({ matchId: 'match-1', winner: 'red', profileId: 'red' });
  assert.equal(first.applied, true);
  assert.equal(duplicate.applied, false);
  assert.equal(store.snapshot().exp, 40);
  assert.equal(store.snapshot().coins, 50);
  assert.equal(store.snapshot().wins, 1);
  const reloaded = new ProfileStore(storage);
  assert.deepEqual(reloaded.snapshot(), store.snapshot());
  storage.setItem('magicduel.profile.v1', '{bad json');
  assert.equal(new ProfileStore(storage).snapshot().exp, 0);
});

test('candidate adapter and formal engine reject Beta-only spells', () => {
  const formal = new SpellRegistry(STARTER_SPELLS, STARTER_PASSIVES);
  const lab = new BetaLab();
  const definition = lab.generate({ rhythm: ['long', 'short'] });
  const adapted = commandFromDetection({
    protocolVersion: '0.1', type: 'cast_detected', messageId: 'beta-1', matchId: 'm', sourceId: 'lab', sourceSeq: 1, playerId: 'red',
    payload: { spellId: definition.id },
  }, formal);
  assert.deepEqual(adapted, { ok: false, reason: 'UNKNOWN_SPELL' });
  const engine = new MatchEngine({ matchId: 'formal', registry: formal });
  engine.start();
  assert.equal(engine.submit({ commandId: 'beta', matchId: 'formal', playerId: 'red', spellId: definition.id, sourceId: 'keyboard-red', sourceSeq: 1 }).reason, 'UNKNOWN_SPELL');
});

test('fixed ticks make snapshots independent of render-frame partitioning', () => {
  const registry = new SpellRegistry(STARTER_SPELLS, STARTER_PASSIVES);
  const run = (frames: number[]) => {
    const engine = new MatchEngine({ matchId: 'frames', seed: 3, registry });
    engine.start();
    engine.submit({ commandId: 'r', matchId: 'frames', playerId: 'red', spellId: 'quick_fire', sourceId: 'red', sourceSeq: 1 });
    engine.submit({ commandId: 'b', matchId: 'frames', playerId: 'blue', spellId: 'quick_fire', sourceId: 'blue', sourceSeq: 1 });
    engine.advanceTo(0);
    let target = 0;
    for (const frame of frames) { target += frame; engine.advanceTo(target); }
    return engine.snapshot();
  };
  assert.deepEqual(run([7, 13, 21, 59]), run([100]));
});
