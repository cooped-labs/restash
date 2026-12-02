'use strict';

// Commits `bytes` in a throwaway process, then frees them and exits.
// A zero-filled or repeated-byte buffer can be compressed or left on the
// shared zero page, so each chunk is filled with random bytes. macOS then
// has to supply physical pages it cannot squeeze away.
// The process is not the Restash app. A 14s guard kills it if it sticks.
// The fill runs at normal priority, in 64 MB chunks, with no pauses.
// Slowing it down kept the menu smoother and left the recycle unfinished.

const { spawn } = require('node:child_process');

const BORROW_MS = 14000;
const CHUNK = 64 * 1024 * 1024;

function borrowSource(bytes) {
  const n = Number.isSafeInteger(bytes) && bytes > 0 ? bytes : 0;
  return [
    `'use strict';`,
    `const bytes = ${n};`,
    `const chunk = ${CHUNK};`,
    `const held = [];`,
    `let left = bytes;`,
    `while (left > 0) {`,
    `  const size = Math.min(chunk, left);`,
    `  const buf = Buffer.allocUnsafe(size);`,
    `  require('node:crypto').randomFillSync(buf);`,
    `  held.push(buf);`,
    `  left -= size;`,
    `}`,
    `held.length = 0;`,
  ].join('\n');
}

function borrowCache(bytes, {
  execPath = process.execPath,
  spawnImpl = spawn,
  guardMs = BORROW_MS,
} = {}) {
  const n = Number.isSafeInteger(bytes) ? bytes : 0;
  if (n <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    let child;
    let guard;
    try {
      child = spawnImpl(execPath, ['-e', borrowSource(n)], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: 'ignore',
        detached: true,
      });
    } catch {
      resolve();
      return;
    }
    const done = () => {
      if (done.settled) return;
      done.settled = true;
      try { if (guard && guard.pid) process.kill(-guard.pid, 'SIGKILL'); } catch { /* already gone */ }
      resolve();
    };
    child.on('exit', done);
    child.on('error', done);
    if (!child.pid || done.settled) {
      done();
      return;
    }
    guard = spawnImpl('/bin/sh', ['-c', `sleep ${Math.ceil(guardMs / 1000)}; kill -9 -${child.pid} >/dev/null 2>&1 || true`], {
      stdio: 'ignore',
      detached: true,
    });
    if (guard.unref) guard.unref();
  });
}

module.exports = { borrowCache, borrowSource, BORROW_MS };
