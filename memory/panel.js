'use strict';

// Live memory page for the menu. Readings and signals stay in the main process.
// The renderer receives names, sizes, a row id, memory buckets, and a PNG icon.
// It never receives a path, command, pid, or bundle id.

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const {
  classify,
  parseVmStat,
  parseSysctlInt,
  bundleRoot,
  parsePs,
  buildRows,
  interactableRoots,
} = require('./read');
const { cleanCaches, describeClean } = require('./disk');
const { recycleTargetBytes } = require('./recycle');
const { borrowCache } = require('./borrow');

function run(file, args, { timeout = 3000, maxBuffer = 1024 * 1024 } = {}) {
  return new Promise((resolve) => {
    execFile(file, args, {
      timeout,
      maxBuffer,
      windowsHide: true,
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
    }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        code: err && err.code,
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
      });
    });
  });
}

function visibleApp(group) {
  if (!group || !group.root) return false;
  if (group.bundleId === 'com.restash.app' || group.name === 'Restash') return false;
  if (/\/Restash\.app$/.test(group.root)) return false;
  return true;
}

function quitBundleArgs(bundleId) {
  if (!/^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(bundleId || '')) return null;
  return [
    '-e', 'on run argv',
    '-e', 'tell application id (item 1 of argv) to quit',
    '-e', 'end run',
    '--',
    bundleId,
  ];
}

const PNG_ICON = 'data:image/png;base64,';

async function bundleIconFile(root) {
  const plist = `${root}/Contents/Info.plist`;
  const listed = await run('/usr/bin/plutil', ['-extract', 'CFBundleIconFile', 'raw', '-o', '-', plist]);
  let name = listed.ok ? listed.stdout.trim() : '';
  if (!name) name = 'AppIcon';
  if (!name.endsWith('.icns')) name += '.icns';
  const full = `${root}/Contents/Resources/${name}`;
  return fs.existsSync(full) ? full : null;
}

async function defaultIconFor(root) {
  const file = await bundleIconFile(root);
  if (!file) return null;
  const dest = path.join(os.tmpdir(), `restash-icon-${crypto.randomBytes(6).toString('hex')}.png`);
  try {
    const converted = await run('/usr/bin/sips', [
      '-s', 'format', 'png',
      '--resampleHeightWidth', '64', '64',
      file,
      '--out', dest,
    ]);
    if (!converted.ok || !fs.existsSync(dest)) return null;
    const url = PNG_ICON + fs.readFileSync(dest).toString('base64');
    return url.length > PNG_ICON.length ? url : null;
  } catch {
    return null;
  } finally {
    try { fs.unlinkSync(dest); } catch { /* already gone */ }
  }
}

