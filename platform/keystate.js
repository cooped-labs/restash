'use strict';

// macOS key state for the recycle shortcut. A tap steps through the menu.
// Holding the shortcut recycles. The watcher is a tiny helper so the menu
// process does not have to link CoreGraphics itself.

const { spawn } = require('node:child_process');

const HOLD_MS = 420;

const KEYCODE = {
  A: 0x00, S: 0x01, D: 0x02, F: 0x03, H: 0x04, G: 0x05, Z: 0x06, X: 0x07,
  C: 0x08, V: 0x09, B: 0x0B, Q: 0x0C, W: 0x0D, E: 0x0E, R: 0x0F, Y: 0x10,
  T: 0x11, O: 0x1F, U: 0x20, I: 0x22, P: 0x23, L: 0x25, J: 0x26, K: 0x28,
  N: 0x2D, M: 0x2E,
  1: 0x12, 2: 0x13, 3: 0x14, 4: 0x15, 5: 0x17, 6: 0x16, 7: 0x1A, 8: 0x1C,
  9: 0x19, 0: 0x1D,
};

const MODS = {
  Command: [0x37, 0x36],
  Cmd: [0x37, 0x36],
  CmdOrCtrl: [0x37, 0x36],
  Alt: [0x3A, 0x3D],
  Option: [0x3A, 0x3D],
  AltGr: [0x3A, 0x3D],
  Control: [0x3B, 0x3E],
  Ctrl: [0x3B, 0x3E],
  Shift: [0x38, 0x3C],
};

const HELPER = `
import ctypes, sys
cg = ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
cg.CGEventSourceKeyState.restype = ctypes.c_bool
cg.CGEventSourceKeyState.argtypes = [ctypes.c_uint32, ctypes.c_uint16]
for line in sys.stdin:
    parts = line.strip().split()
    vals = []
    for part in parts:
        try:
            code = int(part)
        except ValueError:
            vals.append('0')
            continue
        vals.append('1' if cg.CGEventSourceKeyState(1, code) else '0')
    print(' '.join(vals), flush=True)
`;

let helper = null;
let waiters = [];
let helperBuf = '';

function stopKeyHelper() {
  if (!helper) return;
  try { helper.kill(); } catch { /* already gone */ }
  helper = null;
  helperBuf = '';
  const pending = waiters;
  waiters = [];
  for (const waiter of pending) waiter(null);
}

function ensureHelper() {
  if (helper) return helper;
  if (process.platform !== 'darwin') return null;
  try {
    helper = spawn('/usr/bin/python3', ['-c', HELPER], { stdio: ['pipe', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
  helper.stdout.on('data', (chunk) => {
    helperBuf += chunk.toString();
    let nl;
    while ((nl = helperBuf.indexOf('\n')) >= 0) {
      const line = helperBuf.slice(0, nl).trim();
      helperBuf = helperBuf.slice(nl + 1);
      const waiter = waiters.shift();
      if (waiter) waiter(line ? line.split(' ').map((bit) => bit === '1') : null);
    }
  });
  helper.on('exit', () => {
    helper = null;
    const pending = waiters;
    waiters = [];
    for (const waiter of pending) waiter(null);
  });
  if (helper.unref) helper.unref();
  return helper;
}

function keysDown(codes) {
  const proc = ensureHelper();
  if (!proc) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const index = waiters.indexOf(finish);
      if (index >= 0) waiters.splice(index, 1);
      resolve(null);
    }, 200);
    function finish(values) {
      clearTimeout(timer);
      resolve(values);
    }
    waiters.push(finish);
    proc.stdin.write(`${codes.join(' ')}\n`);
  });
}

function keyGroupsForAccel(accel) {
  const parts = String(accel || '').split('+').filter(Boolean);
  if (!parts.length) return null;
  const key = parts[parts.length - 1];
  const code = KEYCODE[key.toUpperCase()] != null && key.length === 1
    ? KEYCODE[key.toUpperCase()]
    : KEYCODE[key];
  if (code == null) return null;
  const groups = [];
  for (const part of parts.slice(0, -1)) {
    if (!MODS[part]) return null;
    groups.push(MODS[part]);
  }
  groups.push([code]);
  return groups;
}

function nextHoldAction({ elapsed, held, holdMs = HOLD_MS } = {}) {
  if (held == null) return elapsed > holdMs + 250 ? 'step' : 'wait';
  if (held && elapsed >= holdMs) return 'recycle';
  if (!held && elapsed >= holdMs) return 'release';
  if (!held) return 'step';
  return 'wait';
}

async function chordHeld(groups) {
  if (!groups || !groups.length) return null;
  const flat = groups.flat();
  const states = await keysDown(flat);
  if (!states || states.length < flat.length) return null;
  let index = 0;
  for (const alts of groups) {
    const slice = states.slice(index, index + alts.length);
    index += alts.length;
    if (!slice.some(Boolean)) return false;
  }
  return true;
}

module.exports = {
  HOLD_MS,
  keyGroupsForAccel,
  nextHoldAction,
  chordHeld,
  stopKeyHelper,
};
