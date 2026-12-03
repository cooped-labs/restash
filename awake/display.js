'use strict';

// Keeps the display from idle-sleeping for one Awake session.
//
// `pmset disablesleep` stops system and lid sleep. It does not stop the
// display from turning off after the user's display-sleep timer, and macOS
// locks when that happens. `caffeinate -d` holds PreventUserIdleDisplaySleep
// for as long as that process lives. `-u` is the wrong hold: without a
// timeout it only counts as user activity for a few seconds.
//
// The process is detached, and its pid is recorded in display.pid. Restash
// and the launchd helper share display.lock so only one of them starts it.
// A stop signals that pid, and only when its command is still caffeinate.
// Nothing else on the machine is signaled. This does not need root, and it
// is not a sudoers command.

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { readSession, readState } = require('./journal');
const { pidAlive } = require('./lock');

const CAFFEINATE = '/usr/bin/caffeinate';
const LOCK_NAME = 'display.lock';
const PID_NAME = 'display.pid';
const STALE_MS = 10_000;
const LOCK_WAIT_MS = 4000;

function lockPath(dir) {
  return path.join(dir, LOCK_NAME);
}

function pidPath(dir) {
  return path.join(dir, PID_NAME);
}

function readSmallPid(file) {
  try {
    const text = fs.readFileSync(file, 'utf8').trim();
    if (!/^[0-9]+$/.test(text)) return null;
    const pid = Number(text);
    if (!Number.isInteger(pid) || pid <= 1) return null;
    return pid;
  } catch {
    return null;
  }
}

function isCaffeinate(comm) {
  const text = String(comm || '').trim();
  if (!text || /defunct/i.test(text)) return false;
  const base = text.split('/').pop();
  // `ps -o comm=` is the full path. A fixed-width comm column truncates
  // `/usr/bin/caffeinate` to `/usr/bin/caffein`.
  if (base === 'caffeinate' || base === 'caffein') return true;
  return text.startsWith('/usr/bin/caffeinate');
}

function commandOfPid(pid) {
  const result = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8' });
  if (result.status !== 0) return '';
  return String(result.stdout || '').trim();
}

function stateOfPid(pid) {
  const result = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'state='], { encoding: 'utf8' });
  return String(result.stdout || '').trim();
}

function spawnDetachedCaffeinate() {
  let child;
  try {
    child = spawn(CAFFEINATE, ['-d'], { detached: true, stdio: 'ignore' });
  } catch {
    return null;
  }
  child.on('error', () => {});
  if (typeof child.unref === 'function') child.unref();
  if (!Number.isInteger(child.pid) || child.pid <= 1) return null;
  return child.pid;
}

function writeRecordedPid(dir, pid) {
  const file = pidPath(dir);
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, `${pid}\n`, { mode: 0o600 });
  try { fs.chmodSync(tmp, 0o600); } catch { /* mode was set at open */ }
  fs.renameSync(tmp, file);
}

function removeRecordedPid(dir) {
  try { fs.unlinkSync(pidPath(dir)); } catch { /* already gone */ }
}

// 'hold' — session is claimed and still in the future.
// 'drop' — the claim is explicitly off, so a recorded hold must end.
// 'leave' — unreadable, missing, or already expired. Sleep may still be
// off, so an existing hold stays and a new one is not started.
function displayWanted(dir, nowSec) {
  const state = readState(dir);
  const session = readSession(dir);
  if (state.unreadable || !state.value) return 'leave';
  if (state.value.sleepDisabledByUs !== true) return 'drop';
  if (session.unreadable || !session.value || !Number.isInteger(session.value.endsAt)) return 'leave';
  if (session.value.endsAt <= nowSec()) return 'leave';
  return 'hold';
}

function lockIsStale(dir, staleMs) {
  try {
    const stat = fs.statSync(lockPath(dir));
    return Date.now() - stat.mtimeMs > staleMs;
  } catch {
    return false;
  }
}

async function acquireDisplayLock(dir, deps) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const started = Date.now();
  const limit = deps.lockWaitMs;
  for (let spins = 0; spins < 30; spins += 1) {
    try {
      fs.mkdirSync(lockPath(dir));
      fs.writeFileSync(path.join(lockPath(dir), 'pid'), String(deps.pid), { mode: 0o600 });
      let released = false;
      return {
        release() {
          if (released) return;
          released = true;
          fs.rmSync(lockPath(dir), { recursive: true, force: true });
        },
      };
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      const holder = readSmallPid(path.join(lockPath(dir), 'pid'));
      if (!deps.alive(holder) || lockIsStale(dir, deps.staleMs)) {
        try {
          fs.rmSync(lockPath(dir), { recursive: true, force: true });
        } catch {
          if (Date.now() - started >= limit) return null;
          await deps.wait(50);
        }
        continue;
      }
      if (Date.now() - started >= limit) return null;
      await deps.wait(50);
    }
  }
  return null;
}

