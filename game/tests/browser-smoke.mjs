import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
const bridge = spawn(process.execPath, ['dist/src/cli/bridge-server.js'], { cwd, env: { ...process.env, PORT: '18765' }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
preview.stdout.on('data', (chunk) => { output += chunk; });
preview.stderr.on('data', (chunk) => { output += chunk; });
bridge.stdout.on('data', (chunk) => { output += chunk; });
bridge.stderr.on('data', (chunk) => { output += chunk; });
async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(url); if (response.ok) return; } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not start: ${url}\n${output}`);
}
let browser;
try {
  await Promise.all([waitFor('http://127.0.0.1:4173'), waitFor('http://127.0.0.1:18765')]);
  // Keep Chrome's profile/cache on the project disk: CI laptops may have a full system TEMP volume.
  const browserTemp = fileURLToPath(new URL('../test-output/browser-tmp/', import.meta.url));
  await mkdir(browserTemp, { recursive: true });
  process.env.TEMP = browserTemp;
  process.env.TMP = browserTemp;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('http://127.0.0.1:4173', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /MagicDuel/i }).waitFor();
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Setup horizontal overflow');
  await mkdir(new URL('../test-output/', import.meta.url), { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL('../test-output/setup.png', import.meta.url)), fullPage: true });
  await page.keyboard.press('Enter');
  await page.locator('.arena-page').waitFor();
  await page.keyboard.press('q'); await page.keyboard.press('u');
  await page.waitForFunction(() => document.querySelector('#mp-red')?.textContent !== '100 / 100' && document.querySelector('#mp-blue')?.textContent !== '100 / 100', null, { timeout: 3000 });
  await page.keyboard.press('Digit1');
  if (!(await page.locator('[data-cast="episkey"]').getAttribute('class'))?.includes('invalid-distance')) throw new Error('Distance grey-out failed');
  await page.screenshot({ path: fileURLToPath(new URL('../test-output/arena.png', import.meta.url)) });
  if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Arena horizontal overflow');
  await page.keyboard.press('Space'); await page.locator('#pause-overlay').waitFor({ state: 'visible' });
  const paused = await page.locator('#clock').textContent(); await page.waitForTimeout(350);
  if (await page.locator('#clock').textContent() !== paused) throw new Error('Pause did not freeze authority time');
  await page.keyboard.press('Space'); await page.keyboard.press('F2'); await page.waitForTimeout(100);
  if (await page.locator('#clock').textContent() !== '00:00') throw new Error('Restart did not reset');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: /人机练习/ }).click(); await page.getByRole('button', { name: /开始决斗/ }).click();
  await page.keyboard.press('q'); await page.waitForTimeout(1000);
  const activity = await page.locator('#panel-blue').textContent();
  if (!activity?.includes('施法中') && !activity?.includes('等冷却')) throw new Error('Bot produced no activity');
  await page.screenshot({ path: fileURLToPath(new URL('../test-output/bot.png', import.meta.url)) });

  // Real WebSocket transport against the candidate server; no perception hardware involved.
  await page.goto('http://127.0.0.1:4173/?mode=hardware&ws=ws://127.0.0.1:18765', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /开始决斗/ }).click();
  await page.waitForFunction(() => document.querySelector('#distance-note')?.textContent?.includes('感知距离'));
  await page.evaluate(() => new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://127.0.0.1:18765');
    const keepAlive = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'DISTANCE_ZONE', zone: 'MID', ratio: 0.45 })); }, 150);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'DISTANCE_ZONE', zone: 'MID', ratio: 0.45 }));
      ws.send(JSON.stringify({ type: 'BODY_POS', player: 'P1', x: 0.25, y: 0.5 }));
      ws.send(JSON.stringify({ type: 'BODY_POS', player: 'P2', x: 0.75, y: 0.5 }));
    };
    ws.onmessage = (event) => {
      const message = JSON.parse(String(event.data));
      if (message.type === 'SNAPSHOT') ws.send(JSON.stringify({ type: 'SPELL_CAST', player: 'P1', spell_id: 'expelliarmus', event_id: 'browser-smoke', seq: 1, match_id: message.snapshot.matchId }));
      if (message.type === 'CAST_ACK' && message.command_id === 'browser-smoke') { if (!message.accepted) { clearInterval(keepAlive); ws.close(); reject(new Error(String(message.reason))); } }
      if (message.type === 'FEEDBACK' && message.event === 'RETREAT_WARNING') { clearInterval(keepAlive); ws.close(); resolve(); }
    };
    ws.onerror = () => { clearInterval(keepAlive); reject(new Error('WebSocket transport error')); };
  }));
  await page.waitForFunction(() => document.querySelector('#fighter-red')?.classList.contains('visible') && document.querySelector('#fighter-blue')?.classList.contains('visible'));
  if (await page.locator('.fighter svg').count() !== 2 || await page.locator('#camera-feed').count()) throw new Error('SVG player figures or camera-free arena check failed');
  await page.waitForTimeout(900);
  const feed = await page.locator('#event-feed').textContent();
  if (!feed?.includes('RETREAT_WARNING')) throw new Error(`WebSocket feedback missing: ${feed}`);
  await page.screenshot({ path: fileURLToPath(new URL('../test-output/hardware-mock.png', import.meta.url)) });
  if (errors.length) throw new Error(`Browser errors:\n${errors.join('\n')}`);
  console.log(JSON.stringify({ ok: true, checks: ['setup', 'keyboard dual input', 'distance grey-out', 'HUD', 'pause freeze', 'restart', 'Bot', 'real WebSocket transport with fake perception peer', 'SVG player figures without camera preview', 'retreat feedback', 'no browser errors'] }, null, 2));
} finally {
  await browser?.close(); preview.kill('SIGTERM'); bridge.kill('SIGTERM');
}
