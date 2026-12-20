import type { GameEvent, GameSnapshot } from '../engine/types.js';
import type { DemoScenario } from '../presentation/demo.js';

/** Compact in-memory capture of a completed match for the existing DemoPlayer. */
export class MatchReplayRecorder {
  private frames: DemoScenario['frames'] = [];
  private pendingEvents: GameEvent[] = [];
  private active = false;
  private readonly intervalMs: number;

  constructor(intervalMs = 100) {
    this.intervalMs = Math.max(20, intervalMs);
  }

  start(snapshot: GameSnapshot): void {
    this.frames = [{ timeMs: snapshot.timeMs, snapshot: structuredClone(snapshot), events: [] }];
    this.pendingEvents = [];
    this.active = true;
  }

  /** Pass newly emitted engine events on every game update. */
  record(snapshot: GameSnapshot, events: GameEvent[] = []): void {
    if (!this.active) return;
    this.pendingEvents.push(...structuredClone(events));
    const last = this.frames.at(-1);
    if (last && snapshot.timeMs - last.timeMs < this.intervalMs) return;
    this.frames.push({ timeMs: snapshot.timeMs, snapshot: structuredClone(snapshot), events: this.pendingEvents });
    this.pendingEvents = [];
  }

  finish(snapshot: GameSnapshot, events: GameEvent[] = []): DemoScenario | null {
    if (!this.active || this.frames.length === 0) return null;
    this.pendingEvents.push(...structuredClone(events));
    const last = this.frames.at(-1)!;
    if (snapshot.timeMs === last.timeMs) {
      last.snapshot = structuredClone(snapshot);
      last.events.push(...this.pendingEvents);
    } else {
      this.frames.push({ timeMs: snapshot.timeMs, snapshot: structuredClone(snapshot), events: this.pendingEvents });
    }
    this.pendingEvents = [];
    this.active = false;
    const frames = structuredClone(this.frames);
    return {
      name: `match-${snapshot.matchId}`,
      durationMs: frames.at(-1)!.timeMs,
      frames,
      finalSnapshot: structuredClone(snapshot),
      events: frames.flatMap((frame) => frame.events),
    };
  }

  reset(): void {
    this.frames = [];
    this.pendingEvents = [];
    this.active = false;
  }

  get isActive(): boolean { return this.active; }
}
