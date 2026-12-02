'use strict';

// Rebuildable disk caches. This never touches Trash, Mail, documents,
// or an app's profile. Symlinks are not followed. An open app does not
// protect its cache; a file the app still has open simply stays.

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');

const DEADLINE_MS = 60000;
const POOL = 32;

const CACHE_TARGETS = [
  { id: 'npm', label: 'npm', parts: ['.npm', '_cacache'] },
  { id: 'yarn', label: 'Yarn', parts: ['Library', 'Caches', 'Yarn'] },
  { id: 'pip', label: 'pip', parts: ['Library', 'Caches', 'pip'] },
  { id: 'homebrew', label: 'Homebrew', parts: ['Library', 'Caches', 'Homebrew'] },
  { id: 'node-gyp', label: 'node-gyp', parts: ['Library', 'Caches', 'node-gyp'] },
  { id: 'electron', label: 'Electron', parts: ['Library', 'Caches', 'electron'] },
  { id: 'spotify', label: 'Spotify', parts: ['Library', 'Caches', 'com.spotify.client'] },
  { id: 'spotify-persistent', label: 'Spotify', parts: ['Library', 'Application Support', 'Spotify', 'PersistentCache'] },
  { id: 'geoservices', label: 'Maps', parts: ['Library', 'Caches', 'GeoServices'] },
  { id: 'helpd', label: 'Help', parts: ['Library', 'Caches', 'com.apple.helpd'] },
  { id: 'python', label: 'Python', parts: ['Library', 'Caches', 'com.apple.python'] },
  { id: 'safari', label: 'Safari', parts: ['Library', 'Caches', 'com.apple.Safari'] },
  { id: 'chrome', label: 'Chrome', parts: ['Library', 'Caches', 'Google'] },
  { id: 'firefox', label: 'Firefox', parts: ['Library', 'Caches', 'Firefox'] },
  { id: 'xcode', label: 'Xcode', parts: ['Library', 'Developer', 'Xcode', 'DerivedData'] },
];

const APP_CACHE_ROOTS = [
  ['Library', 'Application Support', 'Google', 'Chrome'],
  ['Library', 'Application Support', 'Microsoft Edge'],
  ['Library', 'Application Support', 'BraveSoftware', 'Brave-Browser'],
  ['Library', 'Application Support', 'Arc'],
  ['Library', 'Application Support', 'Code'],
  ['Library', 'Application Support', 'Cursor'],
  ['Library', 'Application Support', 'Slack'],
  ['Library', 'Application Support', 'discord'],
];

const CACHE_DIR_NAMES = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'ShaderCache',
  'CachedData',
  'Service Worker',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
]);

