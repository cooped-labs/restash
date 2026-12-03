'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const {
  combineSleepDisabled,
  readBattery,
  readClamshell,
  readExternalDisplay,
  parseDuration,
  clampDuration,
  formatCountdown,
} = require('../awake/parse');
const {
  recoveryAction,
  batteryDecision,
  sudoDidNotRun,
  owesSleep,
} = require('../awake/decide');
const { renderSudoers, SUDOERS_PATH } = require('../awake/sudoers');
const { renderLaunchAgent, sleepInvocation, createDarwinAdapters, adminOsascriptArgs } = require('../awake/darwin');
const { createAwakeService } = require('../awake/service');
const { createDisplayHold, displayWanted, isCaffeinate } = require('../awake/display');
const { readState, readSession, writeState, writeSession } = require('../awake/journal');
const { parseAwakeArgv, queryRunningApp } = require('../awake/cli');

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'restash-awake-'));
}

function makeService(dir, over = {}) {
  const calls = [];
  const deps = {
    dir,
    noLoops: true,
    settleMs: 0,
    now: () => 1_700_000_000_000,
    sleep: async () => { calls.push(['settle']); },
    pmsetRunning: () => false,
    refreshSetup: async () => ({ sudoers: true, agent: true }),
    ensureAgent: async () => { calls.push(['agent']); return { ok: true }; },
    installSudoers: async () => ({ ok: true }),
    removeSudoers: async () => ({ ok: true }),
    disarmAgent: async () => ({ ok: true }),
    applySleepDisabled: async (on) => { calls.push(['apply', on]); return { ok: true }; },
    readSleepDisabled: async () => { calls.push(['read']); return true; },
    readBattery: async () => ({ readable: true, source: 'ac', percent: 80, discharging: false }),
    readLid: async () => ({ clamshell: false, externalDisplay: false }),
    requestSleep: async () => { calls.push(['sleepnow']); return { ok: true }; },
    holdDisplay: async (on) => { calls.push(['display', on]); return { ok: true, held: !!on }; },
    ...over,
  };
  return { service: createAwakeService(deps), calls, deps };
}

test('SleepDisabled readings: disagreement is unreadable, IORegistry fills a gap', () => {
  assert.equal(combineSleepDisabled('SleepDisabled  1\n', '"SleepDisabled" = No'), null);
  assert.equal(combineSleepDisabled('SleepDisabled  1\n', 'no registry line'), true);
  assert.equal(combineSleepDisabled('sleep 1\n', '"SleepDisabled" = Yes'), true);
  assert.equal(combineSleepDisabled('sleep 1\n', '"SleepDisabled" = No'), false);
  assert.equal(combineSleepDisabled('SleepDisabled  maybe\n', '"SleepDisabled" = Yes'), null);
  assert.equal(combineSleepDisabled('sleep 1\n', 'no bit here'), null);
});

test('battery sample treats discharging as not charging', () => {
  const sample = readBattery(
    "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t33%; discharging; 0:57 remaining present: true\n",
  );
  assert.deepEqual(sample, { readable: true, source: 'battery', percent: 33, discharging: true });
  const ac = readBattery("Now drawing from 'AC Power'\n");
  assert.equal(ac.source, 'ac');
  assert.equal(ac.discharging, false);
  assert.equal(ac.readable, true);
});

test('clamshell and external display stay unknown when the probe did not answer', () => {
  assert.equal(readClamshell('"AppleClamshellState" = Yes'), true);
  assert.equal(readClamshell('"AppleClamshellState" = No'), false);
  assert.equal(readClamshell(''), null);
  assert.equal(readExternalDisplay('', 0), false);
  assert.equal(readExternalDisplay('+-o Display', 0), true);
  assert.equal(readExternalDisplay('', 1), null);
  assert.equal(owesSleep({ clamshell: true, externalDisplay: false }), true);
  assert.equal(owesSleep({ clamshell: true, externalDisplay: true }), false);
  assert.equal(owesSleep({ clamshell: true, externalDisplay: null }), false);
  assert.equal(owesSleep({ clamshell: null, externalDisplay: false }), false);
});

