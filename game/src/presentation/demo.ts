import { MatchEngine } from '../engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from '../engine/spells.js';
import { MVP_REGISTRY } from '../engine/mvp.js';
import type { CastCommand, GameEvent, GameSnapshot, MatchMode, PlayerId } from '../engine/types.js';

export interface DemoFrame { timeMs: number; snapshot: GameSnapshot; events: GameEvent[] }
export interface DemoScenario { name: string; durationMs: number; frames: DemoFrame[]; finalSnapshot: GameSnapshot; events: GameEvent[] }
interface Input { at: number; player: PlayerId; spellId: string }

/** Real-engine deterministic replay. Demo controls are only mounted with ?demo=1. */
export function createDemoScenario(name: string): DemoScenario {
  const engine = new MatchEngine({ matchId: `demo-${name}`, mode: 'duel', seed: 20261218, config: MVP_CONFIG, registry: MVP_REGISTRY });
  engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
  const inputs: Input[] = name === 'protego' ? [
    { at: 0, player: 'red', spellId: 'protego' }, { at: 450, player: 'blue', spellId: 'incendio' }, { at: 1000, player: 'blue', spellId: 'crucio' },
  ] : name === 'avada-interrupt' ? [
    { at: 0, player: 'blue', spellId: 'avada' }, { at: 2500, player: 'red', spellId: 'expelliarmus' },
  ] : name === 'avada-success' ? [
    { at: 0, player: 'blue', spellId: 'avada' }, { at: 1000, player: 'red', spellId: 'protego' },
  ] : name === 'storm' ? [] : [
    { at: 0, player: 'red', spellId: 'protego' }, { at: 450, player: 'blue', spellId: 'incendio' }, { at: 1600, player: 'red', spellId: 'episkey' },
    { at: 2800, player: 'blue', spellId: 'crucio' }, { at: 4300, player: 'blue', spellId: 'dark_mist' }, { at: 5600, player: 'blue', spellId: 'avada' },
    { at: 8800, player: 'red', spellId: 'stupify' }, { at: 9300, player: 'red', spellId: 'expelliarmus' }, { at: 11000, player: 'red', spellId: 'episkey' },
  ];
  engine.setDistance({ zone: name === 'storm' || name === 'avada-success' ? 'FAR' : name === 'protego' ? 'CLOSE' : 'MID', ratio: name === 'protego' ? 0.2 : name === 'avada-success' || name === 'storm' ? 0.75 : 0.45, source: 'simulation' });
  const frames: DemoFrame[] = []; let cursor = 0; let inputIndex = 0; let commandSeq = 0;
  const duration = name === 'storm' ? 121000 : name === 'avada-success' || name === 'avada-interrupt' ? 4600 : name === 'protego' ? 3400 : 13500;
  const submit = (input: Input) => { const command: CastCommand = { commandId: `demo-${++commandSeq}`, matchId: engine.matchId, playerId: input.player, spellId: input.spellId, sourceId: 'demo', sourceSeq: commandSeq, mode: 'duel' }; return engine.submit(command); };
  for (let time = 0; time <= duration; time += 20) {
    if (name === 'all') { const zone = time < 2800 ? 'MID' : time < 4300 ? 'CLOSE' : time < 8800 ? 'MID' : time < 9300 ? 'FAR' : time < 11000 ? 'MID' : 'FAR'; engine.setDistance({ zone, ratio: { CLOSE: 0.2, MID: 0.45, FAR: 0.75 }[zone], source: 'simulation' }); }
    while (inputIndex < inputs.length && inputs[inputIndex]!.at <= time) submit(inputs[inputIndex++]!);
    if (name === 'storm' && time >= 120000 && time <= 120020) engine.setDistance({ zone: 'MID', ratio: 0.75, source: 'simulation' });
    engine.advanceTo(time); frames.push({ timeMs: time, snapshot: engine.snapshot(), events: engine.events.slice(cursor) }); cursor = engine.events.length;
    if (engine.snapshot().phase === 'FINISHED') break;
  }
  return { name, durationMs: frames.at(-1)!.timeMs, frames, finalSnapshot: engine.snapshot(), events: engine.events };
}

export class DemoPlayer {
  private startedAt = 0; private cursor = 0; private heldAt: number | null = null;
  constructor(readonly scenario: DemoScenario, private readonly onFrame: (frame: DemoFrame) => void, private readonly speed = 1) {}
  play(): void { this.startedAt = performance.now(); this.cursor = 0; this.heldAt = null; this.onFrame(this.scenario.frames[0]!); }
  update(now: number): void { if (this.heldAt !== null) return; const elapsed = (now - this.startedAt) * this.speed; while (this.cursor < this.scenario.frames.length && this.scenario.frames[this.cursor]!.timeMs <= elapsed) this.onFrame(this.scenario.frames[this.cursor++]!); }
  pause(): void { if (this.heldAt === null) this.heldAt = performance.now(); }
  resume(): void { if (this.heldAt !== null) { this.startedAt += performance.now() - this.heldAt; this.heldAt = null; } }
  get paused(): boolean { return this.heldAt !== null; }
  get finished(): boolean { return this.cursor >= this.scenario.frames.length; }
}
