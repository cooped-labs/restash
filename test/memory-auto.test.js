'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAutoBytes, shouldAutoClean, AUTO_COOLDOWN_MS, GB } = require('../memory/auto');

test('auto-clean accepts only the offered thresholds', () => {
  assert.equal(normalizeAutoBytes(0), 0);
  assert.equal(normalizeAutoBytes(2 * GB), 2 * GB);
  assert.equal(normalizeAutoBytes(4 * GB), 4 * GB);
  assert.equal(normalizeAutoBytes(6 * GB), 6 * GB);
  assert.equal(normalizeAutoBytes('2147483648'), 2 * GB);
  assert.equal(normalizeAutoBytes(3 * GB), 0);
  assert.equal(normalizeAutoBytes(null), 0);
  assert.equal(normalizeAutoBytes('soon'), 0);
});

test('auto-clean runs only while free memory is under the chosen threshold', () => {
  const now = AUTO_COOLDOWN_MS + 10_000;
  const base = { thresholdBytes: 4 * GB, freeBytes: 3 * GB, now, lastCleanAt: 0, cleaning: false };
  assert.equal(shouldAutoClean(base), true);
  assert.equal(shouldAutoClean({ ...base, freeBytes: 4 * GB }), false);
  assert.equal(shouldAutoClean({ ...base, thresholdBytes: 0 }), false);
  assert.equal(shouldAutoClean({ ...base, freeBytes: null }), false);
  assert.equal(shouldAutoClean({ ...base, cleaning: true }), false);
  assert.equal(shouldAutoClean({ ...base, lastCleanAt: now - AUTO_COOLDOWN_MS + 1 }), false);
  assert.equal(shouldAutoClean({ ...base, lastCleanAt: now - AUTO_COOLDOWN_MS }), true);
});
