import { MatchEngine } from '../engine/engine.js';
import { MVP_CONFIG, MVP_LOADOUT } from '../engine/spells.js';
import { MVP_REGISTRY } from '../engine/mvp.js';
import { RuleBot } from '../modes/bot.js';
import type { SimulationOptions } from '../modes/simulation.js';
import type { GameSnapshot } from '../engine/types.js';

export function simulateV11(options: SimulationOptions = {}): { summary: { matches: number; finished: number; redWins: number; blueWins: number; draws: number; maxDurationMs: number; averageDurationMs: number }; last: GameSnapshot } {
  const matches = options.matches ?? 10;
  const summary = { matches: 0, finished: 0, redWins: 0, blueWins: 0, draws: 0, maxDurationMs: 0, averageDurationMs: 0 };
  let total = 0; let last: GameSnapshot | null = null;
  for (let index = 0; index < matches; index++) {
    const engine = new MatchEngine({ matchId: `v11-${index}`, mode: 'bot', seed: (options.seed ?? 20261218) + index, registry: MVP_REGISTRY, config: structuredClone(MVP_CONFIG) });
    engine.start({ red: MVP_LOADOUT.red, blue: MVP_LOADOUT.blue });
    engine.setDistance({ zone: 'MID', ratio: 0.45, source: 'simulation' });
    const bots = [new RuleBot({ playerId: 'red', reactionMs: options.reactionMs ?? 300, seed: index + 1, simple: index % 2 === 0 }), new RuleBot({ playerId: 'blue', reactionMs: options.reactionMs ?? 300, seed: index + 2 })];
    const max = options.maxDurationMs ?? 180000;
    while (engine.snapshot().phase === 'RUNNING' && engine.snapshot().timeMs < max) {
      const now = engine.snapshot().timeMs;
      for (const bot of bots) bot.update(engine);
      const zone = (['CLOSE', 'MID', 'FAR'] as const)[Math.floor(now / 5000) % 3]!;
      engine.setDistance({ zone, ratio: { CLOSE: 0.2, MID: 0.45, FAR: 0.75 }[zone], source: 'simulation' });
      engine.advanceTo(now + 100);
    }
    if (engine.snapshot().phase !== 'FINISHED') engine.abort('simulation_timeout');
    last = engine.snapshot();
    summary.matches++; total += last.timeMs;
    if (last.phase === 'FINISHED') { summary.finished++; if (last.winner === 'red') summary.redWins++; else if (last.winner === 'blue') summary.blueWins++; else summary.draws++; }
    summary.maxDurationMs = Math.max(summary.maxDurationMs, last.timeMs);
  }
  summary.averageDurationMs = Math.round(total / matches);
  if (!last) throw new Error('At least one match required');
  return { summary, last };
}
