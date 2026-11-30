'use strict';

const fs = require('node:fs');
const path = require('node:path');

// Cross-process lock shared with awake/recover.sh. A directory create is
// the lock. A dead holder is stolen only when `pmset` is not running, so a
// crash cannot leave the agent undoing beside a live root pmset.

function lockDir(dir) {
  return path.join(dir, 'recovery.lock');
}

function readPid(dir) {
  try {
    const n = Number.parseInt(fs.readFileSync(path.join(lockDir(dir), 'pid'), 'utf8'), 10);
    return Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function acquire(dir, { pid = process.pid, pmsetRunning = () => false } = {}) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const take = () => {
    fs.mkdirSync(lockDir(dir));
    fs.writeFileSync(path.join(lockDir(dir), 'pid'), String(pid), { mode: 0o600 });
    let released = false;
    return {
      ok: true,
      release() {
        if (released) return;
        released = true;
        fs.rmSync(lockDir(dir), { recursive: true, force: true });
      },
    };
  };
  try {
    return take();
  } catch (err) {
    if (err.code !== 'EEXIST') return { ok: false, code: 'lock', message: err.message };
    const holder = readPid(dir);
    if (pidAlive(holder)) {
      return { ok: false, code: 'busy', message: 'Awake is busy with another power change.' };
    }
    if (pmsetRunning()) {
      return { ok: false, code: 'busy', message: 'A power command is still running.' };
    }
    try { fs.rmSync(lockDir(dir), { recursive: true, force: true }); } catch { /* steal below */ }
    try {
      return take();
    } catch {
      return { ok: false, code: 'busy', message: 'Awake is busy with another power change.' };
    }
  }
}

module.exports = { acquire, lockDir, pidAlive };
