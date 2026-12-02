const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, clipboard, shell, screen, globalShortcut, systemPreferences, dialog, powerSaveBlocker, powerMonitor } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile, execFileSync } = require('node:child_process');
const os = require('node:os');
const crypto = require('node:crypto');
const https = require('node:https');
const QRCode = require('qrcode');
// Platform-abstraction layer — every native call routes through this so main.js
// is OS-agnostic and the zero-install bundling policy is enforced in one place.
// See platform/interface.md and docs/windows-linux-port.md.
const platform = require('./platform');
const { parseAwakeArgv, queryRunningApp } = require('./awake/cli');
const { createMemoryPanel } = require('./memory/panel');
const { formatMenuRam, menuActivityMark } = require('./memory/read');
const { keyGroupsForAccel, nextHoldAction, chordHeld } = require('./platform/keystate');
const { createAutoClean, normalizeAutoBytes } = require('./memory/auto');
const { formatCountdown } = require('./awake/parse');

// `Restash --awake …` drives the session the menu bar shows. A running copy
// answers over a socket; this process exits instead of becoming a second app.
const awakeLaunchCommand = parseAwakeArgv(process.argv);
if (awakeLaunchCommand && awakeLaunchCommand.error) {
  console.error(awakeLaunchCommand.line);
  process.exit(1);
}
if (awakeLaunchCommand && process.platform !== 'darwin') {
  console.error('Awake is a macOS feature.');
  process.exit(1);
}
if (awakeLaunchCommand) {
  try {
    const remote = queryRunningApp(awakeLaunchCommand);
    if (remote && remote.reached) {
      if (remote.line) process.stdout.write(`${remote.line}\n`);
      process.exit(remote.code || 0);
    }
  } catch (err) {
    console.error(`[Restash] Awake command could not reach a running copy: ${err.message}`);
  }
}

// Single-instance lock — Restash is a menu-bar singleton. A second launch must
// NOT spin up a rival instance: duplicates race on settings.json (theme flips)
// and answer the global hotkey with their own stale window. If we don't own the
// lock, this process is a redundant duplicate — quit hard before any tray,
// window, or settings write happens. The original instance gets 'second-instance'.
if (!app.requestSingleInstanceLock()) {
  if (awakeLaunchCommand) {
    console.error('Restash is open, but the Awake command could not reach it.');
    process.exit(1);
  }
  app.quit();
  process.exit(0);
}

// Restash is free + open source — no licensing, billing, trial, or caps.

// Show in Dock so users can see Restash is running and click to open it.

let tray = null;
let win = null;
let awakeService = null;
let memoryPanel = null;
let awakeQuitBypass = false;
let awakeBlocker = null;

let awakeChrome = null;
let menuRamOn = true;
let menuRamText = '';
let menuRamTimer = null;
let menuActivity = false;
let menuActivityReduce = false;
let menuActivityFrame = 0;
let menuActivityTimer = null;

function applyTrayTitle() {
  if (!tray || process.platform !== 'darwin') return;
  const status = awakeChrome;
  let title = ' Restash';
  let tip = 'Restash';
  if (status && status.phase === 'active' && status.remainingSec != null) {
    const label = formatCountdown(status.remainingSec);
    title = ` ${label}`;
    tip = `Restash Awake · ${label} left`;
  } else if (status && status.phase === 'blocked') {
    tip = 'Restash · Awake needs attention';
  }
  if (menuActivity) {
    title += `  ${menuActivityMark(menuActivityFrame, menuActivityReduce)}`;
    tip += ' · Recycling';
  } else if (menuRamOn && menuRamText) {
    title += `  ${menuRamText}`;
    tip += ` · ${menuRamText} free`;
  }
  tray.setTitle(title);
  tray.setToolTip(tip);
}

function setMenuActivity(on, reduce) {
  if (menuActivityTimer) {
    clearInterval(menuActivityTimer);
    menuActivityTimer = null;
  }
  menuActivity = !!on;
  menuActivityReduce = !!reduce;
  menuActivityFrame = 0;
  if (menuActivity && !menuActivityReduce && process.platform === 'darwin') {
    menuActivityTimer = setInterval(() => {
      menuActivityFrame += 1;
      applyTrayTitle();
    }, 180);
    if (menuActivityTimer.unref) menuActivityTimer.unref();
  }
  applyTrayTitle();
  if (!menuActivity) refreshMenuRam();
}

async function refreshMenuRam() {
  if (!memoryPanel || !menuRamOn) return;
  try {
    const reading = await memoryPanel.reading();
    const next = formatMenuRam(reading && reading.breakdown && reading.breakdown.freeBytes);
    if (!next || next === menuRamText) return;
    menuRamText = next;
    applyTrayTitle();
  } catch { /* keep the last number */ }
}

function syncMenuRamWatch() {
  if (menuRamTimer) {
    clearInterval(menuRamTimer);
    menuRamTimer = null;
  }
  if (!menuRamOn || !memoryPanel) {
    menuRamText = '';
    applyTrayTitle();
    return;
  }
  refreshMenuRam();
  menuRamTimer = setInterval(refreshMenuRam, 5000);
  if (menuRamTimer.unref) menuRamTimer.unref();
}

function applyAwakeChrome(status) {
  if (!status) return;
  awakeChrome = status;
  applyTrayTitle();
  const hold = status.phase === 'active' || status.phase === 'starting' || status.phase === 'ending';
  if (hold && awakeBlocker == null) {
    try { awakeBlocker = powerSaveBlocker.start('prevent-app-suspension'); } catch { /* older hosts */ }
  } else if (!hold && awakeBlocker != null) {
    try { powerSaveBlocker.stop(awakeBlocker); } catch { /* already stopped */ }
    awakeBlocker = null;
  }
  if (win && !win.isDestroyed()) win.webContents.send('awake:status', status);
}

function awakeContextItems(isMac) {
  if (!isMac) return [];
  const status = awakeService ? awakeService.getStatus() : null;
  const live = !!(status && status.phase === 'active' && status.remainingSec != null);
  const label = live ? formatCountdown(status.remainingSec) : '';
  return [
    ...(live ? [{ label: `Awake    ${label}`, enabled: false }] : []),
    { label: 'Awake…', click: () => { togglePopover(); setTimeout(() => win?.webContents.send('open:awake'), 160); } },
    { label: 'End Awake', enabled: live, click: () => { if (awakeService) awakeService.endSession('user').catch(() => {}); } },
  ];
}

const STORE_FILE = path.join(app.getPath('userData'), 'items.json');
const SETTINGS_FILE = path.join(app.getPath('userData'), 'settings.json');
const CLIPBOARD_HISTORY_FILE = path.join(app.getPath('userData'), 'clipboard-history.json');

// Per-OS safe defaults via the platform layer: macOS keeps ⌘⇧V / ⌃⇧F; Win/Linux
// move OFF Ctrl+Shift+V (universal paste-as-plain-text) to non-colliding
// Ctrl+Alt+V / Ctrl+Alt+F. Customization UI + tryRegisterHotkey rollback intact.
const DEFAULT_HOTKEY    = platform.defaultHotkeys.summon;
const DEFAULT_QR_HOTKEY = platform.defaultHotkeys.qr;
const DEFAULT_CLEAN_HOTKEY = platform.defaultHotkeys.clean;

const STORE_BAK_FILE = STORE_FILE + '.bak';

// Parse a store file, returning the parsed array or null if missing/invalid.
function tryParseStore(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

// Read the user's items. On a corrupt/unparseable primary store we DO NOT
// silently return [] (which would let the next save clobber recoverable data):
// we preserve the corrupt file as a timestamped .corrupt copy and fall back to
// the rolling .bak so a single bad write can't lose the vault.
function readStore() {
  const primary = tryParseStore(STORE_FILE);
  if (primary) return primary;

  // Primary missing → fresh install (or empty), nothing to recover.
  if (!fs.existsSync(STORE_FILE)) {
    const fromBak = tryParseStore(STORE_BAK_FILE);
    return fromBak || [];
  }

  // Primary EXISTS but is corrupt — preserve it, then recover from .bak.
  try {
    const corruptPath = `${STORE_FILE}.corrupt-${Date.now()}`;
    fs.copyFileSync(STORE_FILE, corruptPath);
    console.warn(`[Restash] items.json was corrupt; preserved a copy at ${corruptPath} and recovered from backup.`);
  } catch {}
  const fromBak = tryParseStore(STORE_BAK_FILE);
  return fromBak || [];
}

// Atomic write: serialize to a temp file (with fsync), roll the previous good
// store to .bak, then rename the temp into place. A crash mid-write leaves
// either the prior store or the .bak intact — never a truncated items.json.
function writeStore(items) {
  const dir = path.dirname(STORE_FILE);
  fs.mkdirSync(dir, { recursive: true });
  const json = JSON.stringify(items, null, 2);
  const tmp = `${STORE_FILE}.tmp-${process.pid}-${Date.now()}`;

  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, json);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  // Roll the current good store to .bak before replacing it.
  try {
    if (fs.existsSync(STORE_FILE)) fs.copyFileSync(STORE_FILE, STORE_BAK_FILE);
  } catch {}

  fs.renameSync(tmp, STORE_FILE);
}

function readSettings() {
  const defaults = {
    hotkey: DEFAULT_HOTKEY, qrHotkey: DEFAULT_QR_HOTKEY, cleanHotkey: DEFAULT_CLEAN_HOTKEY, theme: 'light',
    onboarded: false, stashes: [],
    menuSize: null,    // {width,height} — user-resized list popover (null = default)
    gridSize: null,    // {width,height} — user-resized cursor numpad (null = default)
    clipboardHistoryMax: 3, // Clipboard memory: # of recent copies to auto-capture (0 = Off)
    memoryAutoBytes: 0,
    memoryMenuRam: true,
  };
  try {
    if (!fs.existsSync(SETTINGS_FILE)) return defaults;
    const settings = { ...defaults, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) };
    // Command+C was the first shipped recycle hotkey and took over Copy.
    // Move that default to Command+R once. A combo chosen after that stays.
    if (settings.recycleHotkeyDefault !== 'command-r') {
      if (settings.cleanHotkey === 'Command+C' || settings.cleanHotkey === 'Control+Alt+C') {
        settings.cleanHotkey = DEFAULT_CLEAN_HOTKEY;
      }
      settings.recycleHotkeyDefault = 'command-r';
      writeSettings(settings);
    }
    return settings;
  } catch {
    return defaults;
  }
}

function writeSettings(s) {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(s, null, 2));
}

// ── Clipboard memory (RES-11) ──────────────────────────────────────────────
// Auto-captures the user's most-recent text copies into a small, local,
// newest-first ring of items, stored separately from the user's saved items.
// Everything stays on-device; nothing is ever sent anywhere.
//
// FOLLOW-UP: this v1 is text-only and JS-only. A later pass should add the
// Swift "concealed pasteboard" detection (org.nspasteboard.ConcealedType /
// password-manager hints) so password copies are skipped — that needs new
// native code, so it's deferred to keep this build Xcode-free.
const CLIP_HISTORY_VERSION = 1;
const CLIP_MAX_BYTES = 100 * 1024;        // skip strings larger than 100KB
const CLIP_POLL_MS = 700;                 // clipboard watcher interval
const CLIP_WRITE_DEBOUNCE_MS = 250;       // debounce json writes
const CLIP_OWN_WRITE_WINDOW_MS = 2000;    // drop captures that match our own write
const CLIP_OWN_WRITE_RING = 8;            // cap of the own-write ring buffer
const MAX_FILE_BYTES = 100 * 1024 * 1024; // 100 MB ceiling for stored files/images

let clipHistory = [];          // in-memory items, newest-first
let clipHistoryLoaded = false;
let clipWatchTimer = null;
let clipLastHash = null;       // SHA-1 of the last clipboard text we saw
let clipLastImageHash = null;  // SHA-1 of the last clipboard image PNG we saw
let clipLastFilesHash = null;  // SHA-1 of the last copied-file selection we saw
let clipOwnWrites = [];        // ring of { hash, at } for Restash-originated writes
let clipWriteTimer = null;
let clipHistoryMax = 0;        // cached clipboardHistoryMax (refreshed by syncClipboardWatcher)

// Where auto-captured images live on disk — mirrors the FILES_DIR used by the
// file-item save path so captured images render through the renderer's existing
// image-thumbnail code with no new shape (files:[{ storedPath, mime }]).
const CLIP_FILES_DIR = path.join(app.getPath('userData'), 'files');

// Committed Swift helpers live alongside the app in bin/.
const BIN = path.join(__dirname, 'bin');

// Module-scope MIME guesser (the IPC handler closure has its own copy; this one
// is needed by the clipboard file-capture path which runs outside that closure).
function guessMimeForExt(ext) {
  const e = String(ext || '').toLowerCase();
  const map = {
    '.pdf':  'application/pdf',
    '.png':  'image/png',  '.jpg': 'image/jpeg',  '.jpeg': 'image/jpeg',
    '.gif':  'image/gif',  '.webp': 'image/webp', '.svg':  'image/svg+xml',
    '.heic': 'image/heic',
    '.mp4':  'video/mp4',  '.mov':  'video/quicktime', '.webm': 'video/webm',
    '.m4v':  'video/x-m4v', '.avi': 'video/x-msvideo', '.mkv': 'video/x-matroska',
    '.mp3':  'audio/mpeg', '.wav':  'audio/wav',  '.m4a':  'audio/mp4',
    '.doc':  'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls':  'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt':  'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.txt':  'text/plain', '.md': 'text/markdown',
    '.html': 'text/html',  '.htm': 'text/html',
    '.json': 'application/json',
    '.zip':  'application/zip',
  };
  return map[e] || 'application/octet-stream';
}

// Video MIME / extension detection — videos are stored BY-REFERENCE only
// (never copied into the vault) so a multi-GB clip doesn't balloon storage.
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.avi', '.mkv']);
function isVideoFile(mime, ext) {
  if (String(mime || '').toLowerCase().startsWith('video/')) return true;
  return VIDEO_EXTS.has(String(ext || '').toLowerCase());
}

// Stable signature for a copied-file SELECTION: sha1 of the sorted absolute
// paths joined by NUL. Used both to dedup across watcher polls and to mark our
// own paste-path file writes so they aren't re-captured as recents.
function filesSignature(paths) {
  const sorted = (paths || []).filter(Boolean).slice().sort();
  return sha1(sorted.join(' '));
}

