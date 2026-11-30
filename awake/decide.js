'use strict';

// Pure decisions for Awake. The disk journal is the source of truth.
// A future session keeps sleep disabled. Anything else that we claimed
// gets undone. An unreadable claim is left alone.

const { clampDuration, MAX_SECONDS } = require('./parse');

function claimed(state) {
  return !!(state && !state.unreadable && !state.missing && state.value && state.value.sleepDisabledByUs === true);
}

function recoveryAction({ state, session, nowSec }) {
  if (!state || state.unreadable) {
    return {
      type: 'refuse',
      message: 'The Awake record on disk cannot be read. Restash will not change sleep until it can.',
    };
  }
  if (!claimed(state)) {
    if (session && !session.missing) return { type: 'clear-session', quarantine: !!session.unreadable };
    return { type: 'idle', foreign: true };
  }
  if (!session || session.unreadable || session.missing) return { type: 'undo', quarantine: !!(session && session.unreadable) };
  if (session.value.endsAt > nowSec) return { type: 'resume' };
  return { type: 'undo' };
}

function batteryDecision({ sample, strikes, floorPercent }) {
  const floor = Number(floorPercent) || 0;
  if (floor <= 0) return { end: false, strikes: 0 };
  const readable = sample && sample.readable && sample.source;
  if (!readable) {
    const next = (Number(strikes) || 0) + 1;
    return { end: next >= 2, strikes: next };
  }
  if (sample.source !== 'battery' || !sample.discharging) return { end: false, strikes: 0 };
  if (typeof sample.percent === 'number' && sample.percent <= floor) return { end: true, strikes: 0 };
  return { end: false, strikes: 0 };
}

// sudo -n prints these when it refuses before exec. The power bit did not change.
function sudoDidNotRun(stderr) {
  const text = String(stderr || '');
  return /a password is required/i.test(text)
    || /a terminal is required to read the password/i.test(text)
    || /not allowed to execute/i.test(text)
    || /may not run/i.test(text)
    || /not permitted/i.test(text);
}

function extendDeadline({ endsAt, nowSec, addSeconds }) {
  const add = clampDuration(addSeconds);
  if (!add.ok) return add;
  if (!Number.isInteger(endsAt) || endsAt <= nowSec) {
    return { ok: false, message: 'No session to extend.' };
  }
  const cap = nowSec + MAX_SECONDS;
  const next = Math.min(endsAt + add.value, cap);
  if (next <= endsAt) return { ok: false, message: 'That is as long as a session can run.' };
  return { ok: true, endsAt: next, added: next - endsAt };
}

// Closed lid, no external display: after the bit is back to 0 the Mac will
// not sleep on its own. Unknown readings do not count as "no display".
function owesSleep({ clamshell, externalDisplay }) {
  return clamshell === true && externalDisplay === false;
}

module.exports = {
  recoveryAction,
  batteryDecision,
  sudoDidNotRun,
  extendDeadline,
  owesSleep,
};
