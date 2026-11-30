'use strict';

// `Restash --awake status|start <duration>|extend <duration>|end`
// talks to the running app over a unix socket. A second process must not
// become a second Restash.

const net = require('node:net');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { parseDuration } = require('./parse');
const { files } = require('./journal');

function defaultAwakeDir() {
  return path.join(os.homedir(), 'Library', 'Application Support', 'restash', 'awake');
}

function parseAwakeArgv(argv) {
  const index = argv.indexOf('--awake');
  if (index < 0) return null;
  const name = argv[index + 1];
  const usage = 'usage: Restash --awake status|start <duration>|extend <duration>|end';
  if (!name || !['status', 'start', 'extend', 'end'].includes(name)) {
    return { error: true, line: usage };
  }
  if (name === 'start' || name === 'extend') {
    const seconds = parseDuration(argv[index + 2]);
    if (seconds == null) {
      return { error: true, line: 'Duration is seconds, or a value like 90m, 2h, or 1d.' };
    }
    return { name, seconds };
  }
  return { name };
}

function startServer(dir, handleCommand) {
  const sock = files(dir).socket;
  try { require('node:fs').unlinkSync(sock); } catch { /* no previous socket */ }
  const server = net.createServer((socket) => {
    let buf = '';
    socket.on('data', (chunk) => {
      buf += chunk;
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      const raw = buf.slice(0, nl);
      let cmd;
      try { cmd = JSON.parse(raw); } catch {
        socket.end(`${JSON.stringify({ ok: false, line: 'bad command' })}\n`);
        return;
      }
      Promise.resolve(handleCommand(cmd)).then((result) => {
        if (socket.destroyed) return;
        socket.end(`${JSON.stringify({
          ok: !!result.ok,
          line: result.line || result.message || '',
        })}\n`);
      }).catch((err) => {
        if (socket.destroyed) return;
        socket.end(`${JSON.stringify({ ok: false, line: err.message || 'failed' })}\n`);
      });
    });
  });
  server.listen(sock);
  return server;
}

function queryRunningApp(cmd, { socketPath, execPath } = {}) {
  const sock = socketPath || files(defaultAwakeDir()).socket;
  const payload = JSON.stringify({ name: cmd.name, seconds: cmd.seconds });
  const runner = execPath || process.execPath;
  const result = spawnSync(runner, [__filename, sock, payload], {
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    encoding: 'utf8',
    // Longer than the client's post-connect wait, so a slow start is a
    // result and not a killed child.
    timeout: 25000,
  });
  if (result.error || result.status === 2) return { reached: false };
  const text = String(result.stdout || '').trim();
  let parsed;
  try { parsed = JSON.parse(text); } catch { return { reached: false }; }
  return {
    reached: true,
    code: parsed.ok ? 0 : 1,
    line: parsed.line || '',
  };
}

if (require.main === module) {
  const sock = process.argv[2];
  const payload = process.argv[3];
  if (!sock || !payload) process.exit(2);
  const socket = net.connect(sock);
  let buf = '';
  // A missing socket errors immediately. 400ms only covers a connect that
  // hangs. Once connected, wait through sudo plus the 5s read-back.
  socket.setTimeout(400);
  socket.on('connect', () => {
    socket.setTimeout(20_000);
    socket.write(`${payload}\n`);
  });
  socket.on('data', (chunk) => { buf += chunk; });
  socket.on('timeout', () => {
    socket.destroy();
    process.exit(2);
  });
  socket.on('error', () => process.exit(2));
  socket.on('end', () => {
    process.stdout.write(buf);
    process.exit(0);
  });
}

module.exports = {
  defaultAwakeDir,
  parseAwakeArgv,
  startServer,
  queryRunningApp,
};