function sha1Buffer(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

// Persist a captured NativeImage to CLIP_FILES_DIR as PNG and return its path,
// reusing the on-disk naming convention of the file-item save path.
function saveClipImage(img) {
  const png = img.toPNG();
  if (!png || !png.length) return null;
  fs.mkdirSync(CLIP_FILES_DIR, { recursive: true });
  const storedName = `${Date.now().toString(36)}_clip.png`;
  const destPath = path.join(CLIP_FILES_DIR, storedName);
  fs.writeFileSync(destPath, png);
  return destPath;
}

function sha1(text) {
  return crypto.createHash('sha1').update(String(text), 'utf8').digest('hex');
}

function readClipHistory() {
  try {
    if (!fs.existsSync(CLIPBOARD_HISTORY_FILE)) return [];
    const data = JSON.parse(fs.readFileSync(CLIPBOARD_HISTORY_FILE, 'utf8'));
    return Array.isArray(data && data.items) ? data.items : [];
  } catch {
    return [];
  }
}

function ensureClipHistoryLoaded() {
  if (clipHistoryLoaded) return;
  clipHistory = readClipHistory();
  clipHistoryLoaded = true;
}

// Debounced write of the in-memory history to disk.
function scheduleClipHistoryWrite() {
  if (clipWriteTimer) clearTimeout(clipWriteTimer);
  clipWriteTimer = setTimeout(() => {
    clipWriteTimer = null;
    try {
      fs.mkdirSync(path.dirname(CLIPBOARD_HISTORY_FILE), { recursive: true });
      fs.writeFileSync(
        CLIPBOARD_HISTORY_FILE,
        JSON.stringify({ version: CLIP_HISTORY_VERSION, items: clipHistory }, null, 2)
      );
    } catch {}
  }, CLIP_WRITE_DEBOUNCE_MS);
}

function broadcastClipHistory() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('clipboard-history:updated', clipHistory);
  }
}

// Every Restash-originated clipboard write must record its hash BEFORE writing,
// so the watcher drops matching captures inside CLIP_OWN_WRITE_WINDOW_MS and
// doesn't capture our own paste/copy/restore as a "recent" item (a feedback
// loop). Accepts a string (text payload) OR a Buffer (e.g. a PNG image),
// hashing each the same way checkClipboard() hashes the corresponding clipboard
// read so the guard matches for both text and image writes from the paste path.
function recordOwnWrite(payload) {
  let hash = null;
  if (Buffer.isBuffer(payload)) {
    if (!payload.length) return;
    hash = sha1Buffer(payload);
  } else {
    const str = String(payload ?? '');
    if (!str) return;
    hash = sha1(str);
  }
  clipOwnWrites.push({ hash, at: Date.now() });
  if (clipOwnWrites.length > CLIP_OWN_WRITE_RING) {
    clipOwnWrites = clipOwnWrites.slice(-CLIP_OWN_WRITE_RING);
  }
}

function restashWriteClipboard(text) {
  const str = String(text ?? '');
  recordOwnWrite(str);
  clipboard.writeText(str);
}

function isOwnRecentWrite(hash) {
  const now = Date.now();
  // Prune expired entries while we're here.
  clipOwnWrites = clipOwnWrites.filter((w) => now - w.at <= CLIP_OWN_WRITE_WINDOW_MS);
  return clipOwnWrites.some((w) => w.hash === hash);
}

function trimClipHistory(max) {
  if (clipHistory.length > max) clipHistory = clipHistory.slice(0, max);
}

