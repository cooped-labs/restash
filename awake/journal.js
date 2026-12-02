'use strict';

const fs = require('node:fs');
const path = require('node:path');

function files(dir) {
  return {
    dir,
    session: path.join(dir, 'session.json'),
    state: path.join(dir, 'state.json'),
    config: path.join(dir, 'config.json'),
    log: path.join(dir, 'awake.log'),
    socket: path.join(dir, 'cli.sock'),
    script: path.join(dir, 'recover.sh'),
  };
}

function ensurePrivateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch { /* already private enough */ }
}

function writePrivateJson(file, value) {
  ensurePrivateDir(path.dirname(file));
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  const json = JSON.stringify(value);
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, json);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try { fs.chmodSync(tmp, 0o600); } catch { /* mode was set at open */ }
  fs.renameSync(tmp, file);
}

function readRecord(file, validate) {
  if (!fs.existsSync(file)) return { missing: true, unreadable: false, value: null };
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch {
    return { missing: false, unreadable: true, value: null };
  }
  let data;
  try { data = JSON.parse(text); } catch {
    return { missing: false, unreadable: true, value: null };
  }
  if (!validate(data)) return { missing: false, unreadable: true, value: null };
  return { missing: false, unreadable: false, value: data };
}

function validSession(data) {
  return !!data
    && data.version === 1
    && Number.isInteger(data.startedAt)
    && Number.isInteger(data.endsAt)
    && Array.isArray(data.extensions);
}

function validState(data) {
  return !!data && data.version === 1 && typeof data.sleepDisabledByUs === 'boolean';
}

function readSession(dir) {
  return readRecord(files(dir).session, validSession);
}

function readState(dir) {
  return readRecord(files(dir).state, validState);
}

function writeSession(dir, value) {
  writePrivateJson(files(dir).session, value);
}

function writeState(dir, value) {
  writePrivateJson(files(dir).state, value);
}

function removeSession(dir) {
  const file = files(dir).session;
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    return { ok: true };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

function quarantine(file) {
  if (!fs.existsSync(file)) return { ok: true };
  const dest = `${file}.unreadable-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    fs.renameSync(file, dest);
    return { ok: true, dest };
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  defaultSeconds: 60 * 60,
  batteryEndPercent: 10,
});

function readConfig(dir) {
  const record = readRecord(files(dir).config, (data) => {
    return !!data
      && data.version === 1
      && Number.isInteger(data.defaultSeconds)
      && Number.isInteger(data.batteryEndPercent);
  });
  if (!record.value) return { ...DEFAULT_CONFIG };
  return {
    version: 1,
    defaultSeconds: record.value.defaultSeconds,
    batteryEndPercent: record.value.batteryEndPercent,
  };
}

function writeConfig(dir, value) {
  writePrivateJson(files(dir).config, value);
}

module.exports = {
  files,
  ensurePrivateDir,
  writePrivateJson,
  readSession,
  readState,
  writeSession,
  writeState,
  removeSession,
  quarantine,
  readConfig,
  writeConfig,
  DEFAULT_CONFIG,
};