test('duration parsing and the 1 minute / 30 day clamp', () => {
  assert.equal(parseDuration('7200'), 7200);
  assert.equal(parseDuration('90m'), 5400);
  assert.equal(parseDuration('2h'), 7200);
  assert.equal(parseDuration('1d'), 86400);
  assert.equal(parseDuration('soon'), null);
  assert.equal(clampDuration(30).ok, false);
  assert.equal(clampDuration(60).value, 60);
  assert.equal(clampDuration(30 * 86400).value, 30 * 86400);
  assert.equal(clampDuration(31 * 86400).ok, false);
  assert.equal(formatCountdown(45), '0:45');
  assert.equal(formatCountdown(90), '1:30');
  assert.equal(formatCountdown(3661), '1:01:01');
  assert.equal(formatCountdown(86400), '24:00:00');
  assert.equal(formatCountdown(86399), '23:59:59');
  assert.equal(formatCountdown(90000), '25:00:00');
});

test('recovery decisions', () => {
  const claimed = { missing: false, unreadable: false, value: { version: 1, sleepDisabledByUs: true } };
  const clean = { missing: false, unreadable: false, value: { version: 1, sleepDisabledByUs: false } };
  const future = { missing: false, unreadable: false, value: { endsAt: 200 } };
  const past = { missing: false, unreadable: false, value: { endsAt: 50 } };
  const gone = { missing: true, unreadable: false, value: null };
  const bad = { missing: false, unreadable: true, value: null };
  assert.equal(recoveryAction({ state: bad, session: future, nowSec: 100 }).type, 'refuse');
  assert.equal(recoveryAction({ state: claimed, session: future, nowSec: 100 }).type, 'resume');
  assert.equal(recoveryAction({ state: claimed, session: past, nowSec: 100 }).type, 'undo');
  assert.equal(recoveryAction({ state: claimed, session: gone, nowSec: 100 }).type, 'undo');
  assert.equal(recoveryAction({ state: claimed, session: bad, nowSec: 100 }).type, 'undo');
  assert.equal(recoveryAction({ state: clean, session: future, nowSec: 100 }).type, 'clear-session');
  assert.equal(recoveryAction({ state: clean, session: gone, nowSec: 100 }).type, 'idle');
});

test('battery floor ends on the second unreadable sample, not the first', () => {
  const low = { readable: true, source: 'battery', percent: 9, discharging: true };
  assert.equal(batteryDecision({ sample: low, strikes: 0, floorPercent: 10 }).end, true);
  assert.equal(batteryDecision({ sample: low, strikes: 0, floorPercent: 0 }).end, false);
  const charging = { readable: true, source: 'battery', percent: 4, discharging: false };
  assert.equal(batteryDecision({ sample: charging, strikes: 1, floorPercent: 10 }).end, false);
  const blank = { readable: false };
  assert.equal(batteryDecision({ sample: blank, strikes: 0, floorPercent: 10 }).end, false);
  assert.equal(batteryDecision({ sample: blank, strikes: 1, floorPercent: 10 }).end, true);
});

test('sudo rejection text means the command never ran', () => {
  assert.equal(sudoDidNotRun('sudo: a password is required\n'), true);
  assert.equal(sudoDidNotRun('pmset: command failed'), false);
});

