'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classify, parseVmStat, bundleRoot, parsePs, buildRows, interactableRoots, formatMenuRam, menuActivityMark } = require('../memory/read');

test('menu bar memory uses the same free-memory wording as the page', () => {
  assert.equal(formatMenuRam(Math.round(7.6 * 1024 ** 3)), '7.6 GB');
  assert.equal(formatMenuRam(12 * 1024 ** 3), '12 GB');
  assert.equal(formatMenuRam(840 * 1024 ** 2), '840 MB');
  assert.equal(formatMenuRam(0), '1 MB');
  assert.equal(formatMenuRam(null), '');
  assert.equal(menuActivityMark(0, false), '◐');
  assert.equal(menuActivityMark(1, false), '◓');
  assert.equal(menuActivityMark(4, false), '◐');
  assert.equal(menuActivityMark(2, true), 'Recycling');
});

test('available memory is free + inactive + speculative pages', () => {
  const text = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                                    29128.',
    'Pages inactive:                                373429.',
    'Pages speculative:                              13273.',
    'Pages active:                                  200000.',
    'Pages purgeable:                                1000.',
  ].join('\n');
  const parsed = parseVmStat(text);
  assert.equal(parsed.pageSize, 16384);
  assert.equal(parsed.availableBytes, (29128 + 373429 + 13273) * 16384);
  assert.equal(parsed.availableBytes, 6812958720);
});

test('vm_stat breakdown matches Activity Monitor buckets', () => {
  const text = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                                    52049.',
    'Pages inactive:                               342138.',
    'Pages speculative:                              2937.',
    'Pages wired down:                             144825.',
    'Pages purgeable:                               19341.',
    'File-backed pages:                            248500.',
    'Anonymous pages:                              442769.',
    'Pages stored in compressor:                   999999.',
    'Pages occupied by compressor:                 120793.',
  ].join('\n');
  const parsed = parseVmStat(text);
  assert.equal(parsed.pageSize, 16384);
  assert.equal(parsed.availableBytes, 6506479616);
  assert.deepEqual(parsed.breakdown, {
    freeBytes: 852770816,
    appBytes: 6937444352,
    wiredBytes: 2372812800,
    compressedBytes: 1979072512,
    cacheBytes: 4388306944,
  });

  const partial = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                                    29128.',
    'Pages inactive:                               373429.',
    'Pages speculative:                             13273.',
  ].join('\n');
  const availableOnly = parseVmStat(partial);
  assert.equal(availableOnly.breakdown, null);
  assert.equal(availableOnly.availableBytes, 6812958720);
});

test('classification uses the byte floors and the dispatch mask', () => {
  const physical = 17179869184;
  assert.equal(classify({ availableBytes: 6812958720, physicalBytes: physical, pressureLevel: 1 }), 'fine');
  assert.equal(classify({ availableBytes: 500 * 1024 * 1024, physicalBytes: physical, pressureLevel: 1 }), 'critical');
  assert.equal(classify({ availableBytes: 6812958720, physicalBytes: physical, pressureLevel: 4 }), 'critical');
  assert.equal(classify({ availableBytes: 6812958720, physicalBytes: physical, pressureLevel: 2 }), 'short');
  assert.equal(classify({ availableBytes: null, physicalBytes: physical, pressureLevel: 4 }), 'unknown');
});

test('bundle root is the outermost app, including a hardened clone', () => {
  const helper = '/Applications/Google Chrome.app/Contents/Frameworks/Helpers/Google Chrome Helper (Renderer).app/Contents/MacOS/Helper';
  assert.equal(bundleRoot(helper), '/Applications/Google Chrome.app');
  const clone = '/private/var/folders/x/com.google.Chrome.code_sign_clone/code_sign_clone.kz/Google Chrome.app.bundle/Contents/MacOS/Google Chrome';
  assert.equal(bundleRoot(clone), '/private/var/folders/x/com.google.Chrome.code_sign_clone/code_sign_clone.kz/Google Chrome.app.bundle');
});

