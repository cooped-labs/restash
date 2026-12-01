'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createMemoryPanel } = require('../memory/panel');

const VM = [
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

const NOTES = '4242 501 120000 S Sat Jun 13 02:58:12 2026 /Applications/Notes.app/Contents/MacOS/Notes\n';

function harness({ identity = NOTES, osascriptOk = false } = {}) {
  const calls = [];
  const exec = async (file, args) => {
    calls.push({ file, args: [...args] });
    if (file === '/usr/bin/vm_stat') return { ok: true, stdout: VM };
    if (file === '/usr/sbin/sysctl') {
      const key = args[1];
      if (key === 'hw.memsize') return { ok: true, stdout: '17179869184\n' };
      if (key === 'hw.pagesize') return { ok: true, stdout: '16384\n' };
      if (key === 'kern.memorystatus_vm_pressure_level') return { ok: true, stdout: '1\n' };
    }
    if (file === '/bin/ps' && args.includes('-p')) return { ok: true, stdout: identity };
    if (file === '/bin/ps') return { ok: true, stdout: NOTES };
    if (file === '/usr/bin/plutil') return { ok: true, stdout: 'com.apple.Notes\n' };
    if (file === '/usr/bin/osascript') return { ok: osascriptOk, stdout: '' };
    if (file === '/bin/kill') return { ok: true, stdout: '' };
    return { ok: false, stdout: '' };
  };
  const panel = createMemoryPanel({
    exec,
    uid: 501,
    selfPath: '/tmp/not-restash',
    iconFor: async () => null,
  });
  return { panel, calls };
}

async function notesRow(panel) {
  const sample = await panel.sample();
  assert.equal(sample.rows.length, 1);
  assert.equal(sample.rows[0].name, 'Notes');
  return sample.rows[0].rowId;
}

test('quit asks the app to quit, then closes it when that fails', async () => {
  const { panel, calls } = harness({ osascriptOk: false });
  const rowId = await notesRow(panel);
  const result = await panel.quit(rowId);
  const identity = calls.filter((call) => call.file === '/bin/ps' && call.args.includes('-p'));
  assert.ok(identity.length >= 1);
  assert.equal(identity[0].args[2], 'pid=,uid=,rss=,state=,lstart=,command=');
  assert.ok(calls.some((call) => call.file === '/usr/bin/osascript' && call.args.at(-1) === 'com.apple.Notes'));
  const kills = calls.filter((call) => call.file === '/bin/kill');
  assert.deepEqual(kills.map((call) => call.args), [['-TERM', '4242']]);
  assert.equal(result.ok, true);
  assert.equal(result.message, 'Notes was closed.');
});

test('a successful quit does not signal the process', async () => {
  const { panel, calls } = harness({ osascriptOk: true });
  const rowId = await notesRow(panel);
  const result = await panel.quit(rowId);
  assert.equal(result.message, 'Quit was sent.');
  assert.equal(calls.some((call) => call.file === '/bin/kill'), false);
});

test('force quit kills only a process that is still the same one', async () => {
  const matched = harness();
  const rowId = await notesRow(matched.panel);
  const result = await matched.panel.forceQuit(rowId);
  assert.equal(result.ok, true);
  assert.equal(result.message, 'Force Quit was sent.');
  assert.deepEqual(
    matched.calls.filter((call) => call.file === '/bin/kill').map((call) => call.args),
    [['-KILL', '4242']],
  );

  const changed = harness({
    identity: '4242 501 120000 S Sat Jun 13 03:00:00 2026 /Applications/Notes.app/Contents/MacOS/Notes\n',
  });
  const changedId = await notesRow(changed.panel);
  const missed = await changed.panel.forceQuit(changedId);
  assert.equal(missed.ok, false);
  assert.equal(changed.calls.some((call) => call.file === '/bin/kill'), false);
  assert.match(missed.message, /changed/);
});