test('sudoers rule is only the two disablesleep commands', () => {
  const text = renderSudoers('coops');
  assert.match(text, /^coops ALL=\(root\) NOPASSWD: \/usr\/bin\/pmset -a disablesleep 1$/m);
  assert.match(text, /^coops ALL=\(root\) NOPASSWD: \/usr\/bin\/pmset -a disablesleep 0$/m);
  assert.equal(text.includes('lowpowermode'), false);
  assert.equal(text.includes('ALL=(ALL)'), false);
  assert.throws(() => renderSudoers('root; rm -rf /'));
  assert.equal(SUDOERS_PATH, '/etc/sudoers.d/restash-awake');
  const [cmd, args] = sleepInvocation(true);
  assert.deepEqual([cmd, args], ['/usr/bin/sudo', ['-n', '/usr/bin/pmset', '-a', 'disablesleep', '1']]);
  const off = sleepInvocation(false)[1];
  assert.equal(off[off.length - 1], '0');
  assert.equal(args.includes('-n'), true);
  const prompt = adminOsascriptArgs().filter((_, i) => i % 2 === 1).join('\n');
  assert.equal(prompt.includes('(if'), false);
  assert.match(prompt, /if \(count of argv\) > 1 then/);
  assert.match(prompt, /end if/);
  assert.match(prompt, /with administrator privileges/);
});

test('launch agent plist points at the helper and escapes paths', () => {
  const plist = renderLaunchAgent({
    scriptPath: '/tmp/a&b/recover.sh',
    awakeDir: '/Users/x/Library/Application Support/restash/awake',
  });
  assert.match(plist, /com\.restash\.awake/);
  assert.match(plist, /\/tmp\/a&amp;b\/recover\.sh/);
  assert.match(plist, /Application Support\/restash\/awake/);
  assert.match(plist, /<integer>60<\/integer>/);
});

test('recovery script passes bash -n and does not SIGKILL', () => {
  const script = path.join(__dirname, '..', 'awake', 'recover.sh');
  const check = spawnSync('/bin/bash', ['-n', script], { encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const text = fs.readFileSync(script, 'utf8');
  assert.match(text, /disablesleep 0/);
  assert.doesNotMatch(text, /SIGKILL|kill -9|lowpowermode|killall|sysadminctl|askForPassword/);
  assert.match(text, /sleepDisabledByUs/);
  assert.match(text, /display\.pid/);
  assert.match(text, /caffeinate/);
  assert.match(text, /kill -TERM/);
});

test('argv for the agent command', () => {
  assert.deepEqual(parseAwakeArgv(['Restash', '--awake', 'status']), { name: 'status' });
  assert.deepEqual(parseAwakeArgv(['Restash', '--awake', 'start', '2h']), { name: 'start', seconds: 7200 });
  assert.equal(parseAwakeArgv(['Restash']), null);
  assert.equal(parseAwakeArgv(['Restash', '--awake', 'start', 'nope']).error, true);
});

test('start writes the journal before pmset and only stays active after read-back', async () => {
  const dir = tempDir();
  let bit = false;
  const { service, calls } = makeService(dir, {
    applySleepDisabled: async (on) => {
      calls.push(['apply', on, readState(dir).value.sleepDisabledByUs, !!readSession(dir).value]);
      if (on) bit = true;
      else bit = false;
      return { ok: true };
    },
    readSleepDisabled: async () => bit,
  });
  await service.init();
  const started = await service.startSession(3600);
  assert.equal(started.ok, true, started.message);
  assert.equal(service.getStatus().phase, 'active');
  assert.equal(service.getStatus().remainingSec, 3600);
  const enable = calls.find((call) => call[0] === 'apply' && call[1] === true);
  assert.equal(enable[2], true);
  assert.equal(enable[3], true);
  assert.ok(calls.some((call) => call[0] === 'settle'));
  assert.equal(readState(dir).value.sleepDisabledByUs, true);
});

test('the countdown starts when sleep is confirmed, not during the settle', async () => {
  const dir = tempDir();
  let t = 1_700_000_000_000;
  const { service } = makeService(dir, {
    now: () => t,
    settleMs: 5000,
    sleep: async () => { t += 5000; },
  });
  await service.init();
  const started = await service.startSession(3600);
  assert.equal(started.ok, true, started.message);
  assert.equal(service.getStatus().remainingSec, 3600);
  assert.equal(readSession(dir).value.startedAt, Math.floor(t / 1000));
  assert.equal(readSession(dir).value.endsAt, Math.floor(t / 1000) + 3600);
});

test('a bit that reads back off is undone and the session does not start', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir, {
    readSleepDisabled: async () => false,
  });
  await service.init();
  const started = await service.startSession(120);
  assert.equal(started.ok, false);
  assert.equal(service.getStatus().phase, 'idle');
  assert.equal(readState(dir).value.sleepDisabledByUs, false);
  assert.equal(readSession(dir).missing, true);
  assert.deepEqual(calls.filter((call) => call[0] === 'apply'), [['apply', true], ['apply', false]]);
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', false]]);
});

