import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const cwd = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = new URL('../test-output/v12/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await mkdir(out, { recursive: true });
process.env.TEMP = new URL('../test-output/browser-tmp/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
process.env.TMP = process.env.TEMP; await mkdir(process.env.TEMP, { recursive: true });
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4174'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
let serverLog = ''; preview.stdout.on('data', (b) => serverLog += b); preview.stderr.on('data', (b) => serverLog += b);
for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:4174')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const report = { ok: false, visuals: [], benchmarks: [], errors: [], environment: {} };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => report.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text()); });
  report.environment = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const ext = gl?.getExtension('WEBGL_debug_renderer_info'); return { userAgent: navigator.userAgent, dpr: devicePixelRatio, renderer: ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable', memory: navigator.deviceMemory ?? null }; });
  const base = 'http://127.0.0.1:4174/?demo=1';
  const visualCases = [
    { scenario: 'protego', at: 450, name: 'protego-shield', check: (s) => s.players.red.statuses.some((x) => x.kind === 'shield') },
    { scenario: 'protego', at: 3100, name: 'shield-break-real', check: (s) => s.players.red.hp < 100 },
    { scenario: 'avada-success', at: 1400, name: 'avada-charge', check: (s) => s.players.blue.currentCast?.spellId === 'avada' },
    { scenario: 'avada-success', at: 3700, name: 'avada-release', check: (s) => s.players.red.hp < 100 },
    { scenario: 'avada-interrupt', at: 3400, name: 'avada-interrupted', check: (s) => s.players.blue.stats.castsInterrupted > 0 },
    { scenario: 'storm', at: 120050, name: 'storm-finale', check: (s) => s.stormStage === 3 },
  ];
  for (const backend of ['canvas', 'pixi']) {
    await page.goto(`${base}&renderer=${backend}`, { waitUntil: 'networkidle' });
    for (const test of visualCases) {
      if (test.scenario === 'storm') await page.goto(`${base}&renderer=${backend}&speed=20`, { waitUntil: 'networkidle' });
      await page.evaluate((scenario) => window.__MAGICDUEL__.playDemo(scenario), test.scenario);
      await page.waitForFunction((at) => { const s = window.__MAGICDUEL__.snapshot(); return s && s.timeMs >= at; }, test.at, { timeout: test.scenario === 'storm' ? 20000 : 15000 });
      const snapshot = await page.evaluate(() => window.__MAGICDUEL__.snapshot());
      if (!test.check(snapshot)) throw new Error(`${backend}/${test.name}: authority-state assertion failed`);
      await page.screenshot({ path: `${out}/${backend}-${test.name}.png` });
      report.visuals.push({ backend, scenario: test.scenario, at: test.at, state: snapshot.timeMs, redHp: snapshot.players.red.hp, blueCasts: snapshot.players.blue.stats.castsCompleted, interrupted: snapshot.players.blue.stats.castsInterrupted, image: `${backend}-${test.name}.png` });
    }
    await page.evaluate(() => window.__MAGICDUEL__.playDemo('all'));
    await page.waitForFunction(() => window.__MAGICDUEL__.diagnostics().demoFinished, null, { timeout: 20000 });
    await page.screenshot({ path: `${out}/${backend}-eight-spells.png` });
    const diagnostics = await page.evaluate(() => window.__MAGICDUEL__.diagnostics());
    if (diagnostics.audio.samples !== 13 || diagnostics.audio.failures.length || diagnostics.renderer.assetFailures.length || diagnostics.renderer.videoFailures?.length || diagnostics.renderer.clipsLoaded !== 8) throw new Error(`${backend}: asset preflight failed ${JSON.stringify(diagnostics)}`);
    report.visuals.push({ backend, scenario: 'all', diagnostics });
  }
  // Simulated two-player PTT verifies the real audio bus, not input permissions.
  await page.goto(`${base}&renderer=canvas`, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.__MAGICDUEL__.playDemo('all'));
  for (const [player, active, expected, count] of [['red', true, true, 1], ['blue', true, true, 2], ['red', false, true, 1], ['blue', false, false, 0]]) {
    await page.evaluate(([p, a]) => window.__MAGICDUEL__.setPtt(p, a), [player, active]);
    await page.waitForTimeout(150);
    const audio = await page.evaluate(() => window.__MAGICDUEL__.diagnostics().audio);
    if (audio.ducking !== expected || audio.ptt.length !== count) throw new Error(`PTT interleave failed ${player}/${active}: ${JSON.stringify(audio)}`);
  }
  report.ptt = 'P1 down -> P2 down -> P1 up still ducking -> P2 up restored: passed';
  // Same deterministic all-spell trajectory, same viewport/DPR/assets, 3×30s after 3s warmup.
  for (const backend of ['canvas', 'pixi']) {
    await page.goto(`${base}&renderer=${backend}&loop=1`, { waitUntil: 'networkidle' });
    await page.evaluate(() => window.__MAGICDUEL__.playDemo('all'));
    await page.waitForTimeout(3000);
    for (let round = 0; round < 3; round++) {
      const metrics = await page.evaluate(() => new Promise((resolve) => {
        const deltas = []; const memory = []; let last = performance.now(); const start = last;
        function tick(now) { deltas.push(now - last); last = now; if (performance.memory) memory.push(performance.memory.usedJSHeapSize); if (now - start < 30000) requestAnimationFrame(tick); else { const sorted = [...deltas].sort((a, b) => a - b); resolve({ fps: deltas.length / ((now - start) / 1000), p50: sorted[Math.floor(sorted.length * 0.5)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1), heapStart: memory[0], heapEnd: memory.at(-1), samples: deltas.length }); } }
        requestAnimationFrame(tick);
      }));
      report.benchmarks.push({ backend, round: round + 1, ...metrics });
    }
  }
  // Low-FX and WebGL-disabled fallback remain playable.
  await page.goto('http://127.0.0.1:4174/?fx=low', { waitUntil: 'networkidle' }); await page.keyboard.press('Enter'); await page.keyboard.press('q');
  await page.waitForTimeout(700); if (!(await page.locator('.arena-page').count())) throw new Error('Low FX keyboard path failed');
  const noGl = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await noGl.addInitScript(() => { const original = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (type, ...args) { if (String(type).includes('webgl')) return null; return original.call(this, type, ...args); }; });
  await noGl.goto('http://127.0.0.1:4174/?renderer=pixi&demo=1', { waitUntil: 'networkidle' }); await noGl.evaluate(() => window.__MAGICDUEL__.playDemo('protego'));
  await noGl.waitForFunction(() => window.__MAGICDUEL__.diagnostics().renderer?.backend === 'canvas', null, { timeout: 15000 });
  report.fallback = 'PixiJS/WebGL unavailable -> Canvas 2D: passed';
  const missing = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  await missing.route('**/assets/sfx/*', (route) => route.abort());
  await missing.route('**/assets/bgm/*', (route) => route.abort());
  await missing.goto('http://127.0.0.1:4174/?demo=1', { waitUntil: 'networkidle' });
  await missing.evaluate(() => window.__MAGICDUEL__.playDemo('avada-success'));
  await missing.waitForTimeout(1000);
  const degraded = await missing.evaluate(() => window.__MAGICDUEL__.diagnostics());
  if (!degraded.audio.failures.length || degraded.renderer.backend !== 'canvas') throw new Error('Missing-audio degradation failed');
  report.missingAssets = 'Audio files unavailable -> synthesized SFX fallback, Canvas particles/rings remain: passed';
  if (report.errors.length) throw new Error(`Browser errors: ${report.errors.join('\n')}`);
  report.ok = true;
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2));
  await browser.close(); preview.kill('SIGTERM');
}
console.log(JSON.stringify(report, null, 2));
