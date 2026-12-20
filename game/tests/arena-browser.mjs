import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const cwd = fileURLToPath(new URL('..', import.meta.url));
const out = fileURLToPath(new URL('../test-output/arena/', import.meta.url));
await mkdir(out, { recursive: true });
process.env.TEMP = fileURLToPath(new URL('../test-output/browser-tmp/', import.meta.url));
process.env.TMP = process.env.TEMP; await mkdir(process.env.TEMP, { recursive: true });
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4176'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; preview.stdout.on('data', (b) => log += b); preview.stderr.on('data', (b) => log += b);
for (let i = 0; i < 100; i++) { try { if ((await fetch('http://127.0.0.1:4176/')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const report = { ok: false, errors: [], viewports: [] };
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => report.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') report.errors.push(m.text()); });
  await page.goto('http://127.0.0.1:4176/?demo=1', { waitUntil: 'networkidle' });
  await page.keyboard.press('Enter'); await page.locator('.arena-page').waitFor();
  for (const [width, height] of [[1920, 1080], [1366, 768]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    const stage = await page.locator('.battle-stage').boundingBox();
    if (stage.x !== 0 || stage.y !== 0 || stage.width !== width || stage.height !== height) throw new Error(`Stage is not fullscreen at ${width}x${height}: ${JSON.stringify(stage)}`);
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight)) throw new Error(`Page overflow at ${width}x${height}`);
    const hud = await page.locator('.arena-hud').boundingBox();
    const redBox = await page.locator('.hud-player.red').boundingBox();
    const blueBox = await page.locator('.hud-player.blue').boundingBox();
    const clockBox = await page.locator('.hud-center').boundingBox();
    if (!redBox || !blueBox || !clockBox || redBox.y >= height / 2 || blueBox.y >= height / 2) throw new Error('HUD not at top');
    if (Math.abs(redBox.width - blueBox.width) > 1) throw new Error(`HUD widths differ: ${redBox.width} vs ${blueBox.width}`);
    if (Math.abs((clockBox.x + clockBox.width / 2) - width / 2) > 1) throw new Error('Clock is not horizontally centered');
    if (redBox.x + redBox.width > clockBox.x || blueBox.x < clockBox.x + clockBox.width) throw new Error('HUD columns overlap');
    if (await page.locator('.player-panel').count()) throw new Error('Legacy side panels remain');
    if (await page.locator('.versus').count()) throw new Error('Legacy VS remains');
    await page.keyboard.press('q'); await page.keyboard.press('u'); await page.waitForTimeout(500);
    await page.keyboard.press('Digit1');
    if (!(await page.locator('[data-cast="episkey"]').getAttribute('class'))?.includes('invalid-distance')) throw new Error('Distance grey-out failed');
    await page.screenshot({ path: `${out}/arena-${width}x${height}.png` });
    report.viewports.push({ width, height, fullscreenStage: true, overflow: false });
  }
  await page.keyboard.press('Space'); await page.locator('#pause-overlay').waitFor({ state: 'visible' });
  await page.keyboard.press('Space'); await page.locator('#pause-overlay').waitFor({ state: 'hidden' });
  await page.keyboard.press('F2'); await page.waitForTimeout(150);
  if (await page.locator('#cast-red').textContent() !== '待施法') throw new Error('Restart did not clear current cast');
  await page.keyboard.press('e');
  await page.keyboard.press('q');
  await page.locator('#toast').waitFor({ state: 'visible' });
  if (!(await page.locator('#toast').textContent())?.includes('法术冲突')) throw new Error('Rapid cast conflict was not shown');
  await page.keyboard.press('F2'); await page.waitForTimeout(100);
  await page.keyboard.press('q'); await page.keyboard.press('u');
  await page.locator('#wave-banner').waitFor({ state: 'visible' });
  if (!(await page.locator('#wave-title').textContent())?.includes('对波')) throw new Error('Near-simultaneous casts did not show the wave prompt');
  if (report.errors.length) throw new Error(report.errors.join('\n'));
  report.ok = true;
} finally { await writeFile(`${out}/report.json`, JSON.stringify(report, null, 2)); await browser.close(); preview.kill('SIGTERM'); if (!report.ok) console.error(log); }
console.log(JSON.stringify(report, null, 2));
