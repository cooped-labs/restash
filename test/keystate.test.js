'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { keyGroupsForAccel, nextHoldAction, HOLD_MS } = require('../platform/keystate');

test('Command+R maps to the command keys and the R key', () => {
  assert.deepEqual(keyGroupsForAccel('Command+R'), [[0x37, 0x36], [0x0F]]);
  assert.equal(keyGroupsForAccel(''), null);
  assert.equal(keyGroupsForAccel('Command+F1'), null);
});

test('a short release steps, and a held shortcut recycles', () => {
  assert.equal(nextHoldAction({ elapsed: 80, held: false }), 'step');
  assert.equal(nextHoldAction({ elapsed: 200, held: true }), 'wait');
  assert.equal(nextHoldAction({ elapsed: HOLD_MS, held: true }), 'recycle');
  // Key is already up once the hold window has passed, and this tick did not
  // see the chord down, so the watcher must not also recycle.
  assert.equal(nextHoldAction({ elapsed: HOLD_MS + 20, held: false }), 'release');
  assert.equal(nextHoldAction({ elapsed: 100, held: null }), 'wait');
  assert.equal(nextHoldAction({ elapsed: HOLD_MS + 300, held: null }), 'step');
});