async function withDisplayLock(dir, deps, fn) {
  const lock = await acquireDisplayLock(dir, deps);
  if (!lock) return { ok: false, held: false, message: 'The display hold is busy.' };
  try {
    return await fn();
  } finally {
    lock.release();
  }
}

// A blank `ps` line is not proof the process exited. A zombie has already
// dropped the display assertion, and so has a pid that now belongs to
// something other than caffeinate.
function holdStillRunning(pid, deps) {
  if (!deps.alive(pid)) return false;
  const state = String(deps.stateOf(pid) || '');
  if (state.includes('Z')) return false;
  const comm = String(deps.commandOf(pid) || '');
  if (!comm) return true;
  if (/defunct/i.test(comm)) return false;
  return isCaffeinate(comm);
}

async function waitUntilGone(pid, deps) {
  for (let i = 0; i < 10; i += 1) {
    if (!holdStillRunning(pid, deps)) return true;
    await deps.wait(100);
  }
  return !holdStillRunning(pid, deps);
}

async function stopUnlocked(dir, deps) {
  const pid = readSmallPid(pidPath(dir));
  if (!pid) return { ok: true, held: false };
  if (deps.alive(pid) && isCaffeinate(deps.commandOf(pid))) {
    try { deps.signal(pid, 'SIGTERM'); } catch { /* already gone */ }
    const gone = await waitUntilGone(pid, deps);
    if (!gone) {
      return { ok: false, held: true, pid, message: 'The display hold did not stop.' };
    }
  }
  removeRecordedPid(dir);
  return { ok: true, held: false };
}

async function confirmCaffeinate(pid, deps) {
  for (let i = 0; i < 20; i += 1) {
    if (deps.alive(pid) && isCaffeinate(deps.commandOf(pid))) return true;
    if (!deps.alive(pid) && i > 2) return false;
    await deps.wait(50);
  }
  return deps.alive(pid) && isCaffeinate(deps.commandOf(pid));
}

async function ensureUnlocked(dir, deps) {
  const wanted = displayWanted(dir, deps.nowSec);
  if (wanted === 'drop') return stopUnlocked(dir, deps);
  const recorded = readSmallPid(pidPath(dir));
  if (recorded && deps.alive(recorded) && isCaffeinate(deps.commandOf(recorded))) {
    return { ok: true, held: true, pid: recorded };
  }
  if (wanted !== 'hold') return { ok: true, held: false };
  if (recorded) removeRecordedPid(dir);
  const pid = deps.spawnHold();
  if (!Number.isInteger(pid) || pid <= 1) {
    return { ok: false, held: false, message: 'The display hold did not start.' };
  }
  writeRecordedPid(dir, pid);
  if (typeof deps.afterSpawn === 'function') await deps.afterSpawn(pid);
  const confirmed = await confirmCaffeinate(pid, deps);
  if (!confirmed) {
    if (deps.alive(pid) && isCaffeinate(deps.commandOf(pid))) {
      try { deps.signal(pid, 'SIGTERM'); } catch { /* already gone */ }
    }
    removeRecordedPid(dir);
    return { ok: false, held: false, message: 'The display hold did not start.' };
  }
  if (displayWanted(dir, deps.nowSec) === 'drop') return stopUnlocked(dir, deps);
  return { ok: true, held: true, pid };
}

function createDisplayHold(dir, overrides = {}) {
  const deps = {
    pid: process.pid,
    alive: pidAlive,
    commandOf: commandOfPid,
    stateOf: stateOfPid,
    signal: (pid, sig) => process.kill(pid, sig),
    spawnHold: spawnDetachedCaffeinate,
    nowSec: () => Math.floor(Date.now() / 1000),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    lockWaitMs: LOCK_WAIT_MS,
    staleMs: STALE_MS,
    ...overrides,
  };
  return async function holdDisplay(on) {
    if (on) return withDisplayLock(dir, deps, () => ensureUnlocked(dir, deps));
    return withDisplayLock(dir, deps, () => stopUnlocked(dir, deps));
  };
}

module.exports = {
  createDisplayHold,
  displayWanted,
  isCaffeinate,
};
