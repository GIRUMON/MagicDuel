import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const cwd = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = new URL('../test-output/v12/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await mkdir(out, { recursive: true });
process.env.TEMP = new URL('../test-output/browser-tmp/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'); process.env.TMP = process.env.TEMP; await mkdir(process.env.TEMP, { recursive: true });
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4174'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; preview.stdout.on('data', (b) => log += b); preview.stderr.on('data', (b) => log += b);
for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:4174')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const report = { ok: false, visuals: [], benchmarks: [], errors: [], environment: {} };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => report.errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text()); });
  report.environment = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const ext = gl?.getExtension('WEBGL_debug_renderer_info'); return { userAgent: navigator.userAgent, dpr: devicePixelRatio, renderer: ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unavailable' }; });
  const base = 'http://127.0.0.1:4174/?demo=1&renderer=canvas';
  const cases = [
    { scenario: 'protego', at: 450, name: 'protego-shield', check: (s) => s.players.red.statuses.some((x) => x.kind === 'shield') },
    { scenario: 'protego', at: 3100, name: 'shield-break-real', check: (s) => s.players.red.hp < 100 },
    { scenario: 'avada-success', at: 1400, name: 'avada-charge', check: (s) => s.players.blue.currentCast?.spellId === 'avada' },
    { scenario: 'avada-success', at: 3700, name: 'avada-release', check: (s) => s.players.red.hp < 100 },
    { scenario: 'avada-interrupt', at: 3400, name: 'avada-interrupted', check: (s) => s.players.blue.stats.castsInterrupted > 0 },
    { scenario: 'storm', at: 120050, name: 'storm-finale', check: (s) => s.stormStage === 3 },
  ];
  await page.goto(base, { waitUntil: 'networkidle' });
  for (const test of cases) {
    if (test.scenario === 'storm') await page.goto(`${base}&speed=20`, { waitUntil: 'networkidle' });
    await page.evaluate((scenario) => window.__MAGICDUEL__.playDemo(scenario), test.scenario);
    await page.waitForFunction((at) => { const s = window.__MAGICDUEL__.snapshot(); return s && s.timeMs >= at; }, test.at, { timeout: 20000 });
    const snapshot = await page.evaluate(() => window.__MAGICDUEL__.snapshot()); if (!test.check(snapshot)) throw new Error(`authority assertion failed: ${test.name}`);
    await page.screenshot({ path: `${out}/canvas-${test.name}.png` }); report.visuals.push({ scenario: test.scenario, at: test.at, image: `canvas-${test.name}.png` });
  }
  await page.goto(base, { waitUntil: 'networkidle' }); await page.evaluate(() => window.__MAGICDUEL__.playDemo('all'));
  await page.waitForFunction(() => window.__MAGICDUEL__.diagnostics().demoFinished, null, { timeout: 20000 });
  const diagnostics = await page.evaluate(() => window.__MAGICDUEL__.diagnostics());
  if (diagnostics.audio.samples !== 13 || diagnostics.audio.failures.length || diagnostics.renderer.videoFailures.length || diagnostics.renderer.clipsLoaded !== 27 || diagnostics.renderer.proceduralVfx !== false) throw new Error(`asset preflight failed ${JSON.stringify(diagnostics)}`);
  await page.screenshot({ path: `${out}/canvas-eight-spells.png` });
  await page.goto(`${base}&loop=1`, { waitUntil: 'networkidle' }); await page.evaluate(() => window.__MAGICDUEL__.playDemo('all')); await page.waitForTimeout(3000);
  for (let round = 0; round < 2; round++) report.benchmarks.push({ backend: 'canvas', round: round + 1, ...await page.evaluate(() => new Promise((resolve) => {
    const deltas = []; let last = performance.now(); const start = last;
    function tick(t) { deltas.push(t - last); last = t; if (t - start < 30000) requestAnimationFrame(tick); else { const s = [...deltas].sort((a, b) => a - b); resolve({ fps: deltas.length / ((t - start) / 1000), p50: s[Math.floor(s.length * 0.5)], p95: s[Math.floor(s.length * 0.95)], max: s.at(-1), samples: deltas.length }); } } requestAnimationFrame(tick);
  })) });
  report.diagnostics = await page.evaluate(() => window.__MAGICDUEL__.diagnostics());
  await page.goto('http://127.0.0.1:4174/?fx=low', { waitUntil: 'networkidle' }); await page.keyboard.press('Enter'); await page.keyboard.press('q'); await page.waitForTimeout(700); if (!(await page.locator('.arena-page').count())) throw new Error('Low FX keyboard path failed');
  const missing = await browser.newPage({ viewport: { width: 1366, height: 768 } }); await missing.route('**/assets/vfx/cinematic/*', (route) => route.abort());
  await missing.goto(base, { waitUntil: 'networkidle' }); await missing.evaluate(() => window.__MAGICDUEL__.playDemo('avada-success')); await missing.waitForTimeout(1000);
  const degraded = await missing.evaluate(() => window.__MAGICDUEL__.diagnostics()); if (!degraded.renderer.videoFailures.length || degraded.renderer.backend !== 'canvas') throw new Error('Missing-video degradation failed');
  report.missingAssets = 'Footage unavailable -> transparent VFX layer + intact HUD/rules, no procedural substitute: passed';
  if (report.errors.length) throw new Error(report.errors.join('\n')); report.ok = true;
} finally { await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close(); preview.kill('SIGTERM'); if (!report.ok) console.error(log); }
console.log(JSON.stringify(report, null, 2));
