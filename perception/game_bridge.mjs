// One browser connection owns one match. Only the teammate's engine resolves it.
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { PerceptionBridge } = await import(pathToFileURL(resolve('dist/src/input/bridge.js')));
const bridge = new PerceptionBridge({ mode: 'hardware' });
const engine = bridge.getEngine();
const send = message => process.stdout.write(JSON.stringify(message) + '\n');
bridge.attachClient(message => {
  // An LED command interrupts active rumble in the existing HID worker.
  // Deliver LED state first when both change in the same engine flush.
  if (message.type === 'FEEDBACK') queueMicrotask(() => send(message));
  else send(message);
});

// Count only running time, retaining fractions between fixed logic ticks.
let target = 0;
let last = performance.now();
let phase = engine.snapshot().phase;
function advance() {
  const now = performance.now();
  if (phase === 'RUNNING') {
    target += now - last;
    bridge.advanceTo(target);
  }
  last = now;
  syncPhase();
}

function syncPhase() {
  const snapshot = engine.snapshot();
  if (phase !== snapshot.phase) {
    phase = snapshot.phase;
    target = snapshot.timeMs;
    // The bridge's periodic snapshots stop when game time stops.
    send({ type: 'SNAPSHOT', match_id: engine.matchId, snapshot });
  }
}

const timer = setInterval(advance, 20);
const input = createInterface({ input: process.stdin });
input.on('line', line => {
  advance();
  bridge.handleMessage(JSON.parse(line));
  syncPhase();
});
input.on('close', () => clearInterval(timer));
