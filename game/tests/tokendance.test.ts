import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TOKENDANCE_APP_URL,
  TokenDanceApiError,
  TokenDanceClient,
  TokenDanceReplayGateway,
} from '../src/integration/tokendance.js';

function jsonResponse(value: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json', ...init.headers }, ...init });
}

test('authorization URL uses S256 and the configured app attribution', () => {
  const client = new TokenDanceClient({ origin: 'https://tokendance.space' });
  const url = new URL(client.authorizationUrl({ codeChallenge: 'challenge value', callbackUrl: 'https://example.test/callback' }));
  assert.equal(url.pathname, '/auth');
  assert.equal(url.searchParams.get('code_challenge'), 'challenge value');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('app_url'), TOKENDANCE_APP_URL);
  assert.equal(url.searchParams.get('key_name'), '魔法对决');
});

test('portal payment calls include Bearer authentication without unsupported attribution headers', async () => {
  const seen: { url: string; headers: Headers; body: string }[] = [];
  const client = new TokenDanceClient({ apiKey: 'secret-key', fetchImpl: async (input, init) => {
    seen.push({ url: String(input), headers: new Headers(init?.headers), body: String(init?.body) });
    return jsonResponse({ session: { id: 'session-1', amount: 1, status: 'pending', payment_url: 'https://pay.example/qr', expired_at: 9_999_999_999, created_at: 1 } });
  } });
  const session = await client.createPaymentSession(1);
  assert.equal(session.id, 'session-1');
  assert.match(seen[0]!.url, /\/portal\/api\/v1\/payment\/sessions$/);
  assert.equal(seen[0]!.headers.get('Authorization'), 'Bearer secret-key');
  assert.equal(seen[0]!.headers.has('X-App-URL'), false);
  assert.deepEqual(JSON.parse(seen[0]!.body), { amount: 1 });
});

test('payment polling returns paid and the replay gateway creates an entitlement', async () => {
  const calls: string[] = [];
  const client = new TokenDanceClient({ apiKey: 'key', fetchImpl: async (input) => {
    calls.push(String(input));
    if (calls.length === 1) return jsonResponse({ session: { id: 's-1', amount: 1, status: 'pending', payment_url: 'https://pay.example/qr', status_url: 'https://tokendance.space/portal/api/v1/payment/sessions/s-1', expired_at: 9_999_999_999, created_at: 1 } });
    return jsonResponse({ session: { id: 's-1', amount: 1, status: 'paid', payment_url: 'https://pay.example/qr', expired_at: 9_999_999_999, created_at: 1, paid_at: 2 } });
  } });
  const gateway = new TokenDanceReplayGateway(client, { sleep: async () => undefined, onPaymentSession: (session) => assert.equal(session.id, 's-1') });
  const result = await gateway.purchaseReplay('match-1');
  assert.equal(result.status, 'paid');
  assert.equal(result.entitlement?.transactionId, 's-1');
  assert.equal(calls.length, 2);
});

test('recovery action is preserved and arbitrary status URLs are rejected', async () => {
  const client = new TokenDanceClient({ apiKey: 'key', fetchImpl: async () => new Response('no balance', { status: 402, headers: { 'TokenDance-Recovery-Action': 'top_up_balance' } }) });
  await assert.rejects(client.createPaymentSession(1), (error: unknown) => error instanceof TokenDanceApiError && error.recoveryAction === 'top_up_balance');
  const polling = new TokenDanceClient({ apiKey: 'key', fetchImpl: async () => { throw new Error('network should not be called'); } });
  await assert.rejects(polling.getPaymentSession('https://evil.example/status'), /configured TokenDance origin/);
});