function genClipId() {
  return 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Detect COPIED FILES on the pasteboard (⌘C / right-click → Copy in Finder or
// any app) and capture them as a single kind:'file' recent. Electron can't read
// file URLs, so we shell out to the committed Swift helper (restash-read-clip-files)
// which prints existing copied file paths one per line. Returns true when a file
// selection was handled this tick (so checkClipboard must not also capture text).
//
// Storage policy (Kevin's rule):
//   - VIDEO (video/* mime or video extension) → store BY-REFERENCE; keep the
//     original path + metadata, never copy the bytes. Marked needsDownload so the
//     UI offers a "Save"/"Download" action (file:saveCopy) that copies on demand.
//   - NON-VIDEO ≤ MAX_FILE_BYTES → copy the bytes into FILES_DIR (self-contained
//     recents), same scheme as the file:add handler.
//   - NON-VIDEO > MAX_FILE_BYTES → store by-reference too rather than copying a
//     huge file into the vault.
function captureClipboardFiles(max) {
  // Electron normalizes pasteboard types in availableFormats() — a Finder file
  // copy shows up as ["text/plain","text/uri-list"], NOT 'public.file-url' — so
  // detect copied files via clipboard.has() against the real pasteboard UTIs.
  let hasFileType = false;
  try { hasFileType = clipboard.has('public.file-url') || clipboard.has('NSFilenamesPboardType'); } catch { hasFileType = false; }
  if (!hasFileType) {
    let formats = [];
    try { formats = clipboard.availableFormats(); } catch { formats = []; }
    hasFileType = formats.some((f) => f.includes('file-url') || f.includes('uri-list') || f.includes('NSFilenames'));
  }
  if (!hasFileType) return false;

  let out = '';
  try {
    out = execFileSync(path.join(BIN, 'restash-read-clip-files'), { timeout: 4000, encoding: 'utf8' });
  } catch (err) {
    // exit 1 (nothing) or exit 3 (file PROMISE with no resolvable path) →
    // execFileSync throws; treat both as "no capturable files" and bail. File
    // promises are intentionally skipped (no real bytes/path to capture).
    return false;
  }

  const paths = String(out || '')
    .split('\n')
    .map((p) => p.trim())
    .filter(Boolean);
  if (!paths.length) return false;

  // Dedup across polls: the same selection sits on the pasteboard for many
  // 700ms ticks; only capture it once.
  const sig = filesSignature(paths);
  if (sig === clipLastFilesHash) return true; // already handled this selection
  clipLastFilesHash = sig;

  // Own-write guard: when Restash itself wrote these files to the clipboard
  // during a paste, don't re-capture them as a recent.
  if (isOwnRecentWrite(sig)) return true;

  // Build one files[] entry per path; classify + store per the policy above.
  const files = [];
  let needsDownload = false;
  for (const p of paths) {
    let stat = null;
    try { stat = fs.statSync(p); } catch { stat = null; }
    if (!stat || !stat.isFile()) continue;
    const ext = path.extname(p);
    const mime = guessMimeForExt(ext);
    const name = path.basename(p);
    const size = stat.size;

    if (isVideoFile(mime, ext)) {
      // VIDEO → by-reference only; never copy the bytes.
      files.push({ path: p, name, size, mime, byRef: true });
      needsDownload = true;
    } else if (size > MAX_FILE_BYTES) {
      // Too big to copy into the vault → by-reference too.
      files.push({ path: p, name, size, mime, byRef: true });
      needsDownload = true;
    } else {
      // NON-VIDEO under the ceiling → copy bytes into FILES_DIR (file:add scheme).
      let storedPath = null;
      try {
        fs.mkdirSync(CLIP_FILES_DIR, { recursive: true });
        const base = path.basename(p, ext);
        const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60);
        const storedName = `${Date.now().toString(36)}_${safeBase}${ext}`;
        const destPath = path.join(CLIP_FILES_DIR, storedName);
        fs.copyFileSync(p, destPath);
        storedPath = destPath;
      } catch { storedPath = null; }
      if (storedPath) {
        files.push({ storedPath, name, size, mime });
      } else {
        // Copy failed (permissions, gone) → fall back to by-reference.
        files.push({ path: p, name, size, mime, byRef: true });
        needsDownload = true;
      }
    }
  }
  if (!files.length) return true; // nothing usable, but a file selection was present

  ensureClipHistoryLoaded();
  // Full-ring dedup by the selection signature, then move-to-front.
  clipHistory = clipHistory.filter((e) => e.filesHash !== sig);
  const entry = {
    id: genClipId(),
    kind: 'file',
    text: '',
    files,
    filesHash: sig,
    capturedAt: Date.now(),
  };
  if (needsDownload) entry.needsDownload = true;
  clipHistory.unshift(entry);
  trimClipHistory(max);
  scheduleClipHistoryWrite();
  broadcastClipHistory();
  return true;
}

// Read the clipboard and, if it changed to something new and capturable,
// prepend it to the history. No-op when the feature is Off. Uses the cached
// clipHistoryMax instead of re-reading settings from disk every poll tick.
function checkClipboard() {
  const max = clipHistoryMax;
  if (max <= 0) return;

  let text = '';
  try { text = clipboard.readText() || ''; } catch { text = ''; }
  const textHash = text ? sha1(text) : null;

  // Capture an IMAGE when the clipboard holds one that is newer than the last
  // text we saw (a fresh image copy clears/lags the text representation). This
  // mirrors the existing image-File item shape so the renderer's thumbnail path
  // renders it with no new shape: files:[{ storedPath, mime:'image/png' }].
  if (!text || textHash !== clipLastHash) {
    let img = null;
    try {
      const formats = clipboard.availableFormats();
      if (formats.some((f) => f.startsWith('image/'))) img = clipboard.readImage();
    } catch { img = null; }
    if (img && !img.isEmpty()) {
      let png = null;
      try { png = img.toPNG(); } catch { png = null; }
      if (png && png.length) {
        const imgHash = sha1Buffer(png);
        if (imgHash !== clipLastImageHash) {
          clipLastImageHash = imgHash;
          // Don't re-capture our own image writes, and skip oversized images.
          if (!isOwnRecentWrite(imgHash) && png.length <= MAX_FILE_BYTES) {
            let storedPath = null;
            try { storedPath = saveClipImage(img); } catch { storedPath = null; }
            if (storedPath) {
              ensureClipHistoryLoaded();
              // Full-ring dedup by stored content hash, then move-to-front.
              clipHistory = clipHistory.filter((e) => e.imageHash !== imgHash);
              clipHistory.unshift({
                id: genClipId(),
                kind: 'file',
                text: '',
                files: [{ storedPath, mime: 'image/png' }],
                imageHash: imgHash,
                capturedAt: Date.now(),
              });
              trimClipHistory(max);
              scheduleClipHistoryWrite();
              broadcastClipHistory();
            }
          }
        }
        // An image was present this tick; don't also capture stale text below.
        return;
      }
    }
  }

  // Capture COPIED FILES (Finder ⌘C / right-click Copy). A copied file puts a
  // file-URL on the pasteboard plus a text fallback; capture it as a file recent
  // and return so it doesn't also fall through to the text path below.
  if (captureClipboardFiles(max)) {
    // The file's text fallback (newline-joined paths) shouldn't be captured as a
    // separate text recent on the next tick, so adopt its hash as "seen text".
    if (textHash) clipLastHash = textHash;
    return;
  }

  if (!text) return;                                  // skip empty
  if (textHash === clipLastHash) return;              // unchanged since last poll
  clipLastHash = textHash;
  if (isOwnRecentWrite(textHash)) return;             // our own paste/copy — ignore
  if (Buffer.byteLength(text, 'utf8') > CLIP_MAX_BYTES) return; // too large
  ensureClipHistoryLoaded();

  // Full-ring dedup: re-copying an older clip moves it to the front rather than
  // creating a duplicate row (natural most-recently-used ordering).
  clipHistory = clipHistory.filter((e) => e.text !== text || (e.files && e.files.length));

  clipHistory.unshift({
    id: genClipId(),
    text,
    capturedAt: Date.now(),
  });
  trimClipHistory(max);
  scheduleClipHistoryWrite();
  broadcastClipHistory();
}

// Start/stop the polling watcher based on the current setting. Idempotent.
// Caches the max into clipHistoryMax so checkClipboard() doesn't re-read
// settings from disk on every poll tick. The clipboardHistory:setMax handler
// calls this whenever the value changes, keeping the cache fresh.
function syncClipboardWatcher() {
  const max = readSettings().clipboardHistoryMax || 0;
  clipHistoryMax = max;
  if (max > 0) {
    if (!clipWatchTimer) {
      // Seed clipLastHash/clipLastImageHash with the current clipboard so we
      // don't capture whatever happened to be there before the watcher started.
      try { clipLastHash = sha1(clipboard.readText() || ''); } catch { clipLastHash = null; }
      try {
        const formats = clipboard.availableFormats();
        if (formats.some((f) => f.startsWith('image/'))) {
          const img0 = clipboard.readImage();
          clipLastImageHash = (img0 && !img0.isEmpty()) ? sha1Buffer(img0.toPNG()) : null;
        } else {
          clipLastImageHash = null;
        }
      } catch { clipLastImageHash = null; }
      // Seed clipLastFilesHash with any files already on the pasteboard so a
      // pre-existing copied-file selection isn't grabbed the instant the watcher
      // starts (mirrors the text/image seeding above).
      try {
        const formats = clipboard.availableFormats();
        if (formats.some((f) => f.includes('file-url') || f.includes('NSFilenamesPboardType'))) {
          const out = execFileSync(path.join(BIN, 'restash-read-clip-files'), { timeout: 4000, encoding: 'utf8' });
          const paths = String(out || '').split('\n').map((p) => p.trim()).filter(Boolean);
          clipLastFilesHash = paths.length ? filesSignature(paths) : null;
        } else {
          clipLastFilesHash = null;
        }
      } catch { clipLastFilesHash = null; }
      clipWatchTimer = setInterval(checkClipboard, CLIP_POLL_MS);
    }
  } else if (clipWatchTimer) {
    clearInterval(clipWatchTimer);
    clipWatchTimer = null;
  }
}

let currentHotkey   = DEFAULT_HOTKEY;      // popover summon
let currentQRHotkey = DEFAULT_QR_HOTKEY;   // QR decoder
let currentCleanHotkey = DEFAULT_CLEAN_HOTKEY; // memory clean

// Forward references — these get assigned inside app.whenReady() once the
// real implementations are defined. registerHotkeySlot is called before then
// (at module load), so we wrap them in a thunk that resolves at call time.
let qrTrigger = null;
let cleanTrigger = null;
let recycleHold = null;
let memoryCleanBusy = false;
let memoryAuto = null;

// Generic per-slot registration. Each slot ('summon' | 'qr' | 'stash') has its
// own accelerator + handler. Re-registering a slot unregisters the previous
// one, preserves the other slots, and rolls back if the new combo is in use.
function registerHotkeySlot(slot, accel) {
  let handler;
  if (slot === 'qr') handler = () => { if (typeof qrTrigger === 'function') qrTrigger(); };
  else if (slot === 'clean') handler = () => { if (typeof cleanTrigger === 'function') cleanTrigger(); };
  else handler = togglePopoverAtCursor;
  const prev = slot === 'qr' ? currentQRHotkey : slot === 'clean' ? currentCleanHotkey : currentHotkey;
  const others = [
    slot === 'summon' ? null : currentHotkey,
    slot === 'qr' ? null : currentQRHotkey,
    slot === 'clean' ? null : currentCleanHotkey,
  ];
  if (prev && !others.includes(prev)) globalShortcut.unregister(prev);
  const ok = accel ? globalShortcut.register(accel, handler) : false;
  if (ok) {
    if (slot === 'qr') currentQRHotkey = accel;
    else if (slot === 'clean') currentCleanHotkey = accel;
    else currentHotkey = accel;
    return { ok: true, hotkey: accel };
  }
  // Rollback to the prior accel for this slot so we don't lose it entirely.
  if (prev && prev !== accel && !others.includes(prev)) globalShortcut.register(prev, handler);
  return { ok: false, hotkey: prev, reason: 'in-use' };
}

// Back-compat shim — the popover-summon recorder in Settings still calls this.
function tryRegisterHotkey(accel) {
  return registerHotkeySlot('summon', accel);
}

// ============================================================
// "Check for updates" — real GitHub Releases check.
// Hits the public Releases API for cooped-labs/restash, compares the latest tag to
// the running version with a tiny semver compare, and degrades gracefully: any
// network error / timeout, or a 404 (the repo is currently PRIVATE), returns
// status:'error' with releasesUrl set so the UI can route the user to GitHub.
// Successful results are cached with a ~daily throttle so background checks
// don't hammer GitHub; a forced (manual) check bypasses the cache.
// ============================================================
const RELEASES_URL = 'https://github.com/cooped-labs/restash/releases';
const UPDATE_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24h
let _updateCache = null; // { at: <ms>, result: <obj> }

// Compare two dotted numeric versions. Returns 1 if a>b, -1 if a<b, 0 if equal.
function compareSemver(a, b) {
  const norm = (v) => String(v || '')
    .trim()
    .replace(/^v/i, '')
    .split(/[-+]/)[0]            // drop pre-release / build metadata
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const pa = norm(a);
  const pb = norm(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

// Fetch the latest release JSON from GitHub with a ~6s timeout. Resolves to the
// parsed object, or rejects on network error / timeout / non-200 status.
function fetchLatestRelease() {
  return new Promise((resolve, reject) => {
    const req = https.request(
      'https://api.github.com/repos/cooped-labs/restash/releases/latest',
      {
        method: 'GET',
        headers: {
          'User-Agent': 'Restash',
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        const { statusCode } = res;
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          if (statusCode !== 200) {
            // 404 = private/no releases; any other non-200 is treated the same.
            reject(new Error(`github status ${statusCode}`));
            return;
          }
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.setTimeout(6000, () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

function pickReleaseAsset(rel) {
  const assets = Array.isArray(rel && rel.assets) ? rel.assets : [];
  const patterns = process.platform === 'darwin'
    ? [/arm64\.dmg$/i, /\.dmg$/i]
    : process.platform === 'win32'
      ? [/\.exe$/i]
      : [/\.AppImage$/i, /\.deb$/i];
  for (const pattern of patterns) {
    const hit = assets.find((asset) => asset && pattern.test(asset.name || '') && asset.browser_download_url);
    if (hit) return hit;
  }
  return null;
}

function downloadToFile(url, dest, onProgress) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const fail = (err) => {
      file.close(() => {
        try { fs.rmSync(dest, { force: true }); } catch {}
        reject(err);
      });
    };
    const request = (next, hops) => {
      if (hops > 5) { fail(new Error('too many redirects')); return; }
      const req = https.get(next, {
        headers: { 'User-Agent': 'Restash', Accept: 'application/octet-stream' },
      }, (res) => {
        const location = res.headers.location;
        if (res.statusCode >= 300 && res.statusCode < 400 && location) {
          res.resume();
          request(location, hops + 1);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          fail(new Error(`download status ${res.statusCode}`));
          return;
        }
        const total = Number(res.headers['content-length']) || 0;
        let received = 0;
        res.on('data', (chunk) => {
          received += chunk.length;
          if (typeof onProgress === 'function') onProgress(received, total);
        });
        res.on('error', fail);
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
      });
      req.on('error', fail);
      req.setTimeout(120000, () => req.destroy(new Error('timeout')));
    };
    file.on('error', fail);
    request(url, 0);
  });
}

function runFile(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 180000 }, (err, stdout, stderr) => {
      if (err) reject(err);
      else resolve(`${stdout || ''}${stderr || ''}`);
    });
  });
}

async function installMacDmg(dmgPath) {
  const mount = path.join(os.tmpdir(), `restash-update-${Date.now()}`);
  fs.mkdirSync(mount, { recursive: true });
  let attached = false;
  try {
    await runFile('/usr/bin/hdiutil', ['attach', '-nobrowse', '-readonly', '-mountpoint', mount, dmgPath]);
    attached = true;
    const appSrc = path.join(mount, 'Restash.app');
    if (!fs.existsSync(appSrc)) throw new Error('Restash.app was not in the disk image');
    await runFile('/usr/bin/ditto', [appSrc, '/Applications/Restash.app']);
    try { await runFile('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', '/Applications/Restash.app']); } catch {}
  } finally {
    if (attached) {
      try { await runFile('/usr/bin/hdiutil', ['detach', mount]); } catch {}
    }
    try { fs.rmSync(mount, { recursive: true, force: true }); } catch {}
  }
}

async function checkForUpdates(force) {
  const current = app.getVersion();

  // Serve a cached successful result for background (non-forced) checks within
  // the throttle window. We never cache errors, so a transient failure won't
  // suppress the next background check.
  if (!force && _updateCache && (Date.now() - _updateCache.at) < UPDATE_CACHE_TTL_MS) {
    return _updateCache.result;
  }

  try {
    const rel = await fetchLatestRelease();
    const latest = String(rel.tag_name || '').trim().replace(/^v/i, '');
    // Release notes: prefer body, fall back to name; keep a short one-liner.
    const rawNotes = (rel.body || rel.name || '').toString();
    let notes = rawNotes.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || '';
    if (notes.length > 140) notes = `${notes.slice(0, 139).trimEnd()}…`;
    const url = rel.html_url || RELEASES_URL;

    const isNewer = latest && compareSemver(latest, current) > 0;
    const asset = pickReleaseAsset(rel);
    const downloadUrl = asset && asset.browser_download_url ? asset.browser_download_url : '';
    const result = {
      ok: true,
      status: isNewer ? 'available' : 'up-to-date',
      current,
      latest: latest || current,
      notes,
      url,
      downloadUrl,
      releasesUrl: RELEASES_URL,
    };
    _updateCache = { at: Date.now(), result };
    return result;
  } catch (err) {
    // 404 (private repo) or any network/timeout error — never throw.
    return {
      ok: false,
      status: 'error',
      current,
      latest: null,
      notes: '',
      url: RELEASES_URL,
      releasesUrl: RELEASES_URL,
      error: (err && err.message) || 'check failed',
    };
  }
}

// ============================================================
// GitHub star count — powers the immersive "Support Restash" card and the
// inline count on the ★ footer button. Reuses the same node:https request
// pattern as fetchLatestRelease. Degrades gracefully: a 404 (the repo is
// currently PRIVATE) or any network/timeout error returns { ok:false,
// stars:null } and never throws. Successful values are cached for ~1h so we
// don't hammer GitHub on every popover open.
// ============================================================
const STARS_CACHE_TTL_MS = 60 * 60 * 1000; // 1h
let _starsCache = null; // { at: <ms>, stars: <number> }

function fetchStargazerCount() {
  return new Promise((resolve, reject) => {
    const req = https.request(
      'https://api.github.com/repos/cooped-labs/restash',
      {
        method: 'GET',
        headers: {
          'User-Agent': 'Restash',
          Accept: 'application/vnd.github+json',
        },
      },
      (res) => {
        const { statusCode } = res;
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          if (statusCode !== 200) {
            // 404 = private repo; any other non-200 is treated the same.
            reject(new Error(`github status ${statusCode}`));
            return;
          }
          try {
            const json = JSON.parse(body);
            const stars = Number(json.stargazers_count);
            if (Number.isFinite(stars)) resolve(stars);
            else reject(new Error('no stargazers_count'));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.setTimeout(6000, () => {
      req.destroy(new Error('timeout'));
    });
    req.on('error', reject);
    req.end();
  });
}

async function getStarCount() {
  // Serve a cached successful value within the TTL window.
  if (_starsCache && (Date.now() - _starsCache.at) < STARS_CACHE_TTL_MS) {
    return { ok: true, stars: _starsCache.stars };
  }
  try {
    const stars = await fetchStargazerCount();
    _starsCache = { at: Date.now(), stars };
    return { ok: true, stars };
  } catch {
    // 404 (private repo) or any network/timeout error — never throw.
    return { ok: false, stars: null };
  }
}

// ============================================================
// QR content-type detection — shared between the test helper and the IPC.
// Recognizes payment URI schemes (solana:, bitcoin:, ethereum:) so QRs
// generated by wallets/payment processors come through as proper crypto
// items, not raw text. The address gets extracted into `value` and any
// payment params (amount, label, message) go on a `payment` object.
// ============================================================
function parseURIParams(qs) {
  const out = {};
  String(qs || '').split('&').forEach((pair) => {
    const eq = pair.indexOf('=');
    if (eq > 0) {
      try { out[decodeURIComponent(pair.slice(0, eq))] = decodeURIComponent(pair.slice(eq + 1)); }
      catch { out[pair.slice(0, eq)] = pair.slice(eq + 1); }
    } else if (pair) {
      out[pair] = '';
    }
  });
  return out;
}

function detectQRType(raw) {
  const v = String(raw || '').trim();
  if (!v) return { type: 'unknown', value: v };

  // Wi-Fi: WIFI:S:<ssid>;T:<auth>;P:<password>;[H:<hidden>];;
  if (/^WIFI:/i.test(v)) {
    const fields = {};
    v.replace(/^WIFI:/i, '').split(';').forEach((p) => {
      const eq = p.indexOf(':');
      if (eq > 0) fields[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
    });
    return { type: 'wifi', value: v, ssid: fields.S || '', password: fields.P || '', security: fields.T || '' };
  }

  // vCard
  if (/^BEGIN:VCARD/i.test(v)) return { type: 'vcard', value: v };

  // --- Payment URI schemes ----------------------------------------------
  // Solana Pay: solana:<base58-addr>?amount=…&label=…&spl-token=…&reference=…
  let m = v.match(/^solana:([1-9A-HJ-NP-Za-km-z]{32,44})(?:\?(.*))?$/i);
  if (m) {
    return {
      type: 'crypto', chain: 'SOL', value: m[1],
      payment: { uri: v, ...(m[2] ? parseURIParams(m[2]) : {}) },
    };
  }
  // BIP21 Bitcoin: bitcoin:<addr>?amount=…&label=…&message=…
  m = v.match(/^bitcoin:([a-zA-HJ-NP-Z0-9]+)(?:\?(.*))?$/i);
  if (m) {
    return {
      type: 'crypto', chain: 'BTC', value: m[1],
      payment: { uri: v, ...(m[2] ? parseURIParams(m[2]) : {}) },
    };
  }
  // EIP-681 Ethereum: ethereum:<addr>[@<chainId>][?value=…&gas=…]
  m = v.match(/^ethereum:(0x[0-9a-fA-F]{40})(?:@(\d+))?(?:\?(.*))?$/);
  if (m) {
    return {
      type: 'crypto', chain: 'ETH', value: m[1],
      payment: { uri: v, chainId: m[2] || '1', ...(m[3] ? parseURIParams(m[3]) : {}) },
    };
  }

  // Plain URL (with protocol).
  if (/^https?:\/\//i.test(v)) {
    let host = '';
    try { host = new URL(v).hostname; } catch {}
    return { type: 'url', value: v, host };
  }
  // Bare hostname or hostname/path — no protocol, but clearly a website.
  // Pattern: optional "www.", one or more domain labels separated by dots,
  // optional port, optional path. At least one dot required, which rules out
  // bare base58 / hex crypto addresses (none of those contain dots).
  if (/^(?:www\.)?[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)+(?::\d+)?(?:\/[^\s]*)?$/i.test(v)) {
    const normalized = `https://${v}`;
    let host = '';
    try { host = new URL(normalized).hostname; } catch {}
    return { type: 'url', value: normalized, host };
  }

  // Bare crypto addresses (order matters: ETH first because of 0x prefix).
  if (/^0x[0-9a-fA-F]{40}$/.test(v)) return { type: 'crypto', chain: 'ETH', value: v };
  if (/^(bc1|tb1)[a-z0-9]{25,87}$/i.test(v) || /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(v)) {
    return { type: 'crypto', chain: 'BTC', value: v };
  }
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return { type: 'crypto', chain: 'SOL', value: v };

  return { type: 'text', value: v };
}

// ============================================================
// Site metadata + heuristic safety check for QR-decoded URLs.
// Fetches og:title / description / image / favicon from the destination, plus
// flags any heuristic warnings (HTTP-only, URL shortener, sketchy TLD, etc.).
// Results cached by hostname for 10 minutes so repeat decodes are instant.
// ============================================================

const SITE_META_CACHE = new Map(); // host -> { meta, flags, ts }
const SITE_META_TTL_MS = 10 * 60 * 1000;
const SITE_FETCH_TIMEOUT_MS = 3500;
const SITE_FETCH_MAX_BYTES   = 256 * 1024;

// Hosts that hide their real destination behind a redirector. Not "unsafe"
// per se, but the user should know they can't see where they're going.
const URL_SHORTENERS = new Set([
  'bit.ly', 't.co', 'ow.ly', 'tinyurl.com', 'goo.gl', 'is.gd', 'buff.ly',
  'short.io', 'rebrand.ly', 'tiny.cc', 'lnkd.in', 'tinurl.com', 'cutt.ly',
  'soo.gd', 'fb.me', 'youtu.be', 's.id',
]);
// TLDs commonly abused by phishing / malware campaigns (per Spamhaus + ICANN).
const SUSPICIOUS_TLDS = new Set([
  'zip', 'mov', 'top', 'tk', 'ml', 'ga', 'cf', 'gq', 'xyz', 'click',
  'work', 'support', 'country', 'kim', 'science', 'review',
]);

function safetyHeuristics(rawUrl) {
  const flags = [];
  let u;
  try { u = new URL(rawUrl); } catch { return flags; }
  // NOTE: we used to flag HTTP-only as a warning. Removed — false-positive
  // rate is too high (lots of legit QRs encode http:// for sites that
  // auto-redirect, e.g. Wikipedia). The system browser surfaces the actual
  // insecure-transport warning when it matters.
  if (u.hostname.includes('xn--')) {
    flags.push({ code: 'punycode', text: 'Punycode hostname (possible look-alike)' });
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) {
    flags.push({ code: 'ip', text: 'IP address used as hostname' });
  }
  const baseHost = u.hostname.replace(/^www\./, '').toLowerCase();
  if (URL_SHORTENERS.has(baseHost)) {
    flags.push({ code: 'shortener', text: 'URL shortener — destination hidden' });
  }
  const tld = u.hostname.split('.').pop().toLowerCase();
  if (SUSPICIOUS_TLDS.has(tld)) {
    flags.push({ code: 'tld', text: `Unusual TLD (.${tld})` });
  }
  return flags;
}

async function fetchSiteMeta(rawUrl) {
  const u = new URL(rawUrl);
  const host = u.hostname.toLowerCase();
  const cached = SITE_META_CACHE.get(host);
  if (cached && Date.now() - cached.ts < SITE_META_TTL_MS) {
    // Re-run heuristics for the current URL (they're per-URL, not per-host).
    return { meta: cached.meta, flags: safetyHeuristics(rawUrl) };
  }

  const meta = { title: '', description: '', image: '', favicon: '', host };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SITE_FETCH_TIMEOUT_MS);
    const res = await fetch(rawUrl, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        // Be a polite citizen — identify ourselves clearly.
        'User-Agent': 'Restash/0.1 (+https://restash.app; link preview)',
        'Accept': 'text/html,application/xhtml+xml',
      },
    });
    clearTimeout(timer);

    if (res.ok && res.body) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: false });
      let html = '';
      let bytes = 0;
      while (bytes < SITE_FETCH_MAX_BYTES) {
        const { value, done } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        bytes += value.length;
        // Stop once we've seen </head> — all we care about lives in there.
        if (/<\/head>/i.test(html)) break;
      }
      try { await reader.cancel(); } catch {}

      // og:title / og:description / og:image take precedence over generic tags.
      const og = (prop) => {
        const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)`, 'i');
        const m = html.match(re); return m ? m[1].trim() : '';
      };
      const ogTitle = og('og:title');
      const ogDesc  = og('og:description');
      const ogImage = og('og:image');
      const metaDesc = og('description');

      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      meta.title = (ogTitle || titleMatch?.[1] || '').trim().slice(0, 200);
      meta.description = (ogDesc || metaDesc || '').trim().slice(0, 320);
      if (ogImage) {
        try { meta.image = new URL(ogImage, rawUrl).href; } catch {}
      }

      // Favicon: prefer apple-touch-icon → icon link → /favicon.ico → Google fallback.
      const linkIcon = (rel) => {
        const re = new RegExp(`<link[^>]+rel=["']${rel}["'][^>]+href=["']([^"']+)`, 'i');
        const m = html.match(re); return m ? m[1] : '';
      };
      const touchIcon = linkIcon('apple-touch-icon');
      const icon      = linkIcon('icon') || linkIcon('shortcut icon');
      const chosen = touchIcon || icon;
      if (chosen) {
        try { meta.favicon = new URL(chosen, rawUrl).href; } catch {}
      }
    }
  } catch (_err) {
    // Network error / timeout / non-2xx — fall through with whatever we got.
  }

  // Always provide some kind of favicon: Google's s2 service is a reliable
  // fallback for any host that resolves DNS.
  if (!meta.favicon) {
    meta.favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  }

  SITE_META_CACHE.set(host, { meta, ts: Date.now() });
  return { meta, flags: safetyHeuristics(rawUrl) };
}

