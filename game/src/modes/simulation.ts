import { MatchEngine, SpellRegistry, STARTER_PASSIVES, STARTER_SPELLS } from '../engine/index.js';
import { RuleBot } from './bot.js';
import type { GameSnapshot, PlayerConfig } from '../engine/types.js';

export interface SimulationSummary {
  matches: number;
  finished: number;
  aborted: number;
  redWins: number;
  blueWins: number;
  draws: number;
  maxDurationMs: number;
  totalDurationMs: number;
  averageQueueLength: number;
  seed: number;
}

export interface SimulationOptions {
  matches?: number;
  seed?: number;
  maxDurationMs?: number;
  reactionMs?: number;
  redConfig?: PlayerConfig;
  blueConfig?: PlayerConfig;
}

export function simulateBotMatches(options: SimulationOptions = {}): { summary: SimulationSummary; last: GameSnapshot } {
  const matches = options.matches ?? 100;
  const seed = options.seed ?? 20261217;
  const maxDurationMs = options.maxDurationMs ?? 360_000;
  const registry = new SpellRegistry(STARTER_SPELLS, STARTER_PASSIVES);
  const summary: SimulationSummary = {
    matches: 0, finished: 0, aborted: 0, redWins: 0, blueWins: 0, draws: 0,
    maxDurationMs: 0, totalDurationMs: 0, averageQueueLength: 0, seed,
  };
  let queueSamples = 0;
  let queueTotal = 0;
  let last: GameSnapshot | null = null;
  for (let index = 0; index < matches; index++) {
    const engine = new MatchEngine({ matchId: `sim-${seed}-${index}`, mode: 'bot', seed: seed + index, registry });
    engine.start({
      ...(options.redConfig ? { red: options.redConfig } : {}),
      ...(options.blueConfig ? { blue: options.blueConfig } : {}),
    });
    engine.advanceTo(0);
    const reaction = options.reactionMs ?? 500;
    const redBot = new RuleBot({ playerId: 'red', reactionMs: reaction, seed: seed + index * 2 });
    const blueBot = new RuleBot({ playerId: 'blue', reactionMs: reaction, seed: seed + index * 2 + 1 });
    while (engine.snapshot().phase === 'RUNNING' && engine.snapshot().timeMs < maxDurationMs) {
      const before = engine.snapshot();
      redBot.update(engine, before);
      blueBot.update(engine, before);
      const target = Math.min(maxDurationMs, before.timeMs + 100);
      const snapshot = engine.advanceTo(target);
      queueSamples++;
      queueTotal += snapshot.players.red.queue.length + snapshot.players.blue.queue.length;
    }
    last = engine.snapshot();
    summary.matches++;
    summary.totalDurationMs += last.timeMs;
    summary.maxDurationMs = Math.max(summary.maxDurationMs, last.timeMs);
    if (last.phase === 'FINISHED') {
      summary.finished++;
      if (last.winner === 'red') summary.redWins++;
      else if (last.winner === 'blue') summary.blueWins++;
      else summary.draws++;
    } else {
      summary.aborted++;
      engine.abort('simulation_timeout');
    }
  }
  summary.averageQueueLength = queueSamples === 0 ? 0 : queueTotal / queueSamples;
  if (!last) throw new Error('At least one match is required');
  return { summary, last };
}
