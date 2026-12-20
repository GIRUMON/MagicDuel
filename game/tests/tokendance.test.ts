import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOKENDANCE_APP_URL,
  TokenDanceApiError,
  TokenDanceClient,
  isRechargeFailure,
} from '../src/integration/tokendance.js';

function jsonResponse(value: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json', ...init.headers }, ...init });
}

test('authorization URL uses S256 and attributes the application', () => {
  const client = new TokenDanceClient({ origin: 'https://tokendance.space' });
  const url = new URL(client.authorizationUrl({ codeChallenge: 'challenge value', callbackUrl: 'https://example.test/callback' }));
  assert.equal(url.pathname, '/auth');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge value');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('app_url'), TOKENDANCE_APP_URL);
  assert.equal(url.searchParams.get('key_name'), '魔法对决');
});

test('balance check uses the authorized account and does not add request attribution', async () => {
  let seenUrl = '';
  let seenHeaders = new Headers();
  const client = new TokenDanceClient({ apiKey: 'secret-key', fetchImpl: async (input, init) => {
    seenUrl = String(input);
    seenHeaders = new Headers(init?.headers);
    return jsonResponse({ balance: { credits: 20, credits_used: 5, balance: 15 } });
  } });
  assert.deepEqual(await client.getBalance(), { balance: { credits: 20, credits_used: 5, balance: 15 } });
  assert.match(seenUrl, /\/portal\/api\/v1\/user\/balance$/);
  assert.equal(seenHeaders.get('Authorization'), 'Bearer secret-key');
  assert.equal(seenHeaders.has('X-App-URL'), false);
});

test('model call carries the fixed app attribution and returns completion text', async () => {
  let seenHeaders = new Headers();
  let seenBody: unknown;
  const client = new TokenDanceClient({ apiKey: 'secret-key', fetchImpl: async (_input, init) => {
    seenHeaders = new Headers(init?.headers);
    seenBody = JSON.parse(String(init?.body));
    return jsonResponse({ choices: [{ message: { content: '复盘内容' } }] });
  } });
  const text = await client.createChatCompletion('kimi-k3.1-pro', [{ role: 'user', content: '请复盘' }]);
  assert.equal(text, '复盘内容');
  assert.equal(seenHeaders.get('Authorization'), 'Bearer secret-key');
  assert.equal(seenHeaders.get('X-App-URL'), TOKENDANCE_APP_URL);
  assert.deepEqual(seenBody, { model: 'kimi-k3.1-pro', messages: [{ role: 'user', content: '请复盘' }], stream: false });
});

test('model recovery action identifies balance top-up and quota outcomes', async () => {
  const client = new TokenDanceClient({ apiKey: 'key', fetchImpl: async () => new Response('no balance', { status: 402, headers: { 'TokenDance-Recovery-Action': 'top_up_balance' } }) });
  await assert.rejects(client.createChatCompletion('kimi-k3.1-pro', [{ role: 'user', content: 'review' }]), (error: unknown) => {
    assert.ok(error instanceof TokenDanceApiError);
    assert.equal(error.recoveryAction, 'top_up_balance');
    assert.equal(isRechargeFailure(error), true);
    return true;
  });
  assert.equal(isRechargeFailure(new TokenDanceApiError(402, 'quota', {}, 'api_key_quota')), false);
});
