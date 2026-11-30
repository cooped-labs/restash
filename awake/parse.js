'use strict';

// Readings and duration text for Awake sessions.
// SleepDisabled is the kernel bit `pmset -a disablesleep` sets. On some
// macOS versions `pmset -g` prints it; on others only IORegistry does.

const MIN_SECONDS = 60;
const MAX_SECONDS = 30 * 24 * 60 * 60;

function readSleepDisabledPmset(output) {
  const text = String(output || '');
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line.startsWith('SleepDisabled')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] !== 'SleepDisabled') continue;
    if (parts[1] === '1') return { present: true, value: true };
    if (parts[1] === '0') return { present: true, value: false };
    return { present: true, value: null };
  }
  return { present: false, value: null };
}

function readSleepDisabledIoreg(output) {
  const text = String(output || '');
  const match = text.match(/"SleepDisabled"\s*=\s*(Yes|No)\b/);
  if (!match) return { present: false, value: null };
  return { present: true, value: match[1] === 'Yes' };
}

// pmset wins when it has a 0 or 1. A present-but-garbage pmset line is
// unreadable. Disagreeing sources are unreadable. Missing pmset falls
// through to IORegistry, which is where macOS 26 reports the bit.
function combineSleepDisabled(pmsetText, ioregText) {
  const pm = pmsetText == null ? { present: false, value: null } : readSleepDisabledPmset(pmsetText);
  const io = ioregText == null ? { present: false, value: null } : readSleepDisabledIoreg(ioregText);
  if (pm.present && pm.value == null) return null;
  if (pm.present && io.present && io.value != null && pm.value !== io.value) return null;
  if (pm.present) return pm.value;
  if (io.present) return io.value;
  return null;
}

function readClamshell(output) {
  const match = String(output || '').match(/"AppleClamshellState"\s*=\s*(Yes|No)\b/);
  if (!match) return null;
  return match[1] === 'Yes';
}

// Empty successful `ioreg -rc AppleDisplay` means no external display.
// A failed probe is unknown, and unknown must not be treated as "none".
function readExternalDisplay(output, code) {
  if (code !== 0 || output == null) return null;
  return String(output).trim() !== '';
}

function readBattery(output) {
  const text = String(output || '');
  const sourceLine = text.split('\n').find((line) => /Now drawing from/.test(line));
  if (!sourceLine) return { readable: false, source: null, percent: null, discharging: false };
  let source = null;
  if (/AC Power/.test(sourceLine)) source = 'ac';
  else if (/Battery Power/.test(sourceLine)) source = 'battery';
  else return { readable: false, source: null, percent: null, discharging: false };

  const pct = text.match(/(\d+)%/);
  const percent = pct ? Number(pct[1]) : null;
  const withoutDischarging = text.replace(/\bdischarging\b/gi, '');
  const charging = /\bcharging\b/i.test(withoutDischarging)
    || /\bcharged\b/i.test(text)
    || /finishing charge/i.test(text);
  const discharging = /\bdischarging\b/i.test(text) && !charging;
  if (source === 'battery' && percent == null) {
    return { readable: false, source, percent: null, discharging: false };
  }
  return { readable: true, source, percent, discharging };
}

function parseDuration(raw) {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return raw;
  const match = /^(\d+)\s*([smhd]?)$/i.exec(String(raw == null ? '' : raw).trim());
  if (!match) return null;
  const n = Number(match[1]);
  if (!Number.isSafeInteger(n)) return null;
  const unit = (match[2] || 's').toLowerCase();
  const mult = { s: 1, m: 60, h: 3600, d: 86400 }[unit];
  return n * mult;
}

function clampDuration(raw) {
  const seconds = typeof raw === 'number' ? raw : parseDuration(raw);
  if (seconds == null || !Number.isInteger(seconds)) {
    return { ok: false, message: 'Enter a duration in seconds, or like 90m, 2h, or 1d.' };
  }
  if (seconds < MIN_SECONDS) {
    return { ok: false, message: 'A session has to be at least 1 minute.' };
  }
  if (seconds > MAX_SECONDS) {
    return { ok: false, message: 'A session cannot be longer than 30 days.' };
  }
  return { ok: true, value: seconds };
}

function formatCountdown(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

module.exports = {
  MIN_SECONDS,
  MAX_SECONDS,
  readSleepDisabledPmset,
  readSleepDisabledIoreg,
  combineSleepDisabled,
  readClamshell,
  readExternalDisplay,
  readBattery,
  parseDuration,
  clampDuration,
  formatCountdown,
};
