import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoScenario } from '../src/presentation/demo.js';
import { PresentationScene } from '../src/presentation/scene.js';
import { RECIPES } from '../src/presentation/recipes.js';
import { AudioBus } from '../src/presentation/audio.js';
import type { GameSnapshot } from '../src/engine/types.js';

const clone = <T,>(value: T): T => structuredClone(value);

test('V12 recipes cover exactly eight spells with distinct shape/color and no combat values', () => {
  assert.equal(Object.keys(RECIPES).length, 8);
  assert.equal(new Set(Object.values(RECIPES).map((r) => `${r.shape}:${r.color}`)).size, 8);
  for (const recipe of Object.values(RECIPES)) assert.ok(!('damage' in recipe) && !('castMs' in recipe) && !('cooldownMs' in recipe));
});

test('V12 demo scenarios are deterministic and preserve real protego double-shield damage and avada bypass', () => {
  for (const name of ['protego', 'avada-success', 'avada-interrupt', 'all', 'storm']) {
    const a = createDemoScenario(name); const b = createDemoScenario(name);
    assert.deepEqual(a.events, b.events); assert.deepEqual(a.finalSnapshot, b.finalSnapshot);
  }
  const shield = createDemoScenario('protego');
  const breakEvent = shield.events.find((e) => e.type === 'SHIELD_BROKEN');
  assert.ok(breakEvent); assert.equal(breakEvent.payload.reason, 'depleted'); assert.ok(shield.finalSnapshot.players.red.hp < 100);
  const reflect = shield.events.find((e) => e.type === 'REFLECT_TRIGGERED');
  assert.ok(reflect); assert.equal(reflect.payload.reflected, 11);
  const success = createDemoScenario('avada-success');
  assert.ok(success.events.some((e) => e.type === 'DAMAGE_APPLIED' && e.payload.sourceSpellId === 'avada' && e.playerId === 'red' && Number(e.payload.hpDamage) === 55));
  assert.ok(success.events.some((e) => e.type === 'STATUS_APPLIED' && e.payload.kind === 'shield'));
  assert.ok(!success.events.some((e) => e.type === 'SHIELD_BROKEN' && e.payload.reason === 'depleted'));
  const interrupted = createDemoScenario('avada-interrupt');
  assert.ok(interrupted.events.some((e) => e.type === 'SPELL_INTERRUPTED' && e.playerId === 'blue'));
  assert.ok(!interrupted.events.some((e) => e.type === 'SPELL_RESOLVED' && e.playerId === 'blue' && e.payload.spellId === 'avada'));
  assert.ok(!interrupted.events.some((e) => e.type === 'DAMAGE_APPLIED' && e.payload.sourceSpellId === 'avada'));
});

test('V12 wand mapping flips once and expires to fixed point without affecting rules', () => {
  const scene = new PresentationScene(() => null); scene.resize(1000, 500); scene.setWand('red', 0.2, 0.4);
  assert.deepEqual(scene.origin('red'), { x: 800, y: 200 }); scene.time = 501; assert.deepEqual(scene.origin('red'), { x: 220, y: 275 });
  scene.setWand('blue', null, null); assert.deepEqual(scene.origin('blue'), { x: 780, y: 275 });
});

test('V12 PTT interleave keeps ducking until the last player releases', () => {
  const audio = new AudioBus(); audio.setPtt('red', true); assert.equal(audio.isDucking(), true); audio.setPtt('blue', true); audio.setPtt('red', false); assert.equal(audio.isDucking(), true); audio.setPtt('blue', false); assert.equal(audio.isDucking(), false); audio.setPtt('red', true); audio.clearSession(); assert.equal(audio.isDucking(), false);
});