test('sudo refusing before exec rolls the journal back without a second pmset', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir, {
    applySleepDisabled: async (on) => {
      calls.push(['apply', on]);
      return { ok: false, didNotRun: true, message: 'sudo: a password is required' };
    },
  });
  await service.init();
  const started = await service.startSession(120);
  assert.equal(started.ok, false);
  assert.match(started.message, /not allowed|password/i);
  assert.equal(readState(dir).value.sleepDisabledByUs, false);
  assert.deepEqual(calls.filter((call) => call[0] === 'apply'), [['apply', true]]);
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', false]]);
});

test('launch resumes a future claim and undoes an expired one', async () => {
  const dir = tempDir();
  writeState(dir, { version: 1, sleepDisabledByUs: true });
  writeSession(dir, { version: 1, startedAt: 1_699_000_000, endsAt: 1_700_003_600, extensions: [] });
  const live = makeService(dir);
  await live.service.init();
  assert.equal(live.service.getStatus().phase, 'active');
  assert.equal(live.calls.filter((call) => call[0] === 'apply').length, 0);
  assert.deepEqual(live.calls.filter((call) => call[0] === 'display'), [['display', true]]);

  const expiredDir = tempDir();
  writeState(expiredDir, { version: 1, sleepDisabledByUs: true });
  writeSession(expiredDir, { version: 1, startedAt: 1_600_000_000, endsAt: 1_600_000_060, extensions: [] });
  const expired = makeService(expiredDir);
  await expired.service.init();
  assert.equal(expired.service.getStatus().phase, 'idle');
  assert.equal(readState(expiredDir).value.sleepDisabledByUs, false);
  assert.ok(expired.calls.some((call) => call[0] === 'apply' && call[1] === false));
  assert.deepEqual(expired.calls.filter((call) => call[0] === 'display'), [['display', false]]);
});

test('a SleepDisabled bit Restash does not own is left alone', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir, {
    readSleepDisabled: async () => true,
  });
  await service.init();
  assert.equal(service.getStatus().phase, 'idle');
  assert.match(service.getStatus().warning, /did not turn it off/);
  assert.equal(calls.some((call) => call[0] === 'apply'), false);
});

test('end asks the Mac to sleep only for a closed lid with no external display', async () => {
  async function endedWith(lid) {
    const dir = tempDir();
    const box = makeService(dir, { readLid: async () => lid });
    await box.service.init();
    await box.service.startSession(300);
    box.calls.length = 0;
    const result = await box.service.endSession('user');
    assert.equal(result.ok, true, result.message);
    assert.equal(box.service.getStatus().phase, 'idle');
    return box.calls.some((call) => call[0] === 'sleepnow');
  }
  assert.equal(await endedWith({ clamshell: true, externalDisplay: false }), true);
  assert.equal(await endedWith({ clamshell: false, externalDisplay: false }), false);
  assert.equal(await endedWith({ clamshell: true, externalDisplay: true }), false);
  assert.equal(await endedWith({ clamshell: null, externalDisplay: false }), false);
});

test('battery floor ends the session; one blank reading does not', async () => {
  const dir = tempDir();
  let sample = { readable: true, source: 'battery', percent: 40, discharging: true };
  const { service, calls } = makeService(dir, {
    readBattery: async () => sample,
  });
  await service.init();
  await service.startSession(3600);
  sample = { readable: false };
  await service.powerTick();
  assert.equal(service.getStatus().phase, 'active');
  sample = { readable: true, source: 'battery', percent: 5, discharging: true };
  await service.powerTick();
  assert.equal(service.getStatus().phase, 'idle');
  assert.ok(calls.some((call) => call[0] === 'apply' && call[1] === false));
});

