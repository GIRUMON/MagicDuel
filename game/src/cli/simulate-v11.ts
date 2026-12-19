import { simulateV11 } from '../modes/simulation-v11.js';
const argument = (name: string, fallback: number): number => process.argv.includes(`--${name}`) ? Number(process.argv[process.argv.indexOf(`--${name}`) + 1]) : fallback;
const matches = argument('matches', 10);
const result = simulateV11({ matches, seed: argument('seed', 20261218) });
console.log(JSON.stringify(result.summary, null, 2));
if (process.argv.includes('--snapshot')) console.log(JSON.stringify(result.last, null, 2));
if (result.summary.finished !== matches) process.exitCode = 1;
