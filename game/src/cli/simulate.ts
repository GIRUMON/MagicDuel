import { simulateBotMatches } from '../modes/simulation.js';

const argument = (name: string, fallback: number): number => {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  if (!Number.isFinite(value)) throw new Error(`Invalid --${name}`);
  return value;
};

const matches = argument('matches', 100);
const seed = argument('seed', 20261217);
const maxSeconds = argument('max-seconds', 360);
const result = simulateBotMatches({ matches, seed, maxDurationMs: maxSeconds * 1000 });
console.log(JSON.stringify(result.summary, null, 2));
if (process.argv.includes('--snapshot')) console.log(JSON.stringify(result.last, null, 2));
