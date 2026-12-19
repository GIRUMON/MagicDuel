import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
const cwd = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const out = new URL('../test-output/v13/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
await mkdir(out, { recursive: true });
process.env.TEMP = new URL('../test-output/browser-tmp/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
process.env.TMP = process.env.TEMP; await mkdir(process.env.TEMP, { recursive: true });
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4175'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; preview.stdout.on('data', (b) => log += b); preview.stderr.on('data', (b) => log += b);
for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:4175/showcase.html')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const report = { ok: false, errors: [], visuals: [], benchmark: null, diagnostics: null };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => report.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text()); });
  await page.goto('http://127.0.0.1:4175/showcase.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__SHOWCASE__?.diagnostics().renderer.clipsLoaded === 27, null, { timeout: 30000 });
  report.diagnostics = await page.evaluate(() => window.__SHOWCASE__.diagnostics());
  if (report.diagnostics.renderer.videoFailures.length) throw new Error('Video preflight failed');
  for (const [id, wait] of [['protego', 600], ['incendio', 1050], ['avada', 2000], ['avada-release', 1650], ['stupify', 1000], ['expelliarmus', 1200], ['episkey', 1300], ['crucio', 1400], ['dark_mist', 1400]]) {
    await page.evaluate((spell) => window.__SHOWCASE__.cast(spell === 'avada-release' ? 'avada' : spell), id); await page.waitForTimeout(wait);
    const d = await page.evaluate(() => window.__SHOWCASE__.diagnostics());
    report.visuals.push({ spell: id, ...d.renderer, audioSamples: d.audio.samples });
    await page.screenshot({ path: `${out}/${id}.png` });
  }
  for (const action of ['shield', 'reflect', 'break', 'interrupt', 'invalid', 'loss']) { await page.click(`[data-action="${action}"]`); await page.waitForTimeout(180); }
  await page.screenshot({ path: `${out}/events.png` });
  await page.click('[data-action="loss"]');
  for (const [player, active, expected] of [['red', true, true], ['blue', true, true], ['red', false, true], ['blue', false, false]]) { await page.evaluate(([p, a]) => window.__SHOWCASE__.setPtt(p, a), [player, active]); const d = await page.evaluate(() => window.__SHOWCASE__.diagnostics().audio); if (d.ducking !== expected) throw new Error(`PTT failed ${player}/${active}/${expected}`); }
  await page.click('[data-action="ptt-off"]');
  report.benchmark = await page.evaluate(() => new Promise((resolve) => {
    const deltas = []; let last = performance.now(); const start = last;
    function tick(t) { deltas.push(t - last); last = t; if (t - start < 10000) requestAnimationFrame(tick); else { const s = [...deltas].sort((a, b) => a - b); resolve({ seconds: 10, fps: deltas.length / ((t - start) / 1000), p95: s[Math.floor(s.length * 0.95)], max: s.at(-1), samples: deltas.length }); } } requestAnimationFrame(tick);
  }));
  if (report.errors.length) throw new Error(report.errors.join('\n'));
  report.ok = true;
} finally { await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close(); preview.kill('SIGTERM'); if (!report.ok) console.error(log); }
console.log(JSON.stringify(report, null, 2));