function within(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

function cacheTargets(home) {
  const base = path.resolve(String(home || ''));
  if (!base || base === path.parse(base).root) return [];
  const targets = [];
  for (const target of CACHE_TARGETS) {
    const root = path.resolve(base, ...target.parts);
    if (!within(base, root)) continue;
    targets.push({ id: target.id, label: target.label, root });
  }
  return targets;
}

async function browserCacheRoots(home) {
  const base = path.resolve(String(home || ''));
  if (!base || base === path.parse(base).root) return [];
  const roots = [];
  for (const parts of APP_CACHE_ROOTS) {
    const appRoot = path.resolve(base, ...parts);
    if (!within(base, appRoot)) continue;
    let names;
    try { names = await fsp.readdir(appRoot); } catch { continue; }
    for (const name of names) {
      const dir = path.join(appRoot, name);
      if (CACHE_DIR_NAMES.has(name)) {
        if (within(base, dir)) roots.push(dir);
        continue;
      }
      let nested;
      try { nested = await fsp.readdir(dir); } catch { continue; }
      for (const cacheName of nested) {
        if (!CACHE_DIR_NAMES.has(cacheName)) continue;
        const cacheDir = path.join(dir, cacheName);
        if (within(base, cacheDir)) roots.push(cacheDir);
      }
    }
  }
  return roots;
}

function formatCacheBytes(bytes) {
  if (!Number.isInteger(bytes) || bytes <= 0) return '0 MB';
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.max(1, Math.round(kb))} KB`;
  const mb = kb / 1024;
  if (mb < 10) return `${mb.toFixed(1)} MB`;
  if (mb < 1024) return `${Math.round(mb)} MB`;
  const gb = mb / 1024;
  if (gb < 10) return `${gb.toFixed(1)} GB`;
  return `${Math.round(gb)} GB`;
}

function joinNames(names) {
  if (names.length <= 1) return names[0] || '';
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function describeClean({ removedBytes = 0, freedBytes = 0, skipped = [], stoppedEarly = false } = {}) {
  const open = skipped.filter((item) => item && item.reason === 'open').map((item) => item.label);
  const unknown = skipped.some((item) => item && item.reason === 'unknown');
  const sentences = [];
  const removed = Number.isInteger(removedBytes) ? removedBytes : 0;
  const freed = Number.isInteger(freedBytes) ? freedBytes : 0;
  if (stoppedEarly && removed <= 0 && freed <= 0) {
    sentences.push('Stopped before any caches were removed. Press Recycle again.');
  } else {
    if (removed > 0) sentences.push(`Removed ${formatCacheBytes(removed)} of caches.`);
    if (freed > 0) sentences.push(`Freed ${formatCacheBytes(freed)} of memory.`);
    if (stoppedEarly && removed > 0) sentences.push('More caches remain.');
    if (!sentences.length) sentences.push('Nothing to recycle.');
  }
  if (open.length === 1) sentences.push(`Left ${open[0]} alone because it is open.`);
  else if (open.length > 1) sentences.push(`Left ${joinNames(open)} alone because they are open.`);
  if (unknown) sentences.push('Browser and Xcode caches were left in place.');
  return sentences.join(' ');
}

async function sweepRoot(root, { deadline, state }) {
  let rootStat;
  try { rootStat = await fsp.lstat(root); } catch { return; }
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) return;
  let rootReal;
  try { rootReal = await fsp.realpath(root); } catch { return; }

  const files = [];
  const emptyDirs = [];

  async function walk(dir) {
    if (state.stoppedEarly) return;
    let names;
    try { names = await fsp.readdir(dir); } catch { return; }
    for (const name of names) {
      if (state.stoppedEarly) return;
      if (Date.now() >= deadline) {
        state.stoppedEarly = true;
        return;
      }
      if (name === '.' || name === '..') continue;
      const full = path.join(dir, name);
      if (!within(rootReal, full)) continue;
      let st;
      try { st = await fsp.lstat(full); } catch { continue; }
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) {
        let real;
        try { real = await fsp.realpath(full); } catch { continue; }
        if (!within(rootReal, real)) continue;
        await walk(full);
        emptyDirs.push(full);
        continue;
      }
      if (!st.isFile()) continue;
      files.push({ full, size: st.size });
    }
  }

  await walk(rootReal);

  let cursor = 0;
  async function worker() {
    while (cursor < files.length) {
      if (Date.now() >= deadline) {
        state.stoppedEarly = true;
        return;
      }
      const item = files[cursor];
      cursor += 1;
      try {
        await fsp.unlink(item.full);
        state.removedBytes += item.size;
        state.removedFiles += 1;
      } catch { /* locked by the app that has it open */ }
    }
  }
  const workers = Math.min(POOL, files.length);
  if (workers > 0) await Promise.all(Array.from({ length: workers }, () => worker()));

  emptyDirs.sort((a, b) => b.length - a.length);
  for (const dir of emptyDirs) {
    if (!within(rootReal, dir) || dir === rootReal) continue;
    try {
      const left = await fsp.readdir(dir);
      if (left.length === 0) await fsp.rmdir(dir);
    } catch { /* not empty, or busy */ }
  }
}

async function cleanCaches({
  home,
  deadlineMs = DEADLINE_MS,
} = {}) {
  const targets = cacheTargets(home);
  const state = { removedBytes: 0, removedFiles: 0, stoppedEarly: false };
  const skipped = [];
  const deadline = Date.now() + deadlineMs;
  const roots = [
    ...targets.map((target) => target.root),
    ...await browserCacheRoots(home),
  ];
  for (const root of roots) {
    if (state.stoppedEarly) break;
    await sweepRoot(root, { deadline, state });
  }
  const removedBytes = state.removedBytes;
  return {
    ok: true,
    removedBytes,
    removedFiles: state.removedFiles,
    skipped,
    stoppedEarly: state.stoppedEarly,
    message: describeClean({ removedBytes, skipped, stoppedEarly: state.stoppedEarly }),
  };
}

module.exports = {
  cacheTargets,
  browserCacheRoots,
  cleanCaches,
  describeClean,
  formatCacheBytes,
};
