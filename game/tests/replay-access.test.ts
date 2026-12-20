import assert from 'node:assert/strict';
import test from 'node:test';
import { ReplayAccessController, type ReplayPaymentGateway } from '../src/replay/access.js';

test('replay access unlocks only after a paid gateway result', async () => {
  const calls: string[] = [];
  const gateway: ReplayPaymentGateway = {
    purchaseReplay: async (replayId) => {
      calls.push(replayId);
      return { status: 'paid', entitlement: { transactionId: 'payment-1', purchasedAt: 1000 } };
    },
  };
  const controller = new ReplayAccessController(gateway, null, () => 1000);
  assert.equal(controller.hasAccess('match-1'), false);
  const result = await controller.unlock('match-1');
  assert.equal(result.state, 'unlocked');
  assert.equal(controller.hasAccess('match-1'), true);
  assert.deepEqual(calls, ['match-1']);
});

test('replay access deduplicates concurrent payments and exposes recovery instructions', async () => {
  let resolve: ((value: Awaited<ReturnType<ReplayPaymentGateway['purchaseReplay']>>) => void) | undefined;
  let calls = 0;
  const gateway: ReplayPaymentGateway = {
    purchaseReplay: async () => {
      calls++;
      return new Promise((done) => { resolve = done; });
    },
  };
  const controller = new ReplayAccessController(gateway, null);
  const first = controller.unlock('match-2');
  const second = controller.unlock('match-2');
  assert.strictEqual(first, second);
  resolve!({ status: 'insufficient_balance', recoveryAction: 'top_up_balance', message: '余额不足' });
  const result = await first;
  assert.equal(result.state, 'error');
  assert.equal(result.recoveryAction, 'top_up_balance');
  assert.equal(calls, 1);
});

test('local storage is opt-in and cannot unlock a replay by default', () => {
  const fakeStorage = {
    getItem: () => JSON.stringify({ 'match-3': { replayId: 'match-3', purchasedAt: 1 } }),
    setItem: () => undefined,
  } as unknown as Storage;
  const controller = new ReplayAccessController({ purchaseReplay: async () => ({ status: 'error' }) }, null);
  assert.equal(controller.hasAccess('match-3'), false);
  const optedIn = new ReplayAccessController({ purchaseReplay: async () => ({ status: 'error' }) }, fakeStorage);
  assert.equal(optedIn.hasAccess('match-3'), true);
});
