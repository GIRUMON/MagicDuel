import assert from 'node:assert/strict';
import test from 'node:test';
import { ReplayAccessController } from '../src/replay/access.js';

test('replay remains locked until a successful model review grants current-match access', () => {
  const access = new ReplayAccessController();
  assert.equal(access.hasAccess('match-1'), false);
  assert.equal(access.grant('match-1'), true);
  assert.equal(access.hasAccess('match-1'), true);
  assert.equal(access.hasAccess('match-2'), false);
});

test('replay access can be revoked or cleared and rejects an empty match ID', () => {
  const access = new ReplayAccessController();
  assert.equal(access.grant(''), false);
  assert.equal(access.grant('match-3'), true);
  access.revoke('match-3');
  assert.equal(access.hasAccess('match-3'), false);
  access.grant('match-4');
  access.clear();
  assert.equal(access.hasAccess('match-4'), false);
});
