'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cacheTargets, cleanCaches, describeClean } = require('../memory/disk');

const DAY = 24 * 60 * 60 * 1000;

function tempHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'restash-disk-'));
}

async function age(file, days) {
  const when = new Date(Date.now() - days * DAY);
  await fs.promises.utimes(file, when, when);
}

test('cache targets stay inside home and off personal folders', () => {
  const home = '/Users/someone';
  const targets = cacheTargets(home);
  assert.deepEqual(targets.map((item) => item.id), [
    'npm', 'yarn', 'pip', 'homebrew', 'node-gyp', 'electron', 'spotify', 'spotify-persistent',
    'geoservices', 'helpd', 'python', 'safari', 'chrome', 'firefox', 'xcode',
  ]);
  for (const target of targets) {
    assert.equal(target.root.startsWith(`${home}/`), true);
    assert.equal(target.root.includes('/Trash'), false);
    assert.equal(target.root.includes('/Documents'), false);
    assert.equal(target.root.includes('/Desktop'), false);
    assert.equal(target.root.includes('/Mail'), false);
    assert.equal(target.root.endsWith('/Application Support'), false);
    assert.equal(target.root.endsWith('/Cookies'), false);
    assert.equal(target.root.endsWith('/History'), false);
  }
  assert.equal(cacheTargets('/').length, 0);
});

test('clean removes cache files even when they were used today', async () => {
  const home = tempHome();
  const root = path.join(home, 'Library', 'Caches', 'pip');
  await fs.promises.mkdir(root, { recursive: true });
  const oldFile = path.join(root, 'old.bin');
  const newFile = path.join(root, 'new.bin');
  await fs.promises.writeFile(oldFile, Buffer.alloc(4096));
  await fs.promises.writeFile(newFile, Buffer.alloc(10));
  await age(oldFile, 8);

  const result = await cleanCaches({ home });
  assert.equal(fs.existsSync(oldFile), false);
  assert.equal(fs.existsSync(newFile), false);
  assert.equal(fs.existsSync(root), true);
  assert.equal(result.removedBytes, 4106);
  assert.equal(result.removedFiles, 2);
  assert.match(result.message, /Removed 4 KB of caches/);
});

test('clean removes an old nested file and the empty folders, not the root', async () => {
  const home = tempHome();
  const root = path.join(home, '.npm', '_cacache');
  const nested = path.join(root, 'content-v2', 'ab');
  await fs.promises.mkdir(nested, { recursive: true });
  const file = path.join(nested, 'blob');
  await fs.promises.writeFile(file, Buffer.alloc(100));
  await age(file, 9);

  const result = await cleanCaches({ home });
  assert.equal(result.removedFiles, 1);
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.existsSync(nested), false);
  assert.equal(fs.existsSync(root), true);
});

test('clean does not follow a symlink out of the cache', async () => {
  const home = tempHome();
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'restash-outside-'));
  const secret = path.join(outside, 'secret.txt');
  await fs.promises.writeFile(secret, 'keep-me');
  await age(secret, 30);
  const root = path.join(home, 'Library', 'Caches', 'pip');
  await fs.promises.mkdir(root, { recursive: true });
  await fs.promises.symlink(secret, path.join(root, 'secret-link'));
  await fs.promises.symlink(outside, path.join(root, 'escape-dir'));
  const oldFile = path.join(root, 'old.bin');
  await fs.promises.writeFile(oldFile, Buffer.alloc(50));
  await age(oldFile, 10);

  const result = await cleanCaches({ home });
  assert.equal(fs.readFileSync(secret, 'utf8'), 'keep-me');
  assert.equal(fs.existsSync(oldFile), false);
  assert.equal(result.removedFiles, 1);
  assert.equal(result.removedBytes, 50);
});

test('an open browser still has its cache removed', async () => {
  const home = tempHome();
  const root = path.join(home, 'Library', 'Caches', 'Google', 'Chrome');
  await fs.promises.mkdir(root, { recursive: true });
  const file = path.join(root, 'Cache.db');
  await fs.promises.writeFile(file, Buffer.alloc(2048));

  const result = await cleanCaches({ home });
  assert.equal(fs.existsSync(file), false);
  assert.equal(result.removedFiles, 1);
  assert.equal(result.removedBytes, 2048);
  assert.match(result.message, /Removed 2 KB of caches/);
});

test('a passed deadline removes nothing and says to press Recycle again', async () => {
  const home = tempHome();
  const root = path.join(home, 'Library', 'Caches', 'Homebrew');
  await fs.promises.mkdir(root, { recursive: true });
  const file = path.join(root, 'bottle.tar.gz');
  await fs.promises.writeFile(file, Buffer.alloc(1000));
  await age(file, 20);

  const result = await cleanCaches({ home, deadlineMs: 0 });
  assert.equal(fs.existsSync(file), true);
  assert.equal(result.stoppedEarly, true);
  assert.equal(result.removedBytes, 0);
  assert.match(result.message, /Press Recycle again/);
});

test('browser caches go and the profile stays', async () => {
  const home = tempHome();
  const profile = path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'Default');
  const cache = path.join(profile, 'Cache', 'data.bin');
  const worker = path.join(profile, 'Service Worker', 'CacheStorage', 'blob');
  const cookies = path.join(profile, 'Cookies');
  await fs.promises.mkdir(path.dirname(cache), { recursive: true });
  await fs.promises.mkdir(path.dirname(worker), { recursive: true });
  await fs.promises.writeFile(cache, Buffer.alloc(3000));
  await fs.promises.writeFile(worker, Buffer.alloc(1500));
  await fs.promises.writeFile(cookies, 'session');

  const result = await cleanCaches({ home });
  assert.equal(fs.existsSync(cache), false);
  assert.equal(fs.existsSync(worker), false);
  assert.equal(fs.readFileSync(cookies, 'utf8'), 'session');
  assert.equal(result.removedBytes, 4500);
});

test('describeClean reports disk and memory together', () => {
  const message = describeClean({ removedBytes: 400 * 1024 * 1024, freedBytes: 3 * 1024 * 1024 * 1024 });
  assert.match(message, /Removed 400 MB of caches/);
  assert.match(message, /Freed 3.0 GB of memory/);
});

test('describeClean names more than one open app', () => {
  const message = describeClean({
    removedBytes: 0,
    skipped: [
      { label: 'Safari', reason: 'open' },
      { label: 'Chrome', reason: 'open' },
    ],
  });
  assert.match(message, /Left Safari and Chrome alone because they are open/);
  assert.equal(DAY, 24 * 60 * 60 * 1000);
});
