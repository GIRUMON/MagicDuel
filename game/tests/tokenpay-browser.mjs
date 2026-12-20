import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const preview = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4174'], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
preview.stdout.on('data', (chunk) => { output += chunk; });
preview.stderr.on('data', (chunk) => { output += chunk; });

async function waitFor(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    try { const response = await fetch(url); if (response.ok) return; } catch { /* starting */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Vite preview did not start at ${url}\n${output}`);
}

const browserPath = process.env.CHROME_PATH ?? [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`,
].find((candidate) => existsSync(candidate));
if (!browserPath) throw new Error('Set CHROME_PATH to an installed Chrome or Edge executable.');

let browser;
let failure;
let modelCalls = 0;
let paymentStatus = 'pending';
let paymentSessionCreations = 0;
let replayStarted = 0;
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization,content-type,x-app-url',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Expose-Headers': 'TokenDance-Recovery-Action',
  'Content-Type': 'application/json',
};
const paymentSession = {
  id: 'browser-payment-1', amount: 1, status: 'pending',
  payment_url: 'https://payments.invalid/session/browser-payment-1',
  status_url: 'https://tokendance.space/portal/api/v1/payment/sessions/browser-payment-1',
  expired_at: 9_999_999_999, created_at: 1,
};

try {
  await waitFor('http://127.0.0.1:4174');
  const browserTemp = fileURLToPath(new URL('../test-output/browser-tmp/', import.meta.url));
  await mkdir(browserTemp, { recursive: true });
  process.env.TEMP = browserTemp;
  process.env.TMP = browserTemp;
  browser = await chromium.launch({ executablePath: browserPath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  await context.route('https://tokendance.space/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });

    if (url.pathname === '/auth') {
      assert.equal(url.searchParams.get('app_url'), 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q');
      assert.equal(url.searchParams.get('key_name'), '魔法对决');
      assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
      const callback = new URL(url.searchParams.get('callback_url'));
      callback.searchParams.set('code', 'mock-oauth-code');
      return route.fulfill({ status: 302, headers: { Location: callback.toString() } });
    }

    if (url.pathname === '/portal/api/v1/auth/keys') {
      const body = request.postDataJSON();
      assert.equal(body.code, 'mock-oauth-code');
      assert.equal(body.code_challenge_method, 'S256');
      assert.equal(typeof body.code_verifier, 'string');
      assert.ok(body.code_verifier.length >= 43);
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ key: 'mock-runtime-key' }) });
    }

    if (url.pathname === '/portal/api/v1/user/balance') {
      assert.equal(request.headers().authorization, 'Bearer mock-runtime-key');
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ balance: { credits: 10, credits_used: 0, balance: 10 } }) });
    }

    if (url.pathname === '/gateway/v1/chat/completions') {
      assert.equal(request.headers()['x-app-url'], 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q');
      assert.equal(request.headers().authorization, 'Bearer mock-runtime-key');
      modelCalls++;
      if (modelCalls === 1) {
        return route.fulfill({ status: 402, headers: { ...headers, 'TokenDance-Recovery-Action': 'top_up_balance' }, body: JSON.stringify({ error: { message: '余额不足' } }) });
      }
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ choices: [{ message: { content: 'P1 在关键交锋中取得优势。' } }] }) });
    }

    if (url.pathname === '/portal/api/v1/payment/sessions' && request.method() === 'POST') {
      assert.equal(request.headers().authorization, 'Bearer mock-runtime-key');
      paymentSessionCreations++;
      const session = paymentSessionCreations === 1 ? paymentSession : { ...paymentSession, status: 'paid' };
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ session }) });
    }

    if (url.pathname === '/portal/api/v1/payment/sessions/browser-payment-1' && request.method() === 'GET') {
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ session: { ...paymentSession, status: paymentStatus } }) });
    }

    throw new Error(`Unexpected TokenDance request ${request.method()} ${request.url()}`);
  });

  const page = await context.newPage();
  const browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  await page.goto('http://127.0.0.1:4174', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /MagicDuel/i }).waitFor();
  await page.evaluate(() => {
    const match = {
      matchId: 'browser-match-1', mode: 'keyboard', timeMs: 18_000, phase: 'FINISHED', winner: 'red', stormStage: 0,
      players: {
        red: { hp: 64, maxHp: 100, mp: 41, stats: { damageDealt: 70 } },
        blue: { hp: 0, maxHp: 100, mp: 12, stats: { damageDealt: 44 } },
      },
    };
    window.__MAGICDUEL__ = {
      snapshot: () => match,
      getMatchReplay: () => ({ name: 'mock-replay', frames: [], events: [], durationMs: 0, finalSnapshot: match }),
      playMatchReplay: () => { replayStarted++; return true; },
    };
    const result = document.createElement('div');
    result.id = 'result';
    result.className = 'result-modal';
    result.innerHTML = '<div class="result-card"><div class="eyebrow">MATCH COMPLETE</div><h2>模拟比赛结束</h2><div id="result-stats"></div><div class="result-actions"><button id="result-setup">返回配置</button></div></div>';
    document.querySelector('#app').append(result);
  });

  await page.locator('.td-panel').waitFor();
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: '生成 AI 复盘' }).click();
  const popup = await popupPromise;
  await page.getByText(/请选择充值金额/).waitFor();
  await popup.waitForEvent('close', { timeout: 5_000 }).catch(() => {});
  const callbackUrl = new URL(popup.url());
  assert.equal(callbackUrl.pathname, '/token-callback.html');
  assert.equal(callbackUrl.search, '', 'the OAuth code must be removed from the callback address bar');
  assert.equal(modelCalls, 1, 'the initial model request should run once and report insufficient balance');

  await page.getByRole('button', { name: '创建充值会话' }).click();
  await page.locator('.td-qr').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: '已充值，继续' }).click();
  await page.locator('.td-payment-state').filter({ hasText: '充值状态：pending' }).waitFor();
  assert.equal(modelCalls, 1, 'pending top-up must not retry the model request');

  paymentStatus = 'paid';
  await page.getByRole('button', { name: '已充值，继续' }).click();
  await page.locator('.td-content').getByText('P1 在关键交锋中取得优势。').waitFor();
  assert.equal(modelCalls, 2, 'a paid top-up should retry the preserved request exactly once');

  await page.getByRole('button', { name: '支付并解锁回放' }).click();
  try {
    await page.locator('.td-replay-status').getByText('支付成功，回放已解锁。').waitFor({ timeout: 5_000 });
  } catch {
    throw new Error(`Replay unlock did not complete. status=${await page.locator('.td-replay-status').textContent()}, paymentSessions=${paymentSessionCreations}, unlockDisabled=${await page.getByRole('button', { name: '支付并解锁回放' }).isDisabled()}`);
  }
  const replayButton = page.getByRole('button', { name: '播放本场回放' });
  await replayButton.click();
  await page.locator('.td-replay-status').getByText('正在播放本场回放。按空格可暂停。').waitFor();
  assert.equal(replayStarted, 1, 'paid access should call the game replay playback entry point');
  assert.deepEqual(browserErrors, []);

  console.log(JSON.stringify({
    ok: true,
    checks: ['settlement panel mounts', 'OAuth PKCE callback and app_url', 'connection check', 'fixed X-App-URL attribution', 'insufficient-balance recovery', 'pending payment does not retry', 'paid payment retries the original request', 'paid replay unlock calls playback entry point', 'no browser errors'],
    modelCalls,
  }, null, 2));
} catch (error) {
  failure = error;
} finally {
  await browser?.close();
  preview.kill('SIGTERM');
}

if (failure) throw failure;
