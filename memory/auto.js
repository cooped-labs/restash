'use strict';

// When Restash may clean on its own. The user picks a free-memory threshold.
// Off is 0. A clean that just ran waits out a cooldown so a tight Mac is not
// squeezed again a minute later.

const GB = 1024 * 1024 * 1024;
const AUTO_CHOICES = [0, 2 * GB, 4 * GB, 6 * GB];
const AUTO_COOLDOWN_MS = 15 * 60 * 1000;

function normalizeAutoBytes(value) {
  const n = typeof value === 'number' ? value : parseInt(value, 10);
  return AUTO_CHOICES.includes(n) ? n : 0;
}

function shouldAutoClean({ thresholdBytes, freeBytes, now, lastCleanAt, cleaning } = {}) {
  const threshold = normalizeAutoBytes(thresholdBytes);
  if (!threshold || cleaning) return false;
  if (!Number.isInteger(freeBytes) || freeBytes < 0) return false;
  if (freeBytes >= threshold) return false;
  const nowMs = Number.isInteger(now) ? now : 0;
  if (Number.isInteger(lastCleanAt) && lastCleanAt > 0 && nowMs - lastCleanAt < AUTO_COOLDOWN_MS) return false;
  return true;
}

function createAutoClean({
  sample,
  clean,
  readThreshold,
  onResult,
  intervalMs = 60000,
  firstDelayMs = 20000,
  now = () => Date.now(),
} = {}) {
  let lastCleanAt = 0;
  let cleaning = false;
  let timer = null;
  let first = null;

  async function tick() {
    if (cleaning || typeof sample !== 'function' || typeof clean !== 'function') return;
    const thresholdBytes = normalizeAutoBytes(typeof readThreshold === 'function' ? readThreshold() : 0);
    let status = null;
    try { status = await sample(); } catch { return; }
    const freeBytes = status && status.breakdown && status.breakdown.freeBytes;
    if (!shouldAutoClean({
      thresholdBytes,
      freeBytes,
      now: now(),
      lastCleanAt,
      cleaning,
    })) return;
    cleaning = true;
    try {
      const result = await clean();
      if (result && result.busy) return;
      if (typeof onResult === 'function' && result && result.ok !== false) onResult(result);
    } catch {
      // The next tick can try. A thrown clean does not start the cooldown.
    } finally {
      cleaning = false;
    }
  }

  function start() {
    if (timer) return;
    first = setTimeout(tick, firstDelayMs);
    timer = setInterval(tick, intervalMs);
    if (typeof first.unref === 'function') first.unref();
    if (typeof timer.unref === 'function') timer.unref();
  }

  function stop() {
    if (first) clearTimeout(first);
    if (timer) clearInterval(timer);
    first = null;
    timer = null;
  }

  function noteClean(at) {
    lastCleanAt = Number.isInteger(at) ? at : now();
  }

  return { start, stop, tick, noteClean };
}

module.exports = {
  GB,
  AUTO_CHOICES,
  AUTO_COOLDOWN_MS,
  normalizeAutoBytes,
  shouldAutoClean,
  createAutoClean,
};