test('extend moves the deadline and does not call pmset', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir);
  await service.init();
  await service.startSession(3600);
  calls.length = 0;
  const extended = await service.extendSession(600);
  assert.equal(extended.ok, true, extended.message);
  assert.equal(service.getStatus().remainingSec, 4200);
  assert.equal(calls.some((call) => call[0] === 'apply'), false);
  assert.equal(calls.some((call) => call[0] === 'agent'), true);
  assert.equal(calls.some((call) => call[0] === 'display'), false);
});

test('an unreadable journal refuses start and quit', async () => {
  const dir = tempDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'state.json'), '{', { mode: 0o600 });
  const { service, calls } = makeService(dir);
  await service.init();
  assert.equal(service.getStatus().phase, 'blocked');
  const started = await service.startSession(120);
  assert.equal(started.allowQuit, false);
  const ended = await service.endSession('quit');
  assert.equal(ended.allowQuit, false);
  assert.equal(calls.some((call) => call[0] === 'apply'), false);
});

test('adapter asks sudo -n and treats a password error as not applied', async () => {
  const dir = tempDir();
  const seen = [];
  const adapters = createDarwinAdapters({
    dir,
    bundleScript: path.join(__dirname, '..', 'awake', 'recover.sh'),
    username: 'coops',
    uid: 501,
    home: dir,
    runCommand: async (cmd, args) => {
      seen.push([cmd, ...args]);
      if (args[0] === '-n' && args[1] === '/usr/bin/pmset' && args.includes('disablesleep')) {
        return { code: 1, stdout: '', stderr: 'sudo: a password is required\n', stillRunning: false };
      }
      return { code: 0, stdout: '', stderr: '', stillRunning: false };
    },
  });
  const applied = await adapters.applySleepDisabled(true);
  assert.equal(applied.didNotRun, true);
  assert.deepEqual(seen[0], ['/usr/bin/sudo', '-n', '/usr/bin/pmset', '-a', 'disablesleep', '1']);
});

test('cli socket round trip', async () => {
  const dir = tempDir();
  const cli = path.join(__dirname, '..', 'awake', 'cli.js');
  // The server has to be a different process: queryRunningApp uses spawnSync,
  // which would freeze a server running on this same event loop.
  const child = spawn(process.execPath, ['-e', `
    const { startServer } = require(${JSON.stringify(cli)});
    const server = startServer(${JSON.stringify(dir)}, async (cmd) => {
      if (cmd.name !== 'status') return { ok: false, line: 'unexpected' };
      return { ok: true, line: 'idle' };
    });
    server.on('error', (err) => { console.error(err); process.exit(1); });
  `], { stdio: ['ignore', 'pipe', 'pipe'] });
  child.unref();
  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk; });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('server did not listen')), 4000);
      const wait = () => {
        if (fs.existsSync(path.join(dir, 'cli.sock'))) {
          clearTimeout(timer);
          resolve();
          return;
        }
        setTimeout(wait, 20);
      };
      wait();
    });
    const remote = queryRunningApp({ name: 'status' }, { socketPath: path.join(dir, 'cli.sock') });
    assert.equal(stderr, '');
    assert.equal(remote.reached, true);
    assert.equal(remote.code, 0);
    assert.equal(remote.line, 'idle');
  } finally {
    child.kill();
    child.stdout.destroy();
    child.stderr.destroy();
  }
});

test('an active session holds the display and ending releases it', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir);
  await service.init();
  assert.equal(calls.some((call) => call[0] === 'display'), false);
  const started = await service.startSession(3600);
  assert.equal(started.ok, true, started.message);
  assert.equal(service.getStatus().warning, null);
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', true]]);
  calls.length = 0;
  await service.powerTick();
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', true]]);
  const ended = await service.endSession('user');
  assert.equal(ended.ok, true, ended.message);
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', true], ['display', false]]);
});