// Tray icon — Concept A "Stash Stack" mark, generated by
// `scripts/build-brand-assets.js` from `assets/brand/mark.svg`.
// The "-Template" suffix tells AppKit this is a template image, so it'll
// auto-invert for dark menu bars and apply selection tinting.
function createTrayIcon() {
  // Per-OS asset selection lives in the platform layer (mac Template auto-invert;
  // Windows .ico/16px PNG; Linux 22/24px light/dark PNG).
  try {
    const theme = readSettings().theme;
    return platform.trayIcon(theme);
  } catch {
    const p = path.join(__dirname, 'assets', 'brand', 'tray-Template.png');
    const img = nativeImage.createFromPath(p);
    if (process.platform === 'darwin') img.setTemplateImage(true);
    return img;
  }
}

// Transparent gutter (logical px) around the visible card on every side.
// The window is this much bigger than the card so our CSS drop-shadow has
// room to render. Must match `body { padding }` in styles.css.
const SHADOW_PAD = 24;

function createWindow() {
  win = new BrowserWindow({
    width: 280 + SHADOW_PAD * 2,
    height: 348 + SHADOW_PAD * 2,
    show: false,
    frame: false,
    resizable: false,
    transparent: true,
    backgroundColor: '#00000000',
    // Native shadow OFF — we draw a softer custom shadow in CSS (.shell).
    // roundedCorners OFF — the card is rounded via CSS border-radius.
    hasShadow: false,
    roundedCorners: false,
    skipTaskbar: true,
    // On Win/Linux mark the popover/numpad as a utility window so it doesn't
    // show in the taskbar/window list (mac ignores 'type').
    ...(process.platform !== 'darwin' ? { type: 'toolbar' } : {}),
    fullscreenable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Keep the renderer warm while hidden — without this, Chromium throttles
      // background tabs and the next show feels laggy as the JS thread spins up.
      backgroundThrottling: false,
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 'pop-up-menu' level lets the window frame sit ABOVE the work area —
  // i.e. its transparent top gutter can overlap the menu bar, so the visible
  // card lands flush under the bar with no gap. At the default level macOS
  // clamps the frame below the menu bar.
  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.loadFile('index.html');

  // Hide on blur (acts like a popover) — but only when the window had focus
  // to begin with (showInactive means we never had it). Also suppressed when
  // we explicitly delegated to a native helper (share sheet, etc.) so the
  // popover stays open after the helper takes focus.
  win.on('blur', () => {
    if (!win || win.webContents.isDevToolsOpened()) return;
    if (suppressBlurHideUntil > Date.now()) return;
    if (weTriggeredHide) {
      // We hid the window ourselves; this blur is the follow-up, not a click-out.
      weTriggeredHide = false;
      return;
    }

    // Distinguish "focus went to one of OUR OWN windows" (e.g. the stash
    // editor, the QR/scan overlay, the tutorial) from a genuine click-out to
    // another app. We must NOT hide in the former case — doing so is the
    // classic "opens then instantly closes" bug, because an own-window focus
    // steal (an overlay re-asserting itself, a handoff between our own windows,
    // etc.) fires this blur.
    //
    // The tricky part: during a focus handoff between two of OUR OWN windows,
    // macOS briefly reports getFocusedWindow() === null for a frame or two. A
    // single deferred check can land inside that transient gap and mis-read it
    // as an external click-out. So we
    // POLL for a short window: as soon as we observe focus on any own window (or
    // the app still being the active app), we keep the popover open. Only if the
    // whole poll window elapses with Restash genuinely not the active app do we
    // treat it as a real click-out and hide.
    const POLL_INTERVAL = 30;
    const POLL_DEADLINE = Date.now() + 360; // ~12 samples
    const decide = () => {
      if (!win || win.isDestroyed()) return;
      if (!win.isVisible()) return;           // already hidden by another path
      if (win.isFocused()) return;            // focus came back to the popover
      if (suppressBlurHideUntil > Date.now()) return;
      if (weTriggeredHide) { weTriggeredHide = false; return; }

      const focused = BrowserWindow.getFocusedWindow();
      const ownFocused = focused && focused !== win && !focused.isDestroyed();
      // appIsActive: true while Restash is the frontmost application — i.e.
      // focus is still inside Restash even if it's momentarily between our own
      // windows. This is the signal that survives the transient null gap during
      // an own-window handoff. We track it via the app's
      // did-become-active / did-resign-active events because Electron exposes no
      // synchronous app.isActive() in this version.
      const appActive = appIsActive;

      if (ownFocused || appActive) {
        // Focus is on (or returning to) one of our own windows — keep open.
        return;
      }

      if (Date.now() < POLL_DEADLINE) {
        // Still inside the grace window and we haven't seen an own-window claim
        // yet — could be a transient null mid-handoff. Sample again shortly.
        setTimeout(decide, POLL_INTERVAL);
        return;
      }

      // Grace window elapsed with Restash NOT the active app and no own window
      // focused: a genuine click-out to another application.
      lastExternalHideAt = Date.now(); // user clicked outside — record for race fix
      win.hide();
    };
    setTimeout(decide, POLL_INTERVAL);
  });

  // Each time the popover appears, tell the renderer. `activated` differentiates
  // between an explicit "open and take focus" (tray click) and a passive cursor
  // summon (hotkey), so the renderer knows whether to auto-focus search.
  win.on('show', () => {
    const page = openMenuOnMemory ? 'memory' : undefined;
    openMenuOnMemory = false;
    win.webContents.send('popover:shown', { activated: showWasActive, page });
  });
}

// Tracks whether the most recent show() was activating or inactive. Set before
// each call to win.show() / win.showInactive().
let showWasActive = true;
let openMenuOnMemory = false;
// Suppress the blur-hide handler for this many ms after we hand focus to a
// native helper (share sheet, etc.). Without this, the helper steals focus
// and we'd hide our popover right after the user clicked Share.
let suppressBlurHideUntil = 0;

// RES-43: cold-open blur grace. The polling blur handler needs stable signals
// (appIsActive, getFocusedWindow) to decide; at t≈0 after a fresh open those
// haven't settled. Suppress blur-hide for this window so the first transient
// blur (status-item handoff, Cocoa init, dock animation) is ignored.
const POPOVER_OPEN_BLUR_GRACE_MS = 500;
let popoverOpenedAt = 0;

// RES-43: idempotent open. togglePopover() hides if already visible — wrong
// for "bring forward" paths (dock click while open, second-instance launch).
function openPopoverIfHidden() {
  if (!win || win.isDestroyed()) return;
  if (win.isVisible()) { win.focus(); return; }
  togglePopover();
}

// True while Restash is the active (frontmost) application. Maintained by the
// app's did-become-active / did-resign-active events. The popover blur handler
// uses this to tell an internal own-window focus handoff (app stays active —
// keep the popover open) from a real click-out to another app (app resigns
// active — hide). Electron exposes no synchronous app.isActive() here, so we
// track it ourselves. Assume active at startup since the app launches frontmost.
let appIsActive = true;

// Two distinct UI modes share one BrowserWindow:
//   'grid' — Option B numpad (3x3 of top 9 items), summoned at cursor by hotkey
//   'list' — Option C full list + management footer, opened from the tray
let currentMode = 'list';

const SIZE_GRID    = { width: 240, height: 332 };  // grid (numpad) default
const SIZE_LIST    = { width: 300, height: 428 };  // list (menu) default
const SIZE_QR      = { width: 300, height: 380 };  // QR preview — compact card layout
const SIZE_EDITOR  = { width: 340, height: 500 };  // add/edit-item modal — roomier than the list

// Resize bounds for the user-customisable modals (visible card, no gutter).
// Both list and grid can be freely dragged within these limits.
const MENU_BOUNDS = { minW: 280, maxW: 580, minH: 360, maxH: 780 };
const GRID_BOUNDS = { minW: 200, maxW: 380, minH: 280, maxH: 520 };

function clampCard(sz, b) {
  return {
    width:  Math.max(b.minW, Math.min(b.maxW, Math.round((sz && sz.width)  || 0))),
    height: Math.max(b.minH, Math.min(b.maxH, Math.round((sz && sz.height) || 0))),
  };
}

// Visible card size for a mode — user-customised for list/grid (persisted in
// settings.json), fixed for qr.
function cardSize(mode) {
  const s = readSettings();
  if (mode === 'grid')    return clampCard(s.gridSize || SIZE_GRID, GRID_BOUNDS);
  if (mode === 'qr')      return SIZE_QR;
  return clampCard(s.menuSize || SIZE_LIST, MENU_BOUNDS);
}

function setMode(mode) {
  currentMode = mode;
  const size = cardSize(mode);
  if (!win) return;
  // Window = card size + the transparent shadow gutter on all sides.
  // setBounds (vs setSize) is more reliable on macOS when also repositioning.
  const cur = win.getBounds();
  win.setBounds({
    x: cur.x, y: cur.y,
    width:  size.width  + SHADOW_PAD * 2,
    height: size.height + SHADOW_PAD * 2,
  }, false);
}

// Tracks the PID of whichever app was frontmost when the hotkey was pressed.
// Used to reactivate that app right before posting ⌘V, so the paste lands in
// the intended text field instead of whatever has focus after our modal is
// dismissed.
let previousAppPid = null;

// Capture the foreground window/app before the popover steals focus. On mac
// this is a PID (AppleEvents); on Win an HWND; on X11 a window id; on Wayland
// null (no API). The opaque handle is passed back to platform.paste().
function captureFrontmostApp() {
  return platform.captureForegroundWindow();
}

// macOS-only helper kept for the mac paste flow inside platform.darwin; on other
// OSes focus restore happens inside platform.paste() via the saved handle.
function activateAppByPid(pid) {
  if (platform.activateAppByPid) return platform.activateAppByPid(pid);
  return Promise.resolve();
}

function positionUnderTray() {
  platform.positionPopover(win, { anchor: 'tray', tray });
}

function togglePopover() {
  if (!win) return;
  // Tray-click race: if a recent EXTERNAL blur (user clicked somewhere outside
  // the popover) auto-hid the window in the last 250ms, treat this tray click
  // as the close action and don't reopen.
  const justAutoClosed = (Date.now() - lastExternalHideAt) < 250;
  if (justAutoClosed && !win.isVisible()) return;
  if (win.isVisible()) {
    weTriggeredHide = true; // flag so the follow-up blur doesn't re-stamp
    win.hide();
  } else {
    // Capture the user's previously-active app BEFORE we steal focus, so
    // paste flows can reactivate it before posting ⌘V. (Same as the hotkey
    // path; without this, file paste lands in Finder.)
    captureFrontmostApp().then((pid) => { previousAppPid = pid; });
    setMode('list');
    win.webContents.send('mode:set', 'list');
    positionUnderTray();
    showWasActive = true;
    win.show();
    win.focus();
    popoverOpenedAt = Date.now();
    suppressBlurHideUntil = Math.max(
      suppressBlurHideUntil,
      popoverOpenedAt + POPOVER_OPEN_BLUR_GRACE_MS,
    );
  }
}

// Set when we hide the window ourselves; the blur that follows is internal,
// not a user-blur, so the blur handler should ignore it.
let weTriggeredHide = false;
// Timestamp of the most recent EXTERNAL blur-driven hide (user clicked outside
// the popover). Used to defeat the tray-click race in togglePopover().
let lastExternalHideAt = 0;

function positionAtCursor() {
  // Per-OS work-area math + Wayland no-op (compositor positions) in the platform
  // layer. X11/Windows anchor to cursor; Wayland centers via compositor.
  platform.positionPopover(win, { anchor: 'cursor', tray });
}

// ============================================================
// Tutorial / onboarding window
// ============================================================
let tutorialWin = null;

function createTutorialWindow() {
  // If one's already open, just focus it.
  if (tutorialWin && !tutorialWin.isDestroyed()) {
    tutorialWin.focus();
    return tutorialWin;
  }

  // Suspend the global hotkey while the tutorial is open. Otherwise the
  // OS-level globalShortcut eats ⌘⇧V before the tutorial window's renderer
  // can see it — which means pressing the hotkey opens the real popover
  // instead of triggering the in-tutorial confirmation.
  globalShortcut.unregisterAll();

  const cursorScreen = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { width: sw, height: sh } = cursorScreen.workAreaSize;
  // Big-enough modal to feel like a real onboarding moment, capped so it
  // doesn't dominate small displays.
  const w = Math.min(1100, Math.round(sw * 0.85));
  const h = Math.min(760, Math.round(sh * 0.85));

  tutorialWin = new BrowserWindow({
    width: w,
    height: h,
    x: cursorScreen.bounds.x + Math.round((sw - w) / 2),
    y: cursorScreen.bounds.y + Math.round((sh - h) / 2),
    title: 'Welcome to Restash',
    backgroundColor: '#1c1c1e',
    frame: false,             // no title bar, no traffic lights — one clean surface
    hasShadow: true,
    roundedCorners: true,
    minimizable: false,
    maximizable: false,
    resizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'tutorial-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  tutorialWin.loadFile('onboarding-fullscreen.html');
  tutorialWin.once('ready-to-show', () => tutorialWin.show());
  tutorialWin.on('closed', () => {
    tutorialWin = null;
    // Restore BOTH hotkeys now that the tutorial is gone. unregisterAll()
    // above killed the summon AND the QR shortcut — re-register each, or
    // ⌃⇧F stays dead until the user re-sets it in Settings.
    const s = readSettings();
    registerHotkeySlot('summon', s.hotkey || DEFAULT_HOTKEY);
    registerHotkeySlot('qr', s.qrHotkey || DEFAULT_QR_HOTKEY);
    if (isMac) registerHotkeySlot('clean', s.cleanHotkey || DEFAULT_CLEAN_HOTKEY);
  });
  return tutorialWin;
}

// ============================================================
// Stash edit window — separate BrowserWindow so the editor isn't
// cramped inside the menu-bar popover.
// ============================================================
let stashEditWin = null;

function createStashEditWindow(stashId) {
  if (stashEditWin && !stashEditWin.isDestroyed()) {
    stashEditWin.focus();
    return stashEditWin;
  }
  if (!stashId) return null;

  const cursorScreen = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const W = 480, H = 620;
  stashEditWin = new BrowserWindow({
    width: W,
    height: H,
    x: cursorScreen.bounds.x + Math.round((cursorScreen.workAreaSize.width - W) / 2),
    y: cursorScreen.bounds.y + Math.round((cursorScreen.workAreaSize.height - H) / 2),
    title: 'Edit stash',
    backgroundColor: '#1c1c1e',
    frame: false,
    hasShadow: true,
    roundedCorners: true,
    minimizable: false,
    maximizable: false,
    resizable: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'stash-edit-preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  stashEditWin.loadFile('stash-edit.html', { hash: stashId });
  stashEditWin.once('ready-to-show', () => stashEditWin.show());
  stashEditWin.on('closed', () => {
    stashEditWin = null;
    // Notify the main popover so it refreshes stash list + active items.
    if (win && !win.isDestroyed()) {
      win.webContents.send('stashes:changed');
    }
  });
  return stashEditWin;
}

async function togglePopoverAtCursor() {
  if (!win) return;
  // Any time the popover is already on-screen, treat the hotkey as "cycle
  // to the next stash" — applies to both the cursor grid AND the menu-bar
  // list. Close path is Esc / click-outside / tray-click.
  if (win.isVisible()) {
    win.webContents.send('stash:cycle', { direction: 1 });
    return;
  }
  // First press — capture which app was frontmost so we can paste back into it,
  // then open the grid at the user's last-active stash.
  previousAppPid = await captureFrontmostApp();

  setMode('grid');
  win.webContents.send('mode:set', 'grid');
  positionAtCursor();
  showWasActive = true;
  win.show();
  win.focus();
  popoverOpenedAt = Date.now();
  suppressBlurHideUntil = Math.max(
    suppressBlurHideUntil,
    popoverOpenedAt + POPOVER_OPEN_BLUR_GRACE_MS,
  );
}

// Track application active state for the popover blur handler. These fire when
// Restash as a whole gains/loses frontmost status (i.e. the user switches to or
// away from ANOTHER app) — NOT for focus moving between our own windows. That
// makes appIsActive the reliable "did focus leave Restash entirely" signal.
app.on('did-become-active', () => { appIsActive = true; });
app.on('did-resign-active',  () => { appIsActive = false; });

app.whenReady().then(() => {
  // Show in the Dock like a normal app. Forced at runtime so it's reliable even
  // if LaunchServices has a stale LSUIElement=true cached from an earlier build.
  if (process.platform === 'darwin' && app.dock) app.dock.show();

  // About panel (Apple menu → "About Restash").
  if (process.platform === 'darwin') {
    app.setAboutPanelOptions({
      applicationName: 'Restash',
      applicationVersion: app.getVersion(),
      copyright: 'Stash once, paste anywhere.',
      iconPath: path.join(__dirname, 'assets', 'brand', 'app', '512.png'),
    });
  }

  createWindow();

  // Open the tutorial on first launch only.
  if (!readSettings().onboarded) setTimeout(() => createTutorialWindow(), 600);

  const isMac = process.platform === 'darwin';

  // Build the tray/app context menu. Reused by the tray right-click AND the
  // app menu (so a missing tray on GNOME-without-tray never blocks any feature).
  const buildContextMenu = () => Menu.buildFromTemplate([
    { label: 'Open Restash', click: togglePopover },
    { type: 'separator' },
    { label: 'Decode QR…', click: () => decodeQRAndShowPreview() },
    ...awakeContextItems(isMac),
    { type: 'separator' },
    { label: 'Settings…', accelerator: isMac ? 'Cmd+,' : undefined, click: () => { togglePopover(); setTimeout(() => win?.webContents.send('open:settings'), 120); } },
    { label: 'Check for Updates…', click: () => win?.webContents.send('open:updates') },
    { label: 'Star on GitHub…', click: () => shell.openExternal('https://github.com/cooped-labs/restash') },
    { type: 'separator' },
    { label: 'Quit Restash', accelerator: 'CommandOrControl+Q', click: () => app.quit() },
  ]);

  tray = new Tray(createTrayIcon());
  tray.setToolTip('Restash');
  if (isMac) tray.setTitle(' Restash');
  // Left-click toggles the popover on every OS; right-click opens the context
  // menu on Win/Linux (mac uses left-click for the popover, menu via the icon).
  tray.on('click', togglePopover);
  tray.on('right-click', () => tray.popUpContextMenu(buildContextMenu()));

  if (isMac) {
    const { createProductionService } = require('./awake/darwin');
    awakeService = createProductionService({
      dir: path.join(app.getPath('userData'), 'awake'),
      bundleScript: path.join(__dirname, 'awake', 'recover.sh'),
      onStatus: applyAwakeChrome,
    });
    memoryPanel = createMemoryPanel();
    menuRamOn = readSettings().memoryMenuRam !== false;
    syncMenuRamWatch();
    awakeService.init().then((status) => {
      applyAwakeChrome(status);
      if (!awakeLaunchCommand) return null;
      return awakeService.handleCommand(awakeLaunchCommand).then((result) => {
        if (result && result.line) console.log(result.line);
      });
    }).catch((err) => {
      console.error('[Restash] Awake failed to start:', err && err.message ? err.message : err);
    });
    powerMonitor.on('resume', () => {
      if (awakeService) awakeService.powerTick().catch(() => {});
    });
  }

  // No-tray fallback (e.g. GNOME without AppIndicator): never tell the user to
  // install an extension. Instead the global-hotkey numpad is the primary
  // surface, and the same actions are always reachable from the app menu.
  if (isMac) {
    // The default View menu binds Command+R to Reload. Recycle uses that
    // shortcut, so the mac menu keeps edit and window and leaves R alone.
    try {
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        { role: 'windowMenu' },
      ]));
    } catch {}
  } else if (!isMac) {
    const appMenu = Menu.buildFromTemplate([
      {
        label: 'Restash',
        submenu: [
          { label: 'Open Restash', click: togglePopover },
          { label: 'Decode QR…', click: () => decodeQRAndShowPreview() },
          { type: 'separator' },
          { label: 'Settings…', click: () => { togglePopover(); setTimeout(() => win?.webContents.send('open:settings'), 120); } },
          { label: 'Check for Updates…', click: () => win?.webContents.send('open:updates') },
          { label: 'Star on GitHub…', click: () => shell.openExternal('https://github.com/cooped-labs/restash') },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
    ]);
    try { Menu.setApplicationMenu(appMenu); } catch {}
  }

  // Clicking the Dock icon opens/toggles the popover (same as tray click).
  // RES-43: openPopoverIfHidden() is idempotent (no hide-if-visible), so a
  // dock click while the popover is already open just brings focus, not close.
  app.on('activate', () => openPopoverIfHidden());

  // A second launch (Spotlight, double-click, `npm start`) is bounced by the
  // single-instance lock above — when it happens, surface THIS instance instead.
  app.on('second-instance', () => openPopoverIfHidden());

  // End-to-end QR flow: capture → decode → show in popover.
  // ============================================================
  // Spotlight Lens scan overlay — replaces `screencapture -i -s`.
  // Opens a fullscreen transparent window with a circular lens following
  // the cursor; on click we screencapture -R a small region around the
  // cursor and run that through the decoder.
  // ============================================================
  let scanOverlayWin = null;
  // Padding (in logical px) added to the lens diameter when computing the
  // capture rect — buys a little margin in case the QR's quiet-zone is tight.
  const SCAN_REGION_PAD = 24;

  function openScanOverlay() {
    if (scanOverlayWin && !scanOverlayWin.isDestroyed()) {
      scanOverlayWin.focus();
      return;
    }
    const cursorScreen = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const { x, y, width, height } = cursorScreen.bounds;
    scanOverlayWin = new BrowserWindow({
      x, y, width, height,
      transparent: true,
      frame: false,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      // 'normal' level + setAlwaysOnTop 'screen-saver' lets us sit above the
      // menu bar / Dock without taking app focus weirdly.
      backgroundColor: '#00000000',
      show: false,
      webPreferences: {
        preload: path.join(__dirname, 'qr-scan-overlay-preload.js'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    scanOverlayWin.setAlwaysOnTop(true, 'screen-saver');
    scanOverlayWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    scanOverlayWin.setIgnoreMouseEvents(false);
    scanOverlayWin.loadFile('qr-scan-overlay.html');
    scanOverlayWin.once('ready-to-show', () => {
      scanOverlayWin.show();
      scanOverlayWin.focus();
    });
    scanOverlayWin.on('closed', () => { scanOverlayWin = null; });
  }

  function closeScanOverlay() {
    if (scanOverlayWin && !scanOverlayWin.isDestroyed()) {
      scanOverlayWin.close();
    }
    scanOverlayWin = null;
  }

  ipcMain.handle('scan:cancel', () => {
    closeScanOverlay();
    return { ok: true };
  });

  // User clicked inside the lens. {x, y} are window-local logical pixels;
  // we translate to absolute screen coords using the overlay window's bounds,
  // then capture a small rect around that point with `screencapture -R`.
  ipcMain.handle('scan:capture', async (_e, { x, y, radius } = {}) => {
    if (!scanOverlayWin || scanOverlayWin.isDestroyed()) return { ok: false };
    const bounds = scanOverlayWin.getBounds();
    const r = Math.max(40, Math.min(360, Number(radius) || 80));
    const size = r * 2 + SCAN_REGION_PAD;
    const half = size / 2;
    const rectX = Math.round(bounds.x + (x || 0) - half);
    const rectY = Math.round(bounds.y + (y || 0) - half);
    const rect  = `${rectX},${rectY},${Math.round(size)},${Math.round(size)}`;

    // Close the overlay BEFORE capture so the dim mask isn't in the image.
    closeScanOverlay();
    await new Promise((r) => setTimeout(r, 80));

    // Non-macOS: use the bundled cross-platform path (desktopCapturer region
    // grab + zxing-wasm/jsQR decode) — no native helper, no screencapture.
    if (process.platform !== 'darwin') {
      const display = screen.getDisplayNearestPoint({ x: rectX, y: rectY });
      const cap = await platform.captureRegion({
        rect: { x: rectX, y: rectY, width: Math.round(size), height: Math.round(size) },
        displayId: display.id,
      });
      if (!cap.ok || !cap.pngBuffer) {
        showQRPreview({ ok: false, reason: 'capture-failed', message: 'Could not capture that area.' });
        return { ok: false };
      }
      const dec = await platform.decodeQR(cap.pngBuffer);
      if (!dec.ok || !dec.payload) {
        showQRPreview({ ok: false, reason: dec.reason === 'no-decoder' ? 'decode-failed' : 'no-qr', message: dec.reason === 'no-decoder' ? undefined : 'No QR code in that area. Try centring the lens directly over it.' });
        return { ok: false };
      }
      showQRPreview({ ok: true, ...detectQRType(dec.payload) });
      return { ok: true };
    }

    const { spawnSync } = require('node:child_process');
    const tmpPath = path.join(app.getPath('temp'), `restash-qr-${Date.now()}.png`);
    // macOS: -R<rect> region capture, -x silent, -o no shadow → Swift Vision decode.
    const cap = spawnSync('/usr/sbin/screencapture', ['-x', '-R' + rect, '-o', tmpPath]);
    if (cap.status !== 0 || !fs.existsSync(tmpPath)) {
      showQRPreview({ ok: false, reason: 'capture-failed', message: 'Could not capture that area.' });
      return { ok: false };
    }
    const helper = path.join(__dirname, 'bin', 'restash-decode-qr');
    const decode = spawnSync(helper, [tmpPath]);
    try { fs.unlinkSync(tmpPath); } catch {}
    if (decode.status === 2) {
      showQRPreview({ ok: false, reason: 'no-qr', message: 'No QR code in that area. Try centring the lens directly over it.' });
      return { ok: false };
    }
    if (decode.status !== 0) {
      showQRPreview({ ok: false, reason: 'decode-failed' });
      return { ok: false };
    }
    const payload = (decode.stdout || Buffer.alloc(0)).toString('utf8');
    showQRPreview({ ok: true, ...detectQRType(payload) });
    return { ok: true };
  });

  async function decodeQRAndShowPreview() {
    // Spotlight Lens overlay replaces the system region selector. The IPC
    // handlers above (`scan:capture` / `scan:cancel`) drive everything else.
    openScanOverlay();
  }

  async function _legacyDecodeQRAndShowPreview_unused() {
    const result = await runQRDecodeTest(); // shared decode helper

    if (!result.ok) {
      // Friendly inline feedback in the popover for non-cancellation failures.
      // Cancellation (Esc during region select) is silent — user knows.
      if (result.reason === 'cancelled') return;
      const reasonMsg = result.reason === 'no-qr'
        ? 'No QR code found in that area. Try a tighter selection.'
        : `Couldn't decode — ${result.reason || 'unknown error'}.`;
      showQRPreview({ ok: false, reason: result.reason, message: reasonMsg });
      return;
    }
    showQRPreview(result);
  }
  // Expose the QR trigger to the module-scope hotkey registrar via the
  // forward-reference variable declared at the top of this file.
  qrTrigger = decodeQRAndShowPreview;

  function showQRPreview(payload) {
    if (!win) return;
    setMode('qr');
    win.webContents.send('mode:set', 'qr');
    win.webContents.send('qr:result', payload);
    positionUnderTray();
    showWasActive = true;
    win.show();
    win.focus();
  }

  // Internal helper that does the actual capture + decode. Used by the tray
  // menu and (later) the global hotkey.
  async function runQRDecodeTest() {
    const tmpPath = path.join(app.getPath('temp'), `restash-qr-${Date.now()}.png`);
    const { spawnSync } = require('node:child_process');
    const cap = spawnSync('/usr/sbin/screencapture', ['-i', '-s', '-o', tmpPath]);
    if (cap.status !== 0) return { ok: false, reason: 'capture-failed' };
    if (!fs.existsSync(tmpPath)) return { ok: false, reason: 'cancelled' };
    const helper = path.join(__dirname, 'bin', 'restash-decode-qr');
    const decode = spawnSync(helper, [tmpPath]);
    try { fs.unlinkSync(tmpPath); } catch {}
    if (decode.status === 2) return { ok: false, reason: 'no-qr' };
    if (decode.status !== 0) return { ok: false, reason: 'decode-failed', code: decode.status };
    const payload = (decode.stdout || Buffer.alloc(0)).toString('utf8');
    return { ok: true, ...detectQRType(payload) };
  }

  // --- IPC: storage ---
  // ---------- File items ----------
  // Files saved to Restash live in userData/files/. We copy in on save so
  // items don't break if the user moves or deletes the source.
  const FILES_DIR = CLIP_FILES_DIR; // userData/files — shared with clip image capture

  function ensureFilesDir() {
    if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });
  }

  // Map common extensions to MIME types — kept minimal; we only need this to
  // pick the right icon in the UI and offer sensible share-sheet behavior.
  function guessMime(ext) {
    const e = ext.toLowerCase();
    const map = {
      '.pdf':  'application/pdf',
      '.png':  'image/png',  '.jpg': 'image/jpeg',  '.jpeg': 'image/jpeg',
      '.gif':  'image/gif',  '.webp': 'image/webp', '.svg':  'image/svg+xml',
      '.heic': 'image/heic',
      '.mp4':  'video/mp4',  '.mov':  'video/quicktime', '.webm': 'video/webm',
      '.mp3':  'audio/mpeg', '.wav':  'audio/wav',  '.m4a':  'audio/mp4',
      '.doc':  'application/msword',
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xls':  'application/vnd.ms-excel',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.ppt':  'application/vnd.ms-powerpoint',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.txt':  'text/plain', '.md': 'text/markdown',
      '.html': 'text/html',  '.htm': 'text/html',
      '.json': 'application/json',
      '.zip':  'application/zip',
    };
    return map[e] || 'application/octet-stream';
  }

  ipcMain.handle('file:pick', async () => {
    // The OS file dialog blurs Restash; suppress our auto-hide so the editor
    // stays open underneath while the user picks.
    suppressBlurHideUntil = Date.now() + 5 * 60_000;
    const parentWin = BrowserWindow.getFocusedWindow() || win;
    try {
      const result = await dialog.showOpenDialog(parentWin || undefined, {
        title: 'Choose file(s) to add',
        properties: ['openFile', 'multiSelections'],
        buttonLabel: 'Add',
      });
      if (result.canceled || !result.filePaths?.length) return null;
      // Return one entry per picked file. Renderer batch-creates items.
      return result.filePaths.map((p) => {
        try {
          const stat = fs.statSync(p);
          return {
            path: p,
            name: path.basename(p),
            size: stat.size,
            mime: guessMime(path.extname(p)),
          };
        } catch {
          return null;
        }
      }).filter(Boolean);
    } finally {
      // Reset the suppression once the dialog has returned.
      suppressBlurHideUntil = 0;
    }
  });

  // Copy the picked file into Restash's data dir. Returns the stored metadata.
  ipcMain.handle('file:add', async (_e, srcPath) => {
    if (typeof srcPath !== 'string' || !srcPath) return { ok: false, reason: 'bad-input' };
    try {
      const stat = fs.statSync(srcPath);
      if (stat.size > MAX_FILE_BYTES) {
        return {
          ok: false,
          reason: 'too-large',
          size: stat.size,
          originalName: path.basename(srcPath),
          limit: MAX_FILE_BYTES,
        };
      }
      ensureFilesDir();
      const ext = path.extname(srcPath);
      const base = path.basename(srcPath, ext);
      // Generate a stable on-disk name: <timestamp>_<safebase><ext>
      const safeBase = base.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60);
      const storedName = `${Date.now().toString(36)}_${safeBase}${ext}`;
      const destPath = path.join(FILES_DIR, storedName);
      fs.copyFileSync(srcPath, destPath);
      return {
        ok: true,
        storedPath: destPath,
        storedName,
        originalName: path.basename(srcPath),
        size: stat.size,
        mime: guessMime(ext),
      };
    } catch (err) {
      return { ok: false, reason: 'copy-failed', error: err.message };
    }
  });

  // Open a stored file in its default app (preview/edit). Used by the editor's
  // "Open" button on the picked-file zone.
  ipcMain.handle('file:open', (_e, storedPath) => {
    if (typeof storedPath === 'string' && storedPath) shell.openPath(storedPath);
    return { ok: true };
  });

  // Reveal in Finder.
  ipcMain.handle('file:reveal', (_e, storedPath) => {
    if (typeof storedPath === 'string' && storedPath) shell.showItemInFolder(storedPath);
    return { ok: true };
  });

  // Save a BY-REFERENCE recent (e.g. a copied video kept by path, never copied
  // into the vault) to the user's Downloads folder, on demand. De-duplicates the
  // filename if one already exists ("name.ext" → "name (1).ext"). Returns
  // { ok, savedPath } or { ok:false, reason }.
  ipcMain.handle('file:saveCopy', async (_e, srcPath) => {
    if (typeof srcPath !== 'string' || !srcPath) return { ok: false, reason: 'bad-input' };
    try {
      const stat = fs.statSync(srcPath);
      if (!stat.isFile()) return { ok: false, reason: 'not-a-file' };
      const downloads = app.getPath('downloads');
      fs.mkdirSync(downloads, { recursive: true });
      const ext = path.extname(srcPath);
      const base = path.basename(srcPath, ext);
      let dest = path.join(downloads, `${base}${ext}`);
      let n = 1;
      while (fs.existsSync(dest)) {
        dest = path.join(downloads, `${base} (${n})${ext}`);
        n += 1;
      }
      fs.copyFileSync(srcPath, dest);
      return { ok: true, savedPath: dest };
    } catch (err) {
      return { ok: false, reason: 'copy-failed', error: err.message };
    }
  });

  ipcMain.handle('items:load', () => readStore());
  ipcMain.handle('items:save', (e, items) => {
    // writeStore is synchronous, so concurrent items:save IPCs from the popover
    // and the stash-edit window are already serialized in the main process —
    // no interleaved/torn write. To stop last-writer-wins CLOBBER of the other
    // window's stale in-memory view, broadcast the change so each non-sending
    // window reloads from disk after a save.
    writeStore(items);
    const senderId = e.sender && e.sender.id;
    for (const w of [win, stashEditWin]) {
      if (w && !w.isDestroyed() && w.webContents.id !== senderId) {
        w.webContents.send('items:changed');
      }
    }
    return true;
  });

  // --- IPC: clipboard / external ---
  ipcMain.handle('clipboard:write', (_e, text) => {
    restashWriteClipboard(String(text ?? ''));
    return true;
  });
  ipcMain.handle('shell:open', (_e, url) => shell.openExternal(String(url)));

  // Scan the standard app folders for .app bundles → [{ name, path }].
  function scanInstalledApps() {
    const dirs = [
      '/Applications',
      '/Applications/Utilities',
      '/System/Applications',
      '/System/Applications/Utilities',
      path.join(os.homedir(), 'Applications'),
    ];
    const apps = [];
    const seen = new Set();
    for (const dir of dirs) {
      let entries = [];
      try { entries = fs.readdirSync(dir); } catch { continue; }
      for (const e of entries) {
        if (!e.endsWith('.app')) continue;
        const name = e.slice(0, -4);
        if (seen.has(name)) continue;
        seen.add(name);
        apps.push({ name, path: path.join(dir, e) });
      }
    }
    apps.sort((a, b) => a.name.localeCompare(b.name));
    return apps;
  }

  // --- IPC: installed / running apps ---
  // mac scans /Applications (scanInstalledApps); other OSes return the running
  // process / window-owner list via the platform layer (we don't crawl the
  // Windows registry or rely on PATH tools).
  ipcMain.handle('apps:list', () => {
    if (process.platform === 'darwin') return scanInstalledApps();
    try { return platform.listRunningApps(); } catch { return []; }
  });

  // Run an AppleScript via osascript, async (never blocks the main process).
  // Resolves the stdout string, or null on any error / timeout / denial.
  const runOsa = (script, timeout = 8000) => new Promise((resolve) => {
    try {
      execFile('/usr/bin/osascript', ['-e', script], { timeout }, (err, stdout) => {
        resolve(err ? null : String(stdout || ''));
      });
    } catch { resolve(null); }
  });

  // Browsers whose tab list we can read (Chromium family + Safari share the
  // windows→tabs→URL shape). Firefox/Arc don't expose tabs → captured as apps.
  const BROWSERS = ['Safari', 'Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Vivaldi', 'Opera'];
  const CAPTURE_EXCLUDE = new Set([
    'Restash', 'Electron', 'Finder', 'System Events', 'loginwindow', 'Dock',
    'SystemUIServer', 'Control Center', 'Control Centre', 'Notification Center',
    'NotificationCenter', 'Spotlight', 'WindowManager', 'Window Server',
    'TextInputMenuAgent', 'universalaccessd',
  ]);

  // AppleScript reading a browser's windows → "##WIN##<title>" then its tab URLs.
  // Title is best-effort (needs the active tab); tabs are captured regardless.
  const windowTabsScript = (name) => {
    const safe = name.replace(/[^A-Za-z0-9 .]/g, '');
    const titleExpr = safe === 'Safari' ? 'name of w' : 'title of active tab of w';
    return `if application "${safe}" is running then
  set out to ""
  tell application "${safe}"
    repeat with w in windows
      set wt to ""
      try
        set wt to (${titleExpr})
      end try
      set out to out & "##WIN##" & wt & linefeed
      try
        repeat with t in tabs of w
          set out to out & (URL of t) & linefeed
        end repeat
      end try
    end repeat
  end tell
  return out
else
  return ""
end if`;
  };
  // Parse the ##WIN## stream into [{ title, urls }].
  const parseWindows = (out) => {
    const windows = [];
    let cur = null;
    for (const raw of String(out || '').split('\n')) {
      const line = raw.replace(/\r$/, '');
      if (line.startsWith('##WIN##')) {
        cur = { title: line.slice(7).trim(), urls: [] };
        windows.push(cur);
      } else if (cur && /^https?:\/\//i.test(line.trim())) {
        cur.urls.push(line.trim());
      }
    }
    return windows;
  };
  const titleMatch = (a, b) => {
    const x = String(a || '').trim().toLowerCase();
    const y = String(b || '').trim().toLowerCase();
    if (!x || !y) return false;
    return x === y || x.includes(y) || y.includes(x);
  };
  // Windows on the current desktop, via the platform layer (mac Swift helper /
  // Windows EnumWindows / X11 _NET_CLIENT_LIST). Wayland returns [] (hard OS
  // restriction — capabilities().canListWindows is false there).
  const currentDesktopWindows = () => {
    try { return platform.listWindows('desktop'); } catch { return Promise.resolve([]); }
  };

  // --- IPC: capture the workspace (open browser tabs + running apps) ---
  // scope 'desktop' = only what's on the current Desktop/Space (via the window
  // helper); 'all' = every running foreground app + all open tabs (machine-wide).
  // Returns { sites: [url…], apps: [{ name, path }], scope }. Browser tabs are
  // read by AppleScript (guarded by `is running`, never launches a closed app);
  // a browser whose tabs we captured isn't also listed as an app.
  ipcMain.handle('env:capture', async (_e, scopeArg) => {
    const scope = scopeArg === 'desktop' ? 'desktop' : 'all';
    const result = { sites: [], apps: [], scope };
    const seenUrl = new Set();
    const capturedBrowsers = new Set();

    // Decide which apps + browsers to consider for this scope.
    let appNames = [];
    let candidateBrowsers = BROWSERS.slice();
    let desktopWindows = [];
    if (scope === 'desktop') {
      desktopWindows = await currentDesktopWindows();
      appNames = [...new Set(desktopWindows.map((w) => w.owner).filter(Boolean))];
      candidateBrowsers = BROWSERS.filter((b) => appNames.includes(b));
    } else {
      const namesOut = await runOsa(
        'tell application "System Events" to get name of every process whose background only is false',
        5000,
      );
      appNames = namesOut ? namesOut.split(',').map((s) => s.trim()).filter(Boolean) : [];
    }

    // Read tabs from the candidate browsers.
    for (const name of candidateBrowsers) {
      const out = await runOsa(windowTabsScript(name), 8000);
      if (out == null) continue; // not running, denied, or timed out
      let windows = parseWindows(out);
      if (scope === 'desktop') {
        const onScreen = desktopWindows
          .filter((w) => w.owner === name)
          .map((w) => (w.title || '').trim())
          .filter(Boolean);
        // Scope tabs to this Desktop's windows by title. If titles are
        // unavailable (no Screen Recording), keep all the browser's tabs.
        if (onScreen.length) {
          windows = windows.filter((win) => onScreen.some((t) => titleMatch(t, win.title)));
        }
      }
      let got = 0;
      for (const win of windows) {
        for (const u of win.urls) {
          if (seenUrl.has(u)) continue;
          seenUrl.add(u);
          result.sites.push(u);
          got++;
        }
      }
      if (got > 0) capturedBrowsers.add(name);
    }

    // Apps = candidate app names minus captured browsers + excluded system UI.
    const appMap = new Map(scanInstalledApps().map((a) => [a.name, a.path]));
    const seenApp = new Set();
    for (const name of appNames) {
      if (CAPTURE_EXCLUDE.has(name)) continue;
      if (capturedBrowsers.has(name)) continue; // its tabs already represent it
      if (seenApp.has(name)) continue;
      seenApp.add(name);
      result.apps.push({ name, path: appMap.get(name) || '' });
    }
    return result;
  });

  // --- IPC: open an Environment (a set of sites + apps) in one shot ---
  // Sites: 'window' mode = one `open` call with every URL → tabs in one browser
  // window; 'separate' = `open -n` per URL → a new window each. Apps: launched
  // by bundle path (or by name as a fallback).
  ipcMain.handle('env:open', (_e, env) => {
    const targets = Array.isArray(env?.targets) ? env.targets : [];
    const urlMode = env?.urlMode === 'separate' ? 'separate' : 'window';

    const normalizeUrl = (u) => {
      const s = String(u || '').trim();
      if (!s) return '';
      if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
      return 'https://' + s;
    };

    const apps  = targets.filter((t) => t && t.type === 'app');
    const sites = targets.filter((t) => t && t.type === 'site' && (t.value || '').trim());

    // Launch apps first (so browsers aren't stealing focus mid-launch) via the
    // per-OS launcher (open -a / shell.openPath / .desktop Exec — never gtk-launch).
    for (const a of apps) { try { platform.launchApp(a); } catch {} }

    // Group sites by Chrome profile dir; '' = default browser / last profile.
    // The platform layer decides whether to use the per-OS Chrome binary or
    // fall back to the default browser via shell.openExternal.
    const byProfile = new Map();
    for (const t of sites) {
      const url = normalizeUrl(t.value);
      if (!url) continue;
      const prof = String(t.profile || '').trim();
      if (!byProfile.has(prof)) byProfile.set(prof, []);
      byProfile.get(prof).push(url);
    }
    try { platform.openSites(byProfile, { separate: urlMode === 'separate' }); } catch {}
    return { ok: true };
  });

  // Per-site Chrome profile picker — forwards to the platform implementation
  // (getChromeProfiles is exported by darwin/win32/linux). Renderer gates the
  // profile dropdown on a non-empty list, so a missing handler made it dead.
  ipcMain.handle('chrome:profiles', () => {
    try { return platform.getChromeProfiles ? platform.getChromeProfiles() : []; }
    catch { return []; }
  });

  ipcMain.handle('qr:dataurl', (_e, text) => QRCode.toDataURL(String(text ?? ''), {
    errorCorrectionLevel: 'H',
    margin: 1,
    width: 320,
    color: { dark: '#000000', light: '#ffffff' },
  }));

  // --- IPC: share an item ---
  // macOS shows the native NSSharingServicePicker (via the committed Swift
  // helper, routed through platform.share). On Win/Linux there is no native
  // share sheet, so platform.share returns { fallback: true } and the renderer
  // shows an in-app Copy / Open URL / Reveal file / Email action set (all via
  // already-cross-platform Electron shell APIs — zero new native deps).
  ipcMain.handle('share:item', (e, { text, url, filePath, filePaths, label, iconPath } = {}) => {
    return platform.share(
      { text, url, filePath, filePaths, label, iconPath },
      {
        beforeShare: () => {
          // Suppress blur-hide + drop window level so the system picker floats above.
          suppressBlurHideUntil = Date.now() + 60_000;
          if (win) win.setAlwaysOnTop(false);
        },
        afterShare: () => {
          suppressBlurHideUntil = 0;
          if (win) win.setAlwaysOnTop(true, 'pop-up-menu');
        },
      }
    );
  });

  // --- IPC: window control ---
  ipcMain.handle('window:hide', () => {
    if (win) win.hide();
  });

  // --- IPC: row right-click menu. Renderer passes the item id; main returns
  // the chosen action, which the renderer then dispatches. ---
  ipcMain.handle('row:menu', (e, item) => new Promise((resolve) => {
    const template = [
      { label: 'Paste',           click: () => resolve('paste') },
      { label: 'Show QR code',    click: () => resolve('qr') },
      { type: 'separator' },
      { label: 'Edit…',           click: () => resolve('edit') },
      { label: item?.pinned ? 'Unpin' : 'Pin', click: () => resolve(item?.pinned ? 'unpin' : 'pin') },
      { type: 'separator' },
      { label: 'Delete',          click: () => resolve('delete') },
    ];
    const menu = Menu.buildFromTemplate(template);
    menu.popup({ window: win, callback: () => resolve(null) });
  }));

  // --- IPC: accessibility (mac TCC; on Win/Linux there is no TCC — return true
  // so the renderer's mac-only banner never blocks. Win/Linux use capability
  // checks + the one-time OS-permission explainer instead). ---
  ipcMain.handle('accessibility:check', (_e, prompt = false) => {
    if (process.platform !== 'darwin') return true;
    return systemPreferences.isTrustedAccessibilityClient(!!prompt);
  });
  ipcMain.handle('accessibility:open', () => {
    if (process.platform === 'darwin') {
      shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
    }
  });

  // --- IPC: platform capabilities — drives renderer UI degradation
  // (Paste vs Copy, hide native Share, one-time OS-permission explainer,
  // "use the tray/launcher" banner). Permission != install. ---
  ipcMain.handle('platform:capabilities', () => {
    try { return platform.capabilities(); } catch { return null; }
  });
  // Accelerator → human label, per OS (Ctrl/Alt/Shift vs ⌘/⌃/⇧).
  ipcMain.handle('platform:formatAccel', (_e, accel) => {
    try { return platform.formatAccelerator(accel); } catch { return String(accel || ''); }
  });

  // --- IPC: paste value into whichever app had focus before the popover opened ---
  // Site preview + heuristic safety flags for a QR-decoded URL. Renderer
  // calls this AFTER the popover is shown so the loading skeleton can render
  // first; the result re-renders the preview block.
  ipcMain.handle('qr:fetch-site-meta', async (_e, url) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      return { ok: false, reason: 'bad-url' };
    }
    try {
      const { meta, flags } = await fetchSiteMeta(url);
      return { ok: true, meta, flags };
    } catch (err) {
      return { ok: false, reason: 'fetch-failed', error: err.message };
    }
  });

  ipcMain.handle('qr:capture-and-decode', async () => {
    // Non-macOS: bundled cross-platform full-display grab + zxing-wasm/jsQR
    // decode (no screencapture, no Swift Vision). The lens overlay drives the
    // precise region path (scan:capture); this whole-screen variant is a
    // fallback used by the tray "Decode QR" entry.
    if (process.platform !== 'darwin') {
      const cap = await platform.captureRegion({});
      if (!cap.ok || !cap.pngBuffer) return { ok: false, reason: 'capture-failed' };
      const dec = await platform.decodeQR(cap.pngBuffer);
      if (!dec.ok || !dec.payload) return { ok: false, reason: dec.reason === 'no-decoder' ? 'decode-failed' : 'no-qr' };
      return { ok: true, ...detectQRType(dec.payload) };
    }

    const tmpPath = path.join(app.getPath('temp'), `restash-qr-${Date.now()}.png`);
    const { spawnSync } = require('node:child_process');

    // macOS: region selection screenshot then Swift Vision decode.
    const cap = spawnSync('/usr/sbin/screencapture', ['-i', '-s', '-o', tmpPath]);
    if (cap.status !== 0) return { ok: false, reason: 'capture-failed' };
    if (!fs.existsSync(tmpPath)) return { ok: false, reason: 'cancelled' };

    const helper = path.join(__dirname, 'bin', 'restash-decode-qr');
    const decode = spawnSync(helper, [tmpPath]);
    try { fs.unlinkSync(tmpPath); } catch {}

    if (decode.status === 2) return { ok: false, reason: 'no-qr' };
    if (decode.status !== 0) return { ok: false, reason: 'decode-failed', code: decode.status };

    const payload = (decode.stdout || Buffer.alloc(0)).toString('utf8');
    return { ok: true, ...detectQRType(payload) };
  });

  ipcMain.handle('paste:active', async (_e, payload) => {
    // Accept either a plain string (legacy: text-paste) or an object
    // `{ text?, filePath? }` (new: file-paste support). File paste uses a
    // small Swift helper that writes a real NSURL to NSPasteboard so ⌘V in
    // Finder/Mail/Slack behaves correctly.
    let text = null;
    let filePaths = [];
    if (typeof payload === 'string') {
      text = payload;
    } else if (payload && typeof payload === 'object') {
      if (typeof payload.text === 'string') text = payload.text;
      if (Array.isArray(payload.filePaths)) {
        filePaths = payload.filePaths.filter((p) => typeof p === 'string' && p);
      } else if (typeof payload.filePath === 'string') {
        // Back-compat: single filePath also accepted.
        filePaths = [payload.filePath];
      }
    }
    if (!text && !filePaths.length) return { ok: false, reason: 'bad-input' };

    return platform.paste(
      { text, filePaths, targetWindow: previousAppPid },
      {
        hideApp: () => {
          if (win && win.isVisible()) win.hide();
          if (process.platform === 'darwin') app.hide();
        },
        // Route every clipboard write the paste path makes (the injected value
        // AND the snapshot it restores) through the own-write ring so the
        // watcher doesn't re-capture pasted items as duplicate "recents".
        markOwnWrite: (payload) => recordOwnWrite(payload),
      }
    );
  });

  // Global hotkey: summon the popover at the cursor location.
  // Load user-saved hotkey, fall back to default if unset or in-use.
  const settings = readSettings();
  let attempt = tryRegisterHotkey(settings.hotkey || DEFAULT_HOTKEY);
  if (!attempt.ok && settings.hotkey !== DEFAULT_HOTKEY) {
    console.warn(`[Restash] Saved hotkey ${settings.hotkey} unavailable — falling back to default ${DEFAULT_HOTKEY}.`);
    attempt = tryRegisterHotkey(DEFAULT_HOTKEY);
  }
  if (!attempt.ok) {
    console.warn(`[Restash] No global hotkey could be registered. Open the menu bar icon instead.`);
  }
  // QR-decoder hotkey — independent slot, separately customizable.
  let qrAttempt = registerHotkeySlot('qr', settings.qrHotkey || DEFAULT_QR_HOTKEY);
  if (!qrAttempt.ok && settings.qrHotkey !== DEFAULT_QR_HOTKEY) {
    console.warn(`[Restash] Saved QR hotkey ${settings.qrHotkey} unavailable — falling back to ${DEFAULT_QR_HOTKEY}.`);
    qrAttempt = registerHotkeySlot('qr', DEFAULT_QR_HOTKEY);
  }
  if (!qrAttempt.ok) {
    console.warn(`[Restash] QR hotkey couldn't be registered. Use the tray menu's "Decode QR…" item.`);
  }

  async function runMemoryClean() {
    if (!memoryPanel) {
      return { supported: false, removedBytes: 0, message: 'Disk clean did not finish.' };
    }
    if (memoryCleanBusy) {
      return { ok: false, busy: true, removedBytes: 0, message: 'A clean is already running.' };
    }
    memoryCleanBusy = true;
    try {
      const result = await memoryPanel.cleanDisk();
      if (memoryAuto) memoryAuto.noteClean();
      return result;
    } finally {
      memoryCleanBusy = false;
      refreshMenuRam();
    }
  }

  // A tap steps: open Restash, then Memory, then recycle. Holding the shortcut
  // recycles on this press. The window stays put until that choice is made.
  function showListForRecycle(memoryPage) {
    const wasVisible = win.isVisible();
    const opened = !wasVisible || currentMode !== 'list';
    if (opened) {
      if (!wasVisible) captureFrontmostApp().then((pid) => { previousAppPid = pid; });
      setMode('list');
      win.webContents.send('mode:set', 'list');
      if (!wasVisible) {
        openMenuOnMemory = !!memoryPage;
        positionUnderTray();
        showWasActive = true;
        win.show();
        win.focus();
        popoverOpenedAt = Date.now();
        suppressBlurHideUntil = Math.max(
          suppressBlurHideUntil,
          popoverOpenedAt + POPOVER_OPEN_BLUR_GRACE_MS,
        );
      }
    }
    return opened;
  }

  function armRecycleHoldRelease(groups, token) {
    const untilUp = async () => {
      if (recycleHold !== token) return;
      const still = await chordHeld(groups);
      if (recycleHold !== token) return;
      if (still === true) {
        setTimeout(untilUp, 40);
        return;
      }
      recycleHold = null;
    };
    setTimeout(untilUp, 40);
  }

  function watchRecycleHold(accel) {
    if (recycleHold) return;
    if (process.platform !== 'darwin') {
      const opened = showListForRecycle();
      win.webContents.send('memory:hotkey', { opened });
      return;
    }
    const groups = keyGroupsForAccel(accel);
    if (!groups) {
      const opened = showListForRecycle();
      win.webContents.send('memory:hotkey', { opened });
      return;
    }
    const started = Date.now();
    const token = {};
    recycleHold = token;
    const tick = async () => {
      if (recycleHold !== token) return;
      if (!win || win.isDestroyed()) {
        recycleHold = null;
        return;
      }
      const held = await chordHeld(groups);
      if (recycleHold !== token) return;
      const action = nextHoldAction({ elapsed: Date.now() - started, held });
      if (action === 'wait') {
        setTimeout(tick, 32);
        return;
      }
      const opened = showListForRecycle(action === 'recycle');
      if (action === 'recycle') win.webContents.send('memory:hotkey', { hold: true });
      else win.webContents.send('memory:hotkey', { opened });
      armRecycleHoldRelease(groups, token);
    };
    setTimeout(tick, 32);
  }

  cleanTrigger = () => {
    if (!win || win.isDestroyed() || !memoryPanel) return;
    watchRecycleHold(currentCleanHotkey);
  };
  if (isMac) {
    let cleanAttempt = registerHotkeySlot('clean', settings.cleanHotkey || DEFAULT_CLEAN_HOTKEY);
    if (!cleanAttempt.ok && settings.cleanHotkey !== DEFAULT_CLEAN_HOTKEY) {
      console.warn(`[Restash] Saved recycle hotkey ${settings.cleanHotkey} unavailable, falling back to ${DEFAULT_CLEAN_HOTKEY}.`);
      cleanAttempt = registerHotkeySlot('clean', DEFAULT_CLEAN_HOTKEY);
    }
    if (!cleanAttempt.ok) {
      console.warn('[Restash] Recycle hotkey could not be registered. Press it while Restash is open.');
    }
    memoryAuto = createAutoClean({
      sample: () => memoryPanel.reading(),
      clean: () => runMemoryClean(),
      readThreshold: () => readSettings().memoryAutoBytes,
      onResult: (result) => {
        if (win && !win.isDestroyed()) win.webContents.send('memory:auto-result', result);
      },
    });
    memoryAuto.start();
  }

  // Settings IPC
  ipcMain.handle('settings:load', () => ({
    ...readSettings(),
    currentHotkey,
    currentQRHotkey,
    currentCleanHotkey,
    cleanHotkeyOn: globalShortcut.isRegistered(currentCleanHotkey),
  }));

  // ── Clipboard memory IPC (RES-11) ──────────────────────────────────────
  ipcMain.handle('clipboardHistory:load', () => {
    ensureClipHistoryLoaded();
    return clipHistory;
  });
  ipcMain.handle('clipboardHistory:remove', (_e, id) => {
    ensureClipHistoryLoaded();
    clipHistory = clipHistory.filter((it) => it.id !== id);
    scheduleClipHistoryWrite();
    broadcastClipHistory();
    return clipHistory;
  });
  ipcMain.handle('clipboardHistory:clear', () => {
    ensureClipHistoryLoaded();
    clipHistory = [];
    // Wipe: remove the on-disk history entirely (also cancel any pending write
    // so it can't recreate the file). This is the app's clipboard-data reset.
    if (clipWriteTimer) { clearTimeout(clipWriteTimer); clipWriteTimer = null; }
    try { fs.unlinkSync(CLIPBOARD_HISTORY_FILE); } catch {}
    broadcastClipHistory();
    return clipHistory;
  });
  ipcMain.handle('clipboardHistory:setMax', (_e, n) => {
    let max = parseInt(n, 10);
    if (!Number.isFinite(max) || max < 0) max = 0;
    const s = readSettings();
    s.clipboardHistoryMax = max;
    writeSettings(s);
    ensureClipHistoryLoaded();
    if (max === 0) {
      // Off — stop capturing. History on disk is left intact; the renderer
      // simply hides the section. (Use "Clear history" to wipe it.)
    } else {
      trimClipHistory(max);
      scheduleClipHistoryWrite();
    }
    syncClipboardWatcher();
    broadcastClipHistory();
    return { ok: true, max };
  });

  // Load history into memory and start the watcher per the saved setting.
  ensureClipHistoryLoaded();
  syncClipboardWatcher();

  // The add/edit-item modal needs more room than the list. While it's open,
  // grow the window to SIZE_EDITOR — but never below the user's current list
  // size — then restore the focused mode's size on close.
  ipcMain.handle('awake:status', () => (
    awakeService ? awakeService.getStatus() : { supported: false }
  ));
  ipcMain.handle('awake:setup', async () => {
    if (!awakeService) return { ok: false, supported: false, message: 'Awake runs on macOS.' };
    // The admin password dialog steals focus. Without this the popover hides
    // out from under the prompt.
    suppressBlurHideUntil = Date.now() + 3 * 60_000;
    try { return await awakeService.setup(); }
    finally { suppressBlurHideUntil = 0; }
  });
  ipcMain.handle('awake:start', (_e, seconds) => (
    awakeService ? awakeService.startSession(seconds) : { ok: false, message: 'Awake runs on macOS.' }
  ));
  ipcMain.handle('awake:extend', (_e, seconds) => (
    awakeService ? awakeService.extendSession(seconds) : { ok: false, message: 'Awake runs on macOS.' }
  ));
  ipcMain.handle('awake:end', () => (
    awakeService ? awakeService.endSession('user') : { ok: true, allowQuit: true, line: 'idle' }
  ));
  ipcMain.handle('awake:config', (_e, partial) => (
    awakeService ? awakeService.setConfig(partial || {}) : { ok: false, message: 'Awake runs on macOS.' }
  ));
  ipcMain.handle('awake:remove-setup', () => (
    awakeService ? awakeService.removeSetup() : { ok: false, message: 'Awake runs on macOS.' }
  ));
  ipcMain.handle('memory:status', () => (
    memoryPanel ? memoryPanel.sample() : { supported: false }
  ));
  ipcMain.handle('memory:clean', () => runMemoryClean());
  ipcMain.handle('memory:auto', (_e, bytes) => {
    const s = readSettings();
    s.memoryAutoBytes = normalizeAutoBytes(bytes);
    writeSettings(s);
    return { ok: true, memoryAutoBytes: s.memoryAutoBytes };
  });
  ipcMain.handle('memory:menu', (_e, on) => {
    const s = readSettings();
    s.memoryMenuRam = on !== false;
    menuRamOn = s.memoryMenuRam;
    writeSettings(s);
    syncMenuRamWatch();
    return { ok: true, memoryMenuRam: s.memoryMenuRam };
  });
  ipcMain.handle('memory:activity', (_e, detail) => {
    const on = !!(detail && detail.on);
    setMenuActivity(on, !!(detail && detail.reduce));
    return { ok: true, on };
  });
  ipcMain.handle('memory:quit', async (_e, rowId) => {
    if (!memoryPanel) return { supported: false };
    // The first Quit can raise the Automation prompt. Hold the popover open
    // the same way Awake holds it for the password dialog.
    suppressBlurHideUntil = Date.now() + 3 * 60_000;
    try { return await memoryPanel.quit(rowId); }
    finally { suppressBlurHideUntil = 0; }
  });
  ipcMain.handle('memory:force-quit', (_e, rowId) => (
    memoryPanel ? memoryPanel.forceQuit(rowId) : { supported: false }
  ));
  ipcMain.handle('awake:panel', (_e, open) => {
    if (!win) return;
    const base = cardSize(currentMode === 'grid' ? 'grid' : 'list');
    const size = open
      ? { width: Math.max(base.width, 320), height: Math.max(base.height, 420) }
      : base;
    const cur = win.getBounds();
    const width = size.width + SHADOW_PAD * 2;
    const height = size.height + SHADOW_PAD * 2;
    const x = currentMode === 'grid' ? cur.x : (cur.x + cur.width - width);
    win.setBounds({ x, y: cur.y, width, height }, false);
  });

  ipcMain.handle('editor:window', (_e, open) => {
    if (!win) return;
    let size;
    if (open) {
      const list = cardSize('list');
      size = {
        width:  Math.max(list.width,  SIZE_EDITOR.width),
        height: Math.max(list.height, SIZE_EDITOR.height),
      };
    } else {
      size = cardSize(currentMode);
    }
    const cur = win.getBounds();
    win.setBounds({
      x: cur.x, y: cur.y,
      width:  size.width  + SHADOW_PAD * 2,
      height: size.height + SHADOW_PAD * 2,
    }, false);
  });

  // Live resize from the in-window drag handles (and the Settings presets).
  // payload: { mode:'list'|'grid', width, height, commit }. The window only
  // physically resizes for the mode that's on screen; the other mode's size
  // is just persisted, taking effect next time it opens.
  ipcMain.handle('window:resize', (_e, payload = {}) => {
    if (!win) return null;
    const mode = payload.mode === 'grid' ? 'grid' : 'list';
    const bounds = mode === 'grid' ? GRID_BOUNDS : MENU_BOUNDS;
    const card = clampCard({ width: payload.width, height: payload.height }, bounds);

    if (payload.commit) {
      const s = readSettings();
      if (mode === 'grid') s.gridSize = card; else s.menuSize = card;
      writeSettings(s);
    }
    if (mode === currentMode) {
      const winW = card.width  + SHADOW_PAD * 2;
      const winH = card.height + SHADOW_PAD * 2;
      const cur = win.getBounds();
      // list keeps its top-RIGHT corner fixed (tray sits near the right edge);
      // grid keeps its top-LEFT corner fixed (anchored at the cursor).
      let x = mode === 'list' ? (cur.x + cur.width - winW) : cur.x;
      let y = cur.y;
      const wa = screen.getDisplayNearestPoint({ x: cur.x, y: cur.y }).workArea;
      x = Math.max(wa.x, Math.min(x, wa.x + wa.width - winW));
      win.setBounds({ x, y, width: winW, height: winH }, false);
    }
    return card;
  });
  ipcMain.handle('qrHotkey:set', (_e, accel) => {
    const result = registerHotkeySlot('qr', String(accel || '').trim());
    if (result.ok) {
      const s = readSettings();
      s.qrHotkey = result.hotkey;
      writeSettings(s);
    }
    return result;
  });
  ipcMain.handle('qrHotkey:reset', () => {
    const result = registerHotkeySlot('qr', DEFAULT_QR_HOTKEY);
    if (result.ok) {
      const s = readSettings();
      s.qrHotkey = DEFAULT_QR_HOTKEY;
      writeSettings(s);
    }
    return result;
  });
  ipcMain.handle('cleanHotkey:set', (_e, accel) => {
    const result = registerHotkeySlot('clean', String(accel || '').trim());
    if (result.ok) {
      const s = readSettings();
      s.cleanHotkey = result.hotkey;
      writeSettings(s);
    }
    return result;
  });
  ipcMain.handle('cleanHotkey:reset', () => {
    const result = registerHotkeySlot('clean', DEFAULT_CLEAN_HOTKEY);
    if (result.ok) {
      const s = readSettings();
      s.cleanHotkey = DEFAULT_CLEAN_HOTKEY;
      writeSettings(s);
    }
    return result;
  });
  ipcMain.handle('theme:set', (_e, theme) => {
    const t = theme === 'dark' ? 'dark' : 'light';
    const s = readSettings();
    s.theme = t;
    writeSettings(s);
    return { ok: true, theme: t };
  });
  ipcMain.handle('tutorial:complete', () => {
    const s = readSettings();
    s.onboarded = true;
    writeSettings(s);
    if (tutorialWin && !tutorialWin.isDestroyed()) tutorialWin.close();
    return { ok: true };
  });

  // ---------- Stash CRUD ----------
  // Stashes live in settings.json as a flat array of { id, name }. Items
  // reference them by id via item.stashIds (an array — items can belong to
  // multiple stashes). The "All" stash is virtual and never stored.
  ipcMain.handle('stash:list',   () => readSettings().stashes || []);
  ipcMain.handle('stash:create', (_e, name) => {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, reason: 'empty-name' };
    const s = readSettings();
    s.stashes = s.stashes || [];
    if (s.stashes.some((x) => x.name.toLowerCase() === clean.toLowerCase())) {
      return { ok: false, reason: 'duplicate-name' };
    }
    const id = 's_' + Math.random().toString(36).slice(2, 10);
    const stash = { id, name: clean, createdAt: Date.now(), pinnedItemIds: [] };
    s.stashes.push(stash);
    writeSettings(s);
    return { ok: true, stash };
  });
  ipcMain.handle('stash:rename', (_e, { id, name }) => {
    const clean = String(name || '').trim();
    if (!clean) return { ok: false, reason: 'empty-name' };
    const s = readSettings();
    s.stashes = s.stashes || [];
    const target = s.stashes.find((x) => x.id === id);
    if (!target) return { ok: false, reason: 'not-found' };
    target.name = clean;
    writeSettings(s);
    return { ok: true };
  });
  ipcMain.handle('stash:delete', (_e, id) => {
    const s = readSettings();
    s.stashes = (s.stashes || []).filter((x) => x.id !== id);
    writeSettings(s);
    // NOTE: items still reference the deleted id; renderer cleans up on save.
    return { ok: true };
  });
  ipcMain.handle('stashEdit:open', (_e, stashId) => {
    createStashEditWindow(String(stashId || ''));
    return { ok: true };
  });
  // Set the ordered pinned-item ids for a specific stash. Index in the array
  // corresponds to slot N+1 (so [a, b, ...] pins a→1, b→2, etc.). Up to 9.
  ipcMain.handle('stash:setPinned', (_e, { stashId, itemIds } = {}) => {
    if (!stashId || !Array.isArray(itemIds)) return { ok: false, reason: 'bad-input' };
    const s = readSettings();
    const target = (s.stashes || []).find((x) => x.id === stashId);
    if (!target) return { ok: false, reason: 'not-found' };
    // Dedup + cap at 9 (defensive)
    const seen = new Set();
    target.pinnedItemIds = itemIds
      .filter((id) => typeof id === 'string' && id && !seen.has(id) && seen.add(id))
      .slice(0, 9);
    writeSettings(s);
    return { ok: true, stash: target };
  });
  // Persist a new order for the user stashes. Any ids missing from the input
  // are appended at the end (defensive — keeps stashes from vanishing).
  ipcMain.handle('stash:reorder', (_e, idsInOrder) => {
    if (!Array.isArray(idsInOrder)) return { ok: false, reason: 'bad-input' };
    const s = readSettings();
    const byId = new Map((s.stashes || []).map((x) => [x.id, x]));
    const ordered = [];
    for (const id of idsInOrder) {
      if (byId.has(id)) { ordered.push(byId.get(id)); byId.delete(id); }
    }
    for (const remaining of byId.values()) ordered.push(remaining);
    s.stashes = ordered;
    writeSettings(s);
    return { ok: true, stashes: s.stashes };
  });
  ipcMain.handle('hotkey:set', (_e, accel) => {
    const result = tryRegisterHotkey(String(accel || '').trim());
    if (result.ok) {
      const s = readSettings();
      s.hotkey = result.hotkey;
      writeSettings(s);
    }
    return result;
  });

  // --- Menu-bar dropdown actions ---
  ipcMain.handle('app:check-updates', async (_evt, opts) => {
    return checkForUpdates(opts && opts.force);
  });

  ipcMain.handle('app:install-update', async (_evt, downloadUrl) => {
    const url = String(downloadUrl || '');
    const allowed = /^https:\/\/github\.com\/cooped-labs\/restash\/releases\/download\/[^\s]+\.dmg$/i.test(url);
    if (process.platform !== 'darwin' || !allowed) return { ok: false, reason: 'unsupported' };
    const dest = path.join(os.tmpdir(), 'Restash-update.dmg');
    try {
      await downloadToFile(url, dest, (received, total) => {
        if (win && !win.isDestroyed()) win.webContents.send('update:progress', { received, total });
      });
      await installMacDmg(dest);
      app.relaunch();
      app.quit();
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: (err && err.message) || 'install failed' };
    }
  });

  ipcMain.handle('app:relaunch', () => {
    app.relaunch();
    app.quit();
    return { ok: true };
  });

  // Live GitHub star count for the immersive "Support Restash" card. Never
  // throws — returns { ok:false, stars:null } while the repo is private/offline.
  ipcMain.handle('github:stars', async () => {
    return getStarCount();
  });

  ipcMain.handle('app:quit', () => {
    app.quit();
  });

  ipcMain.handle('hotkey:reset', () => {
    const result = tryRegisterHotkey(DEFAULT_HOTKEY);
    if (result.ok) {
      const s = readSettings();
      s.hotkey = DEFAULT_HOTKEY;
      writeSettings(s);
    }
    return result;
  });

  // First-run discoverability is handled by the tutorial window (gated on
  // !onboarded, above). We intentionally do NOT auto-open the popover on
  // launch: it was unguarded and popped open on every cold start of this
  // background menu-bar app, which is unwanted for established users.
});

app.on('before-quit', (event) => {
  if (awakeQuitBypass || !awakeService) return;
  event.preventDefault();
  awakeService.endSession('quit').then((result) => {
    if (result && result.allowQuit) {
      awakeQuitBypass = true;
      app.quit();
      return;
    }
    const detail = (result && result.message) || 'Sleep could not be turned back on, so Restash stayed open.';
    dialog.showMessageBox({
      type: 'warning',
      buttons: ['OK'],
      message: 'Awake could not turn sleep back on',
      detail,
    }).catch(() => {});
  }).catch((err) => {
    dialog.showErrorBox('Awake', err && err.message ? err.message : String(err));
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', (e) => {
  // Keep app alive even with no windows — it's a menu bar app.
  e.preventDefault?.();
});
