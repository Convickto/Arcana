import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createClientActionId,
  getReconnectDelayMs,
  RECONNECT_BACKOFF_MS
} from './onlineClient';

test('onlineClient reconnect backoff provides at least 3 increasing attempts before giving up', () => {
  assert.ok(RECONNECT_BACKOFF_MS.length >= 3);
  for (let i = 1; i < RECONNECT_BACKOFF_MS.length; i++) {
    assert.ok(RECONNECT_BACKOFF_MS[i] > RECONNECT_BACKOFF_MS[i - 1]);
  }
  assert.equal(getReconnectDelayMs(0), RECONNECT_BACKOFF_MS[0]);
  assert.equal(getReconnectDelayMs(RECONNECT_BACKOFF_MS.length - 1), RECONNECT_BACKOFF_MS[RECONNECT_BACKOFF_MS.length - 1]);
  assert.equal(getReconnectDelayMs(RECONNECT_BACKOFF_MS.length), null);
  assert.equal(getReconnectDelayMs(-1), null);
});

test('createClientActionId returns unique non-empty ids for action deduplication', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const id = createClientActionId();
    assert.ok(id.length >= 8);
    assert.equal(seen.has(id), false);
    seen.add(id);
  }
});
