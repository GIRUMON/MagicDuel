import assert from 'node:assert/strict';
import test from 'node:test';
import { MatchReplayRecorder } from '../src/replay/recording.js';
import type { GameEvent, GameSnapshot } from '../src/engine/types.js';

function snapshot(timeMs: number, phase: GameSnapshot['phase'] = 'RUNNING'): GameSnapshot {
  return {
    protocolVersion: '0.1', configVersion: 'test', matchId: 'match-recording', mode: 'duel', seed: 7,
    timeMs, phase, stormStage: 0, winner: phase === 'FINISHED' ? 'red' : null, distance: null, retreatWarning: null,
    players: {} as GameSnapshot['players'],
  };
}

function gameEvent(eventId: string, timeMs: number, type: GameEvent['type']): GameEvent {
  return { eventId, seq: timeMs, timeMs, type, payload: {} };
}

test('match replay recorder keeps ordered events and snapshots through the final frame', () => {
  const recorder = new MatchReplayRecorder(100);
  const initial = snapshot(0);
  recorder.start(initial);
  initial.timeMs = 900;

  recorder.record(snapshot(20), [gameEvent('match-started', 0, 'MATCH_STARTED')]);
  recorder.record(snapshot(100), [gameEvent('cast-started', 80, 'CAST_STARTED')]);
  recorder.record(snapshot(150), [gameEvent('spell-resolved', 140, 'SPELL_RESOLVED')]);
  const finished = snapshot(200, 'FINISHED');
  const replay = recorder.finish(finished, [gameEvent('match-ended', 200, 'MATCH_ENDED')]);

  assert.ok(replay);
  assert.deepEqual(replay.frames.map((frame) => frame.timeMs), [0, 100, 200]);
  assert.deepEqual(replay.events.map((event) => event.eventId), ['match-started', 'cast-started', 'spell-resolved', 'match-ended']);
  assert.equal(replay.frames[0]!.snapshot.timeMs, 0, 'recording must retain an immutable copy of the initial snapshot');
  assert.equal(replay.frames.at(-1)!.snapshot.phase, 'FINISHED');
  assert.equal(recorder.isActive, false);
});

test('reset discards an incomplete replay', () => {
  const recorder = new MatchReplayRecorder();
  recorder.start(snapshot(0));
  recorder.record(snapshot(100));
  recorder.reset();
  assert.equal(recorder.isActive, false);
  assert.equal(recorder.finish(snapshot(200)), null);
});