test('a failed undo leaves the display hold in place', async () => {
  const dir = tempDir();
  const { service, calls } = makeService(dir, {
    applySleepDisabled: async (on) => {
      calls.push(['apply', on]);
      if (!on) return { ok: false, message: 'pmset failed' };
      return { ok: true };
    },
  });
  await service.init();
  const started = await service.startSession(300);
  assert.equal(started.ok, true, started.message);
  const ended = await service.endSession('user');
  assert.equal(ended.ok, false);
  assert.equal(service.getStatus().phase, 'blocked');
  assert.deepEqual(calls.filter((call) => call[0] === 'display'), [['display', true]]);
});

test('a display hold that does not start keeps the sleep session and warns', async () => {
  const dir = tempDir();
  const { service } = makeService(dir, {
    holdDisplay: async () => ({ ok: false, held: false, message: 'busy' }),
  });
  await service.init();
  const started = await service.startSession(300);
  assert.equal(started.ok, true, started.message);
  assert.equal(service.getStatus().phase, 'active');
  assert.match(service.getStatus().warning, /display can still sleep/);
  assert.equal(readState(dir).value.sleepDisabledByUs, true);
});

function displayWorld() {
  const procs = new Map();
  let next = 5000;
  return {
    procs,
    spawnHold() {
      const pid = next;
      next += 1;
      procs.set(pid, 'caffeinate');
      return pid;
    },
    commandOf(pid) {
      return procs.get(pid) || '';
    },
    alive(pid) {
      return procs.has(pid) || pid === process.pid;
    },
    signal(pid) {
      procs.delete(pid);
    },
  };
}

function futureSession(dir, now = 1_700_000_000) {
  writeState(dir, { version: 1, sleepDisabledByUs: true });
  writeSession(dir, { version: 1, startedAt: now, endsAt: now + 3600, extensions: [] });
}

test('display hold reuses one caffeinate and will not signal any other pid', async () => {
  const dir = tempDir();
  const now = 1_700_000_000;
  futureSession(dir, now);
  const world = displayWorld();
  const hold = createDisplayHold(dir, { ...world, nowSec: () => now });
  const first = await hold(true);
  const second = await hold(true);
  assert.equal(first.ok, true);
  assert.equal(first.held, true);
  assert.equal(second.pid, first.pid);
  assert.equal(world.procs.size, 1);

  fs.writeFileSync(path.join(dir, 'display.pid'), '4242\n', { mode: 0o600 });
  world.procs.set(4242, 'sleep');
  const stopped = await hold(false);
  assert.equal(stopped.ok, true);
  assert.equal(world.procs.has(4242), true);
  assert.equal(fs.existsSync(path.join(dir, 'display.pid')), false);

  futureSession(dir, now);
  world.procs.set(first.pid, 'caffeinate');
  fs.writeFileSync(path.join(dir, 'display.pid'), `${first.pid}\n`);
  writeState(dir, { version: 1, sleepDisabledByUs: false });
  const dropped = await hold(true);
  assert.equal(dropped.held, false);
  assert.equal(world.procs.has(first.pid), false);
});

test('an expired claim keeps a live display hold and does not start another', async () => {
  const dir = tempDir();
  const now = 1_700_000_000;
  writeState(dir, { version: 1, sleepDisabledByUs: true });
  writeSession(dir, { version: 1, startedAt: now - 120, endsAt: now - 60, extensions: [] });
  const world = displayWorld();
  world.procs.set(6001, 'caffeinate');
  fs.writeFileSync(path.join(dir, 'display.pid'), '6001\n');
  const hold = createDisplayHold(dir, { ...world, nowSec: () => now });
  const result = await hold(true);
  assert.equal(result.held, true);
  assert.equal(result.pid, 6001);
  assert.equal(world.procs.size, 1);
  assert.equal(displayWanted(dir, () => now), 'leave');
});

