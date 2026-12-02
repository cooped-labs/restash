'use strict';

// How many bytes the recycle child must commit. A borrow of only the memory
// that is already free never makes macOS drop its file cache. Committing
// half again as much as free + purgeable + file-backed does, which is the
// same sum Memory Diag uses. The child then frees it and exits.

const MIN_RECYCLE = 128 * 1024 * 1024;
const MAX_RECYCLE = 12 * 1024 * 1024 * 1024;

function recycleTargetBytes({ physicalBytes, cacheBytes, freeBytes } = {}) {
  const cache = Number.isInteger(cacheBytes) ? cacheBytes : 0;
  const free = Number.isInteger(freeBytes) && freeBytes > 0 ? freeBytes : 0;
  if (cache < MIN_RECYCLE) return 0;
  const want = Math.floor((free + cache) * 3 / 2);
  const ceiling = Number.isInteger(physicalBytes) && physicalBytes > 0
    ? Math.floor(physicalBytes * 0.75)
    : want;
  return Math.min(want, ceiling, MAX_RECYCLE);
}

module.exports = { recycleTargetBytes, MIN_RECYCLE, MAX_RECYCLE };
