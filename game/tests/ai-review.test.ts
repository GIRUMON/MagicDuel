import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReviewMessages, TokenDanceAiReview } from '../src/integration/ai-review.js';
import { isRechargeFailure, TokenDanceApiError, TokenDanceClient, type ChatMessage } from '../src/integration/tokendance.js';

const response = (payload: unknown, status = 200, headers?: HeadersInit) => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json', ...headers } });

test('AI review messages retain authoritative match result and cap event history', () => {
  const snapshot = { matchId: 'm-1', winner: 'red', phase: 'FINISHED' };
  const messages = buildReviewMessages(snapshot, Array.from({ length: 200 }, (_, index) => `event-${index}`));
  const request = JSON.parse(messages[1]!.content) as { snapshot: typeof snapshot; eventLog: string[] };
  assert.deepEqual(request.snapshot, snapshot);
  assert.equal(request.eventLog.length, 140);
  assert.equal(request.eventLog[0], 'event-60');
});

test('model request sends attributed completion and preserves exact original messages for retry', async () => {
  let completionCalls = 0;
  let capturedBody: { model: string; messages: ChatMessage[] } | undefined;
  const client = new TokenDanceClient({ apiKey: 'test-key', fetchImpl: async (input, init) => {
    const url = String(input);
    if (url.endsWith('/portal/api/v1/user/balance')) return response({ balance: { credits: 20, credits_used: 0, balance: 20 } });
    if (url.endsWith('/gateway/v1/chat/completions')) {
      completionCalls++;
      assert.equal(new Headers(init?.headers).get('X-App-URL'), 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q');
      capturedBody = JSON.parse(String(init?.body));
      if (completionCalls === 1) return response({ error: { message: 'insufficient balance' } }, 402, { 'TokenDance-Recovery-Action': 'top_up_balance' });
      return response({ choices: [{ message: { content: '比赛回顾成功' } }] });
    }
    throw new Error(`Unexpected URL ${url}`);
  } });
  const review = new TokenDanceAiReview(client);
  const original = buildReviewMessages({ matchId: 'm-2', winner: 'blue' }, ['CAST_STARTED', 'MATCH_ENDED']);
  const first = await review.generate(original, null);
  assert.equal(first.status, 'recharge_required');
  assert.equal(isRechargeFailure(new TokenDanceApiError(402, 'no balance', {}, 'top_up_balance')), true);
  assert.equal(review.hasPendingRequest(), true);
  const originalBody = structuredClone(capturedBody);

  const retried = await review.retryPendingRequest();
  assert.deepEqual(retried, { status: 'success', text: '比赛回顾成功' });
  assert.deepEqual(capturedBody, originalBody);
  assert.equal(review.hasPendingRequest(), false);
});

test('recharge confirmation retries only after paid status', async () => {
  let modelCalls = 0;
  let paymentChecks = 0;
  const session = { id: 'pay-1', amount: 1, status: 'pending', payment_url: 'https://pay.invalid/qr', status_url: 'https://tokendance.space/portal/api/v1/payment/sessions/pay-1', expired_at: 9_999_999_999, created_at: 1 };
  const client = new TokenDanceClient({ apiKey: 'test-key', fetchImpl: async (input) => {
    const url = String(input);
    if (url.endsWith('/portal/api/v1/user/balance')) return response({ balance: { credits: 10, credits_used: 0, balance: 10 } });
    if (url.endsWith('/gateway/v1/chat/completions')) {
      modelCalls++;
      return modelCalls === 1
        ? response({ error: { message: 'insufficient balance' } }, 402, { 'TokenDance-Recovery-Action': 'top_up_balance' })
        : response({ choices: [{ message: { content: '复盘' } }] });
    }
    if (url.endsWith('/portal/api/v1/payment/sessions')) return response({ session });
    if (url.endsWith('/portal/api/v1/payment/sessions/pay-1')) {
      paymentChecks++;
      return response({ session: { ...session, status: paymentChecks === 1 ? 'pending' : 'paid' } });
    }
    throw new Error(`Unexpected URL ${url}`);
  } });
  const review = new TokenDanceAiReview(client);
  assert.equal((await review.generate(buildReviewMessages({ matchId: 'm-3' }, []), null)).status, 'recharge_required');
  await review.createRechargeSession(1);
  assert.equal((await review.continueAfterRecharge()).status, 'pending_payment');
  assert.equal(modelCalls, 1);
  assert.equal((await review.continueAfterRecharge()).status, 'success');
  assert.equal(modelCalls, 2);
});
