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

test('review without pre-game authorization asks for connection and does not call the model', async () => {
  let modelCalls = 0;
  const review = new TokenDanceAiReview(new TokenDanceClient({ fetchImpl: async () => { modelCalls++; throw new Error('request should not run'); } }));
  const result = await review.generate(buildReviewMessages({ matchId: 'm-1' }, []));
  assert.equal(result.status, 'authorization_required');
  assert.equal(modelCalls, 0);
  assert.equal(review.hasPendingRequest(), true);
});

test('insufficient balance does not retry until balance is positive and preserves the original request', async () => {
  let accountBalance = 20;
  let modelCalls = 0;
  let capturedBody: { model: string; messages: ChatMessage[] } | undefined;
  const client = new TokenDanceClient({ apiKey: 'test-key', fetchImpl: async (input, init) => {
    const url = String(input);
    if (url.endsWith('/portal/api/v1/user/balance')) return response({ balance: { credits: 20, credits_used: 20 - accountBalance, balance: accountBalance } });
    if (url.endsWith('/gateway/v1/chat/completions')) {
      modelCalls++;
      assert.equal(new Headers(init?.headers).get('X-App-URL'), 'https://tokendance.space/apps/01MA4RT7R9JM5MT6CNVAZ7SC2Q');
      capturedBody = JSON.parse(String(init?.body));
      if (modelCalls === 1) return response({ error: { message: 'insufficient balance' } }, 402, { 'TokenDance-Recovery-Action': 'top_up_balance' });
      return response({ choices: [{ message: { content: '比赛回顾成功' } }] });
    }
    throw new Error(`Unexpected URL ${url}`);
  } });
  const review = new TokenDanceAiReview(client);
  const original = buildReviewMessages({ matchId: 'm-2', winner: 'blue' }, ['CAST_STARTED', 'MATCH_ENDED']);
  const first = await review.generate(original);
  assert.equal(first.status, 'recharge_required');
  assert.equal(isRechargeFailure(new TokenDanceApiError(402, 'no balance', {}, 'top_up_balance')), true);
  assert.equal(review.hasPendingRequest(), true);
  assert.equal(capturedBody?.model, 'kimi-k3.1-pro');
  const originalBody = structuredClone(capturedBody);

  accountBalance = 0;
  const beforeFunds = await review.continueAfterBalanceTopUp();
  assert.equal(beforeFunds.status, 'recharge_required');
  assert.equal(modelCalls, 1, 'zero balance must not retry the model request');

  accountBalance = 0.25;
  const retried = await review.continueAfterBalanceTopUp();
  assert.deepEqual(retried, { status: 'success', text: '比赛回顾成功' });
  assert.deepEqual(capturedBody, originalBody);
  assert.equal(modelCalls, 2);
  assert.equal(review.hasPendingRequest(), false);
});

test('balance lookup failure does not retry the preserved request', async () => {
  let modelCalls = 0;
  let balanceChecks = 0;
  const client = new TokenDanceClient({ apiKey: 'test-key', fetchImpl: async (input) => {
    const url = String(input);
    if (url.endsWith('/portal/api/v1/user/balance')) {
      balanceChecks++;
      if (balanceChecks === 1) return response({ balance: { credits: 1, credits_used: 1, balance: 0 } });
      return response({ error: { message: 'balance unavailable' } }, 503);
    }
    if (url.endsWith('/gateway/v1/chat/completions')) {
      modelCalls++;
      return response({ error: { message: 'insufficient balance' } }, 402, { 'TokenDance-Recovery-Action': 'top_up_balance' });
    }
    throw new Error(`Unexpected URL ${url}`);
  } });
  const review = new TokenDanceAiReview(client);
  assert.equal((await review.generate(buildReviewMessages({ matchId: 'm-3' }, []))).status, 'recharge_required');
  assert.equal((await review.continueAfterBalanceTopUp()).status, 'error');
  assert.equal(modelCalls, 1);
});

test('cycle quota recovery is reported separately from an account top-up', async () => {
  const client = new TokenDanceClient({ apiKey: 'test-key', fetchImpl: async (input) => {
    const url = String(input);
    if (url.endsWith('/portal/api/v1/user/balance')) return response({ balance: { credits: 20, credits_used: 0, balance: 20 } });
    return response({ error: { message: 'quota exhausted' } }, 429, { 'TokenDance-Recovery-Action': 'api_key_quota' });
  } });
  const review = new TokenDanceAiReview(client);
  assert.equal((await review.generate(buildReviewMessages({ matchId: 'm-4' }, []))).status, 'quota_required');
});
