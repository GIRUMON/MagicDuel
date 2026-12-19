import { PerceptionBridge, PROTOCOL_STATUS } from '../input/bridge.js';

const bridge = new PerceptionBridge({ mode: 'hardware', host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 8765) });
const port = await bridge.listen();
console.log(`MagicDuel candidate WebSocket bridge ws://${process.env.HOST ?? '127.0.0.1'}:${port}`);
console.log(PROTOCOL_STATUS);
let target = 0;
let last = performance.now();
// Demo clock; real integration should drive authority time from its game loop.
setInterval(() => {
  const now = performance.now(); target += now - last; last = now;
  if (bridge.getEngine().snapshot().phase === 'RUNNING') bridge.advanceTo(target);
}, 20);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void bridge.close().then(() => process.exit(0)); });
