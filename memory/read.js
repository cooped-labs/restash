'use strict';

// Pure readings for the Memory page. Strings in, objects out. No processes.

const GiB = 1024 ** 3;
const MiB = 1024 ** 2;

function formatMenuRam(bytes) {
  if (!Number.isInteger(bytes) || bytes < 0) return '';
  const gb = bytes / GiB;
  if (gb >= 10) return `${gb.toFixed(0)} GB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / MiB))} MB`;
}

// One column wide, so the menu bar icon beside it does not shift other items.
const MENU_ACTIVITY = ['◐', '◓', '◑', '◒'];

function menuActivityMark(frame, reduce) {
  if (reduce) return 'Recycling';
  const index = Math.abs(Math.trunc(Number(frame)) || 0) % MENU_ACTIVITY.length;
  return MENU_ACTIVITY[index];
}

function floors(physicalBytes) {
  const physical = Number(physicalBytes);
  if (!Number.isInteger(physical) || physical <= 0) {
    return { shortFloor: 2 * GiB, criticalFloor: 768 * MiB };
  }
  return {
    shortFloor: Math.min(2 * GiB, Math.max(768 * MiB, Math.floor(physical * 12 / 100))),
    criticalFloor: Math.min(768 * MiB, Math.max(384 * MiB, Math.floor(physical * 5 / 100))),
  };
}

function classify({ availableBytes, physicalBytes, pressureLevel }) {
  if (!Number.isInteger(availableBytes) || availableBytes < 0) return 'unknown';
  if (Number.isInteger(physicalBytes) && (availableBytes > physicalBytes || physicalBytes % 1 !== 0)) {
    if (availableBytes > physicalBytes) return 'unknown';
  }
  const { shortFloor, criticalFloor } = floors(physicalBytes);
  let klass = 'fine';
  if (availableBytes < criticalFloor) klass = 'critical';
  else if (availableBytes < shortFloor) klass = 'short';
  const level = Number(pressureLevel);
  if (level === 4) klass = 'critical';
  else if (level === 2 && klass === 'fine') klass = 'short';
  return klass;
}

function parseVmStat(text) {
  const src = String(text || '');
  const header = src.match(/Mach Virtual Memory Statistics:\s*\(page size of (\d+) bytes\)/);
  if (!header) return null;
  const pageSize = Number(header[1]);
  if (!Number.isInteger(pageSize) || pageSize < 4096 || pageSize > 1048576) return null;
  const count = (label) => {
    const match = src.match(new RegExp(`^${label}:\\s+(\\d+)\\.?\\s*$`, 'm'));
    return match ? Number(match[1]) : null;
  };
  const free = count('Pages free');
  const inactive = count('Pages inactive');
  const speculative = count('Pages speculative');
  if (free == null || inactive == null || speculative == null) return null;
  const wired = count('Pages wired down');
  const purgeable = count('Pages purgeable');
  const fileBacked = count('File-backed pages');
  const anonymous = count('Anonymous pages');
  const compressor = count('Pages occupied by compressor');
  const missing = [wired, purgeable, fileBacked, anonymous, compressor].some((pages) => pages == null);
  // Activity Monitor (vm_statistics64) Compressed is the physical footprint
  // "Pages occupied by compressor", not "Pages stored in compressor".
  const breakdown = missing ? null : {
    freeBytes: free * pageSize,
    appBytes: Math.max(0, anonymous - purgeable) * pageSize,
    wiredBytes: wired * pageSize,
    compressedBytes: compressor * pageSize,
    cacheBytes: (fileBacked + purgeable) * pageSize,
  };
  return {
    pageSize,
    availableBytes: (free + inactive + speculative) * pageSize,
    breakdown,
  };
}

function parseSysctlInt(text) {
  const match = String(text || '').trim().match(/^(\d+)$/);
  return match ? Number(match[1]) : null;
}

function bundleRoot(text) {
  const src = String(text || '');
  const clone = src.match(/(\/.*?\.app\.bundle)(?=\/)/);
  if (clone) return clone[1];
  const app = src.match(/(\/.*?\.app)(?=\/)/);
  return app ? app[1] : null;
}

function rootLabel(root) {
  return String(root || '').split('/').pop().replace(/\.app\.bundle$/, '').replace(/\.app$/, '') || 'App';
}

function parsePs(text) {
  const rows = [];
  for (const line of String(text || '').split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+([A-Za-z]{3}\s+[A-Za-z]{3}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s+(.+)$/);
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      uid: Number(match[2]),
      rssBytes: Number(match[3]) * 1024,
      state: match[4],
      lstart: match[5].replace(/\s+/g, ' '),
      command: match[6].trim(),
    });
  }
  return rows;
}

// Foreground apps are the ones you can switch to. A menu-bar app the user
// installed is interactable too. System agents and widgets are not.
function interactableRoots(text) {
  const roots = new Set();
  let bundle = null;
  for (const line of String(text || '').split('\n')) {
    const pathMatch = line.match(/bundle path="([^"]+)"/);
    if (pathMatch) {
      bundle = pathMatch[1];
      continue;
    }
    const typeMatch = line.match(/type="([^"]+)"/);
    if (!typeMatch || !bundle) continue;
    const type = typeMatch[1];
    const userApp = /^\/(?:Applications|Users\/[^/]+\/Applications)\//.test(bundle);
    if (bundle.endsWith('.app') && (type === 'Foreground' || (type === 'UIElement' && userApp))) {
      roots.add(bundle);
    }
    bundle = null;
  }
  return roots;
}

function buildRows(processes, { uid, selfPath, limit = Infinity } = {}) {
  const groups = new Map();
  const ownRoot = bundleRoot(selfPath);
  for (const proc of processes || []) {
    if (!proc || proc.uid !== uid) continue;
    if (!Number.isInteger(proc.pid) || proc.pid <= 0) continue;
    if (String(proc.state || '').startsWith('Z')) continue;
    if (!Number.isInteger(proc.rssBytes) || proc.rssBytes <= 0) continue;
    if (selfPath && String(proc.command || '').includes(selfPath)) continue;
    if (ownRoot && bundleRoot(proc.command) === ownRoot) continue;
    const root = bundleRoot(proc.command);
    const key = root || `proc:${proc.pid}`;
    let group = groups.get(key);
    if (!group) {
      const token = String(proc.command || '').split(/\s+/)[0] || '';
      const base = token.split('/').pop() || 'Process';
      group = {
        key,
        root,
        name: root ? rootLabel(root) : base.slice(0, 40),
        rssBytes: 0,
        members: [],
      };
      groups.set(key, group);
    }
    group.rssBytes += proc.rssBytes;
    group.members.push({
      pid: proc.pid,
      uid: proc.uid,
      lstart: proc.lstart,
      rssBytes: proc.rssBytes,
      state: proc.state,
    });
  }
  return [...groups.values()]
    .map((group) => {
      group.members.sort((a, b) => b.rssBytes - a.rssBytes || a.pid - b.pid);
      group.members = group.members.slice(0, 8);
      return group;
    })
    .sort((a, b) => b.rssBytes - a.rssBytes || a.name.localeCompare(b.name))
    .slice(0, limit);
}

module.exports = {
  formatMenuRam,
  menuActivityMark,
  floors,
  classify,
  parseVmStat,
  parseSysctlInt,
  bundleRoot,
  parsePs,
  buildRows,
  interactableRoots,
};