test('ps rows keep their leading spaces and still require rss', () => {
  const padded = '  4242 501 120000 S Sat Jun 13 02:58:12 2026 /Applications/Notes.app/Contents/MacOS/Notes';
  const parsed = parsePs(padded);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].pid, 4242);
  assert.equal(parsed[0].rssBytes, 120000 * 1024);
  const noRss = '4242 501 S Sat Jun 13 02:58:12 2026 /Applications/Notes.app/Contents/MacOS/Notes';
  assert.equal(parsePs(noRss).length, 0);
});

test('a live ps re-read parses when rss is included', { skip: process.platform !== 'darwin' }, async () => {
  const { execFile } = require('node:child_process');
  const stdout = await new Promise((resolve, reject) => {
    execFile('/bin/ps', ['-ww', '-o', 'pid=,uid=,rss=,state=,lstart=,command=', '-p', String(process.pid)], {
      env: { ...process.env, LC_ALL: 'C', LANG: 'C' },
    }, (err, out) => (err ? reject(err) : resolve(String(out))));
  });
  const row = parsePs(stdout)[0];
  assert.ok(row);
  assert.equal(row.pid, process.pid);
  assert.equal(typeof row.lstart, 'string');
});

test('process rows group an app and drop the command text', () => {
  const text = [
    '100 501 2000000 S    Sat Jun 13 02:58:12 2026 /Applications/Claude.app/Contents/MacOS/Claude --token=sentinel',
    '101 501 900000 S    Sat Jun 13 02:58:13 2026 /Applications/Claude.app/Contents/Helpers/Claude Helper.app/Contents/MacOS/Claude Helper',
    '102 0 999999 S    Sat Jun 13 02:58:12 2026 /sbin/launchd',
    '103 501 1000 S    Sat Jun 13 02:58:12 2026 /Users/me/restash/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
    '104 501 8000 S    Sat Jun 13 02:58:12 2026 /Users/me/restash/node_modules/electron/dist/Electron.app/Contents/Frameworks/Electron Helper.app/Contents/MacOS/Electron Helper',
  ].join('\n');
  const rows = buildRows(parsePs(text), {
    uid: 501,
    selfPath: '/Users/me/restash/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron',
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Claude');
  assert.equal(rows[0].root, '/Applications/Claude.app');
  assert.equal(JSON.stringify(rows).includes('sentinel'), false);
});

test('interactable apps are foreground apps and installed menu-bar apps', () => {
  const text = [
    'bundle path="/Applications/Google Chrome.app"',
    'pid = 10 type="Foreground" flavor=3',
    'bundle path="/Applications/Memory Diag.app"',
    'pid = 11 type="UIElement" flavor=3',
    'bundle path="/System/Library/CoreServices/WiFiAgent.app"',
    'pid = 12 type="UIElement" flavor=3',
    'bundle path="/System/Applications/Reminders.app"',
    'pid = 13 type="BackgroundOnly" flavor=3',
    'bundle path="/usr/sbin/universalaccessd"',
    'pid = 14 type="BackgroundOnly" flavor=3',
  ].join('\n');
  assert.deepEqual(
    [...interactableRoots(text)].sort(),
    ['/Applications/Google Chrome.app', '/Applications/Memory Diag.app'],
  );
});

test('every running app is listed, not only the first six', () => {
  const lines = [];
  for (let i = 0; i < 8; i += 1) {
    lines.push(`${200 + i} 501 ${1000 * (i + 1)} S Sat Jun 13 02:58:12 2026 /Applications/App${i}.app/Contents/MacOS/App${i}`);
  }
  const rows = buildRows(parsePs(lines.join('\n')), { uid: 501, selfPath: '/tmp/other' });
  assert.equal(rows.length, 8);
  assert.deepEqual(rows.map((row) => row.name).sort(), ['App0', 'App1', 'App2', 'App3', 'App4', 'App5', 'App6', 'App7']);
});