test('two display holds share one process, and a cleared claim drops it', async () => {
  const dir = tempDir();
  const now = 1_700_000_000;
  futureSession(dir, now);
  const world = displayWorld();
  const hold = createDisplayHold(dir, {
    ...world,
    nowSec: () => now,
    afterSpawn() {
      writeState(dir, { version: 1, sleepDisabledByUs: false });
    },
  });
  const raced = await hold(true);
  assert.equal(raced.ok, true);
  assert.equal(raced.held, false);
  assert.equal(world.procs.size, 0);

  futureSession(dir, now);
  const shared = createDisplayHold(dir, { ...world, nowSec: () => now });
  const [left, right] = await Promise.all([shared(true), shared(true)]);
  assert.equal(left.held, true);
  assert.equal(right.held, true);
  assert.equal(left.pid, right.pid);
  assert.equal(world.procs.size, 1);
});

test('a busy fresh display lock is left alone and a stale one is replaced', async () => {
  const dir = tempDir();
  const now = 1_700_000_000;
  futureSession(dir, now);
  const world = displayWorld();
  const lock = path.join(dir, 'display.lock');
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'pid'), String(process.pid));
  const busy = await createDisplayHold(dir, { ...world, nowSec: () => now, lockWaitMs: 0 })(true);
  assert.equal(busy.ok, false);
  assert.equal(world.procs.size, 0);
  const past = new Date(Date.now() - 30_000);
  fs.utimesSync(lock, past, past);
  const replaced = await createDisplayHold(dir, { ...world, nowSec: () => now, lockWaitMs: 0 })(true);
  assert.equal(replaced.held, true);
  assert.equal(world.procs.size, 1);
});

test('caffeinate command check accepts the real path and a truncated column', () => {
  assert.equal(isCaffeinate('/usr/bin/caffeinate'), true);
  assert.equal(isCaffeinate('caffeinate'), true);
  assert.equal(isCaffeinate('/usr/bin/caffein'), true);
  assert.equal(isCaffeinate('caffeinate <defunct>'), false);
  assert.equal(isCaffeinate('sleep'), false);
  assert.equal(isCaffeinate(''), false);
});

test('caffeinate -d asserts PreventUserIdleDisplaySleep and the hold releases it', async () => {
  const dir = tempDir();
  const now = Math.floor(Date.now() / 1000);
  futureSession(dir, now);
  const hold = createDisplayHold(dir, { nowSec: () => now });
  let pid = null;
  const reap = () => {
    if (!pid) return;
    try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    const started = Date.now();
    while (Date.now() - started < 1500) {
      try { process.kill(pid, 0); } catch { return; }
      const state = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'state='], { encoding: 'utf8' }).stdout || '';
      if (state.includes('Z')) return;
      spawnSync('/bin/sleep', ['0.05']);
    }
    try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
  };
  try {
    const started = await hold(true);
    assert.equal(started.ok, true, started.message);
    assert.equal(started.held, true);
    pid = started.pid;
    let seen = '';
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      seen = spawnSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8' }).stdout || '';
      const line = seen.split('\n').find((item) => item.includes(`pid ${pid}(caffeinate)`));
      if (line && line.includes('PreventUserIdleDisplaySleep')) break;
      spawnSync('/bin/sleep', ['0.1']);
    }
    const line = seen.split('\n').find((item) => item.includes(`pid ${pid}(caffeinate)`));
    assert.ok(line && line.includes('PreventUserIdleDisplaySleep'), line || seen);
    const stopped = await hold(false);
    assert.equal(stopped.ok, true, stopped.message);
    assert.equal(fs.existsSync(path.join(dir, 'display.pid')), false);
    let after = '';
    const cleared = Date.now() + 2000;
    while (Date.now() < cleared) {
      after = spawnSync('/usr/bin/pmset', ['-g', 'assertions'], { encoding: 'utf8' }).stdout || '';
      if (!after.includes(`pid ${pid}(caffeinate)`)) break;
      spawnSync('/bin/sleep', ['0.05']);
    }
    assert.equal(after.includes(`pid ${pid}(caffeinate)`), false);
  } finally {
    reap();
  }
});

