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
let accountBalance = 10;
let modelCalls = 0;
let paymentSessionCalls = 0;
let replayStarted = 0;
let popupCount = 0;
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization,content-type,x-app-url',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Expose-Headers': 'TokenDance-Recovery-Action',
  'Content-Type': 'application/json',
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
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ balance: { credits: 10, credits_used: 10 - accountBalance, balance: accountBalance } }) });
    }

    if (url.pathname === '/gateway/v1/chat/completions') {
      assert.equal(request.headers()['x-app-url'], 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q');
      assert.equal(request.headers().authorization, 'Bearer mock-runtime-key');
      assert.equal(request.postDataJSON().model, 'kimi-k3.1-pro');
      modelCalls++;
      if (modelCalls === 1) {
        accountBalance = 0;
        return route.fulfill({ status: 402, headers: { ...headers, 'TokenDance-Recovery-Action': 'top_up_balance' }, body: JSON.stringify({ error: { message: '余额不足' } }) });
      }
      return route.fulfill({ status: 200, headers, body: JSON.stringify({ choices: [{ message: { content: 'P1 在关键交锋中取得优势。' } }] }) });
    }

    if (url.pathname.startsWith('/portal/api/v1/payment/sessions')) {
      paymentSessionCalls++;
      return route.fulfill({ status: 500, headers, body: JSON.stringify({ error: { message: 'The replay flow must not create a payment session.' } }) });
    }
    throw new Error(`Unexpected TokenDance request ${request.method()} ${request.url()}`);
  });

  const page = await context.newPage();
  const browserErrors = [];
  page.on('pageerror', (error) => browserErrors.push(error.message));
  page.on('popup', () => { popupCount++; });
  await page.goto('http://127.0.0.1:4174', { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: /MagicDuel/i }).waitFor();
  await page.locator('.td-setup').waitFor();
  assert.equal(await page.getByRole('button', { name: '连接 TokenDance' }).count(), 1);

  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: '连接 TokenDance' }).click();
  const popup = await popupPromise;
  await popup.waitForEvent('close', { timeout: 5_000 }).catch(() => {});
  const callbackUrl = new URL(popup.url());
  assert.equal(callbackUrl.pathname, '/token-callback.html');
  assert.equal(callbackUrl.search, '', 'the OAuth code must be removed from the callback address bar');
  await page.getByText('TokenDance 已连接，可开始决斗').waitFor();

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
      playMatchReplay: () => { window.__TEST_REPLAY_STARTED__ = (window.__TEST_REPLAY_STARTED__ ?? 0) + 1; return true; },
      authorizeMatchReplay: () => true,
    };
    const result = document.createElement('div');
    result.id = 'result';
    result.className = 'result-modal';
    result.innerHTML = '<div class="result-card"><div class="eyebrow">MATCH COMPLETE</div><h2>模拟比赛结束</h2><div id="result-stats"></div><div class="result-actions"><button id="result-setup">返回配置</button></div></div>';
    document.querySelector('#app').append(result);
  });

  await page.locator('.td-panel').waitFor();
  assert.equal(await page.locator('.td-balance-link').getAttribute('href'), 'https://tokendance.space/balance');
  assert.equal(await page.getByText(/支付宝|二维码|扫码/).count(), 0);
  assert.equal(await page.locator('.td-replay-play').isDisabled(), true);
  const popupCountBeforeReview = popupCount;
  await page.getByRole('button', { name: '生成 AI 复盘并解锁回放' }).click();
  await page.locator('.td-recharge').waitFor({ state: 'visible' });
  assert.equal(modelCalls, 1, 'initial model request should report insufficient balance once');
  assert.equal(popupCount, popupCountBeforeReview, 'settlement must not open an OAuth popup');

  await page.getByRole('button', { name: '已充值，继续' }).click();
  await page.locator('.td-status').filter({ hasText: '余额仍未到账' }).waitFor();
  assert.equal(modelCalls, 1, 'zero balance must not retry the model request');

  accountBalance = 5;
  await page.getByRole('button', { name: '已充值，继续' }).click();
  await page.locator('.td-content').getByText('P1 在关键交锋中取得优势。').waitFor();
  assert.equal(modelCalls, 2, 'positive balance should retry the preserved request exactly once');
  assert.equal(await page.locator('.td-replay-play').isDisabled(), false);
  assert.equal(popupCount, popupCountBeforeReview, 'replay unlock must not open another authorization popup');
  assert.equal(paymentSessionCalls, 0, 'the app must never create a payment session for replay access');

  await page.getByRole('button', { name: '播放本场回放' }).click();
  try {
    await page.locator('.td-replay-status').filter({ hasText: '正在播放本场回放。' }).waitFor({ timeout: 5_000 });
  } catch {
    throw new Error(`Replay did not start. status=${await page.locator('.td-replay-status').textContent()}, pageErrors=${browserErrors.join(' | ')}, testCalls=${await page.evaluate(() => window.__TEST_REPLAY_STARTED__ ?? 0)}`);
  }
  replayStarted = await page.evaluate(() => window.__TEST_REPLAY_STARTED__ ?? 0);
  assert.equal(replayStarted, 1, 'authorized access should call the game replay playback entry point');
  assert.deepEqual(browserErrors, []);

  const demoPage = await context.newPage();
  const demoErrors = [];
  demoPage.on('pageerror', (error) => demoErrors.push(error.message));
  await demoPage.goto('http://127.0.0.1:4174/?tokenpay-demo=insufficient', { waitUntil: 'networkidle' });
  await demoPage.locator('.td-setup-status').filter({ hasText: '不会连接或扣款' }).waitFor();
  await demoPage.evaluate(() => {
    const match = {
      matchId: 'browser-demo-match', mode: 'keyboard', timeMs: 18_000, phase: 'FINISHED', winner: 'red', stormStage: 0,
      players: {
        red: { hp: 64, maxHp: 100, mp: 41, stats: { damageDealt: 70 } },
        blue: { hp: 0, maxHp: 100, mp: 12, stats: { damageDealt: 44 } },
      },
    };
    window.__MAGICDUEL__ = {
      snapshot: () => match,
      getMatchReplay: () => ({ name: 'demo-replay', frames: [], events: [], durationMs: 0, finalSnapshot: match }),
      playMatchReplay: () => true,
      authorizeMatchReplay: () => true,
    };
    const result = document.createElement('div');
    result.id = 'result';
    result.className = 'result-modal';
    result.innerHTML = '<div class="result-card"><div class="eyebrow">MATCH COMPLETE</div><h2>余额不足演示比赛</h2><div class="result-actions"><button id="result-setup">返回配置</button></div></div>';
    document.querySelector('#app').append(result);
  });
  await demoPage.locator('.td-demo-note').filter({ hasText: '不会连接 TokenDance、发起模型请求或扣款' }).waitFor();
  assert.equal(await demoPage.locator('.td-balance-link').isVisible(), false, 'demo mode must not navigate to the real balance page');
  const modelCallsBeforeDemo = modelCalls;
  await demoPage.getByRole('button', { name: '模拟余额不足，查看充值提示' }).click();
  await demoPage.locator('.td-recharge').waitFor({ state: 'visible' });
  assert.equal(modelCalls, modelCallsBeforeDemo, 'demo shortage must not send a paid model request');
  await demoPage.getByRole('button', { name: '模拟充值到账，继续' }).click();
  await demoPage.locator('.td-content').getByText('【演示】模拟充值到账，原复盘请求已续跑。').waitFor();
  assert.equal(modelCalls, modelCallsBeforeDemo, 'demo continuation must not send a paid model request');
  assert.equal(await demoPage.locator('.td-replay-play').isDisabled(), false, 'demo continuation should unlock replay');
  assert.deepEqual(demoErrors, []);

  console.log(JSON.stringify({
    ok: true,
    checks: ['setup page offers pre-game OAuth connection', 'OAuth PKCE and app attribution', 'model calls carry fixed X-App-URL', 'settlement does not open OAuth', 'insufficient balance links to the TokenDance balance page', 'zero balance does not retry', 'positive balance retries the original request', 'successful paid model review unlocks replay', 'no payment session, QR code, or Alipay UI', 'replay playback interface runs', 'manual shortage demo avoids TokenDance model calls and unlocks replay', 'no browser errors'],
    modelCalls,
  }, null, 2));
} catch (error) {
  failure = error;
} finally {
  await browser?.close();
  preview.kill('SIGTERM');
}

if (failure) throw failure;
