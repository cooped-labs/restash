'use strict';

// Awake session state machine.
//
// Sleep is disabled only after session.json and state.json are on disk and
// the launchd helper is loaded. The helper is what turns sleep back on if
// this process dies. Opening the lid does not end a session.
//
// While the session is active, a display hold keeps idle display sleep from
// locking the screen. The hold is started again if it dies, and it is
// released when the sleep claim is cleared. A failed hold does not undo the
// sleep session. The helper keeps the same hold if this process dies.
//
// The safety shape follows the public behavior of Insomnia (MIT, krishhgg/Insomnia).
// This file is original Restash code.

const {
  files,
  ensurePrivateDir,
  readSession,
  readState,
  writeSession,
  writeState,
  removeSession,
  quarantine,
  readConfig,
  writeConfig,
  DEFAULT_CONFIG,
} = require('./journal');
const { acquire } = require('./lock');
const { clampDuration } = require('./parse');
const {
  recoveryAction,
  batteryDecision,
  extendDeadline,
  owesSleep,
} = require('./decide');

const SETTLE_MS = 5000;
const DISPLAY_WARNING = 'The display can still sleep, so the screen can lock before this session ends.';

function createAwakeService(deps) {
  if (!deps || !deps.dir) throw new Error('Awake needs a directory.');
  const dir = deps.dir;
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const log = deps.log || (() => {});
  const settleMs = Number.isInteger(deps.settleMs) ? deps.settleMs : SETTLE_MS;
  const holdDisplay = typeof deps.holdDisplay === 'function'
    ? deps.holdDisplay
    : async () => ({ ok: true, held: true });
  let onStatus = deps.onStatus || (() => {});

  let phase = 'idle';
  let blockMessage = null;
  let warning = null;
  let batteryStrikes = 0;
  let queue = Promise.resolve();
  let deadlineTimer = null;
  let setupFlags = { sudoers: false, agent: false };
  let loopsStarted = false;

  function nowSec() {
    return Math.floor(now() / 1000);
  }

  function notify() {
    try { onStatus(getStatus()); } catch (err) { log(`status listener failed: ${err.message}`); }
  }

  function getStatus() {
    const session = readSession(dir);
    const cfg = readConfig(dir);
    const endsAt = session.value ? session.value.endsAt : null;
    const remaining = phase === 'active' && endsAt != null ? Math.max(0, endsAt - nowSec()) : null;
    return {
      supported: true,
      phase,
      setup: { ...setupFlags },
      endsAt: phase === 'active' ? endsAt : null,
      remainingSec: remaining,
      batteryEndPercent: cfg.batteryEndPercent,
      defaultSeconds: cfg.defaultSeconds,
      warning,
      message: blockMessage || warning,
    };
  }

  function setOnStatus(fn) {
    onStatus = fn || (() => {});
  }

  function enqueue(fn) {
    const job = queue.then(fn, fn);
    queue = job.then(() => {}, () => {});
    return job;
  }

  function fail(code, message) {
    return { ok: false, allowQuit: code !== 'unreadable' && code !== 'blocked' && phase !== 'blocked', code, message, line: message };
  }

  function scheduleDeadline() {
    if (deadlineTimer) clearTimeout(deadlineTimer);
    deadlineTimer = null;
    const session = readSession(dir);
    if (phase !== 'active' || !session.value) return;
    const ms = session.value.endsAt * 1000 - now();
    if (ms <= 0) {
      enqueue(() => endInner('deadline'));
      return;
    }
    deadlineTimer = setTimeout(() => {
      enqueue(() => endInner('deadline'));
    }, Math.min(ms, 2_147_000_000));
    // The menu-bar app stays alive on its own. A ref'd timer would pin unit tests open.
    if (typeof deadlineTimer.unref === 'function') deadlineTimer.unref();
  }

  async function refreshSetup() {
    setupFlags = await deps.refreshSetup();
    return setupFlags;
  }

  function block(message) {
    phase = 'blocked';
    blockMessage = message;
    if (deadlineTimer) clearTimeout(deadlineTimer);
    deadlineTimer = null;
    notify();
  }

  async function ensureDisplayHold() {
    let held;
    try {
      held = await holdDisplay(true);
    } catch (err) {
      log(`display hold failed: ${err.message}`);
      held = { ok: false };
    }
    if (!held || held.ok === false) {
      if (!warning || warning === DISPLAY_WARNING) warning = DISPLAY_WARNING;
      log((held && held.message) || DISPLAY_WARNING);
      return;
    }
    if (warning === DISPLAY_WARNING) warning = null;
  }

  async function releaseDisplayHold() {
    try {
      const stopped = await holdDisplay(false);
      if (stopped && stopped.ok === false) log(stopped.message || 'The display hold did not stop.');
    } catch (err) {
      log(`display hold release failed: ${err.message}`);
    }
  }

  async function rollbackUnapplied() {
    removeSession(dir);
    writeState(dir, { version: 1, sleepDisabledByUs: false });
    await releaseDisplayHold();
    phase = 'idle';
    blockMessage = null;
    notify();
  }

  // Caller holds the lock. Claim is already true, or we are clearing an
  // orphan. pmset 0 runs only when the claim is true.
  async function releaseClaim(session) {
    const state = readState(dir);
    if (state.unreadable) {
      block('The Awake record on disk cannot be read. Restash will not change sleep until it can.');
      return { ok: false, allowQuit: false, code: 'unreadable', message: blockMessage, line: blockMessage };
    }
    const owned = !!(state.value && state.value.sleepDisabledByUs);
    if (session && !session.missing && !session.unreadable) {
      const removed = removeSession(dir);
      if (!removed.ok) {
        block('Could not clear the session file. Quit is held so a relaunch cannot keep sleep off by mistake.');
        return { ok: false, allowQuit: false, code: 'session-file', message: blockMessage, line: blockMessage };
      }
    }
    if (owned) {
      const undone = await deps.applySleepDisabled(false);
      if (undone.stillRunning) {
        block(undone.message);
        if (undone.exited) undone.exited.then(() => enqueue(() => reconcileInner()));
        return { ok: false, allowQuit: false, code: 'pmset', message: blockMessage, line: blockMessage };
      }
      if (!undone.ok) {
        block(undone.message || 'Could not turn sleep back on.');
        return { ok: false, allowQuit: false, code: 'pmset', message: blockMessage, line: blockMessage };
      }
      writeState(dir, { version: 1, sleepDisabledByUs: false });
    }
    if (session && session.unreadable) {
      const parked = quarantine(files(dir).session);
      if (!parked.ok) {
        await releaseDisplayHold();
        block('An unreadable session file could not be moved aside. Quit is held until it is gone.');
        return { ok: false, allowQuit: false, code: 'session-file', message: blockMessage, line: blockMessage };
      }
    }
    await releaseDisplayHold();
    phase = 'idle';
    blockMessage = null;
    if (deadlineTimer) clearTimeout(deadlineTimer);
    deadlineTimer = null;
    notify();
    return { ok: true, allowQuit: true, code: 'ended', message: 'Sleep is back on.', line: 'ended' };
  }

  async function maybeSleep(reason, result) {
    if (!result.ok) return result;
    let lid;
    try { lid = await deps.readLid(); } catch (err) {
      log(`lid read failed: ${err.message}`);
      return result;
    }
    if (!owesSleep(lid || {})) return result;
    log(`requesting sleep after ${reason}`);
    const slept = await deps.requestSleep();
    if (!slept.ok) {
      const message = `${result.message} The lid is closed, and the request to sleep did not succeed.`;
      warning = message;
      notify();
      return { ...result, message, line: result.line };
    }
    return result;
  }

  async function reconcileInner() {
    const lock = acquire(dir, { pmsetRunning: deps.pmsetRunning });
    if (!lock.ok) {
      warning = lock.message;
      notify();
      return { ok: false, allowQuit: true, code: lock.code, message: lock.message, line: lock.message };
    }
    try {
      const state = readState(dir);
      const session = readSession(dir);
      const action = recoveryAction({ state, session, nowSec: nowSec() });
      log(`reconcile ${action.type}`);
      if (action.type === 'refuse') {
        block(action.message);
        return { ok: false, allowQuit: false, code: 'unreadable', message: action.message, line: action.message };
      }
      if (action.type === 'undo') {
        const released = await releaseClaim(session);
        return maybeSleep('reconcile', released);
      }
      if (action.type === 'clear-session') {
        if (action.quarantine) {
          const parked = quarantine(files(dir).session);
          if (!parked.ok) {
            block('An unreadable session file could not be moved aside.');
            return { ok: false, allowQuit: false, code: 'session-file', message: blockMessage, line: blockMessage };
          }
        } else {
          const removed = removeSession(dir);
          if (!removed.ok) {
            block(removed.message);
            return { ok: false, allowQuit: false, code: 'session-file', message: blockMessage, line: blockMessage };
          }
        }
        await releaseDisplayHold();
        phase = 'idle';
        blockMessage = null;
        notify();
        return { ok: true, allowQuit: true, code: 'idle', message: 'No awake session.', line: 'idle' };
      }
      if (action.type === 'resume') {
        const armed = await deps.ensureAgent();
        if (!armed.ok) {
          log(`agent missing on resume: ${armed.message}`);
          const released = await releaseClaim(session);
          return maybeSleep('agent-missing', released);
        }
        const bit = await deps.readSleepDisabled();
        if (bit !== true) {
          writeState(dir, { version: 1, sleepDisabledByUs: true });
          const applied = await deps.applySleepDisabled(true);
          if (!applied.ok) {
            const released = await releaseClaim(readSession(dir));
            return maybeSleep('reassert-failed', released);
          }
          await sleep(settleMs);
          const again = await deps.readSleepDisabled();
          if (again !== true) {
            const released = await releaseClaim(readSession(dir));
            return maybeSleep('readback-failed', released);
          }
        }
        phase = 'active';
        blockMessage = null;
        warning = null;
        scheduleDeadline();
        await ensureDisplayHold();
        notify();
        const status = getStatus();
        return {
          ok: true,
          allowQuit: true,
          code: 'active',
          message: `active ${status.remainingSec}`,
          line: formatLine(status),
        };
      }
      phase = 'idle';
      blockMessage = null;
      if (action.foreign) {
        const bit = await deps.readSleepDisabled();
        warning = bit === true
          ? 'Sleep is already off on this Mac, and Restash did not turn it off. Restash will not turn it back on.'
          : null;
      }
      notify();
      return { ok: true, allowQuit: true, code: 'idle', message: 'No awake session.', line: 'idle' };
    } finally {
      lock.release();
    }
  }

  async function startInner(rawSeconds) {
    if (phase === 'blocked') return fail('blocked', blockMessage);
    if (phase === 'active' || phase === 'starting') {
      return fail('busy', 'A session is already running. Extend it instead.');
    }
    const seconds = clampDuration(rawSeconds);
    if (!seconds.ok) return fail('bad-duration', seconds.message);
    await refreshSetup();
    if (!setupFlags.sudoers || !setupFlags.agent) {
      return fail('not-setup', 'Set up Awake first. Restash asks for your password once.');
    }

    const lock = acquire(dir, { pmsetRunning: deps.pmsetRunning });
    if (!lock.ok) return fail(lock.code, lock.message);
    try {
      const state = readState(dir);
      if (state.unreadable) {
        block('The Awake record on disk cannot be read. Restash will not change sleep until it can.');
        return fail('unreadable', blockMessage);
      }
      if (state.value && state.value.sleepDisabledByUs) {
        return fail('dirty', 'Sleep is still marked off from an earlier session.');
      }
      const started = nowSec();
      const session = {
        version: 1,
        startedAt: started,
        endsAt: started + seconds.value,
        extensions: [],
      };
      // Journal first. A crash after this and before pmset is an expired-or-future
      // claim the helper and the next launch both know how to undo.
      writeSession(dir, session);
      writeState(dir, { version: 1, sleepDisabledByUs: true });
      phase = 'starting';
      notify();

      const armed = await deps.ensureAgent();
      if (!armed.ok) {
        await rollbackUnapplied();
        return fail('agent', armed.message || 'The recovery helper is not loaded, so the session was not started.');
      }

      const applied = await deps.applySleepDisabled(true);
      if (applied.stillRunning) {
        block(applied.message);
        if (applied.exited) applied.exited.then(() => enqueue(() => reconcileInner()));
        return { ok: false, allowQuit: false, code: 'pmset', message: blockMessage, line: blockMessage };
      }
      if (applied.didNotRun) {
        await rollbackUnapplied();
        return fail('sudo', applied.message || 'Awake is not allowed to change sleep yet.');
      }
      if (!applied.ok) {
        const released = await releaseClaim(readSession(dir));
        const result = await maybeSleep('start-failed', released);
        return {
          ok: false,
          allowQuit: result.allowQuit,
          code: 'pmset',
          message: applied.message || 'Sleep could not be turned off.',
          line: applied.message || 'Sleep could not be turned off.',
        };
      }

      await sleep(settleMs);
      const bit = await deps.readSleepDisabled();
      if (bit !== true) {
        const released = await releaseClaim(readSession(dir));
        await maybeSleep('readback-failed', released);
        const message = 'Sleep did not stay off. The session was not started.';
        return { ok: false, allowQuit: released.allowQuit, code: 'readback', message, line: message };
      }

      // The sheet stays dimmed through this read-back. Stamp the clock now so
      // the full chosen duration is still left when the dim clears.
      const confirmed = nowSec();
      session.startedAt = confirmed;
      session.endsAt = confirmed + seconds.value;
      writeSession(dir, session);

      phase = 'active';
      blockMessage = null;
      warning = null;
      scheduleDeadline();
      await ensureDisplayHold();
      notify();
      const line = formatLine(getStatus());
      log(line);
      return { ok: true, allowQuit: true, code: 'active', message: line, line };
    } finally {
      lock.release();
    }
  }

  async function endInner(reason) {
    const lock = acquire(dir, { pmsetRunning: deps.pmsetRunning });
    if (!lock.ok) {
      return { ok: false, allowQuit: false, code: lock.code, message: lock.message, line: lock.message };
    }
    try {
      const state = readState(dir);
      const session = readSession(dir);
      if (state.unreadable) {
        block('The Awake record on disk cannot be read. Restash will not change sleep until it can.');
        return { ok: false, allowQuit: false, code: 'unreadable', message: blockMessage, line: blockMessage };
      }
      const owned = !!(state.value && state.value.sleepDisabledByUs);
      if (!owned && session.missing) {
        phase = 'idle';
        blockMessage = null;
        notify();
        return { ok: true, allowQuit: true, code: 'idle', message: 'No awake session.', line: 'idle' };
      }
      phase = 'ending';
      notify();
      log(`end ${reason}`);
      const released = await releaseClaim(session);
      return maybeSleep(reason, released);
    } finally {
      lock.release();
    }
  }

  async function extendInner(extra) {
    if (phase !== 'active') return fail('idle', 'No session to extend.');
    const lock = acquire(dir, { pmsetRunning: deps.pmsetRunning });
    if (!lock.ok) return fail(lock.code, lock.message);
    try {
      const session = readSession(dir);
      if (!session.value) return fail('idle', 'No session to extend.');
      const next = extendDeadline({ endsAt: session.value.endsAt, nowSec: nowSec(), addSeconds: extra });
      if (!next.ok) return fail('bad-duration', next.message);
      const armed = await deps.ensureAgent();
      if (!armed.ok) return fail('agent', armed.message || 'The recovery helper is not loaded, so the deadline was not moved.');
      session.value.endsAt = next.endsAt;
      session.value.extensions = session.value.extensions.concat(next.added);
      writeSession(dir, session.value);
      scheduleDeadline();
      notify();
      const line = formatLine(getStatus());
      return { ok: true, allowQuit: true, code: 'active', message: line, line };
    } finally {
      lock.release();
    }
  }

  async function reassertInner() {
    if (phase !== 'active') return;
    const bit = await deps.readSleepDisabled();
    if (bit !== false) return;
    const lock = acquire(dir, { pmsetRunning: deps.pmsetRunning });
    if (!lock.ok) return;
    try {
      if (phase !== 'active') return;
      const session = readSession(dir);
      if (!session.value || session.value.endsAt <= nowSec()) return;
      log('SleepDisabled read 0 during a session; setting it again');
      writeState(dir, { version: 1, sleepDisabledByUs: true });
      const applied = await deps.applySleepDisabled(true);
      if (!applied.ok) {
        const released = await releaseClaim(readSession(dir));
        await maybeSleep('reassert-failed', released);
        return;
      }
      await sleep(settleMs);
      const again = await deps.readSleepDisabled();
      if (again !== true) {
        const released = await releaseClaim(readSession(dir));
        await maybeSleep('reassert-readback', released);
      }
    } finally {
      lock.release();
    }
  }

  async function powerTick() {
    if (phase !== 'active') return;
    return enqueue(async () => {
      if (phase !== 'active') return;
      await reassertInner();
      if (phase !== 'active') return;
      await ensureDisplayHold();
      if (phase !== 'active') return;
      const cfg = readConfig(dir);
      let sample = { readable: false };
      try { sample = await deps.readBattery(); } catch (err) { log(`battery read failed: ${err.message}`); }
      const decision = batteryDecision({
        sample,
        strikes: batteryStrikes,
        floorPercent: cfg.batteryEndPercent,
      });
      batteryStrikes = decision.strikes;
      if (decision.end) {
        log('battery floor reached');
        await endInner('battery');
      }
    });
  }

  function startLoops() {
    if (loopsStarted || deps.noLoops) return;
    loopsStarted = true;
    const powerEvery = deps.powerEveryMs || 30_000;
    const statusEvery = deps.statusEveryMs || 1000;
    const powerTimer = setInterval(() => { powerTick().catch((err) => log(err.message)); }, powerEvery);
    const statusTimer = setInterval(() => {
      if (phase === 'active' || phase === 'blocked' || phase === 'starting' || phase === 'ending') notify();
    }, statusEvery);
    if (typeof powerTimer.unref === 'function') powerTimer.unref();
    if (typeof statusTimer.unref === 'function') statusTimer.unref();
  }

  async function init() {
    ensurePrivateDir(dir);
    if (!readState(dir).value && !readState(dir).unreadable && readState(dir).missing) {
      writeState(dir, { version: 1, sleepDisabledByUs: false });
    }
    await refreshSetup();
    await enqueue(() => reconcileInner());
    startLoops();
    if (deps.listen) deps.listen(handleCommand);
    notify();
    return getStatus();
  }

  function formatLine(status) {
    if (status.phase === 'active' && status.endsAt != null) {
      return `active ${status.remainingSec} until ${new Date(status.endsAt * 1000).toISOString()}`;
    }
    if (status.phase === 'blocked') return `blocked ${status.message || ''}`.trim();
    if (status.phase === 'starting' || status.phase === 'ending') return status.phase;
    return 'idle';
  }

  async function handleCommand(cmd) {
    if (!cmd || cmd.error) return { ok: false, code: 1, line: (cmd && cmd.line) || 'bad command' };
    if (cmd.name === 'status') {
      const status = getStatus();
      return { ok: status.phase !== 'blocked', code: status.phase === 'blocked' ? 1 : 0, line: formatLine(status), status };
    }
    if (cmd.name === 'start') {
      const result = await startSession(cmd.seconds);
      return { ...result, code: result.ok ? 0 : 1, line: result.line || result.message, status: getStatus() };
    }
    if (cmd.name === 'extend') {
      const result = await extendSession(cmd.seconds);
      return { ...result, code: result.ok ? 0 : 1, line: result.line || result.message, status: getStatus() };
    }
    if (cmd.name === 'end') {
      const result = await endSession('user');
      return { ...result, code: result.ok ? 0 : 1, line: result.line || result.message, status: getStatus() };
    }
    return { ok: false, code: 1, line: 'bad command' };
  }

  function startSession(seconds) {
    return enqueue(async () => {
      await reconcileInner();
      if (phase === 'active') return fail('busy', 'A session is already running. Extend it instead.');
      if (phase === 'blocked') return fail('blocked', blockMessage);
      return startInner(seconds);
    });
  }

  function extendSession(seconds) {
    return enqueue(() => extendInner(seconds));
  }

  function endSession(reason) {
    return enqueue(() => endInner(reason || 'user'));
  }

  function setConfig(partial) {
    const cfg = { ...readConfig(dir) };
    if (partial && partial.batteryEndPercent != null) {
      const n = Number(partial.batteryEndPercent);
      if (!Number.isInteger(n) || n < 0 || n > 50) {
        return { ok: false, message: 'Battery end is a whole number from 0 to 50. 0 turns it off.' };
      }
      cfg.batteryEndPercent = n;
    }
    if (partial && partial.defaultSeconds != null) {
      const seconds = clampDuration(partial.defaultSeconds);
      if (!seconds.ok) return { ok: false, message: seconds.message };
      cfg.defaultSeconds = seconds.value;
    }
    cfg.version = 1;
    writeConfig(dir, cfg);
    notify();
    return { ok: true, ...cfg };
  }

  function setup() {
    return enqueue(async () => {
      const installed = await deps.installSudoers();
      if (!installed.ok) return { ok: false, allowQuit: true, code: 'setup', message: installed.message, line: installed.message };
      const armed = await deps.ensureAgent();
      if (!armed.ok) return { ok: false, allowQuit: true, code: 'agent', message: armed.message, line: armed.message };
      await refreshSetup();
      if (!setupFlags.sudoers || !setupFlags.agent) {
        const message = 'Setup did not stick. Restash will not start a session.';
        return { ok: false, allowQuit: true, code: 'setup', message, line: message };
      }
      notify();
      return { ok: true, allowQuit: true, code: 'setup', message: 'Awake is ready.', line: 'ready', setup: setupFlags };
    });
  }

  function removeSetup() {
    return enqueue(async () => {
      if (phase !== 'idle') return fail('busy', 'End the session before removing Awake setup.');
      const state = readState(dir);
      if (state.unreadable || (state.value && state.value.sleepDisabledByUs)) {
        return fail('dirty', 'Sleep is still marked off. Restash will not remove the undo path.');
      }
      const disarmed = await deps.disarmAgent();
      if (!disarmed.ok) return fail('agent', disarmed.message || 'The recovery helper could not be removed.');
      const removed = await deps.removeSudoers();
      if (!removed.ok) return fail('sudo', removed.message || 'The approval could not be removed.');
      await refreshSetup();
      notify();
      return { ok: true, allowQuit: true, code: 'removed', message: 'Awake setup was removed.', line: 'removed', setup: setupFlags };
    });
  }

  return {
    init,
    getStatus,
    setOnStatus,
    startSession,
    extendSession,
    endSession,
    setConfig,
    setup,
    removeSetup,
    powerTick,
    handleCommand,
    refreshSetup,
    DEFAULT_CONFIG,
  };
}

function formatStatusLine(status) {
  if (!status) return 'idle';
  if (status.phase === 'active' && status.endsAt != null) {
    return `active ${status.remainingSec} until ${new Date(status.endsAt * 1000).toISOString()}`;
  }
  if (status.phase === 'blocked') return `blocked ${status.message || ''}`.trim();
  return status.phase === 'idle' || !status.phase ? 'idle' : status.phase;
}

module.exports = { createAwakeService, formatStatusLine, SETTLE_MS };