test('the helper starts one recorded display hold and stops only that process', () => {
  const dir = tempDir();
  const source = path.join(dir, 'stub.c');
  const bin = path.join(dir, 'caffeinate');
  fs.writeFileSync(source, `#include <unistd.h>
int main(void) {
  for (;;) pause();
  return 0;
}
`);
  const built = spawnSync('cc', ['-o', bin, source], { encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const now = Math.floor(Date.now() / 1000);
  fs.writeFileSync(path.join(dir, 'state.json'), '{"version":1,"sleepDisabledByUs":true}');
  fs.writeFileSync(path.join(dir, 'session.json'), JSON.stringify({
    version: 1,
    startedAt: now,
    endsAt: now + 3600,
    extensions: [],
  }));
  const script = path.join(__dirname, '..', 'awake', 'recover.sh');
  const runner = path.join(dir, 'run.sh');
  fs.writeFileSync(runner, `#!/bin/bash
set -u
export RESTASH_AWAKE_DIR=${JSON.stringify(dir)}
export RESTASH_CAFFEINATE=${JSON.stringify(bin)}
source ${JSON.stringify(script)}
sleep 120 &
decoy=$!
printf '%s\\n' "$decoy" > "$DISPLAY_PID"
ensure_display
count1="$(/usr/bin/pgrep -f ${JSON.stringify(bin)} | /usr/bin/wc -l | /usr/bin/tr -d ' ')"
ensure_display
count2="$(/usr/bin/pgrep -f ${JSON.stringify(bin)} | /usr/bin/wc -l | /usr/bin/tr -d ' ')"
printf 'counts %s %s\\n' "$count1" "$count2"
recorded="$(cat "$DISPLAY_PID")"
stop_display
printf '%s\\n' "$decoy" > "$DIR/decoy.pid"
printf '%s\\n' "$recorded" > "$DIR/recorded.pid"
if kill -0 "$decoy" 2>/dev/null; then
  printf 'decoy-alive\\n'
else
  printf 'decoy-dead\\n'
fi
if kill -0 "$recorded" 2>/dev/null; then
  printf 'hold-alive\\n'
else
  printf 'hold-dead\\n'
fi
if [[ -f "$DISPLAY_PID" ]]; then
  printf 'pid-kept\\n'
else
  printf 'pid-cleared\\n'
fi
printf '%s' '{"version":1,"sleepDisabledByUs":false}' > "$STATE"
ensure_display
count3="$(/usr/bin/pgrep -f ${JSON.stringify(bin)} | /usr/bin/wc -l | /usr/bin/tr -d ' ')"
printf 'after %s\\n' "$count3"
kill -TERM "$decoy" 2>/dev/null || true
`);
  fs.chmodSync(runner, 0o700);
  let result;
  try {
    result = spawnSync('/bin/bash', [runner], { encoding: 'utf8', timeout: 15000 });
  } finally {
    const decoyFile = path.join(dir, 'decoy.pid');
    const recordedFile = path.join(dir, 'recorded.pid');
    for (const file of [decoyFile, recordedFile]) {
      if (!fs.existsSync(file)) continue;
      for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
        const pid = Number(line);
        if (!Number.isInteger(pid) || pid <= 1) continue;
        try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
      }
    }
    const leftover = spawnSync('/usr/bin/pgrep', ['-f', bin], { encoding: 'utf8' });
    for (const line of String(leftover.stdout || '').split('\n')) {
      const pid = Number(line);
      if (!Number.isInteger(pid) || pid <= 1) continue;
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    }
  }
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const lines = result.stdout.trim().split('\n');
  assert.ok(lines.includes('decoy-alive'), result.stdout);
  assert.ok(lines.includes('hold-dead'), result.stdout);
  assert.ok(lines.includes('pid-cleared'), result.stdout);
  assert.ok(lines.includes('counts 1 1'), result.stdout);
  assert.ok(lines.includes('after 0'), result.stdout);
});
