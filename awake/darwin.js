'use strict';

// macOS side of Awake. Argument arrays only — never a shell string.
// Root is used for exactly two pmset commands, and only through sudo -n.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { createAwakeService } = require('./service');
const { startServer } = require('./cli');
const { files } = require('./journal');
const { createDisplayHold } = require('./display');
const {
  renderSudoers,
  INSTALL_SH,
  REMOVE_SH,
  SUDOERS_PATH,
} = require('./sudoers');
const {
  combineSleepDisabled,
  readClamshell,
  readExternalDisplay,
  readBattery,
} = require('./parse');
const { sudoDidNotRun } = require('./decide');

const LABEL = 'com.restash.awake';

function sleepInvocation(on) {
  return ['/usr/bin/sudo', ['-n', '/usr/bin/pmset', '-a', 'disablesleep', on ? '1' : '0']];
}

function sudoListInvocation(on) {
  return ['/usr/bin/sudo', ['-n', '-l', '/usr/bin/pmset', '-a', 'disablesleep', on ? '1' : '0']];
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderLaunchAgent({ scriptPath, awakeDir }) {
  const log = path.join(awakeDir, 'agent.log');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${xmlEscape(scriptPath)}</string>
  </array>
  <key>StartInterval</key>
  <integer>60</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>EnvironmentVariables</key>
  <dict>
    <key>RESTASH_AWAKE_DIR</key>
    <string>${xmlEscape(awakeDir)}</string>
  </dict>
  <key>StandardOutPath</key>
  <string>${xmlEscape(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(log)}</string>
</dict>
</plist>
`;
}

function run(cmd, args, { timeoutMs = 20000, termGraceMs = 3000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;
    let exitResolve = () => {};
    const exited = new Promise((resolveExit) => { exitResolve = resolveExit; });
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const take = (chunk, into) => (into + chunk).slice(-200000);
    child.stdout.on('data', (chunk) => { stdout = take(chunk, stdout); });
    child.stderr.on('data', (chunk) => { stderr = take(chunk, stderr); });
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch { /* already gone */ }
      setTimeout(() => {
        if (child.exitCode == null && child.signalCode == null) {
          finish({
            code: null,
            stdout,
            stderr,
            stillRunning: true,
            pid: child.pid,
            exited,
          });
        }
      }, termGraceMs);
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      exitResolve({ code: -1 });
      finish({ code: -1, stdout, stderr: `${stderr}${err.message}`, stillRunning: false, exited });
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      exitResolve({ code: code ?? -1 });
      finish({ code: code ?? -1, stdout, stderr, stillRunning: false, pid: child.pid, exited });
    });
  });
}

function pmsetRunning() {
  const result = spawnSync('/usr/bin/pgrep', ['-x', 'pmset'], { encoding: 'utf8' });
  return result.status === 0;
}

function adminOsascriptArgs() {
  // AppleScript has no inline if. A parenthesized if is a syntax error
  // (osascript -2741) and the password dialog never appears.
  return [
    '-e', 'on run argv',
    '-e', 'set cmd to "/bin/bash " & quoted form of (item 1 of argv)',
    '-e', 'if (count of argv) > 1 then',
    '-e', 'set cmd to cmd & " " & quoted form of (item 2 of argv)',
    '-e', 'end if',
    '-e', 'do shell script cmd with administrator privileges',
    '-e', 'end run',
  ];
}

function osascriptMessage(result) {
  const text = `${result.stderr || ''}\n${result.stdout || ''}`;
  if (/User canceled|\(-128\)/i.test(text)) return 'Setup was canceled.';
  const line = text.trim().split('\n').map((item) => item.trim()).filter(Boolean).pop();
  return line || 'The system did not accept the approval.';
}

function createDarwinAdapters({
  dir,
  bundleScript,
  runCommand = run,
  username = os.userInfo().username,
  uid = process.getuid(),
  home = os.homedir(),
}) {
  const plistPath = path.join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`);
  const domain = `gui/${uid}`;

  async function refreshSetup() {
    const enable = await runCommand(...sudoListInvocation(true), { timeoutMs: 10000 });
    const disable = await runCommand(...sudoListInvocation(false), { timeoutMs: 10000 });
    const agent = await runCommand('/bin/launchctl', ['print', `${domain}/${LABEL}`], { timeoutMs: 10000 });
    return {
      sudoers: enable.code === 0 && disable.code === 0,
      agent: agent.code === 0,
    };
  }

  async function installScript(text, body) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'restash-awake-'));
    const script = path.join(tmp, 'install.sh');
    const payload = path.join(tmp, 'payload');
    fs.writeFileSync(script, body, { mode: 0o700 });
    if (text != null) fs.writeFileSync(payload, text, { mode: 0o600 });
    const args = text == null ? [script] : [script, payload];
    try {
      return await runCommand('/usr/bin/osascript', [
        ...adminOsascriptArgs(),
        ...args,
      ], { timeoutMs: 180000, termGraceMs: 2000 });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  async function installSudoers() {
    let text;
    try { text = renderSudoers(username); } catch (err) {
      return { ok: false, message: err.message };
    }
    const result = await installScript(text, INSTALL_SH);
    if (result.code !== 0) return { ok: false, message: osascriptMessage(result) };
    const setup = await refreshSetup();
    if (!setup.sudoers) {
      return { ok: false, message: `The rule was written, but sudo did not accept it. Check ${SUDOERS_PATH}.` };
    }
    return { ok: true };
  }

  async function removeSudoers() {
    const result = await installScript(null, REMOVE_SH);
    if (result.code !== 0) return { ok: false, message: osascriptMessage(result) };
    return { ok: true };
  }

  async function ensureAgent() {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const bundled = fs.readFileSync(bundleScript);
    const dest = files(dir).script;
    let current = null;
    try { current = fs.readFileSync(dest); } catch { /* first install */ }
    if (!current || !current.equals(bundled)) {
      try { fs.chmodSync(dest, 0o700); } catch { /* not there yet */ }
      fs.writeFileSync(dest, bundled, { mode: 0o500 });
      fs.chmodSync(dest, 0o500);
    }
    const plist = renderLaunchAgent({ scriptPath: dest, awakeDir: dir });
    fs.mkdirSync(path.dirname(plistPath), { recursive: true, mode: 0o755 });
    let previous = null;
    try { previous = fs.readFileSync(plistPath, 'utf8'); } catch { /* first install */ }
    if (previous !== plist) fs.writeFileSync(plistPath, plist, { mode: 0o644 });
    const loaded = await runCommand('/bin/launchctl', ['print', `${domain}/${LABEL}`], { timeoutMs: 10000 });
    if (loaded.code === 0 && previous === plist) return { ok: true };
    await runCommand('/bin/launchctl', ['bootout', domain, plistPath], { timeoutMs: 10000 });
    const boot = await runCommand('/bin/launchctl', ['bootstrap', domain, plistPath], { timeoutMs: 10000 });
    if (boot.code !== 0) {
      const detail = (boot.stderr || boot.stdout || '').trim();
      return { ok: false, message: detail || 'The recovery helper did not load.' };
    }
    const printed = await runCommand('/bin/launchctl', ['print', `${domain}/${LABEL}`], { timeoutMs: 10000 });
    if (printed.code !== 0) return { ok: false, message: 'The recovery helper did not load.' };
    return { ok: true };
  }

  async function disarmAgent() {
    await runCommand('/bin/launchctl', ['bootout', domain, plistPath], { timeoutMs: 10000 });
    try { fs.unlinkSync(plistPath); } catch { /* already gone */ }
    return { ok: true };
  }

  async function applySleepDisabled(on) {
    const result = await runCommand(...sleepInvocation(on), { timeoutMs: 20000, termGraceMs: 3000 });
    if (result.stillRunning) {
      return {
        ok: false,
        didNotRun: false,
        stillRunning: true,
        exited: result.exited,
        message: 'A power command did not finish. Quit stays held until it does.',
      };
    }
    if (result.code === 0) return { ok: true, didNotRun: false };
    if (sudoDidNotRun(result.stderr)) {
      return {
        ok: false,
        didNotRun: true,
        message: 'Awake is not allowed to change sleep yet. Set it up once in Restash.',
      };
    }
    const detail = (result.stderr || result.stdout || 'pmset failed').trim().slice(0, 400);
    return { ok: false, didNotRun: false, message: detail };
  }

  async function readSleepDisabled() {
    const pm = await runCommand('/usr/bin/pmset', ['-g'], { timeoutMs: 10000 });
    const io = await runCommand('/usr/sbin/ioreg', ['-r', '-k', 'AppleClamshellState', '-d', '1'], { timeoutMs: 10000 });
    return combineSleepDisabled(pm.code === 0 ? pm.stdout : null, io.code === 0 ? io.stdout : null);
  }

  async function readLid() {
    const io = await runCommand('/usr/sbin/ioreg', ['-r', '-k', 'AppleClamshellState', '-d', '1'], { timeoutMs: 10000 });
    const ext = await runCommand('/usr/sbin/ioreg', ['-rc', 'AppleDisplay'], { timeoutMs: 10000 });
    if (io.code !== 0) return { clamshell: null, externalDisplay: null };
    return {
      clamshell: readClamshell(io.stdout),
      externalDisplay: readExternalDisplay(ext.stdout, ext.code),
    };
  }

  async function readBatterySample() {
    const result = await runCommand('/usr/bin/pmset', ['-g', 'batt'], { timeoutMs: 10000 });
    if (result.code !== 0) return { readable: false, source: null, percent: null, discharging: false };
    return readBattery(result.stdout);
  }

  async function requestSleep() {
    const result = await runCommand('/usr/bin/pmset', ['sleepnow'], { timeoutMs: 15000 });
    return { ok: result.code === 0 };
  }

  return {
    refreshSetup,
    installSudoers,
    removeSudoers,
    ensureAgent,
    disarmAgent,
    applySleepDisabled,
    readSleepDisabled,
    readLid,
    readBattery: readBatterySample,
    requestSleep,
    pmsetRunning,
  };
}

function createProductionService({ dir, bundleScript, onStatus, username, uid, home } = {}) {
  const adapters = createDarwinAdapters({ dir, bundleScript, username, uid, home });
  const logFile = files(dir).log;
  const log = (message) => {
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      fs.appendFileSync(logFile, `${new Date().toISOString()} ${message}\n`, { mode: 0o600 });
    } catch { /* logging must not break the session */ }
  };
  return createAwakeService({
    dir,
    onStatus,
    log,
    pmsetRunning: adapters.pmsetRunning,
    ...adapters,
    holdDisplay: createDisplayHold(dir),
    listen: (handleCommand) => startServer(dir, handleCommand),
  });
}

module.exports = {
  LABEL,
  sleepInvocation,
  sudoListInvocation,
  renderLaunchAgent,
  createDarwinAdapters,
  createProductionService,
  run,
  osascriptMessage,
  adminOsascriptArgs,
};
