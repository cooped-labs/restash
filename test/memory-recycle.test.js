'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recycleTargetBytes } = require('../memory/recycle');
const { borrowSource } = require('../memory/borrow');

const GB = 1024 ** 3;

test('borrow commits random pages in a throwaway process', () => {
  const src = borrowSource(32 * 1024 * 1024);
  assert.match(src, /randomFillSync/);
  assert.doesNotMatch(src, /Atomics\.wait/);
  assert.doesNotMatch(src, /memory_pressure/);
  assert.match(src, /33554432/);
  assert.match(src, /67108864/);
});

test('recycle commits half again free plus file cache, and stops at three quarters of RAM', () => {
  assert.equal(recycleTargetBytes({ physicalBytes: 16 * GB, cacheBytes: 3 * GB, freeBytes: 0 }), Math.floor(3 * GB * 3 / 2));
  assert.equal(recycleTargetBytes({ physicalBytes: 16 * GB, cacheBytes: 3 * GB, freeBytes: 7 * GB }), 12 * GB);
  assert.equal(recycleTargetBytes({ physicalBytes: 16 * GB, cacheBytes: 10 * GB, freeBytes: 6 * GB }), 12 * GB);
  assert.equal(recycleTargetBytes({ physicalBytes: 16 * GB, cacheBytes: 64 * 1024 * 1024, freeBytes: 8 * GB }), 0);
  assert.equal(recycleTargetBytes({ physicalBytes: 16 * GB, cacheBytes: null }), 0);
  assert.equal(recycleTargetBytes({}), 0);
});