function createMemoryPanel({
  exec = run,
  uid = process.getuid(),
  selfPath = process.execPath,
  iconFor = defaultIconFor,
} = {}) {
  const known = new Map();
  const iconCache = new Map();
  const bundleCache = new Map();

  function cachedIcon(root) {
    if (!root) return Promise.resolve(null);
    if (iconCache.has(root)) return iconCache.get(root);
    const lookup = (async () => {
      try {
        const value = await iconFor(root);
        if (typeof value === 'string' && value.startsWith(PNG_ICON)) return value;
      } catch {
        return null;
      }
      return null;
    })();
    iconCache.set(root, lookup);
    return lookup;
  }

  function remember(rows) {
    const next = new Map();
    for (const row of rows) {
      const previous = [...known.values()].find((item) => item.key === row.key);
      const rowId = previous ? previous.rowId : crypto.randomBytes(8).toString('hex');
      const stored = { ...row, rowId };
      next.set(rowId, stored);
    }
    known.clear();
    for (const [id, row] of next) known.set(id, row);
    return [...next.values()];
  }

  async function readMemory() {
    const [vm, physical, pagesize, pressure] = await Promise.all([
      exec('/usr/bin/vm_stat', []),
      exec('/usr/sbin/sysctl', ['-n', 'hw.memsize']),
      exec('/usr/sbin/sysctl', ['-n', 'hw.pagesize']),
      exec('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']),
    ]);
    const parsed = vm.ok ? parseVmStat(vm.stdout) : null;
    const headerPage = parsed && parsed.pageSize;
    const sysPage = parseSysctlInt(pagesize.stdout);
    if (!parsed || (sysPage && headerPage && sysPage !== headerPage)) {
      return {
        classification: 'unknown',
        availableBytes: null,
        physicalBytes: parseSysctlInt(physical.stdout),
        breakdown: null,
      };
    }
    const physicalBytes = parseSysctlInt(physical.stdout);
    const pressureLevel = pressure.ok ? parseSysctlInt(pressure.stdout) : null;
    return {
      classification: classify({
        availableBytes: parsed.availableBytes,
        physicalBytes,
        pressureLevel,
      }),
      availableBytes: parsed.availableBytes,
      physicalBytes,
      pressureLevel,
      breakdown: parsed.breakdown,
    };
  }

  async function readProcesses() {
    const [listed, apps] = await Promise.all([
      exec('/bin/ps', ['-axww', '-o', 'pid=,uid=,rss=,state=,lstart=,command='], { maxBuffer: 4 * 1024 * 1024, timeout: 5000 }),
      exec('/usr/bin/lsappinfo', ['list'], { maxBuffer: 4 * 1024 * 1024, timeout: 4000 }),
    ]);
    if (!listed.ok) return [];
    const rows = buildRows(parsePs(listed.stdout), { uid, selfPath });
    if (!apps.ok) return rows;
    const roots = interactableRoots(apps.stdout);
    if (!roots.size) return rows;
    return rows.filter((row) => roots.has(row.root));
  }

  async function bundleIdFor(root) {
    if (!root) return null;
    if (bundleCache.has(root)) return bundleCache.get(root);
    const plist = `${root}/Contents/Info.plist`;
    const result = await exec('/usr/bin/plutil', ['-extract', 'CFBundleIdentifier', 'raw', '-o', '-', plist]);
    const id = result.ok ? result.stdout.trim() : '';
    const bundleId = /^[A-Za-z0-9][A-Za-z0-9.-]*$/.test(id) ? id : null;
    bundleCache.set(root, bundleId);
    return bundleId;
  }

  async function sample() {
    const [memory, groups] = await Promise.all([readMemory(), readProcesses()]);
    const withIds = await Promise.all(groups.map(async (group) => ({
      ...group,
      bundleId: await bundleIdFor(group.root),
    })));
    const rows = remember(withIds.filter(visibleApp));
    return {
      supported: true,
      classification: memory.classification,
      availableBytes: memory.availableBytes,
      physicalBytes: memory.physicalBytes,
      breakdown: memory.breakdown == null ? null : memory.breakdown,
      rows: await Promise.all(rows.map(async (row) => ({
        rowId: row.rowId,
        name: row.name,
        rssBytes: row.rssBytes,
        canQuit: !!row.bundleId,
        canForceQuit: row.members.length > 0,
        icon: await cachedIcon(row.root),
      }))),
    };
  }

  async function identityOf(pid) {
    // rss has to be in the line. parsePs ignores a row that has no rss column,
    // and a miss here used to make both Quit and Force Quit do nothing.
    const listed = await exec('/bin/ps', [
      '-ww',
      '-o', 'pid=,uid=,rss=,state=,lstart=,command=',
      '-p', String(pid),
    ], { maxBuffer: 256 * 1024 });
    if (!listed.ok) return null;
    const row = parsePs(listed.stdout)[0];
    if (!row || row.pid !== pid) return null;
    return row;
  }

  function sameMember(expected, actual) {
    if (!actual) return false;
    return expected.pid === actual.pid
      && expected.uid === actual.uid
      && expected.lstart === actual.lstart;
  }

  async function signal(pid, flag) {
    const result = await exec('/bin/kill', [flag, String(pid)], { timeout: 2000 });
    return result.ok;
  }

  async function quit(rowId) {
    const row = known.get(String(rowId || ''));
    if (!row) return { ok: false, code: 'stale', message: 'That list changed. Look again.' };
    const before = await readMemory();
    if (before.classification === 'unknown') {
      return { ok: false, code: 'unknown', message: 'Memory could not be read, so Restash did nothing.' };
    }
    const anchor = row.members[0];
    const actual = await identityOf(anchor.pid);
    if (!sameMember(anchor, actual)) {
      return { ok: false, code: 'identity', message: `${row.name} changed, so Restash did nothing.` };
    }
    if (!row.bundleId) {
      return { ok: false, code: 'no-quit', message: `${row.name} has no app to quit. Force Quit is still there.` };
    }
    const args = quitBundleArgs(row.bundleId);
    const result = await exec('/usr/bin/osascript', args, { timeout: 180000, maxBuffer: 256 * 1024 });
    if (result.ok) {
      const after = await readMemory();
      return {
        ok: true,
        message: 'Quit was sent.',
        beforeBytes: before.availableBytes,
        afterBytes: after.availableBytes,
      };
    }
    // The Apple Event can fail when Automation is denied, or when the app
    // ignores it. Ask the same processes to quit. This is not Force Quit.
    let signaled = 0;
    for (const member of row.members) {
      const actual = await identityOf(member.pid);
      if (!sameMember(member, actual)) continue;
      if (await signal(member.pid, '-TERM')) signaled += 1;
    }
    const after = await readMemory();
    if (!signaled) {
      return {
        ok: false,
        code: 'osascript',
        message: `${row.name} did not quit.`,
        beforeBytes: before.availableBytes,
        afterBytes: after.availableBytes,
      };
    }
    return {
      ok: true,
      message: `${row.name} was closed.`,
      beforeBytes: before.availableBytes,
      afterBytes: after.availableBytes,
    };
  }

  async function cleanDisk() {
    const before = await readMemory();
    const diskPromise = cleanCaches({ home: os.homedir() }).catch(() => ({
      ok: false,
      removedBytes: 0,
      removedFiles: 0,
      skipped: [],
      stoppedEarly: false,
      message: 'Disk clean did not finish.',
    }));
    const beforeFree = before.breakdown && before.breakdown.freeBytes;
    const target = recycleTargetBytes({
      physicalBytes: before.physicalBytes,
      cacheBytes: before.breakdown && before.breakdown.cacheBytes,
      freeBytes: beforeFree,
    });
    let freedBytes = 0;
    if (target > 0) {
      const beforeCache = before.breakdown && before.breakdown.cacheBytes;
      // Dirty file cache cannot be dropped until it is flushed.
      await exec('/bin/sync', [], { timeout: 4000 });
      await borrowCache(target);
      await new Promise((resolve) => setTimeout(resolve, 250));
      const after = await readMemory();
      const afterFree = after.breakdown && after.breakdown.freeBytes;
      const afterCache = after.breakdown && after.breakdown.cacheBytes;
      const freeRise = Number.isInteger(beforeFree) && Number.isInteger(afterFree)
        ? Math.max(0, afterFree - beforeFree)
        : 0;
      const cacheDrop = Number.isInteger(beforeCache) && Number.isInteger(afterCache)
        ? Math.max(0, beforeCache - afterCache)
        : 0;
      // Free memory and the cache given back are the same recycle. Report it once.
      freedBytes = Math.max(freeRise, cacheDrop);
    }
    const disk = await diskPromise;
    const removedBytes = Number.isInteger(disk.removedBytes) ? disk.removedBytes : 0;
    return {
      ok: disk.ok !== false,
      removedBytes,
      removedFiles: disk.removedFiles || 0,
      freedBytes,
      skipped: disk.skipped || [],
      stoppedEarly: !!disk.stoppedEarly,
      message: describeClean({
        removedBytes,
        freedBytes,
        skipped: disk.skipped || [],
        stoppedEarly: !!disk.stoppedEarly,
      }),
    };
  }

  async function forceQuit(rowId) {
    const row = known.get(String(rowId || ''));
    if (!row) return { ok: false, code: 'stale', message: 'That list changed. Look again.' };
    const before = await readMemory();
    let signaled = 0;
    for (const member of row.members) {
      const actual = await identityOf(member.pid);
      if (!sameMember(member, actual)) continue;
      if (await signal(member.pid, '-KILL')) signaled += 1;
    }
    const after = await readMemory();
    if (!signaled) {
      return { ok: false, code: 'identity', message: `${row.name} changed, so Restash did nothing.` };
    }
    return {
      ok: true,
      message: 'Force Quit was sent.',
      beforeBytes: before.availableBytes,
      afterBytes: after.availableBytes,
    };
  }

  return { sample, quit, forceQuit, cleanDisk, reading: readMemory };
}

module.exports = { createMemoryPanel, quitBundleArgs };