test('V12 presentation replay cannot mutate authority snapshots/events and is reproducible', () => {
  const scenario = createDemoScenario('all'); const authority = clone({ frames: scenario.frames, final: scenario.finalSnapshot, events: scenario.events });
  let snapshot: GameSnapshot | null = null;
  const scene = new PresentationScene(() => snapshot); scene.resize(900, 500); scene.setWand('red', 0.2, 0.4);
  const draw = () => { const a = new PresentationScene(() => snapshot); a.resize(900, 500); a.setWand('red', 0.2, 0.4); for (let i = 0; i < scenario.frames.length; i++) { const frame = scenario.frames[i]!; snapshot = frame.snapshot; for (const event of frame.events) a.handle(event); a.sync(snapshot); if (i % 5 === 0) a.draw(100); } return a; };
  const a = draw(); const b = draw();
  assert.ok(a.clips.every((clip) => clip.source === 'charge' || clip.source === 'status' || clip.source === 'impact')); assert.deepEqual(a.auras, b.auras); assert.deepEqual(a.charges, b.charges);
  assert.deepEqual({ frames: scenario.frames, final: scenario.finalSnapshot, events: scenario.events }, authority);
});

test('V13 cinematic clips are event-driven, bounded and cancelled on interruption', () => {
  const scenario = createDemoScenario('avada-interrupt'); let snapshot: GameSnapshot | null = null; const scene = new PresentationScene(() => snapshot); scene.resize(900, 500);
  let interrupted = false;
  for (const frame of scenario.frames) { snapshot = frame.snapshot; for (const event of frame.events) { scene.handle(event); if (event.type === 'SPELL_INTERRUPTED') interrupted = true; } scene.sync(snapshot); }
  assert.ok(interrupted); assert.ok(scene.clips.length <= 16); assert.ok(!scene.clips.some((clip) => clip.loop && clip.asset === 'portal-green'));
});

test('V13 optional body tracking follows movement smoothly and holds last point on loss', () => {
  const scene = new PresentationScene(() => null); scene.resize(1000, 500); scene.setBody('red', 0.2, 0.5); scene.draw(16);
  scene.setBody('red', 0.4, 0.5); scene.draw(16); assert.ok(scene.body('red').x > 600 && scene.body('red').x < 800);
  for (let i = 0; i < 100; i++) scene.draw(16); assert.equal(scene.body('red').x, 600);
  scene.setBody('red', null, null); for (let i = 0; i < 100; i++) scene.draw(16); assert.deepEqual(scene.body('red'), { x: 600, y: 250 });
  scene.setBody('red', 0.3, 0.5); for (let i = 0; i < 100; i++) scene.draw(16); assert.equal(scene.body('red').x, 700);
});

test('V1.5 charging VFX follows the live wand port instead of its cast-start position', () => {
  const scene = new PresentationScene(() => null); scene.resize(1000, 500); scene.setWand('red', 0.2, 0.4);
  scene.handle({ eventId: 'cast', seq: 1, timeMs: 0, type: 'CAST_STARTED', playerId: 'red', payload: { spellId: 'avada', startedAtMs: 0, completesAtMs: 3500 } });
  scene.draw(16); scene.setWand('red', 0.3, 0.5);
  for (let i = 0; i < 30; i++) scene.draw(16);
  const charge = scene.clips.find((clip) => clip.source === 'charge')!;
  assert.ok(Math.abs(charge.x - 700) < 1 && Math.abs(charge.y - 250) < 1);
});

test('V12 charge/aura cleanup follows real snapshot, pause freezes presentation clock', () => {
  const scenario = createDemoScenario('avada-success'); let snapshot: GameSnapshot | null = null; const scene = new PresentationScene(() => snapshot);
  for (const frame of scenario.frames) { snapshot = frame.snapshot; for (const event of frame.events) scene.handle(event); scene.sync(snapshot); }
  assert.equal(scene.charges.size, 0); assert.equal(scene.auras.size, 0);
  const paused = new PresentationScene(() => null); paused.frozen = true; paused.draw(1000); assert.equal(paused.time, 0);
});
