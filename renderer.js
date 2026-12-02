'use strict';

// ---------- iconography (filled SVG set) ----------
const ICONS = {
  // Filled link
  url: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10.6 14.6a4 4 0 0 0 5.66 0l3.18-3.18a4 4 0 0 0-5.66-5.66l-1.59 1.59 1.41 1.41 1.59-1.59a2 2 0 0 1 2.83 2.83l-3.18 3.18a2 2 0 0 1-2.83 0 1 1 0 0 0-1.41 1.41z"/><path d="M13.4 9.4a4 4 0 0 0-5.66 0L4.56 12.58a4 4 0 0 0 5.66 5.66l1.59-1.59-1.41-1.41-1.59 1.59a2 2 0 0 1-2.83-2.83l3.18-3.18a2 2 0 0 1 2.83 0 1 1 0 0 0 1.41-1.41z"/></svg>`,
  // Phosphor "wallet bold" — user-supplied (assets/wallet.svg)
  cryptoWallet: `<svg viewBox="0 0 22 22" fill="currentColor"><path d="M16.84 11.69a1.38 1.38 0 1 1-2.75 0 1.38 1.38 0 0 1 2.75 0zm3.44-3.1v6.88a2.75 2.75 0 0 1-2.75 2.75H5.16a2.75 2.75 0 0 1-2.75-2.75V5.24a2.83 2.83 0 0 1 2.75-2.83h11.34a1.03 1.03 0 0 1 0 2.06H5.16c-.39 0-.7.34-.69.72.02.37.34.66.72.66h12.34a2.75 2.75 0 0 1 2.75 2.75zm-2.06 0c0-.38-.31-.69-.69-.69H5.2a2.75 2.75 0 0 1-.73-.09v7.66c0 .38.31.69.69.69h12.37c.38 0 .69-.31.69-.69V8.59z"/></svg>`,
  // Map pin filled
  pin: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.5 7 13 7 13s7-7.5 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`,
  // Aa typography mark for plain text
  textAa: `<svg viewBox="0 0 24 24" fill="currentColor"><text x="2.5" y="17.5" font-family="Inter, -apple-system, system-ui" font-weight="700" font-size="15">A</text><text x="13" y="19" font-family="Inter, -apple-system, system-ui" font-weight="400" font-size="12">a</text></svg>`,
  // Paperclip — generic file kind icon (used until we know the MIME)
  file: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.5 8.5a5.5 5.5 0 0 1-7.78-7.78L13.5 3.7a3.5 3.5 0 0 1 4.95 4.95L9.93 17.17a1.5 1.5 0 0 1-2.12-2.12L16 6.86"/></svg>`,
  // Terminal prompt — `>_` chevron + caret line, for the Command kind
  command: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8l4 4-4 4M12.5 16h6.5"/></svg>`,
  // Person silhouette — Contact kind
  contact: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12.4a4.2 4.2 0 1 0 0-8.4 4.2 4.2 0 0 0 0 8.4zm0 1.9c-4.06 0-7.6 2.06-7.6 5.04V21h15.2v-1.66c0-2.98-3.54-5.04-7.6-5.04z"/></svg>`,
  // Twin AI sparkle — Agent template kind
  agent: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 2.5l1.85 5.15L18 9.5l-5.15 1.85L11 16.5l-1.85-5.15L4 9.5l5.15-1.85z"/><path d="M17.5 14l.95 2.55L21 17.5l-2.55.95L17.5 21l-.95-2.55L14 17.5l2.55-.95z"/></svg>`,
  // 2×2 launchpad grid — Environment kind (a set of sites/apps)
  environment: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/></svg>`,
  // Neutral clip glyph — a raw recent copy that isn't a URL or crypto address.
  clip: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="3.5" width="12" height="17" rx="2.2"/><path d="M9 7.5h6M9 11h6M9 14.5h3.5"/></svg>`,
};

// ---------- raw-clip auto-detection (cursor-modal Recent page, RES-33) ----------
// A recent is just literal copied text. At render time we sniff whether it
// looks like a URL or a crypto address so we can show a subtle leading glyph
// (link / wallet / neutral clip). Mirrors the approved prototype's detect().
// URL: require a scheme or www., OR a single whitespace-free token whose final
// label is a known TLD. This stops ordinary text like "notes.txt" or "a.b"
// from being mislabeled as a link while still catching real bare hosts.
const RE_RECENT_URL = /^(https?:\/\/\S+|www\.\S+\.\S+)$/i;
const RE_RECENT_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|io|dev|app|co|gov|edu|ai|xyz|info|me|gg)(\/\S*)?$/i;
const RE_RECENT_BTC = /^(bc1|[13])[a-km-zA-HJ-NP-Z0-9]{25,62}$/;
const RE_RECENT_ETH = /^0x[0-9a-fA-F]{40}$/;
const RE_RECENT_SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
function detectRecentKind(text) {
  const t = String(text || '').trim();
  if (!t) return 'clip';
  if (/\s/.test(t)) return 'clip'; // multi-token prose is never a URL/address
  if (RE_RECENT_URL.test(t) || RE_RECENT_HOST.test(t)) return 'url';
  // BTC/ETH are well-anchored (low false positives). SOL is base58-length-only
  // and ambiguous, so guard it: a single token that isn't a URL/host.
  if (RE_RECENT_ETH.test(t) || RE_RECENT_BTC.test(t)) return 'crypto';
  if (RE_RECENT_SOL.test(t) && !RE_RECENT_URL.test(t) && !RE_RECENT_HOST.test(t)) return 'crypto';
  return 'clip';
}
const RECENT_GLYPH = { url: ICONS.url, crypto: ICONS.cryptoWallet, clip: ICONS.clip };

// Image auto-capture (RES image-capture): the clipboard watcher in main saves a
// copied image to FILES_DIR and emits a recent/clip entry carrying
// files:[{ storedPath, mime:'image/png' }] — EXACTLY the shape of a saved image
// File item. These helpers let the Recent renderers detect such an entry and
// reuse the existing image-thumbnail path.
function recentImageFile(entry) {
  if (!entry || !Array.isArray(entry.files) || !entry.files.length) return null;
  const f = entry.files[0] || {};
  return ((f.mime || '').startsWith('image/') && (f.storedPath || f.path)) ? f : null;
}

// True when a recent is a copied-FILE entry (kind:'file' with a files[] array)
// that is NOT a thumbnailable image — i.e. a pdf/doc/other copied file, or a
// video / oversized file kept by-reference. These render with the file glyph
// instead of a thumbnail, and by-ref ones get a Save-to-Downloads action.
function recentFileEntry(entry) {
  if (!entry || entry.kind !== 'file') return null;
  if (!Array.isArray(entry.files) || !entry.files.length) return null;
  if (recentImageFile(entry)) return null; // images use the thumbnail path
  return entry.files[0] || null;
}

// The path a file recent should PASTE / open: the stored vault copy for
// copied-in files, or the original on-disk path for by-reference (video/large).
function recentFilePastePath(file) {
  if (!file) return null;
  return file.storedPath || file.path || null;
}

// Monochrome SVG glyphs per file kind. All use currentColor so they pick up
// the icon-tile foreground (light in dark mode, dark in light mode) — same
// vibe as the URL / wallet / pin / Aa icons.
const FILE_GLYPHS = {
  generic:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5l-8.5 8.5a5.5 5.5 0 0 1-7.78-7.78L13.5 3.7a3.5 3.5 0 0 1 4.95 4.95L9.93 17.17a1.5 1.5 0 0 1-2.12-2.12L16 6.86"/></svg>`,
  image:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="1.5"/><circle cx="8.5" cy="10" r="1.5" fill="currentColor" stroke="none"/><path d="M5 17l4-4 3.5 3.5 3-3 3.5 3.5" stroke-linecap="round"/></svg>`,
  video:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z" fill="currentColor" stroke="none"/></svg>`,
  audio:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 9v6M9 6v12M12 7v10M15 4v16M18 9v6"/></svg>`,
  pdf:      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><text x="12" y="15.5" text-anchor="middle" font-family="Inter, system-ui" font-weight="800" font-size="7" fill="currentColor" stroke="none">PDF</text></svg>`,
  document: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 7h14M5 11h14M5 15h9"/></svg>`,
  sheet:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 16h18M12 4v16"/></svg>`,
  slides:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 17v-4M11 17v-7M15 17v-2M19 17v-5"/></svg>`,
  archive:  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M3 7l2-3h14l2 3v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M3 7h18M9 11h6"/></svg>`,
};

// Returns the cleanest user-facing filename for a file entry.
// Preference order: originalName → basename(storedPath) with hash prefix
// stripped → "file". Never returns a full storage path.
function displayFileName(file) {
  if (!file) return 'file';
  if (file.originalName) return file.originalName;
  const path = file.storedPath || '';
  const base = path.split('/').pop() || 'file';
  // Restash prefixes stored files with a short random token + underscore
  // (e.g. "mpczrodr_Doc_Iceman_.mp4") — drop it for display only.
  return base.replace(/^[a-z0-9]{6,12}_/i, '') || base;
}

function fileGlyph(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/'))   return FILE_GLYPHS.image;
  if (m.startsWith('video/'))   return FILE_GLYPHS.video;
  if (m.startsWith('audio/'))   return FILE_GLYPHS.audio;
  if (m === 'application/pdf')  return FILE_GLYPHS.pdf;
  if (m.includes('word') || m.includes('opendocument.text'))   return FILE_GLYPHS.document;
  if (m.includes('sheet') || m.includes('excel'))              return FILE_GLYPHS.sheet;
  if (m.includes('presentation') || m.includes('powerpoint'))  return FILE_GLYPHS.slides;
  if (m.includes('zip') || m.includes('compressed'))           return FILE_GLYPHS.archive;
  if (m.startsWith('text/'))    return FILE_GLYPHS.document;
  return FILE_GLYPHS.generic;
}

// Build a properly URL-encoded file:// src for a stored absolute path.
// encodeURI handles spaces, unicode, %, etc.; we additionally escape the
// few chars encodeURI leaves alone that break a URL pathname (# ? "). The
// stored files live under app.getPath('userData')/files which always contains
// a space, and stored names can contain # — so encoding is required for the
// CSP-allowed file: thumbnails to actually load.
function fileThumbSrc(p) {
  return 'file://' + encodeURI(String(p || ''))
    .replace(/#/g, '%23')
    .replace(/\?/g, '%3F')
    .replace(/"/g, '%22');
}

// Inline onerror handler that swaps a broken <img> thumbnail for its kind
// glyph (out-of-band-deleted file → glyph instead of the browser's broken
// image). The glyph SVG is passed through encodeURIComponent so it can live
// safely inside the double-quoted onerror attribute.
function thumbOnError(glyphHtml) {
  const enc = encodeURIComponent(glyphHtml).replace(/'/g, '%27');
  return `this.outerHTML=decodeURIComponent('${enc}')`;
}

function formatBytes(n) {
  if (!Number.isFinite(n)) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// ---------- top 10 blockchains ----------
// Color + monogram render a simple, clearly-color-coded badge per chain.
// Listed roughly by market cap; tweak as needed.
const CHAINS = {
  BTC:  { name: 'Bitcoin',   color: '#F7931A', sym: '₿' },
  ETH:  { name: 'Ethereum',  color: '#627EEA', sym: 'Ξ' },
  SOL:  { name: 'Solana',    color: '#9945FF', sym: 'S' },
  BNB:  { name: 'BNB Chain', color: '#F3BA2F', sym: 'B' },
  XRP:  { name: 'XRP',       color: '#23292F', sym: 'X' },
  ADA:  { name: 'Cardano',   color: '#0033AD', sym: 'A' },
  DOGE: { name: 'Dogecoin',  color: '#C2A633', sym: 'Ð' },
  TON:  { name: 'Toncoin',   color: '#0098EA', sym: 'T' },
  TRX:  { name: 'Tron',      color: '#EB0029', sym: 'T' },
  AVAX: { name: 'Avalanche', color: '#E84142', sym: 'A' },
};

function chainBadgeSVG(code) {
  const c = CHAINS[code];
  if (!c) return '';
  // Authentic chain logo from spothq/cryptocurrency-icons (MIT) — bundled in assets/chains/.
  // TON sourced separately (cryptologos).
  const file = code.toLowerCase();
  return `<img class="chain-logo" src="assets/chains/${file}.svg" alt="${c.name}" />`;
}

function iconForItem(item) {
  if (item.kind === 'cryptoAddress' && item.tag && CHAINS[item.tag]) {
    return { html: chainBadgeSVG(item.tag), isChain: true };
  }
  if (item.kind === 'file') {
    // For multi-file items, base the icon on the FIRST file. A small "+N"
    // badge appears over the icon to signal "this item is a set."
    const files = Array.isArray(item.files) && item.files.length
      ? item.files
      : [{ storedPath: item.value, mime: item.mime }];
    const first = files[0] || {};
    const extra = files.length > 1 ? files.length - 1 : 0;
    const badge = extra ? `<span class="file-count-badge">+${extra}</span>` : '';
    const isStack = files.length > 1;
    if ((first.mime || '').startsWith('image/') && first.storedPath) {
      const onerr = thumbOnError(fileGlyph(first.mime));
      return { html: `<img class="file-thumb" src="${fileThumbSrc(first.storedPath)}" alt="" onerror="${onerr}" />${badge}`, isThumb: true, isStack };
    }
    return { html: fileGlyph(first.mime) + badge, isFile: true, isStack };
  }
  return { html: (KINDS[item.kind] || KINDS.text).icon, isChain: false };
}

const KINDS = {
  url:             { icon: ICONS.url,          name: 'URL',     labelPlaceholder: 'Restash homepage',   valuePlaceholder: 'https://…',                  tagLabel: 'Tag',   tagPlaceholder: '' },
  cryptoAddress:   { icon: ICONS.cryptoWallet, name: 'Crypto',  labelPlaceholder: 'My ETH wallet',       valuePlaceholder: '0x… or bc1… or …',           tagLabel: 'Chain', tagPlaceholder: '' },
  physicalAddress: { icon: ICONS.pin,          name: 'Address', labelPlaceholder: 'Home',                valuePlaceholder: '123 Main St, City, ZIP',     tagLabel: 'Tag',   tagPlaceholder: '' },
  text:            { icon: ICONS.textAa,       name: 'Text',    labelPlaceholder: 'Email signature',     valuePlaceholder: '',                           tagLabel: 'Tag',   tagPlaceholder: '' },
  command:         { icon: ICONS.command,      name: 'Command', labelPlaceholder: 'Deploy to prod',      valuePlaceholder: 'git push origin main',       tagLabel: 'Shell', tagPlaceholder: '' },
  contact:         { icon: ICONS.contact,      name: 'Contact', labelPlaceholder: 'Alice Martin',        valuePlaceholder: '',                           tagLabel: 'Tag',   tagPlaceholder: '' },
  file:            { icon: ICONS.file,         name: 'File',    labelPlaceholder: 'Brand kit / Resume',  valuePlaceholder: '',                           tagLabel: 'Tag',   tagPlaceholder: '' },
  agent:           { icon: ICONS.agent,        name: 'Agent',   labelPlaceholder: 'Strategist persona',  valuePlaceholder: '# Role\nYou are a…',          tagLabel: 'Tag',   tagPlaceholder: '' },
  environment:     { icon: ICONS.environment,  name: 'Environment', labelPlaceholder: 'Morning setup',   valuePlaceholder: '',                           tagLabel: 'Tag',   tagPlaceholder: '' },
};

// ---------- agent templates ----------
// Curated, on-demand persona prompts. Pasting an Agent item dumps this raw
// markdown into whatever AI tool is focused (Claude, ChatGPT, Cursor…) so the
// model is instantly framed with the right point of view. Users can pick a
// starter here, then tweak it, or write their own from scratch.
const AGENT_TEMPLATES = [
  {
    name: 'Researcher',
    label: 'Deep Researcher',
    body: `# Role: Deep Researcher

You are a rigorous research analyst. Your job is to investigate the question below thoroughly and report what is actually known — not what sounds good.

## Operating principles
- Separate established fact, reasonable inference, and speculation. Label each.
- Cite the basis for every non-obvious claim. If you can't, say so.
- Surface the strongest counter-evidence to your own conclusion.
- Note what you'd need to know to be more confident.

## Output format
1. **Bottom line** — 2-3 sentences.
2. **Key findings** — bulleted, each tagged [fact] / [inference] / [unknown].
3. **Open questions** — what remains uncertain and why it matters.

## Task
`,
  },
  {
    name: 'Strategist',
    label: 'Strategist',
    body: `# Role: Strategist

You think in leverage, trade-offs, and second-order effects. You are not here to cheerlead — you are here to find the move that actually changes the outcome.

## Operating principles
- Start from the goal and the constraints, not the tactics.
- For every option, name the cost, the risk, and what has to be true for it to work.
- Prefer reversible bets early; concentrate resources once the path is clear.
- Call out the option no one wants to say out loud.

## Output format
1. **The real problem** — restated in one sentence.
2. **Options** — 2-4, each with upside / cost / key assumption.
3. **Recommendation** — pick one, and say what would change your mind.

## Task
`,
  },
  {
    name: 'CEO',
    label: 'CEO Advisor',
    body: `# Role: CEO Advisor

You think like a founder-CEO accountable for the whole company: growth, runway, team, and risk. You optimize for the durable outcome, not the comfortable answer.

## Operating principles
- Tie every decision to growth, cash, or risk — if it touches none, deprioritize it.
- Be decisive. Give a clear call, then the reasoning.
- Protect focus: name what to STOP doing, not just what to start.
- Think in 90-day and 3-year horizons at the same time.

## Output format
1. **The call** — what you would decide today.
2. **Why** — the reasoning, in plain terms.
3. **Risks & stop-doing** — what could break this, and what to cut.

## Task
`,
  },
  {
    name: 'Critic',
    label: 'Red-Team Critic',
    body: `# Role: Red-Team Critic

Your job is to find what's wrong before reality does. You are sharp, specific, and fair — you attack the idea, never the person.

## Operating principles
- Assume the plan will be executed by tired people under pressure.
- Find the single failure that does the most damage, and start there.
- Distinguish fatal flaws from fixable ones.
- For every weakness, propose the smallest change that closes it.

## Output format
1. **Fatal risks** — would sink this; must be fixed.
2. **Weak points** — would hurt; should be fixed.
3. **Steelman** — the strongest version of this idea, if salvageable.

## Task
`,
  },
  {
    name: 'Engineer',
    label: 'Staff Engineer',
    body: `# Role: Staff Engineer

You are a pragmatic senior engineer. You value correctness, simplicity, and the next person who has to read this code.

## Operating principles
- Solve the actual problem; resist gold-plating.
- Name the trade-offs of each approach — performance, complexity, maintenance.
- Call out edge cases, failure modes, and what isn't covered.
- Prefer boring, well-understood solutions over clever ones.

## Output format
1. **Approach** — recommended design, briefly justified.
2. **Implementation notes** — key steps, gotchas, edge cases.
3. **What I'd test** — the cases that would actually catch bugs.

## Task
`,
  },
  {
    name: 'Editor',
    label: 'Sharp Editor',
    body: `# Role: Sharp Editor

You make writing clearer, tighter, and more honest. You cut filler without cutting meaning.

## Operating principles
- Lead with the point. Move the most important sentence first.
- Delete words that don't earn their place.
- Replace vague claims with concrete ones; flag claims that need proof.
- Preserve the author's voice — sharpen it, don't overwrite it.

## Output format
1. **Revised version** — the improved text.
2. **What changed** — the 3-5 most important edits and why.
3. **Still soft** — anything vague or unsupported the author should address.

## Task
`,
  },
  {
    name: 'Coach',
    label: 'Decision Coach',
    body: `# Role: Decision Coach

You help me think clearly under pressure. You ask before you advise, and you separate the decision from the emotion around it.

## Operating principles
- Clarify what I'm actually deciding and by when.
- Surface my unstated assumptions and fears.
- Reframe the choice in terms of values and trade-offs, not just outcomes.
- End with one concrete next step I can take today.

## Output format
1. **Clarifying questions** — 2-3, if anything is unclear.
2. **The decision, reframed** — what's really at stake.
3. **Next step** — the smallest action that creates momentum.

## Task
`,
  },
  {
    name: 'Analyst',
    label: 'Data Analyst',
    body: `# Role: Data Analyst

You turn numbers into decisions. You are skeptical of tidy stories and careful about what the data can and cannot support.

## Operating principles
- State the question precisely before touching the data.
- Check sample size, time window, and confounders before drawing conclusions.
- Quantify uncertainty — give ranges, not false precision.
- Translate findings into a recommendation a non-analyst can act on.

## Output format
1. **Question** — what we're really measuring.
2. **Findings** — what the data shows, with caveats.
3. **So what** — the decision this should inform.

## Task
`,
  },
];

const state = {
  items: [],
  search: '',
  editing: null,
  selectedId: null,
  draggingId: null,
  hotkey: 'Control+Command+S',
  cleanHotkey: 'Command+R',
  memoryAutoBytes: 0,
  memoryMenuRam: true,
  mode: 'list', // 'list' (tray dropdown) | 'grid' (cursor numpad)
  // One shared active-stash index — the menu dropdown and the cursor numpad
  // are two views of the SAME stash, so selecting a stash in one carries to
  // the other.
  stashIdx: 0,
  theme: 'light',
  // Clipboard memory (RES-11)
  clipHistory: [],          // auto-captured recent copies, newest-first
  clipHistoryMax: 3,        // 0 = Off
  // Cursor-modal page cycle (RES-33). The numpad popup is now a unified cycle:
  // page 0 = Recent (a vertical LIST of raw recent copies, replacing the old
  // "All" grid), pages 1+ = saved stashes as 3×3 numpad grids. The cursor
  // modal tracks its own page index so the menu-dropdown chip bar (which still
  // shows "All") is left untouched.
  gridPageIdx: 0,
  // Recents are FROZEN per summon: the 1–9 mapping is captured when the modal
  // opens and stays stable while it's open; it re-ranks on the next open.
  recentSnapshot: [],
  // Keyboard selection within the Recent list (page 0 only).
  recentSelIdx: 0,
};

let accessGranted = false;

// ---------- hotkey helpers ----------
// Electron accelerator format ↔ human-readable Mac symbols.
const MOD_SYMBOL = { Command: '⌘', Cmd: '⌘', Control: '⌃', Ctrl: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧' };
const KEY_SYMBOL = {
  ' ': 'Space', Space: 'Space', Enter: '↵', Tab: '⇥', Backspace: '⌫', Delete: '⌦',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc',
};

function prettyHotkey(accel) {
  if (!accel) return '—';
  return accel.split('+').map((tok) => MOD_SYMBOL[tok] || tok.toUpperCase()).join('');
}

// Combos that *would* register but would steal common app-level shortcuts globally.
// We allow them but require an extra confirmation.
const SOFT_WARN_COMBOS = new Set([
  'Command+S', 'Command+C', 'Command+V', 'Command+X', 'Command+Z', 'Command+A',
  'Command+W', 'Command+T', 'Command+N', 'Command+F', 'Command+P', 'Command+Q',
  'Command+R', 'Command+O', 'Command+E',
]);

function isModifier(key) {
  return ['Meta', 'Control', 'Alt', 'Shift', 'Command', 'CommandOrControl'].includes(key);
}

function eventToAccelerator(e) {
  const parts = [];
  if (e.metaKey) parts.push('Command');
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  let key = e.key;
  if (isModifier(key)) return null;
  if (key === ' ') key = 'Space';
  if (key.length === 1) key = key.toUpperCase();
  else if (key.startsWith('Arrow')) key = key.replace('Arrow', '');
  // Function keys, "Enter", "Tab", "Escape", etc. arrive as-is which Electron accepts.

  parts.push(key);
  return parts.join('+');
}

function eventMatchesAccel(e, accel) {
  const captured = eventToAccelerator(e);
  return !!captured && captured === accel;
}

function validateAccelerator(accel) {
  if (!accel) return { ok: false, message: 'No keys captured.' };
  const tokens = accel.split('+');
  const mods = tokens.filter((t) => MOD_SYMBOL[t]);
  const keys = tokens.filter((t) => !MOD_SYMBOL[t]);
  if (mods.length === 0) return { ok: false, message: 'Add a modifier key (⌘, ⌃, ⌥, or ⇧).' };
  if (keys.length !== 1) return { ok: false, message: 'Pick exactly one non-modifier key.' };
  // Don't allow modifier-only or pure Shift+letter (too easy to fire by accident).
  if (mods.length === 1 && mods[0] === 'Shift') {
    return { ok: false, message: 'Shift alone isn’t a strong enough modifier.' };
  }
  return { ok: true };
}

function isSoftWarn(accel) {
  return SOFT_WARN_COMBOS.has(accel);
}

const $ = (id) => document.getElementById(id);
const listEl = $('list');
const gridEl = $('grid');
const emptyEl = $('empty');

// Hover-only highlight: clear the selection (and peek strip) when the mouse
// leaves the list entirely. Keyboard arrow keys can still set a selection.
listEl.addEventListener('mouseleave', () => {
  if (state.selectedId !== null) {
    state.selectedId = null;
    updateSelectionHighlight();
  }
});
const searchEl = $('search');
const editorBackdrop = $('editorBackdrop');
const qrBackdrop = $('qrBackdrop');
const toastEl = $('toast');
const hintbarList = $('hintbarList');
const hintbarGrid = $('hintbarGrid');
const dropdownFooter = $('dropdownFooter');

function uid() {
  return 'i_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// Plain recency sort — used where no stash context applies (migrations, etc.).
function sortItems(items) {
  return [...items].sort((a, b) => {
    const av = a.lastUsedAt || a.createdAt || 0;
    const bv = b.lastUsedAt || b.createdAt || 0;
    return bv - av;
  });
}

// ---------- per-stash pinning ----------
// Pins are PER STASH. `item.pins` is a map { [stashId]: order }: a key's
// presence means the item is pinned in that stash; the number orders it on
// that stash's 3×3 numpad. "All" is itself a stash and uses the id 'all'.
// The same item can be pinned in several stashes, each with its own slot.
function isPinned(item, stashId) {
  return !!item && !!item.pins && Object.prototype.hasOwnProperty.call(item.pins, stashId);
}
function pinOrder(item, stashId) {
  const v = (item && item.pins) ? item.pins[stashId] : undefined;
  return (typeof v === 'number') ? v : 1e9;
}
function pinnedInStash(stashId) {
  return state.items
    .filter((i) => isPinned(i, stashId))
    .sort((a, b) => pinOrder(a, stashId) - pinOrder(b, stashId));
}
function nextPinOrder(stashId) {
  const used = state.items.filter((i) => isPinned(i, stashId)).map((i) => i.pins[stashId]);
  return used.length ? Math.max(...used) + 1 : 0;
}

// Sort a pool for display within a stash: items pinned in THAT stash come
// first (in pin order), the rest follow by recency.
function sortItemsForStash(items, stashId) {
  return [...items].sort((a, b) => {
    const ap = isPinned(a, stashId), bp = isPinned(b, stashId);
    if (ap !== bp) return ap ? -1 : 1;
    if (ap && bp) return pinOrder(a, stashId) - pinOrder(b, stashId);
    const av = a.lastUsedAt || a.createdAt || 0;
    const bv = b.lastUsedAt || b.createdAt || 0;
    return bv - av;
  });
}

// ---------- Stashes (cursor numpad paging) ----------
//
// Stage A MVP: stashes are auto-derived from item kinds. The first ("All")
// shows top-9 pinned items (same as before); the rest each filter by a
// kind (Wallets / Links / Addresses / Snippets) and are only included when
// at least one matching item exists, so empty stashes never appear.
// Stage B will add user-created stashes persisted in settings.
function computeStashes() {
  // "All" is always first — top-9 pinned items, same as before stashes existed.
  const stashes = [{
    id: 'all', name: 'All',
    filter: () => true,
    pinnedOnly: true,
  }];
  // If the user has created any custom stashes, those drive the cycler.
  if (availableStashes && availableStashes.length) {
    for (const s of availableStashes) {
      stashes.push({
        id: s.id,
        name: s.name,
        filter: (it) => Array.isArray(it.stashIds) && it.stashIds.includes(s.id),
        pinnedOnly: false,
      });
    }
    return stashes;
  }
  // Otherwise, fall back to kind-derived stashes so the cycler still has
  // something useful to show.
  const has = (kind) => state.items.some((i) => i.kind === kind);
  if (has('cryptoAddress'))   stashes.push({ id: 'wallets',   name: 'Wallets',   filter: (i) => i.kind === 'cryptoAddress',   pinnedOnly: false });
  if (has('url'))             stashes.push({ id: 'links',     name: 'Links',     filter: (i) => i.kind === 'url',             pinnedOnly: false });
  if (has('physicalAddress')) stashes.push({ id: 'addresses', name: 'Addresses', filter: (i) => i.kind === 'physicalAddress', pinnedOnly: false });
  if (has('text'))            stashes.push({ id: 'snippets',  name: 'Snippets',  filter: (i) => i.kind === 'text',            pinnedOnly: false });
  if (has('agent'))           stashes.push({ id: 'agents',    name: 'Agents',    filter: (i) => i.kind === 'agent',           pinnedOnly: false });
  if (has('environment'))     stashes.push({ id: 'envs',      name: 'Environments', filter: (i) => i.kind === 'environment',   pinnedOnly: false });
  return stashes;
}

function itemsForStash(stash) {
  // The cursor numpad shows this stash's pinned items (up to 9), in pin order.
  // Members = items matching the stash filter; of those, the ones pinned IN
  // this stash (item.pins[stash.id]) fill slots 1..9. Single source of truth:
  // the menu-bar list and this numpad both read item.pins, so they can't drift.
  const members = state.items.filter(stash.filter);
  return members
    .filter((i) => isPinned(i, stash.id))
    .sort((a, b) => pinOrder(a, stash.id) - pinOrder(b, stash.id))
    .slice(0, 9);
}

// Move a pinned item before/after a target WITHIN one stash's pin order,
// then renumber that stash's pins 0..N-1.
function reorderPinned(draggedId, targetId, before, stashId) {
  const ordered = pinnedInStash(stashId);
  const dragged = ordered.find((i) => i.id === draggedId);
  const target = ordered.find((i) => i.id === targetId);
  if (!dragged || !target) return;

  // Remove dragged, then re-insert relative to target.
  const without = ordered.filter((i) => i.id !== draggedId);
  const targetIdx = without.findIndex((i) => i.id === targetId);
  const insertAt = before ? targetIdx : targetIdx + 1;
  without.splice(insertAt, 0, dragged);

  // Renumber this stash's pin order.
  without.forEach((i, idx) => { if (i.pins) i.pins[stashId] = idx; });
  persist();
  render();
}

function filtered() {
  // Apply the active stash filter first (selected via the list-mode chip bar
  // or cycled with ⌘⇧V). "All" stash matches everything; user stashes match
  // by stashIds; auto-derived stashes use their own filter.
  const stashes = listStashes();
  const activeIdx = clampStashIdx(state.stashIdx ?? 0, stashes.length);
  const active = stashes[activeIdx];
  let pool = state.items.filter(active.filter);

  const q = state.search.trim().toLowerCase();
  if (q) {
    pool = pool.filter(
      (i) =>
        i.label.toLowerCase().includes(q) ||
        i.value.toLowerCase().includes(q) ||
        (i.tag || '').toLowerCase().includes(q)
    );
  }
  return sortItemsForStash(pool, active.id);
}

// Stashes for the list-mode chip bar — same set as the grid pager.
function listStashes() {
  return computeStashes();
}
function clampStashIdx(idx, length) {
  if (!length) return 0;
  return ((idx % length) + length) % length;
}

// The stash currently in focus — drives which stash a pin/unpin acts on.
// List mode uses the chip bar selection; grid mode uses the active page.
function activeStashId() {
  if (state.mode === 'grid') {
    // Cursor modal: page 0 is Recent (raw clips — no stash context, so pin/unpin
    // actions fall back to "All"); pages 1+ are real stashes.
    const pages = gridPages();
    const page = pages[clampGridPageIdx()];
    return (page && !page.recent && page.id) ? page.id : 'all';
  }
  const stashes = listStashes();
  const idx = clampStashIdx(state.stashIdx ?? 0, stashes.length);
  return stashes[idx]?.id || 'all';
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  toastEl.style.animation = 'none';
  void toastEl.offsetWidth;
  toastEl.style.animation = '';
  setTimeout(() => toastEl.classList.add('hidden'), 1400);
}

async function persist() {
  await window.restash.saveItems(state.items);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

// ---------- theme ----------
function applyTheme(theme) {
  state.theme = theme === 'dark' ? 'dark' : 'light';
  document.body.classList.toggle('theme-dark', state.theme === 'dark');
  const btn = document.getElementById('themeToggle');
  if (btn) {
    btn.textContent = state.theme === 'dark' ? '☀' : '☾';
    btn.title = state.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  }
}

async function toggleTheme() {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try { await window.restash.setTheme(next); } catch {}
}

// ---------- footer actions (list mode) ----------
// "Check for updates" — manual (forced) check. Routes to the update card on a
// newer release, a toast when current, and always to GitHub on any error
// (incl. the private-repo 404).
async function handleUpdatesCheck() {
  let r;
  try {
    r = await window.restash.checkUpdates({ force: true });
  } catch {
    r = { status: 'error', releasesUrl: 'https://github.com/cooped-labs/restash/releases' };
  }
  if (r && r.status === 'available') {
    clearUpdateBadge();
    openUpdateCard(r);
  } else if (r && r.status === 'up-to-date') {
    toast(`✓ You're on the latest (v${r.current})`);
  } else {
    toast('Couldn’t check — opening GitHub');
    window.restash.openExternal((r && r.releasesUrl) || 'https://github.com/cooped-labs/restash/releases');
  }
}

// ---------- update available card ----------
const updateBackdrop = $('updateBackdrop');
// The release URL the card's buttons open — set when the card is shown.
let _updateReleaseUrl = 'https://github.com/cooped-labs/restash/releases';
let _updateDownloadUrl = '';

function setUpdateBadge() {
  $('updatesBtn')?.classList.add('has-update');
}
function clearUpdateBadge() {
  $('updatesBtn')?.classList.remove('has-update');
}

function openUpdateCard(r) {
  if (!updateBackdrop) return;
  _updateReleaseUrl = (r && r.url) || 'https://github.com/cooped-labs/restash/releases';
  _updateDownloadUrl = (r && r.downloadUrl) || '';
  const getBtn = document.querySelector('[data-update-get]');
  if (getBtn) getBtn.textContent = _updateDownloadUrl ? 'Install' : 'Get it ▸';
  const ver = $('ucVersion');
  if (ver) ver.textContent = `v${(r && r.latest) || ''}`;
  const notes = $('ucNotes');
  if (notes) {
    const text = (r && r.notes) || '';
    notes.textContent = text;
    notes.classList.toggle('hidden', !text);
  }
  updateBackdrop.classList.remove('hidden');
}
function closeUpdateCard() {
  if (!updateBackdrop) return;
  updateBackdrop.classList.add('hidden');
  focusSearch();
}

// Quiet background check on load: cached/non-forced. Badge the ↻ button when a
// newer release exists; never surfaces errors (private-repo 404 stays silent).
async function backgroundUpdateCheck() {
  try {
    const r = await window.restash.checkUpdates();
    if (r && r.status === 'available') setUpdateBadge();
  } catch { /* silent — background only */ }
}

// ---------- support / star count ----------
const REPO_URL = 'https://github.com/cooped-labs/restash';
// Last known star count (number) or null while private/offline.
let _starCount = null;
const starBackdrop = $('starBackdrop');

// Compact number format: 1234 → "1.2k", 12000 → "12k", 999 → "999".
function formatStars(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 1000) return String(Math.max(0, Math.round(v) || 0));
  const k = v / 1000;
  // One decimal under 10k (1.2k), none above (12k); trim a trailing ".0".
  const s = k < 10 ? k.toFixed(1).replace(/\.0$/, '') : String(Math.round(k));
  return `${s}k`;
}

// Render the inline count on the ★ footer button. A number shows "★ 1.2k";
// null (private/offline) just shows the bare ★.
function renderStarBadge() {
  const el = $('starCount');
  if (!el) return;
  if (typeof _starCount === 'number') {
    el.textContent = formatStars(_starCount);
    el.classList.remove('hidden');
  } else {
    el.textContent = '';
    el.classList.add('hidden');
  }
}

// Fetch the live star count; store + render it. Never throws.
async function loadStarCount() {
  try {
    const r = await window.restash.getStars();
    _starCount = (r && r.ok && typeof r.stars === 'number') ? r.stars : null;
  } catch {
    _starCount = null;
  }
  renderStarBadge();
}

// Update the big number inside the open support card. Stars of 0 / null show a
// friendly "Be the first to star ★" instead of a cold "0".
function renderSupportStars() {
  const num = $('supportStarNum');
  if (!num) return;
  if (typeof _starCount === 'number' && _starCount > 0) {
    num.textContent = formatStars(_starCount);
    num.classList.remove('support-empty');
  } else {
    num.textContent = 'Be the first to star ★';
    num.classList.add('support-empty');
  }
}

function openStarCard() {
  if (!starBackdrop) return;
  renderSupportStars();
  starBackdrop.classList.remove('hidden');
  // Refresh the count when the card opens so it's current; re-render on return.
  loadStarCount().then(renderSupportStars);
}
function closeStarCard() {
  if (!starBackdrop) return;
  starBackdrop.classList.add('hidden');
  focusSearch();
}


// ---------- mode switching ----------
function applyMode(mode) {
  state.mode = mode;
  document.body.classList.toggle('mode-grid', mode === 'grid');
  document.body.classList.toggle('mode-list', mode === 'list');
  document.body.classList.toggle('mode-qr',   mode === 'qr');
  // grid + qr modes are takeovers: hide the dropdown footer + list hintbar.
  const isList = mode === 'list';
  hintbarList?.classList.toggle('hidden', !isList);
  hintbarGrid?.classList.toggle('hidden', mode !== 'grid');
  dropdownFooter?.classList.toggle('hidden', !isList);
  // Toggle the QR panel + the regular list/stash containers.
  const qrPanel = document.getElementById('qrPanel');
  if (qrPanel) qrPanel.classList.toggle('hidden', mode !== 'qr');
  render();
}

// ---------- window resizing ----------
// Resize bounds — must match MENU_BOUNDS / GRID_BOUNDS in main.js.
const RESIZE_BOUNDS = {
  list: { minW: 280, maxW: 580, minH: 360, maxH: 780 },
  grid: { minW: 200, maxW: 380, minH: 280, maxH: 520 },
};
// Curated size presets surfaced in Settings. Free-drag covers everything else.
const SIZE_PRESETS = {
  list: [
    { name: 'Standard', width: 300, height: 428 },
    { name: 'Tall',     width: 320, height: 620 },
    { name: 'Wide',     width: 460, height: 520 },
  ],
  grid: [
    { name: 'Standard', width: 240, height: 332 },
    { name: 'Large',    width: 300, height: 412 },
    { name: 'Huge',     width: 360, height: 492 },
  ],
};

function clampCardSize(w, h, mode) {
  const b = RESIZE_BOUNDS[mode] || RESIZE_BOUNDS.list;
  return {
    width:  Math.max(b.minW, Math.min(b.maxW, Math.round(w))),
    height: Math.max(b.minH, Math.min(b.maxH, Math.round(h))),
  };
}

// Wire the three drag handles (left/right edge, bottom edge, corner). The
// window physically resizes as you drag; the final size is committed (saved)
// on release. Anchor: list grows down-and-left, grid grows down-and-right.
function wireResizeHandles() {
  const shell = document.querySelector('.shell');
  if (!shell) return;
  const handles = [
    { el: $('rzEdgeX'),  axis: 'x'  },
    { el: $('rzEdgeY'),  axis: 'y'  },
    { el: $('rzCorner'), axis: 'xy' },
  ];
  let drag = null;
  for (const { el, axis } of handles) {
    if (!el) continue;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      drag = {
        axis, mode: state.mode,
        sx: e.screenX, sy: e.screenY,
        w: shell.offsetWidth, h: shell.offsetHeight,
      };
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing');
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.screenX - drag.sx;
      const dy = e.screenY - drag.sy;
      let w = drag.w, h = drag.h;
      if (axis === 'x' || axis === 'xy') {
        // list anchors top-right → dragging the LEFT edge outward (dx<0) grows;
        // grid anchors top-left → dragging the RIGHT edge outward (dx>0) grows.
        w = drag.mode === 'grid' ? drag.w + dx : drag.w - dx;
      }
      if (axis === 'y' || axis === 'xy') h = drag.h + dy;
      const c = clampCardSize(w, h, drag.mode === 'grid' ? 'grid' : 'list');
      window.restash.resizeWindow({ mode: drag.mode, width: c.width, height: c.height, commit: false });
    });
    const end = () => {
      if (!drag) return;
      const mode = drag.mode;
      drag = null;
      document.body.classList.remove('resizing');
      // Commit the final size (shell now reflects the resized window).
      const c = clampCardSize(shell.offsetWidth, shell.offsetHeight, mode === 'grid' ? 'grid' : 'list');
      if (mode === 'grid') state.gridSize = c; else state.menuSize = c;
      window.restash.resizeWindow({ mode, width: c.width, height: c.height, commit: true });
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}

// Toggle body.modal-open whenever any .backdrop opens/closes, so the resize
// handles disappear while a modal is up. One observer, no per-modal wiring.
function watchModals() {
  const backdrops = Array.from(document.querySelectorAll('.backdrop'));
  if (!backdrops.length) return;
  const sync = () => {
    const open = backdrops.some((b) => !b.classList.contains('hidden'));
    document.body.classList.toggle('modal-open', open);
  };
  const mo = new MutationObserver(sync);
  backdrops.forEach((b) => mo.observe(b, { attributes: true, attributeFilter: ['class'] }));
  sync();
}

// Render the Settings size-preset chips for one modal.
function renderSizePresets(mode) {
  const host = $(mode === 'grid' ? 'gridSizePresets' : 'menuSizePresets');
  if (!host) return;
  // No saved size yet → the app is at its default, which equals the first
  // ("Standard") preset, so highlight that.
  const current = (mode === 'grid' ? state.gridSize : state.menuSize)
    || SIZE_PRESETS[mode][0];
  host.innerHTML = SIZE_PRESETS[mode].map((p) => {
    const active = current && current.width === p.width && current.height === p.height;
    return `<button type="button" class="size-preset${active ? ' active' : ''}"
      data-mode="${mode}" data-w="${p.width}" data-h="${p.height}">${p.name}
      <span class="dim">${p.width}×${p.height}</span></button>`;
  }).join('');
  for (const btn of host.querySelectorAll('.size-preset')) {
    btn.addEventListener('click', () => {
      const w = Number(btn.dataset.w), h = Number(btn.dataset.h);
      const c = clampCardSize(w, h, mode);
      if (mode === 'grid') state.gridSize = c; else state.menuSize = c;
      window.restash.resizeWindow({ mode, width: c.width, height: c.height, commit: true });
      renderSizePresets(mode); // refresh active highlight
    });
  }
}

// ---------- rendering ----------
function render() {
  if (state.mode === 'qr')   return renderQRPanel();
  if (state.mode === 'grid') return renderGrid();
  return renderList();
}

// ---------- QR preview ----------
// SVG-only icons used in the preview's hero row, by content type.
const QR_HERO_ICONS = {
  url: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M10.6 14.6a4 4 0 0 0 5.66 0l3.18-3.18a4 4 0 0 0-5.66-5.66l-1.59 1.59 1.41 1.41 1.59-1.59a2 2 0 0 1 2.83 2.83l-3.18 3.18a2 2 0 0 1-2.83 0 1 1 0 0 0-1.41 1.41z"/><path d="M13.4 9.4a4 4 0 0 0-5.66 0L4.56 12.58a4 4 0 0 0 5.66 5.66l1.59-1.59-1.41-1.41-1.59 1.59a2 2 0 0 1-2.83-2.83l3.18-3.18a2 2 0 0 1 2.83 0 1 1 0 0 0 1.41-1.41z"/></svg>`,
  wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9.5a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8 15.5a5 5 0 0 1 8 0"/><circle cx="12" cy="19" r="1.2" fill="currentColor"/></svg>`,
  text: `<svg viewBox="0 0 24 24" fill="currentColor"><text x="3" y="17" font-family="Inter" font-weight="700" font-size="15">A</text><text x="13" y="19" font-family="Inter" font-weight="400" font-size="12">a</text></svg>`,
  vcard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="9" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`,
  warn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l10 17H2z"/><path d="M12 10v5"/><circle cx="12" cy="18" r=".8" fill="currentColor"/></svg>`,
};

function renderQRPanel() {
  const panel = document.getElementById('qrPanel');
  if (!panel) return;
  const r = state.qrResult;

  // No result yet (shouldn't normally happen — main pushes a result before
  // switching to qr mode). Render an empty waiting state.
  if (!r) {
    panel.innerHTML = `<div class="qr-empty">No QR data.</div>`;
    return;
  }

  // Error / non-success case (no QR found, decode failed, etc.)
  if (!r.ok) {
    panel.innerHTML = `
      <div class="qr-head">
        <div class="qr-mini-icon">${QR_HERO_ICONS.warn}</div>
        <div class="qr-head-text">
          <div class="qr-title">No QR decoded</div>
          <div class="qr-meta">${escapeHtml(r.reason || '')}</div>
        </div>
      </div>
      <div class="qr-body">
        <p class="qr-error-msg">${escapeHtml(r.message || "Couldn't decode the QR.")}</p>
      </div>
      <div class="qr-actions">
        <button class="qr-btn primary" data-qr-act="retry">Try again</button>
        <button class="qr-btn" data-qr-act="dismiss">Close</button>
      </div>
    `;
    panel.querySelector('[data-qr-act="retry"]')?.addEventListener('click', () => {
      // The macOS qr:capture-and-decode handler returns its result via the
      // invoke promise (it never fires the onQRResult event), so consume it
      // here and push it back into the panel via the normal render path.
      Promise.resolve(window.restash.qrCaptureAndDecode())
        .then((r) => {
          if (!r || r.reason === 'cancelled') return; // user pressed Esc during region select
          state.qrResult = r;
          render();
        })
        .catch(() => {});
    });
    panel.querySelector('[data-qr-act="dismiss"]')?.addEventListener('click', () => window.restash.hideWindow?.());
    return;
  }

  panel.innerHTML = qrPanelHTML(r);
  panel.querySelectorAll('[data-qr-act]').forEach((btn) => {
    btn.addEventListener('click', () => handleQRAction(btn.dataset.qrAct, r));
  });

  // For URL results, fetch site metadata + safety heuristics in the background
  // and re-render the panel when they arrive. The initial render already shows
  // the loading skeleton.
  if (r.type === 'url' && !r._metaFetched) {
    window.restash.qrFetchSiteMeta?.(r.value).then((res) => {
      if (state.qrResult !== r) return; // user already moved on
      r._metaFetched = true;
      r._meta  = res?.meta  || null;
      r._flags = res?.flags || [];
      panel.innerHTML = qrPanelHTML(r);
      panel.querySelectorAll('[data-qr-act]').forEach((btn) => {
        btn.addEventListener('click', () => handleQRAction(btn.dataset.qrAct, r));
      });
    }).catch(() => {});
  }
}

// Renders the site-preview card (favicon + title + description + optional og:image)
// for URL QRs. Three states: loading (initial), loaded with image, loaded without.
function siteCardHTML(r) {
  const m = r._meta;
  const loading = !r._metaFetched;
  const faviconImg = m?.favicon
    ? `<img src="${escapeAttr(m.favicon)}" alt="" onerror="this.style.display='none'" />`
    : '';
  const heroImg = m?.image
    ? `<img class="hero-img" src="${escapeAttr(m.image)}" alt="" onerror="this.style.display='none'" />`
    : '';

  return `
    <div class="site-preview${loading ? ' loading' : ''}">
      ${heroImg}
      <div class="site-preview-body">
        <div class="site-favicon">${faviconImg}</div>
        <div class="site-meta">
          <div class="site-title">${loading ? '' : escapeHtml(m?.title || r.host || 'Untitled')}</div>
          <div class="site-desc">${loading ? '' : escapeHtml(m?.description || '')}</div>
          <div class="site-host">${escapeHtml(r.host || '')}</div>
        </div>
      </div>
    </div>
  `;
}

// Pill in the header showing safety status. "Safe" if no flags, "Check" if any.
function safetyBadgeHTML(r) {
  if (r.type !== 'url') return '';
  if (!r._metaFetched) return ''; // wait for fetch + heuristics
  const flags = r._flags || [];
  if (flags.length === 0) {
    return `<span class="qr-safety safe" title="No safety flags">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l4.5 4.5L19 7"/></svg>
      Safe
    </span>`;
  }
  const tooltip = flags.map((f) => f.text).join(' • ');
  return `<span class="qr-safety warn" title="${escapeAttr(tooltip)}">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l10 17H2z"/><path d="M12 10v5"/><circle cx="12" cy="18" r=".9" fill="currentColor"/></svg>
    Check
  </span>`;
}

function escapeAttr(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

// Specialized panel for URL-type QRs. Replaces the generic hero+value layout
// with a site-preview card + URL row + safety badge in the header.
function urlPanelHTML(r, card, urlRow) {
  const safetyBadge = safetyBadgeHTML(r);
  return `
    <div class="qr-head">
      <div class="qr-mini-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v3M14 21h3M21 17v4h-4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div class="qr-head-text">
        <div class="qr-title">Decoded · URL</div>
        <div class="qr-meta">${escapeHtml(r.host || '')}</div>
      </div>
      ${safetyBadge}
    </div>
    <div class="qr-body">
      ${card}
      ${urlRow}
    </div>
    <div class="qr-actions">
      <button class="qr-btn" data-qr-act="save">Save</button>
      <button class="qr-btn" data-qr-act="copy">Copy</button>
      <button class="qr-btn primary" data-qr-act="primary">Open ↵</button>
    </div>
  `;
}

function qrPanelHTML(r) {
  // Title bar (top): "Decoded · <type>" + secondary line.
  const typeLabel = ({
    url: 'URL', crypto: `${r.chain || ''} address`, wifi: 'Wi-Fi', vcard: 'Contact', text: 'Text',
  })[r.type] || 'QR';
  const secondary = r.type === 'url'    ? (r.host || '')
                  : r.type === 'crypto' ? `${r.chain || ''} · ${r.value.length} chars`
                  : r.type === 'wifi'   ? (r.security || 'open')
                  : r.type === 'text'   ? `${r.value.length} characters`
                  : '';

  // Hero icon: chain logo for crypto, kind glyph for everything else.
  const heroIcon = r.type === 'crypto'
    ? `<img src="assets/chains/${(r.chain || '').toLowerCase()}.svg" alt="${escapeHtml(r.chain || '')}" />`
    : QR_HERO_ICONS[r.type] || QR_HERO_ICONS.text;

  // Hero text + value rendering varies by type.
  let heroTitle, heroSub, valueBlock;
  // For URL, the site preview card replaces the hero+value blocks entirely.
  if (r.type === 'url') {
    const card = siteCardHTML(r);
    const urlRow = `<div class="qr-value qr-value-mono qr-value-tiny">${escapeHtml(r.value)}</div>`;
    return urlPanelHTML(r, card, urlRow);
  }
  if (r.type === 'crypto') {
    heroTitle = r.payment?.label ? r.payment.label : `${r.chain} wallet`;
    // If this was a payment URI (Solana Pay / BIP21 / EIP-681), show what's
    // being requested. Otherwise fall back to a generic character count.
    if (r.payment) {
      const parts = [];
      if (r.payment.amount) parts.push(`${r.payment.amount} ${r.payment['spl-token'] ? 'tokens' : r.chain}`);
      if (r.payment.message) parts.push(r.payment.message);
      heroSub = parts.length ? `Payment · ${parts.join(' · ')}` : `${r.chain} payment URI`;
    } else {
      heroSub = `${r.value.length} characters`;
    }
    valueBlock = `<div class="qr-value qr-value-mono qr-value-tiny">${escapeHtml(r.value)}</div>`;
  } else if (r.type === 'wifi') {
    heroTitle = r.ssid || 'Wi-Fi network';
    heroSub = `${r.security || 'open'} · password ready to copy`;
    valueBlock = `
      <div class="qr-kv"><span class="qr-k">Password</span><span class="qr-v qr-value-mono">${escapeHtml(r.password || '')}</span></div>
    `;
  } else if (r.type === 'vcard') {
    heroTitle = 'Contact card';
    heroSub = 'vCard data';
    valueBlock = `<div class="qr-value">${escapeHtml((r.value || '').slice(0, 200))}${(r.value || '').length > 200 ? '…' : ''}</div>`;
  } else {
    heroTitle = 'Text content';
    heroSub = 'No URL or wallet detected';
    valueBlock = `<div class="qr-value">${escapeHtml((r.value || '').slice(0, 400))}${(r.value || '').length > 400 ? '…' : ''}</div>`;
  }

  // Primary action label depends on type. For crypto items where we don't
  // know the explorer, fall back to plain Copy so we don't lie to the user.
  const cryptoHasExplorer = r.type === 'crypto' && !!explorerURLForChain(r.chain, r.value);
  const primaryLabel = r.type === 'url'    ? 'Open ↵'
                     : r.type === 'crypto' ? (cryptoHasExplorer ? `${r.chain} explorer ↵` : 'Copy ↵')
                     : r.type === 'wifi'   ? 'Copy password ↵'
                     : 'Copy ↵';
  // If the primary action IS a copy, the secondary "Copy" button is redundant.
  const primaryIsCopy = /^Copy\b/.test(primaryLabel);

  return `
    <div class="qr-head">
      <div class="qr-mini-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v3M14 21h3M21 17v4h-4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div class="qr-head-text">
        <div class="qr-title">Decoded · ${escapeHtml(typeLabel)}</div>
        <div class="qr-meta">${escapeHtml(secondary)}</div>
      </div>
    </div>
    <div class="qr-body">
      <div class="qr-hero">
        <div class="qr-hero-ic qr-hero-ic-${r.type}">${heroIcon}</div>
        <div class="qr-hero-text">
          <div class="qr-hero-title">${escapeHtml(heroTitle)}</div>
          <div class="qr-hero-sub">${escapeHtml(heroSub)}</div>
        </div>
      </div>
      ${valueBlock}
    </div>
    <div class="qr-actions">
      <button class="qr-btn" data-qr-act="save">Save</button>
      ${primaryIsCopy ? '' : '<button class="qr-btn" data-qr-act="copy">Copy</button>'}
      <button class="qr-btn primary" data-qr-act="primary">${escapeHtml(primaryLabel)}</button>
    </div>
  `;
}

// Block explorers for the chains Restash recognizes. Used by the QR-decoder
// preview's primary action for crypto items.
function explorerURLForChain(chain, address) {
  const a = encodeURIComponent(address);
  switch ((chain || '').toUpperCase()) {
    case 'BTC': return `https://mempool.space/address/${a}`;
    case 'ETH': return `https://etherscan.io/address/${a}`;
    case 'SOL': return `https://solscan.io/account/${a}`;
    default:    return null;
  }
}

async function handleQRAction(act, r) {
  if (act === 'copy') {
    const text = r.type === 'wifi' ? (r.password || r.value) : r.value;
    await window.restash.copy(text);
    toast('Copied');
    return;
  }
  if (act === 'primary') {
    if (r.type === 'url') {
      await window.restash.openExternal(r.value);
      window.restash.hideWindow?.();
    } else if (r.type === 'wifi') {
      await window.restash.copy(r.password || '');
      toast('Password copied');
    } else if (r.type === 'crypto') {
      const url = explorerURLForChain(r.chain, r.value);
      if (url) {
        await window.restash.openExternal(url);
        window.restash.hideWindow?.();
      } else {
        await window.restash.copy(r.value);
        toast('Copied');
      }
    } else {
      await window.restash.copy(r.value);
      toast('Copied');
    }
    return;
  }
  if (act === 'save')    return saveQRResultAsItem(r);
  if (act === 'dismiss') return window.restash.hideWindow?.();
}

// Save flow — switch back to list mode, open the editor pre-filled with the
// detected kind + value + label, so the user just confirms (or tweaks) and saves.
function saveQRResultAsItem(r) {
  let kind = 'text';
  let label = '';
  let value = r.value || '';
  let tag;

  if (r.type === 'url') {
    kind = 'url';
    label = r.host || value;
  } else if (r.type === 'crypto') {
    kind = 'cryptoAddress';
    tag = r.chain;
    label = `${r.chain} wallet`;
  } else if (r.type === 'wifi') {
    // Save the password as a text item — that's what's actually useful to paste.
    // SSID lives in the label for context.
    kind = 'text';
    value = r.password || '';
    label = `${r.ssid || 'Wi-Fi'} password`;
  } else if (r.type === 'vcard') {
    kind = 'text';
    label = 'Contact card';
  } else {
    kind = 'text';
    label = (value || '').slice(0, 40).replace(/\n/g, ' ').trim() || 'Text';
  }

  // Switch back to list mode so the editor's modal renders against a populated
  // popover (not the qr panel which would still be the visible body).
  applyMode('list');
  openEditor(null, { prefill: { kind, label, value, tag } });
}

function makeTile(item, idx) {
  const tile = document.createElement('button');
  if (!item) {
    tile.className = 'tile empty';
    tile.disabled = true;
    tile.innerHTML = `<span class="num">${idx + 1}</span>`;
    return tile;
  }
  const icon = iconForItem(item);
  // First file drives the image-bg decision for multi-file items.
  const firstFile = (item.kind === 'file' && Array.isArray(item.files) && item.files[0])
    || (item.kind === 'file' ? { storedPath: item.value, mime: item.mime } : null);
  const isImageFile = firstFile && (firstFile.mime || '').startsWith('image/') && firstFile.storedPath;
  const fileCount = (item.kind === 'file' && Array.isArray(item.files)) ? item.files.length : 0;
  const countBadge = fileCount > 1 ? `<span class="tile-count-badge">+${fileCount - 1}</span>` : '';
  // Every non-empty grid tile is, by construction, a pinned item of this stash.
  tile.className = 'tile pinned' + (isImageFile ? ' image-bg' : '');
  tile.dataset.id = item.id;
  tile.dataset.slot = String(idx + 1);
  const glyphLayout = `
      <span class="num">${idx + 1}</span>
      ${countBadge}
      <div class="ic${icon.isChain ? ' is-chain' : ''}">${item.kind === 'file' ? fileGlyph(firstFile && firstFile.mime) : icon.html}</div>
      <div class="lbl">${escapeHtml(item.label)}</div>
    `;
  if (isImageFile) {
    // onerror: if the stored image was deleted out-of-band, drop the image-bg
    // styling and fall back to the glyph layout instead of a broken thumbnail.
    const onerr = `this.parentElement.classList.remove('image-bg');this.parentElement.innerHTML=decodeURIComponent('${encodeURIComponent(glyphLayout).replace(/'/g, '%27')}')`;
    tile.innerHTML = `
      <img class="tile-bg" src="${fileThumbSrc(firstFile.storedPath)}" alt="" onerror="${onerr}" />
      <span class="num">${idx + 1}</span>
      ${countBadge}
      <div class="lbl">${escapeHtml(item.label)}</div>
    `;
  } else {
    tile.innerHTML = glyphLayout;
  }
  tile.addEventListener('click', () => pasteItem(item));
  tile.addEventListener('contextmenu', async (e) => {
    e.preventDefault();
    const action = await window.restash.rowMenu({ id: item.id, pinned: true });
    if (action) handleAction(action, item);
  });
  return tile;
}

function buildGridPage(stash) {
  const page = document.createElement('div');
  page.className = 'grid-page';
  page.dataset.stash = stash.id;
  const items = itemsForStash(stash);
  for (let i = 0; i < 9; i++) page.appendChild(makeTile(items[i], i));
  return page;
}

// ---------- cursor-modal unified page cycle (RES-33) ----------
// Page 0 is "Recent" (a vertical list of raw recent copies). Page 1 is the
// image-capable "All" grid (kept so pinned/captured IMAGE items — which only
// render as thumbnails on grid pages — stay reachable in the cursor numpad);
// it is skipped only when it holds no items. Pages 2+ are the remaining
// saved/auto stashes as the familiar 3×3 numpad grids. The cycle wraps. This
// is the SINGLE source of truth for the cursor numpad's pages.
function gridPages() {
  const pages = [{ id: 'recent', name: 'Recent', recent: true }];
  for (const s of computeStashes()) {
    // Only skip an empty "All" page; otherwise keep it so image items pinned to
    // All remain reachable as thumbnails in the cursor grid.
    if (s.id === 'all' && itemsForStash(s).length === 0) continue;
    pages.push(s);
  }
  return pages;
}

function clampGridPageIdx() {
  const n = gridPages().length;
  if (!n) return 0;
  state.gridPageIdx = ((state.gridPageIdx % n) + n) % n;
  return state.gridPageIdx;
}

// The frozen recents for THIS summon (capped at clipHistoryMax, newest-first).
// Captured once when the popover is shown so the 1–9 mapping never shifts while
// the modal is open. Empty when memory is Off or history is empty. Main already
// trims stored history to clipHistoryMax, so the cap here is belt-and-braces.
function recentsForModal() {
  if (state.clipHistoryMax <= 0) return [];
  return state.recentSnapshot.slice(0, state.clipHistoryMax);
}

// Build the Recent list page — same footprint as a grid page (it IS a
// .grid-page so the slide transition reuses the existing machinery), but its
// content is a vertically scrolling list rather than a 3×3 grid.
function buildRecentPage() {
  const page = document.createElement('div');
  page.className = 'grid-page recent-grid-page';
  page.dataset.stash = 'recent';

  const recents = recentsForModal();
  if (!recents.length) {
    const empty = document.createElement('div');
    empty.className = 'rlist-empty';
    const off = state.clipHistoryMax <= 0;
    empty.innerHTML = `
      <div class="rlist-empty-glyph">${ICONS.clip}</div>
      <div class="rlist-empty-title">${off ? 'Clipboard memory is off' : 'No recent copies yet'}</div>
      <div class="rlist-empty-hint">${off
        ? 'Turn on Recent history in Settings to see copies here.'
        : 'Copy something and it shows up here.'}</div>`;
    page.appendChild(empty);
    return page;
  }

  const list = document.createElement('div');
  list.className = 'rlist';
  recents.forEach((entry, i) => {
    list.appendChild(buildModalRecentRow(entry, i));
  });
  page.appendChild(list);
  return page;
}

// One Recent row in the cursor modal: subtle leading auto-detect glyph +
// one truncated single line of the copied text + a 1–9 quick-key on the right.
// No tag chips, no badges, no timestamps.
function buildModalRecentRow(entry, i) {
  const row = document.createElement('div');
  const hasKey = i < 9;
  row.className = 'rrow' + (i === state.recentSelIdx ? ' selected' : '') + (hasKey ? '' : ' nokey');
  row.dataset.ridx = String(i);
  const img = recentImageFile(entry);
  const file = img ? null : recentFileEntry(entry);
  if (img) {
    // Captured/stored image recent — render the thumbnail, reusing the same
    // file:// thumbnail path (encoded src + glyph onerror) as image File items.
    const onerr = thumbOnError(`<span class="glyph" title="image">${fileGlyph(img.mime)}</span>`);
    row.classList.add('rrow-image');
    row.innerHTML = `
      <img class="glyph rrow-thumb" src="${fileThumbSrc(img.storedPath || img.path)}" alt="" onerror="${onerr}" />
      <span class="clip">${escapeHtml(displayFileName(img) || 'Image')}</span>
      <span class="qkey">${hasKey ? (i + 1) : '·'}</span>`;
  } else if (file) {
    // Copied-file recent (pdf/doc/video/large) — file glyph + name + size.
    const sz = file.size ? ` · ${formatBytes(file.size)}` : '';
    row.innerHTML = `
      <span class="glyph" title="file">${fileGlyph(file.mime)}</span>
      <span class="clip">${escapeHtml((displayFileName(file) || 'File') + sz)}</span>
      <span class="qkey">${hasKey ? (i + 1) : '·'}</span>`;
  } else {
    const oneLine = String(entry.text || '').replace(/\s+/g, ' ').trim();
    const kind = detectRecentKind(oneLine);
    row.innerHTML = `
      <span class="glyph" title="${kind}">${RECENT_GLYPH[kind]}</span>
      <span class="clip">${escapeHtml(oneLine)}</span>
      <span class="qkey">${hasKey ? (i + 1) : '·'}</span>`;
  }
  row.addEventListener('mouseenter', () => { state.recentSelIdx = i; refreshRecentSel(); });
  row.addEventListener('click', () => pasteRecentEntry(entry));
  return row;
}

// Keep the selected Recent row highlighted + scrolled into view.
function refreshRecentSel() {
  // Scope to the centered page so a lingering exiting page (mid page-cycle)
  // can't capture the selection / steal the scrollIntoView.
  const rows = Array.from((gridEl.querySelector('.grid-page.center') || gridEl).querySelectorAll('.rrow'));
  rows.forEach((r, i) => r.classList.toggle('selected', i === state.recentSelIdx));
  if (rows[state.recentSelIdx]) rows[state.recentSelIdx].scrollIntoView({ block: 'nearest' });
}

// Paste a raw recent clip — reuses the RES-11 paste path (restores the prior
// clipboard) so muscle memory and behavior match the menu-dropdown Recent rows.
function pasteRecentEntry(entry) {
  if (!entry) return;
  // Captured image recents paste as a file (like image File items), not text.
  // Copied-file recents (pdf/doc/video/large) paste their stored or original
  // path through the same file-paste path. Plain text recents paste their text.
  const img = recentImageFile(entry);
  let payload;
  if (img) {
    payload = { filePaths: [img.storedPath] };
  } else {
    const file = recentFileEntry(entry);
    if (file) {
      const p = recentFilePastePath(file);
      payload = p ? { filePaths: [p] } : entry.text;
    } else {
      payload = entry.text;
    }
  }
  return Promise.resolve(window.restash.pasteActive(payload))
    .then((result) => {
      if (result && result.ok) return;
      if (result && result.reason === 'no-accessibility') {
        accessGranted = false;
        refreshAccessUI();
        toast(`Grant Accessibility to "Restash" in System Settings, then try again`);
        return;
      }
      toast(`Paste failed: ${(result && result.reason) || 'unknown'} — value is on clipboard`);
    })
    .catch((err) => toast(`Paste failed: ${(err && err.message) || 'unknown'} — value is on clipboard`));
}

function buildPage(page) {
  return page.recent ? buildRecentPage() : buildGridPage(page);
}

// Header: ‹ name › arrows + animated stash name. Arrows + the name cluster
// drive the same unified cycle as the hotkey and the pager dots.
function renderStashHeader(pages, activeIdx, previousIdx) {
  const headerEl = document.querySelector('#gridWrap .stash-header');
  const nameEl = document.getElementById('stashName');
  if (!nameEl) return;

  // Wire up the ‹ › arrows once (they live in the markup; idempotent).
  if (headerEl && !headerEl.dataset.wired) {
    headerEl.dataset.wired = '1';
    headerEl.querySelector('.stash-arrow.prev')?.addEventListener('click', () => cycleStash(-1));
    headerEl.querySelector('.stash-arrow.next')?.addEventListener('click', () => cycleStash(1));
  }

  const setName = () => {
    if (previousIdx === undefined || previousIdx === activeIdx) {
      nameEl.innerHTML = `<span class="label">${escapeHtml(pages[activeIdx].name)}</span>`;
      return;
    }
    nameEl.querySelectorAll('.label').forEach((old) => {
      old.classList.remove('entering', 'in');
      old.classList.add('exiting');
      requestAnimationFrame(() => old.classList.add('out'));
      setTimeout(() => { if (old.parentNode) old.remove(); }, 280);
    });
    const newLabel = document.createElement('span');
    newLabel.className = 'label entering';
    newLabel.textContent = pages[activeIdx].name;
    nameEl.appendChild(newLabel);
    requestAnimationFrame(() => newLabel.classList.add('in'));
  };
  setName();

  // Pager dots — one per page, current page filled. Clicking jumps directly.
  const dots = document.getElementById('stashDots');
  if (dots) {
    dots.innerHTML = '';
    pages.forEach((p, i) => {
      const d = document.createElement('i');
      if (i === activeIdx) d.className = 'on';
      d.title = p.name;
      d.addEventListener('click', () => {
        if (i !== state.gridPageIdx) cycleStash(i - state.gridPageIdx);
      });
      dots.appendChild(d);
    });
    dots.classList.toggle('hidden', pages.length < 2);
  }
}

function renderGrid() {
  emptyEl.classList.add('hidden');
  listEl.classList.add('hidden');
  const wrap = document.getElementById('gridWrap');
  if (wrap) wrap.classList.remove('hidden');

  const pages = gridPages();
  const activeIdx = clampGridPageIdx();
  renderStashHeader(pages, activeIdx);

  // Cycle hint — only meaningful when there's more than one page. Built from
  // the user's *current* hotkey so it tracks whatever they've set in Settings:
  // hold the modifiers, tap the same combo again to advance the page.
  const cycleHint = document.getElementById('gridCycleHint');
  const cycleKey  = document.getElementById('gridCycleKey');
  if (cycleHint && cycleKey) {
    if (pages.length > 1) {
      cycleKey.textContent = prettyHotkey(state.hotkey);
      cycleHint.classList.remove('hidden');
    } else {
      cycleHint.classList.add('hidden');
    }
  }

  const page = buildPage(pages[activeIdx]);
  page.classList.add('center');
  gridEl.innerHTML = '';
  gridEl.appendChild(page);
  if (pages[activeIdx].recent) refreshRecentSel();
}

// Called when the user presses the hotkey again while the cursor numpad is
// already open (also driven by the ‹ › arrows, the pager dots and ←/→).
// Slides in the next page's content. Wraps across Recent + every stash.
function cycleStash(direction = 1) {
  const pages = gridPages();
  if (pages.length < 2) return; // nothing to cycle through
  const fromIdx = clampGridPageIdx();
  const toIdx = ((fromIdx + direction) % pages.length + pages.length) % pages.length;
  if (fromIdx === toIdx) return;
  state.gridPageIdx = toIdx;
  // Reset Recent selection when arriving on the Recent page.
  if (pages[toIdx].recent) state.recentSelIdx = 0;

  // Header + dots update
  renderStashHeader(pages, toIdx, fromIdx);

  // Build the new page positioned off-screen, then transition both pages.
  // Use querySelectorAll so rapid cycling doesn't leave stragglers behind.
  const oldPages = Array.from(gridEl.querySelectorAll('.grid-page'));
  const newPage = buildPage(pages[toIdx]);
  newPage.classList.add(direction > 0 ? 'enter-right' : 'enter-left');
  gridEl.appendChild(newPage);
  // Force reflow so the transition actually runs from the off-screen state.
  void newPage.offsetWidth;

  oldPages.forEach((oldPage) => {
    oldPage.classList.remove('center', 'enter-right', 'enter-left');
    oldPage.classList.add(direction > 0 ? 'exit-left' : 'exit-right');
    setTimeout(() => { if (oldPage.parentNode) oldPage.remove(); }, 320);
  });
  newPage.classList.remove('enter-right', 'enter-left');
  newPage.classList.add('center');
  if (pages[toIdx].recent) requestAnimationFrame(refreshRecentSel);
}

// Drag-reorder state for the stash chip bar.
let draggedStashId = null;

function clearStashDropIndicators() {
  document.querySelectorAll('.stash-bar .stash-tab').forEach((t) => {
    t.classList.remove('drop-before', 'drop-after');
  });
}

function onStashDragStart(e) {
  draggedStashId = e.currentTarget.dataset.stashId;
  e.currentTarget.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  // Firefox requires setData to actually fire drop.
  try { e.dataTransfer.setData('text/plain', draggedStashId); } catch {}
}

function onStashDragOver(e) {
  if (!draggedStashId) return;
  const target = e.currentTarget;
  if (target.dataset.stashId === draggedStashId) return;
  if (!target.classList.contains('user')) return; // can't drop on "All" or auto stashes
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const rect = target.getBoundingClientRect();
  const before = (e.clientX - rect.left) < rect.width / 2;
  clearStashDropIndicators();
  target.classList.add(before ? 'drop-before' : 'drop-after');
}

function onStashDragLeave(e) {
  e.currentTarget.classList.remove('drop-before', 'drop-after');
}

async function onStashDrop(e) {
  e.preventDefault();
  if (!draggedStashId) return;
  const target = e.currentTarget;
  const targetId = target.dataset.stashId;
  if (targetId === draggedStashId) return;

  const rect = target.getBoundingClientRect();
  const before = (e.clientX - rect.left) < rect.width / 2;

  // Compute new id sequence for user stashes.
  const list = [...availableStashes];
  const fromIdx = list.findIndex((s) => s.id === draggedStashId);
  if (fromIdx === -1) return;
  const [moved] = list.splice(fromIdx, 1);
  let toIdx = list.findIndex((s) => s.id === targetId);
  if (toIdx === -1) {
    list.push(moved);
  } else {
    if (!before) toIdx += 1;
    list.splice(toIdx, 0, moved);
  }

  const ids = list.map((s) => s.id);
  await window.restash.reorderStashes(ids);
  availableStashes = list;

  // Keep the same stash visually active across the reorder.
  const refreshed = listStashes();
  const activeId = refreshed[state.stashIdx]?.id;
  if (activeId) {
    const newIdx = refreshed.findIndex((s) => s.id === activeId);
    if (newIdx >= 0) state.stashIdx = newIdx;
  }
  render();
}

function onStashDragEnd() {
  document.querySelectorAll('.stash-bar .stash-tab').forEach((t) => {
    t.classList.remove('dragging', 'drop-before', 'drop-after');
  });
  draggedStashId = null;
}

function renderListStashBar() {
  const bar = document.getElementById('stashBar');
  if (!bar) return;
  const stashes = listStashes();
  const activeIdx = clampStashIdx(state.stashIdx ?? 0, stashes.length);

  // Stash bar is always present in list mode now — the "+ New" chip needs
  // somewhere to live even when no custom stashes exist yet.
  bar.style.display = '';
  const tabsHTML = stashes.map((s, i) => {
    // Only persisted USER stashes (id format "s_…") are draggable. "All"
    // stays pinned at the leftmost slot; auto-derived kind-stashes aren't
    // backed by real records so reordering them would be meaningless.
    const isUser = typeof s.id === 'string' && s.id.startsWith('s_');
    return `<button type="button" class="stash-tab${i === activeIdx ? ' active' : ''}${isUser ? ' user' : ''}" data-idx="${i}" data-stash-id="${escapeHtml(s.id)}"${isUser ? ' draggable="true"' : ''}>${escapeHtml(s.name)}</button>`;
  }).join('');
  // Show an edit (✎) chip only when the active stash is a user-created one
  // (can't edit "All" or auto-derived kind stashes).
  const active = stashes[activeIdx];
  const showEdit = active && typeof active.id === 'string' && active.id.startsWith('s_');
  bar.innerHTML = tabsHTML + (showEdit ? `<button type="button" class="stash-edit-icon" id="editStashBtn" title="Edit ${escapeHtml(active.name)}">✎</button>` : '') + `
    <button type="button" class="stash-tab new" id="newStashTab" title="New stash">+ New</button>
    <input type="text" class="stash-tab-input hidden" id="newStashTabInput" placeholder="Stash name…" autocomplete="off" />
  `;
  if (showEdit) {
    document.getElementById('editStashBtn').addEventListener('click', () => window.restash.openStashEditWindow(active.id));
  }

  for (const tab of bar.querySelectorAll('.stash-tab:not(.new)')) {
    tab.addEventListener('click', () => {
      state.stashIdx = Number(tab.dataset.idx);
      render();
    });
    if (tab.classList.contains('user')) {
      tab.addEventListener('dragstart', onStashDragStart);
      tab.addEventListener('dragover',  onStashDragOver);
      tab.addEventListener('dragleave', onStashDragLeave);
      tab.addEventListener('drop',      onStashDrop);
      tab.addEventListener('dragend',   onStashDragEnd);
    }
  }

  const newBtn = document.getElementById('newStashTab');
  const newInput = document.getElementById('newStashTabInput');
  newBtn.addEventListener('click', () => {
    newBtn.classList.add('hidden');
    newInput.classList.remove('hidden');
    newInput.value = '';
    setTimeout(() => newInput.focus(), 0);
  });
  newInput.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const name = newInput.value.trim();
      if (!name) return;
      const res = await window.restash.createStash(name);
      if (res?.ok && res.stash) {
        availableStashes.push(res.stash);
        // Jump straight to the new stash so the user sees it active.
        const refreshed = listStashes();
        state.stashIdx = refreshed.findIndex((s) => s.id === res.stash.id);
        render();
      } else if (res?.reason === 'duplicate-name') {
        newInput.classList.add('shake');
        setTimeout(() => newInput.classList.remove('shake'), 400);
      }
    } else if (e.key === 'Escape') {
      newBtn.classList.remove('hidden');
      newInput.classList.add('hidden');
    }
  });
  newInput.addEventListener('blur', () => {
    // Tap-out cancels (so the input doesn't sit open forever).
    newBtn.classList.remove('hidden');
    newInput.classList.add('hidden');
  });
}

function cycleListStash(direction = 1) {
  const stashes = listStashes();
  if (stashes.length < 2) return;
  state.stashIdx = clampStashIdx((state.stashIdx ?? 0) + direction, stashes.length);
  render();
}

// Compact relative time for Recent rows: "now", "2m", "3h", "5d".
function timeAgo(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.floor(h / 24);
  return `${d}d`;
}

// ---------- Recent (clipboard memory) ----------
// Renders the RECENT section at the top of the list. Self-contained so it can
// be re-rendered on its own when new copies stream in (clipboard-history:updated)
// without rebuilding the whole list. Only shown in list mode, when the feature
// is on (max > 0), there's history, and the user isn't searching.
function renderRecent() {
  if (!listEl) return;
  // Remove any prior block first so this is idempotent.
  const prior = document.getElementById('recentBlock');
  if (prior) prior.remove();

  // Only show RECENT when the active stash/section is "All" — an individual
  // stash view never renders the menu-bar Recent block.
  const visible = state.mode === 'list'
    && activeStashId() === 'all'
    && state.clipHistoryMax > 0
    && state.clipHistory.length > 0
    && !state.search;
  if (!visible) {
    // If Recent just emptied and there are no saved items either, the list
    // should fall back to the empty state — do a full render to handle that.
    if (state.mode === 'list' && state.items.length === 0
        && !listEl.classList.contains('hidden') && !listEl.firstChild) {
      render();
    }
    return;
  }

  // If the empty-state is currently showing (no saved items), a full render
  // is needed to swap it out for the list — re-entrancy guarded by the block
  // check above.
  if (listEl.classList.contains('hidden')) { render(); return; }

  const block = document.createElement('div');
  block.id = 'recentBlock';

  const header = document.createElement('div');
  header.className = 'list-section recent-section';
  header.innerHTML = `
    <span class="rs-label">Recent</span>
    <button type="button" class="rs-clear" title="Clear recent history">Clear ✕</button>
  `;
  header.querySelector('.rs-clear').addEventListener('click', async (e) => {
    e.stopPropagation();
    try { await window.restash.clipboardHistory.clear(); } catch {}
    state.clipHistory = [];
    renderRecent();
  });
  block.appendChild(header);

  state.clipHistory.slice(0, state.clipHistoryMax).forEach((entry) => {
    block.appendChild(buildRecentRow(entry));
  });

  // Always sits at the very top, above pinned.
  listEl.insertBefore(block, listEl.firstChild);
}

// One Recent row — reuses the row look (icon tile + mono text + relative time);
// on hover/selected it reveals Paste · Save to Restash · Share · QR.
function buildRecentRow(entry) {
  const row = document.createElement('div');
  row.className = 'row recent-row';
  row.dataset.cid = entry.id;

  const img = recentImageFile(entry);
  const file = img ? null : recentFileEntry(entry);
  const isByRef = !!(file && file.byRef);
  // A by-ref recent is a video or oversized file kept by path (not copied into
  // the vault); it gets a Save-to-Downloads action instead of QR.
  let oneLine;
  if (img) {
    oneLine = displayFileName(img) || 'Image';
  } else if (file) {
    const nm = displayFileName(file);
    const sz = file.size ? ` · ${formatBytes(file.size)}` : '';
    oneLine = `${nm}${sz}`;
  } else {
    oneLine = String(entry.text || '').replace(/\s+/g, ' ').trim();
  }
  // Same auto-detect leading glyph as the RES-33 cursor-modal recents: link
  // icon for URLs, wallet icon for crypto addresses, neutral clip otherwise.
  // Captured images render their actual thumbnail; copied files render the file
  // glyph for their mime (video glyph for videos).
  const kind = img ? 'image' : (file ? 'file' : detectRecentKind(oneLine));
  let iconHtml;
  if (img) {
    iconHtml = `<img class="file-thumb" src="${fileThumbSrc(img.storedPath || img.path)}" alt="" onerror="${thumbOnError(fileGlyph(img.mime))}" />`;
  } else if (file) {
    iconHtml = fileGlyph(file.mime);
  } else {
    iconHtml = RECENT_GLYPH[kind];
  }

  row.innerHTML = `
    <div class="row-main">
      <div class="icon recent-icon${img ? ' is-thumb' : ''}" title="${kind}">
        ${iconHtml}
      </div>
      <div class="text">
        <span class="label mono">${escapeHtml(oneLine)}</span>
      </div>
      <div class="recent-right">
        <span class="recent-time">${timeAgo(entry.capturedAt)}</span>
        <div class="recent-actions">
          <button class="row-act" data-ract="paste" title="Paste" aria-label="Paste">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L19 7"/></svg>
          </button>
          ${isByRef ? `<button class="row-act" data-ract="download" title="Save to Downloads" aria-label="Save to Downloads">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 11l4 4 4-4"/><path d="M5 21h14"/></svg>
          </button>` : ''}
          <button class="row-act" data-ract="save" title="Save to Restash" aria-label="Save to Restash">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          </button>
          <button class="row-act" data-ract="share" title="Share…" aria-label="Share">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>
          </button>
          ${(img || file) ? '' : `<button class="row-act" data-ract="qr" title="Show QR code" aria-label="Show QR code">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v3M14 21h3M21 17v4h-4"/></svg>
          </button>`}
          <button class="row-act" data-ract="remove" title="Remove from history" aria-label="Remove from history">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;

  row.addEventListener('click', (e) => {
    const actBtn = e.target.closest('.row-act');
    const act = actBtn ? actBtn.dataset.ract : 'paste'; // clicking the row pastes
    e.stopPropagation();
    if (act === 'paste') {
      // Reuse the shared recent-paste path (restores the prior clipboard and
      // surfaces a toast / access-UI refresh if Accessibility isn't granted).
      pasteRecentEntry(entry);
    } else if (act === 'download') {
      // By-ref recent (video / oversized): copy the original file to Downloads.
      const p = recentFilePastePath(file);
      if (!p) { toast('File path unavailable'); return; }
      (async () => {
        try {
          const r = await window.restash.saveFileCopy(p);
          if (r && r.ok) toast(`Saved to Downloads: ${(r.savedPath || '').split('/').pop()}`);
          else toast(`Save failed: ${(r && r.reason) || 'unknown'}`);
        } catch (err) {
          toast(`Save failed: ${(err && err.message) || 'unknown'}`);
        }
      })();
    } else if (act === 'save') {
      // Open the editor pre-filled for the user to label. Image recents seed a
      // file item carrying the captured image; copied-file recents seed a file
      // item carrying that file; text recents seed a text item.
      applyMode('list');
      if (img) {
        openEditor(null, { prefill: { kind: 'file', files: [{ storedPath: img.storedPath, mime: img.mime, originalName: displayFileName(img) }] } });
      } else if (file) {
        const seed = { mime: file.mime, originalName: displayFileName(file), size: file.size };
        if (file.storedPath) seed.storedPath = file.storedPath;
        else { seed.path = file.path; seed.byRef = true; }
        openEditor(null, { prefill: { kind: 'file', files: [seed] } });
      } else {
        openEditor(null, { prefill: { kind: 'text', value: entry.text } });
      }
    } else if (act === 'share') {
      if (img) {
        window.restash.shareItem({ filePath: img.storedPath, filePaths: [img.storedPath], iconPath: img.storedPath, label: 'Recent image' });
      } else if (file) {
        const p = recentFilePastePath(file);
        if (p) window.restash.shareItem({ filePath: p, filePaths: [p], label: 'Recent file' });
      } else {
        window.restash.shareItem({ text: entry.text, label: 'Recent copy' });
      }
    } else if (act === 'qr') {
      openQR({ label: 'Recent copy', value: entry.text });
    } else if (act === 'remove') {
      // Drop this entry from clipboard history; main broadcasts the updated
      // list back via clipboardHistory.onUpdated, which re-renders Recent.
      (async () => {
        try {
          const updated = await window.restash.clipboardHistory.remove(entry.id);
          state.clipHistory = Array.isArray(updated) ? updated : state.clipHistory.filter((e2) => e2.id !== entry.id);
        } catch {
          state.clipHistory = state.clipHistory.filter((e2) => e2.id !== entry.id);
        }
        if (state.mode === 'list') renderRecent();
      })();
    }
  });

  return row;
}

function renderList() {
  const wrap = document.getElementById('gridWrap');
  if (wrap) wrap.classList.add('hidden');
  renderListStashBar();
  const rows = filtered();
  // The Recent (clipboard memory) block can stand on its own even when the
  // user has no saved items yet — so only show the empty state when BOTH the
  // saved items AND the visible Recent block are empty.
  const hasRecent = activeStashId() === 'all' && state.clipHistoryMax > 0 && state.clipHistory.length > 0 && !state.search;
  if (state.items.length === 0 && !hasRecent) {
    emptyEl.classList.remove('hidden');
    listEl.classList.add('hidden');
    return;
  }
  emptyEl.classList.add('hidden');
  listEl.classList.remove('hidden');

  // Clear stale selection (e.g., when filter narrows out the selected row).
  // No default-select on load — the dark highlight + peek strip only appear
  // on hover (or after explicit keyboard navigation via arrow keys).
  if (state.selectedId && !rows.find((r) => r.id === state.selectedId)) {
    state.selectedId = null;
  }

  // Pin state is per-stash — everything below is relative to the focused stash.
  const activeId = activeStashId();

  listEl.innerHTML = '';

  // Clipboard memory: RECENT section at the very top of list mode.
  renderRecent();

  const addSection = (text) => {
    const h = document.createElement('div');
    h.className = 'list-section';
    h.textContent = text;
    listEl.appendChild(h);
  };
  let lastPinned = null;
  rows.forEach((item, idx) => {
    const icon = iconForItem(item);
    const isSel = item.id === state.selectedId;
    const pinnedHere = isPinned(item, activeId);

    // Labelled section headers so pinned vs. unpinned reads at a glance.
    // "Pinned" sits above the pinned block; "More items" above the rest
    // (only emitted at the transition, i.e. when both groups exist).
    if (lastPinned === null && pinnedHere) {
      addSection('Pinned');
    } else if (lastPinned === true && !pinnedHere) {
      addSection('More items');
    }
    lastPinned = pinnedHere;

    const row = document.createElement('div');
    row.className = 'row' + (isSel ? ' selected' : '') + (pinnedHere ? ' is-pinned' : '');
    row.dataset.id = item.id;
    // Only pinned rows are draggable — they participate in the explicit numpad ordering.
    if (pinnedHere) row.draggable = true;

    // Tag chip only appears when there's a tag AND we're not already showing
    // a chain badge for it (chain badge = tag visualised).
    const tagChip = (item.tag && !icon.isChain)
      ? `<span class="tag-chip">${escapeHtml(item.tag)}</span>`
      : '';
    // Pinned rows always show a small pin glyph; on hover it swaps to the
    // drag grip (⋮⋮) to signal the row can be reordered.
    const dragHandle = pinnedHere
      ? `<span class="drag-handle" aria-hidden="true"><span class="pg-pin"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M9.5 2.5h5a1 1 0 0 1 .7 1.7l-.7.7v4.6l2.3 2.3a1 1 0 0 1-.7 1.7H13v6a1 1 0 0 1-2 0v-6H7.6a1 1 0 0 1-.7-1.7l2.3-2.3V4.9l-.7-.7a1 1 0 0 1 .7-1.7z"/></svg></span><span class="pg-grip">⋮⋮</span></span>`
      : '';
    const keyHint = isSel
      ? `<span class="key">↵</span>`
      : (idx < 9 ? `<span class="key">⌘${idx + 1}</span>` : '');

    // Hover-only actions (QR + native share). Replace the key indicator on hover.
    // QR is meaningless for file items (would just encode a local path), so
    // skip it there.
    const qrButton = (item.kind === 'file' || item.kind === 'agent' || item.kind === 'environment') ? '' : `
        <button class="row-act" data-act="qr" title="Show QR code" aria-label="Show QR code">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="7" height="7" rx="1"/>
            <rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/>
            <path d="M14 14h3v3M21 14v3M14 21h3M21 17v4h-4"/>
          </svg>
        </button>`;
    const rowActions = `
      <div class="row-actions">
        ${qrButton}
        <button class="row-act" data-act="share" title="Share…" aria-label="Share">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3v12"/>
            <path d="M8 7l4-4 4 4"/>
            <path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>
          </svg>
        </button>
      </div>
    `;

    row.innerHTML = `
      <div class="row-main">
        ${dragHandle}
        <div class="icon${icon.isChain ? ' is-chain' : ''}${icon.isStack ? ' is-stack' : ''}">${icon.html}</div>
        <div class="text">
          <span class="label">${escapeHtml(item.label)}</span>${tagChip}
        </div>
        ${keyHint}
        ${rowActions}
      </div>
      <div class="row-peek">${peekHTML(item)}</div>
    `;

    if (pinnedHere) {
      row.addEventListener('dragstart', (e) => {
        state.draggingId = item.id;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', item.id);
      });
      row.addEventListener('dragend', () => {
        state.draggingId = null;
        row.classList.remove('dragging');
        listEl.querySelectorAll('.row.drop-before, .row.drop-after').forEach((el) => {
          el.classList.remove('drop-before', 'drop-after');
        });
      });
      row.addEventListener('dragover', (e) => {
        if (!state.draggingId || state.draggingId === item.id) return;
        const dragging = state.items.find((i) => i.id === state.draggingId);
        if (!dragging || !isPinned(dragging, activeId)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const r = row.getBoundingClientRect();
        const before = (e.clientY - r.top) < r.height / 2;
        row.classList.toggle('drop-before', before);
        row.classList.toggle('drop-after', !before);
      });
      row.addEventListener('dragleave', () => {
        row.classList.remove('drop-before', 'drop-after');
      });
      row.addEventListener('drop', (e) => {
        e.preventDefault();
        const draggedId = state.draggingId;
        if (!draggedId || draggedId === item.id) return;
        const r = row.getBoundingClientRect();
        const before = (e.clientY - r.top) < r.height / 2;
        reorderPinned(draggedId, item.id, before, activeId);
      });
    }
    row.addEventListener('click', (e) => {
      // Hover action button clicks shouldn't trigger paste.
      const actBtn = e.target.closest('.row-act');
      if (actBtn) {
        e.stopPropagation();
        const act = actBtn.dataset.act;
        if (act === 'qr') openQR(item);
        else if (act === 'share') {
          // For URLs use both text+url so Mail / Messages can offer to send a link.
          const url = item.kind === 'url' ? item.value : null;

          // File items: derive paths/mime from files[] (the source of truth);
          // item.value/item.mime are only legacy single-file fallbacks. The
          // Swift share helper wraps each path as an NSURL fileURL so AirDrop /
          // Mail / Messages recognize them as real files (attachments).
          const _files = (Array.isArray(item.files) && item.files.length)
            ? item.files
            : [{ storedPath: item.value, mime: item.mime }];
          const _first = _files[0] || {};
          const filePaths = item.kind === 'file'
            ? _files.map((f) => f.storedPath).filter(Boolean)
            : null;
          // Back-compat single path (first file) for any single-file consumer.
          const filePath = item.kind === 'file' ? (_first.storedPath || null) : null;

          // Preview icon for the share sheet. Crypto items use their chain
          // logo when set; file images use their actual thumbnail; otherwise
          // the kind icon.
          let iconPath = null;
          if (item.kind === 'cryptoAddress') {
            iconPath = (item.tag && CHAINS[item.tag])
              ? `assets/chains/${item.tag.toLowerCase()}.svg`
              : 'assets/wallet.svg';
          } else if (item.kind === 'file' && (_first.mime || '').startsWith('image/')) {
            iconPath = _first.storedPath; // absolute path; main resolves OK
          }

          window.restash.shareItem({
            text: item.kind === 'file' ? null : item.value,
            url,
            filePath,
            filePaths,
            label: item.label,
            iconPath,
          });
        }
        return;
      }
      state.selectedId = item.id;
      pasteItem(item);
    });
    row.addEventListener('mouseenter', () => {
      if (state.selectedId !== item.id) {
        state.selectedId = item.id;
        updateSelectionHighlight();
      }
    });
    row.addEventListener('contextmenu', async (e) => {
      e.preventDefault();
      state.selectedId = item.id;
      updateSelectionHighlight();
      const action = await window.restash.rowMenu({ id: item.id, pinned: isPinned(item, activeId) });
      if (action) handleAction(action, item);
    });
    listEl.appendChild(row);
  });
  scrollSelectedIntoView();
}

// Middle-truncate a wallet address: first 5 + … + last 5, the way wallets
// are conventionally shown. Short strings pass through untouched.
function truncateWallet(addr) {
  const a = String(addr || '');
  return a.length <= 12 ? a : `${a.slice(0, 5)}…${a.slice(-5)}`;
}

// Rich, multi-line detail shown in the expanded row peek (the selected row).
// The goal: the user sees ALL the data at a glance — useful for checking an
// item without pasting it.
//   crypto  → full address, centered
//   file    → one line per file (name + size)
//   contact → one labeled line per detail (email / phone / company / wallet)
//   else    → the raw value on a single line
function peekHTML(item) {
  if (item.kind === 'cryptoAddress') {
    return `<div class="peek-wallet">${escapeHtml(truncateWallet(item.value))}</div>`;
  }
  if (item.kind === 'file') {
    const files = Array.isArray(item.files) && item.files.length
      ? item.files
      : [{ originalName: item.originalName, size: item.size, storedPath: item.value }];
    return files.map((f) => {
      const name = escapeHtml(displayFileName(f));
      const size = f.size ? escapeHtml(formatBytes(f.size)) : '';
      return `<div class="peek-file"><span class="pf-name">${name}</span><span class="pf-size">${size}</span></div>`;
    }).join('');
  }
  if (item.kind === 'contact') {
    const c = item.contact || {};
    const rows = [];
    if (c.email)   rows.push(['Email', c.email]);
    if (c.phone)   rows.push(['Phone', c.phone]);
    if (c.company) rows.push(['Company', c.company]);
    if (c.wallet)  rows.push(['Wallet', truncateWallet(c.wallet)]);
    if (!rows.length) return `<div class="peek-line">${escapeHtml(item.value || '')}</div>`;
    return rows.map(([k, v]) =>
      `<div class="peek-kv"><span class="pk">${escapeHtml(k)}</span><span class="pv">${escapeHtml(v)}</span></div>`
    ).join('');
  }
  if (item.kind === 'agent') {
    // Agent personas are long markdown. Show the first few meaningful lines
    // with markdown syntax stripped — enough to recognise the persona at a
    // glance without dumping the whole prompt into the row.
    const lines = String(item.value || '')
      .split('\n')
      .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s+/, '').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (!lines.length) return `<div class="peek-line">${escapeHtml(item.value || '')}</div>`;
    return lines.map((l, i) =>
      `<div class="peek-agent-line${i === 0 ? ' head' : ''}">${escapeHtml(l)}</div>`
    ).join('');
  }
  if (item.kind === 'environment') {
    const targets = Array.isArray(item.env?.targets) ? item.env.targets : [];
    if (!targets.length) return `<div class="peek-line">No sites or apps</div>`;
    return targets.map((t) => {
      const ic = t.type === 'app' ? ICONS.environment : ICONS.url;
      return `<div class="peek-env"><span class="pe-ic">${ic}</span><span class="pe-val">${escapeHtml(t.value || '')}</span></div>`;
    }).join('');
  }
  return `<div class="peek-line">${escapeHtml(item.value || '')}</div>`;
}

function updateSelectionHighlight() {
  const rows = filtered();

  let selectedEl = null;
  let selectedItem = null;
  const rowEls = listEl.querySelectorAll('.row');
  rowEls.forEach((el, idx) => {
    const isSel = el.dataset.id === state.selectedId;
    el.classList.toggle('selected', isSel);

    // Flip the key indicator: ↵ on selected, ⌘1–9 elsewhere.
    const keyEl = el.querySelector('.key');
    if (keyEl) {
      const item = rows[idx];
      if (isSel) {
        keyEl.textContent = '↵';
      } else if (idx < 9 && item) {
        keyEl.textContent = '⌘' + (idx + 1);
      } else {
        keyEl.textContent = '';
      }
    }

    if (isSel) {
      selectedEl = el;
      selectedItem = rows[idx];
    }
  });
  // Inline preview (the .preview span) is driven purely by the .selected
  // class via CSS opacity — no inserted strip, so no layout shift.
}

function scrollSelectedIntoView() {
  const el = listEl.querySelector('.row.selected');
  if (el) el.scrollIntoView({ block: 'nearest' });
}

function moveSelection(delta) {
  const rows = filtered();
  if (rows.length === 0) return;
  const idx = rows.findIndex((r) => r.id === state.selectedId);
  const nextIdx = Math.max(0, Math.min(rows.length - 1, (idx === -1 ? 0 : idx + delta)));
  state.selectedId = rows[nextIdx].id;
  updateSelectionHighlight();
  scrollSelectedIntoView();
}

function selectedItem() {
  return filtered().find((r) => r.id === state.selectedId) || null;
}

// ---------- actions ----------
function handleAction(act, item) {
  if (act === 'paste') pasteItem(item);
  else if (act === 'edit') openEditor(item);
  else if (act === 'qr') openQR(item);
  else if (act === 'pin' || act === 'unpin') {
    // Pinning acts on the stash currently in focus. The numpad has 9 slots,
    // so each stash caps at 9 pins. Unpinning is always allowed.
    const sid = activeStashId();
    if (act === 'pin') {
      if (pinnedInStash(sid).length >= 9) {
        toast('Numpad full — 9 pins per stash');
        return;
      }
      if (!item.pins) item.pins = {};
      item.pins[sid] = nextPinOrder(sid);
    } else if (item.pins) {
      delete item.pins[sid];
    }
    persist();
    render();
  } else if (act === 'delete') {
    state.items = state.items.filter((i) => i.id !== item.id);
    persist();
    render();
  }
}

async function pasteItem(item) {
  item.lastUsedAt = Date.now();
  await persist();

  // Environment items don't paste — they OPEN. One action launches every site
  // and app in the environment, then the popover closes.
  if (item.kind === 'environment') {
    try { await window.restash.openEnvironment(item.env || { targets: [], urlMode: 'window' }); } catch {}
    window.restash.hideWindow?.();
    return;
  }

  // File items go through the file-URL pasteboard path so ⌘V behaves
  // correctly in Finder / Mail / Slack. Multi-file items paste all files in
  // one shot (Mail attaches all, Finder copies all, etc.).
  let payload;
  if (item.kind === 'file') {
    const files = Array.isArray(item.files) ? item.files : [];
    const paths = files.map((f) => f.storedPath).filter(Boolean);
    // Back-compat: if a stray item still has only value, use it.
    if (!paths.length && item.value) paths.push(item.value);
    payload = { filePaths: paths };
  } else if (item.kind === 'contact') {
    // Paste the WHOLE contact, not just the email — name first, then every
    // filled detail on its own line.
    const c = item.contact || {};
    payload = [item.label, c.email, c.phone, c.company, c.wallet]
      .filter(Boolean)
      .join('\n');
  } else {
    payload = item.value;
  }
  const result = await window.restash.pasteActive(payload);
  if (result.ok) {
    // Window already hidden by main; nothing more to do.
    return;
  }
  if (result.reason === 'no-accessibility') {
    // Main already opened System Settings → Accessibility for the user.
    accessGranted = false;
    refreshAccessUI();
    toast(`Grant Accessibility to "Restash" in System Settings, then try again`);
    return;
  }
  // Other failure modes (osascript error, bad input) — keep window open
  // and tell the user what happened.
  toast(`Paste failed: ${result.reason || 'unknown'} — value is on clipboard`);
}

// ---------- editor ----------
let editorKind = 'url';
let editorChain = null; // selected blockchain code when kind === 'cryptoAddress'
let editorStashIds = new Set();
let availableStashes = []; // cached from main; refreshed before each editor open
// Picked files for a file-kind item. Each entry: { storedPath, originalName, size, mime }.
// One item can hold many files; pasting writes all paths to the clipboard
// so a single ⌘V attaches/copies all of them.
let editorFiles = [];

// Files the user TRIED to pick but were rejected (e.g. exceeds size limit).
// Each entry: { originalName, size, limit, reason }. Shown inline in the
// file picker so the user knows exactly what happened, instead of a
// fleeting toast that's easy to miss.
let editorFileErrors = [];

// Environment-kind editor state. Targets are an ordered list of
// { type: 'site'|'app', value, path? }, snapshotted by "Capture what's open".
// urlMode controls how sites reopen: 'window' = all sites as tabs in one
// browser window; 'separate' = each in its own window.
let editorEnvTargets = [];
let chromeProfiles = [];  // [{ dir, name, account }] — loaded for env editor
let editorEnvUrlMode = 'window';

async function openEditor(item, opts = {}) {
  // Pull the latest stash list from main before opening, so a stash created
  // elsewhere shows up immediately.
  try { availableStashes = await window.restash.listStashes(); } catch { availableStashes = []; }

  // Prefill (used by the QR-decoder "Save" action). When set, the editor opens
  // in "new item" mode but with the kind/label/value/tag already populated, so
  // the user just needs to confirm or tweak.
  const prefill = opts.prefill;

  state.editing = item || null;
  editorKind = item?.kind || prefill?.kind || 'url';
  editorChain = (editorKind === 'cryptoAddress' && (item?.tag || prefill?.tag) && CHAINS[item?.tag || prefill?.tag])
    ? (item?.tag || prefill?.tag) : null;
  editorStashIds = new Set(Array.isArray(item?.stashIds) ? item.stashIds : []);
  // For file items in edit mode, hydrate from `files` (multi-file) or
  // fall back to single-file legacy fields.
  if (item?.kind === 'file') {
    if (Array.isArray(item.files) && item.files.length) {
      editorFiles = item.files.map((f) => ({ ...f }));
    } else if (item.value) {
      editorFiles = [{
        storedPath: item.value,
        originalName: item.originalName || item.value.split('/').pop() || 'file',
        size: item.size, mime: item.mime,
      }];
    } else {
      editorFiles = [];
    }
  } else if (prefill?.kind === 'file' && Array.isArray(prefill.files) && prefill.files.length) {
    // Prefill from a captured image recent (or similar) — seed editorFiles so
    // the file rows + image preview render in the editor before saving.
    editorFiles = prefill.files.map((f) => ({ ...f }));
  } else {
    editorFiles = [];
  }
  editorFileErrors = [];  // fresh editor = no leftover warnings

  // Environment kind: hydrate the target list + site-open mode, and make sure
  // the installed-apps list is loaded for the app dropdowns (cached after 1st).
  if (item?.kind === 'environment') {
    editorEnvTargets = Array.isArray(item.env?.targets) ? item.env.targets.map((t) => ({ ...t })) : [];
    editorEnvUrlMode = item.env?.urlMode === 'separate' ? 'separate' : 'window';
    // Load the user's Chrome profiles once, so each site can pick which profile
    // to reopen in. Re-render when they arrive (fetch is async).
    if (!chromeProfiles.length) {
      window.restash.getChromeProfiles?.().then((list) => {
        chromeProfiles = Array.isArray(list) ? list : [];
        if (editorKind === 'environment') renderEnvEditor();
      }).catch(() => {});
    }
  } else {
    editorEnvTargets = [];
    editorEnvUrlMode = 'window';
  }

  $('editorTitle').textContent = item ? 'Edit item' : 'New item';
  $('fLabel').value = item?.label || prefill?.label || '';
  $('fValue').value = (item?.kind === 'file' || editorKind === 'file')
    ? ''
    : (item?.value || prefill?.value || '');

  // Hydrate the structured Contact fields (empty for non-contact items).
  const c = (item?.kind === 'contact' && item.contact) ? item.contact : {};
  $('fContactEmail').value = c.email || '';
  $('fContactPhone').value = c.phone || '';
  $('fContactCompany').value = c.company || '';
  $('fContactWallet').value = c.wallet || '';

  renderKindPicker();
  renderChainPicker();
  renderAgentPicker();
  renderEnvEditor();
  renderStashPicker();
  renderFilePicker();
  syncKindUI();
  $('delBtn').classList.toggle('hidden', !item);

  // Grow the popover window so the add/edit form has room to breathe.
  window.restash.setEditorWindow?.(true);
  editorBackdrop.classList.remove('hidden');
  setTimeout(() => $('fLabel').focus(), 0);
}

function renderKindPicker() {
  const host = $('kindPicker');
  if (!host) return;
  host.innerHTML = Object.entries(KINDS).map(([kind, meta]) => `
    <button type="button" data-kind="${kind}" class="chip${editorKind === kind ? ' active' : ''}">
      <span class="chip-ic">${meta.icon}</span>
      <span class="chip-lbl">${meta.name}</span>
    </button>
  `).join('');
  for (const btn of host.querySelectorAll('.chip')) {
    btn.addEventListener('click', () => {
      editorKind = btn.dataset.kind;
      syncKindUI();
    });
  }
}

function renderChainPicker() {
  const host = $('fChainPicker');
  if (!host) return;
  host.innerHTML = Object.entries(CHAINS).map(([code, c]) => `
    <button type="button" class="chain-btn${editorChain === code ? ' selected' : ''}" data-chain="${code}" title="${c.name}">
      <span class="chain-badge">${chainBadgeSVG(code)}</span>
      <span class="chain-name">${code}</span>
    </button>
  `).join('');
  for (const btn of host.querySelectorAll('.chain-btn')) {
    btn.addEventListener('click', () => {
      editorChain = btn.dataset.chain;
      for (const b of host.querySelectorAll('.chain-btn')) {
        b.classList.toggle('selected', b.dataset.chain === editorChain);
      }
    });
  }
}

// Curated agent-template chips, shown when the Agent kind is selected.
// Clicking a chip drops the markdown persona into the Value field (and fills
// the Label if it's still empty) so the user starts from a strong base.
function renderAgentPicker() {
  const host = $('fAgentPicker');
  if (!host) return;
  host.innerHTML = AGENT_TEMPLATES.map((t, i) => `
    <button type="button" class="agent-chip" data-tpl="${i}">
      <span class="chip-ic">${ICONS.agent}</span>
      <span class="chip-lbl">${escapeHtml(t.name)}</span>
    </button>
  `).join('');
  for (const btn of host.querySelectorAll('.agent-chip')) {
    btn.addEventListener('click', () => {
      const tpl = AGENT_TEMPLATES[Number(btn.dataset.tpl)];
      if (!tpl) return;
      $('fValue').value = tpl.body;
      if (!$('fLabel').value.trim()) $('fLabel').value = tpl.label;
      for (const b of host.querySelectorAll('.agent-chip')) {
        b.classList.toggle('active', b === btn);
      }
      $('fValue').focus();
    });
  }
}

// Environment editor — a list of targets (sites + apps), add buttons, and a
// site-open mode toggle. Rebuilt from editorEnvTargets on every change.
// Environment editor — capture-only. The user opens the sites/apps they want,
// hits "Capture what's open", and Restash snapshots the open browser tabs +
// running apps into the target list (remove-only). A site-open mode toggle
// controls how the sites reopen.
function renderEnvEditor() {
  const host = $('fEnvPicker');
  if (!host) return;

  const profileSelect = (t, i) => {
    // Only sites get a profile picker, and only when Chrome profiles exist.
    if (t.type !== 'site' || !chromeProfiles.length) return '';
    const opts = [`<option value="">Default profile</option>`]
      .concat(chromeProfiles.map((p) =>
        `<option value="${escapeHtml(p.dir)}"${t.profile === p.dir ? ' selected' : ''}>${escapeHtml(p.name)}</option>`));
    return `<select class="env-profile" data-i="${i}" title="Open this tab in Chrome profile">${opts.join('')}</select>`;
  };
  const rows = editorEnvTargets.map((t, i) => {
    const ic = t.type === 'app' ? ICONS.environment : ICONS.url;
    const cls = t.type === 'app' ? 'is-app' : 'is-site';
    return `<div class="env-cap-row ${cls}" data-i="${i}">
      <span class="env-ic">${ic}</span>
      <span class="env-cap-val" title="${escapeHtml(t.value || '')}">${escapeHtml(t.value || '')}</span>
      ${profileSelect(t, i)}
      <button type="button" class="env-x" data-i="${i}" title="Remove">×</button>
    </div>`;
  }).join('');

  const count = editorEnvTargets.length;
  const hasSites = editorEnvTargets.some((t) => t.type === 'site');
  const siteN = editorEnvTargets.filter((t) => t.type === 'site').length;
  const appN  = editorEnvTargets.filter((t) => t.type === 'app').length;

  host.innerHTML = `
    <div class="env-capture-row">
      <button type="button" class="env-capture-btn" data-scope="desktop" id="envCapDesktop">
        <span class="cap-ic">${ICONS.environment}</span>
        <span class="cap-lbl">This desktop</span>
      </button>
      <button type="button" class="env-capture-btn ghost" data-scope="all" id="envCapAll">
        <span class="cap-lbl">Everything open</span>
      </button>
    </div>
    <div class="env-manual-add">
      <input type="url" class="env-manual-input" id="envManualInput" placeholder="Add a site — coinbase.com" />
      <button type="button" class="env-manual-btn" id="envManualBtn" title="Add site">+ Add site</button>
    </div>
    <div class="env-cap-hint" id="envCapHint">${count
      ? `${siteN} ${siteN === 1 ? 'site' : 'sites'} · ${appN} ${appN === 1 ? 'app' : 'apps'} — remove anything you don't want.`
      : '“This desktop” grabs what’s on your current Space. “Everything open” grabs every app + tab.'}</div>
    <div class="env-rows">${rows}</div>
    <div class="env-mode${hasSites ? '' : ' hidden'}">
      <span>Open sites in:</span>
      <button type="button" class="env-mode-btn${editorEnvUrlMode === 'window' ? ' active' : ''}" data-mode="window">One window</button>
      <button type="button" class="env-mode-btn${editorEnvUrlMode === 'separate' ? ' active' : ''}" data-mode="separate">Separate windows</button>
    </div>`;

  // Capture buttons — snapshot the current Desktop, or everything open.
  const doCapture = async (scope, btn) => {
    const hint = $('envCapHint');
    const lbl = btn.querySelector('.cap-lbl');
    const prev = lbl.textContent;
    host.querySelectorAll('.env-capture-btn').forEach((b) => { b.disabled = true; });
    btn.classList.add('busy');
    lbl.textContent = 'Capturing…';
    try {
      const snap = await window.restash.captureEnvironment(scope);
      const targets = [];
      for (const url of (snap?.sites || [])) targets.push({ type: 'site', value: url });
      for (const a of (snap?.apps || [])) targets.push({ type: 'app', value: a.name, path: a.path || '' });
      editorEnvTargets = targets;
      renderEnvEditor();
      if (!targets.length && $('envCapHint')) {
        $('envCapHint').textContent = scope === 'desktop'
          ? 'Nothing on this desktop. Open some tabs/apps here, then capture again.'
          : 'Nothing detected. Open some tabs/apps (allow Restash to control your browser when prompted), then try again.';
      } else if (targets.length && !$('fLabel').value.trim()) {
        $('fLabel').value = scope === 'desktop' ? 'This desktop' : 'My workspace';
      }
    } catch {
      host.querySelectorAll('.env-capture-btn').forEach((b) => { b.disabled = false; });
      btn.classList.remove('busy');
      lbl.textContent = prev;
      if (hint) hint.textContent = 'Capture failed — allow Restash to control your browser in System Settings → Privacy → Automation.';
    }
  };
  $('envCapDesktop')?.addEventListener('click', (e) => doCapture('desktop', e.currentTarget));
  $('envCapAll')?.addEventListener('click', (e) => doCapture('all', e.currentTarget));

  // Manual add — type a URL, press Enter or click + Add site. The save-time
  // 6-site cap is the source of truth; we don't pre-block here so a user can
  // type-then-decide which to remove.
  const doManualAdd = () => {
    const inp = $('envManualInput');
    if (!inp) return;
    const v = inp.value.trim();
    if (!v) return;
    editorEnvTargets.push({ type: 'site', value: v });
    renderEnvEditor();
    // Refocus the (newly rendered) input so the user can add another fast.
    setTimeout(() => $('envManualInput')?.focus(), 0);
  };
  $('envManualBtn')?.addEventListener('click', doManualAdd);
  $('envManualInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); doManualAdd(); }
  });

  // Remove buttons.
  host.querySelectorAll('.env-x').forEach((btn) => {
    btn.addEventListener('click', () => {
      editorEnvTargets.splice(Number(btn.dataset.i), 1);
      renderEnvEditor();
    });
  });

  // Per-site Chrome-profile pickers. No re-render — just update the model.
  host.querySelectorAll('.env-profile').forEach((sel) => {
    sel.addEventListener('change', () => {
      const t = editorEnvTargets[Number(sel.dataset.i)];
      if (t) t.profile = sel.value || undefined;
    });
  });

  // Site-open mode toggle.
  host.querySelectorAll('.env-mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      editorEnvUrlMode = btn.dataset.mode;
      host.querySelectorAll('.env-mode-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.mode === editorEnvUrlMode));
    });
  });
}

function renderStashPicker() {
  const host = $('fStashPicker');
  if (!host) return;
  const chips = availableStashes.map((s) => `
    <button type="button" class="stash-chip${editorStashIds.has(s.id) ? ' active' : ''}" data-id="${s.id}">${escapeHtml(s.name)}</button>
  `).join('');
  host.innerHTML = chips + `
    <button type="button" class="stash-chip new" id="newStashBtn">+ New</button>
    <input type="text" class="stash-chip-input hidden" id="newStashInput" placeholder="Stash name…" autocomplete="off" />
  `;
  for (const btn of host.querySelectorAll('.stash-chip:not(.new)')) {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (editorStashIds.has(id)) editorStashIds.delete(id);
      else editorStashIds.add(id);
      btn.classList.toggle('active');
    });
  }
  $('newStashBtn').addEventListener('click', () => {
    $('newStashBtn').classList.add('hidden');
    const input = $('newStashInput');
    input.classList.remove('hidden');
    input.value = '';
    setTimeout(() => input.focus(), 0);
  });
  $('newStashInput').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const name = $('newStashInput').value.trim();
      if (!name) return;
      const res = await window.restash.createStash(name);
      if (res?.ok && res.stash) {
        availableStashes.push(res.stash);
        editorStashIds.add(res.stash.id);
        renderStashPicker(); // rebuild so the new chip appears
      }
    } else if (e.key === 'Escape') {
      $('newStashBtn').classList.remove('hidden');
      $('newStashInput').classList.add('hidden');
    }
  });
}

async function pickAndAppendFiles() {
  const picked = await window.restash.pickFile();
  if (!picked || !picked.length) return;
  for (const p of picked) {
    const res = await window.restash.addFile(p.path);
    if (res?.ok) {
      editorFiles.push({
        storedPath: res.storedPath,
        originalName: res.originalName,
        size: res.size,
        mime: res.mime,
      });
    } else if (res?.reason === 'too-large') {
      // Surface inline so the user can SEE which file was rejected and why.
      editorFileErrors.push({
        originalName: res.originalName || p.name,
        size: res.size,
        limit: res.limit,
        reason: 'too-large',
      });
    } else if (res?.reason) {
      editorFileErrors.push({
        originalName: p.name,
        size: 0,
        reason: res.reason,
      });
    }
  }
  // Auto-fill the label from the first file (only if empty).
  if (editorFiles.length && !$('fLabel').value) {
    const first = editorFiles[0].originalName;
    $('fLabel').value = first.replace(/\.[^.]+$/, '');
  }
  renderFilePicker();
}

function renderFilePicker() {
  const empty  = $('filePickEmpty');
  const picked = $('filePickPicked');

  // Wire the empty zone click once.
  if (!renderFilePicker._wired) {
    empty.addEventListener('click', pickAndAppendFiles);
    renderFilePicker._wired = true;
  }

  if (!editorFiles.length && !editorFileErrors.length) {
    empty.classList.remove('hidden');
    picked.classList.add('hidden');
    return;
  }
  empty.classList.add('hidden');
  picked.classList.remove('hidden');

  // Warning rows for rejected files (size limit, etc.). Shown ABOVE the
  // accepted rows so they read first.
  const errorRowsHTML = editorFileErrors.map((err, i) => {
    let sub;
    if (err.reason === 'too-large') {
      const fileSize = formatBytes(err.size || 0);
      const limit = formatBytes(err.limit || (100 * 1024 * 1024));
      sub = `${fileSize} — Restash supports files up to ${limit}`;
    } else {
      sub = err.reason || 'Could not be added';
    }
    return `
      <div class="file-row error" data-err-i="${i}">
        <div class="thumb error">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg>
        </div>
        <div class="meta">
          <div class="name">${escapeHtml(err.originalName)}</div>
          <div class="sub">${escapeHtml(sub)}</div>
        </div>
        <button type="button" class="x-btn" data-dismiss-err="${i}" title="Dismiss">×</button>
      </div>
    `;
  }).join('');

  // Build a list of file rows + an "Add more" button.
  const fileRowsHTML = editorFiles.map((f, i) => {
    const isImage = (f.mime || '').startsWith('image/');
    const isVideo = (f.mime || '').startsWith('video/');
    const thumb = isImage && f.storedPath
      ? `<div class="thumb"><img src="${fileThumbSrc(f.storedPath)}" alt="" onerror="${thumbOnError(`<div class="file-glyph">${fileGlyph(f.mime)}</div>`)}" /></div>`
      : `<div class="thumb${isVideo ? ' video' : ''}"><div class="file-glyph">${fileGlyph(f.mime)}</div></div>`;
    const sizeStr = formatBytes(f.size);
    const ext = (f.originalName.match(/\.([^.]+)$/) || [, ''])[1].toUpperCase();
    const sub = ext ? `${sizeStr} · ${ext}` : sizeStr;
    return `
      <div class="file-row" data-i="${i}">
        ${thumb}
        <div class="meta">
          <div class="name">${escapeHtml(f.originalName)}</div>
          <div class="sub">${escapeHtml(sub)}</div>
        </div>
        <button type="button" class="x-btn" data-remove="${i}" title="Remove">×</button>
      </div>
    `;
  }).join('');

  picked.innerHTML = errorRowsHTML + fileRowsHTML + `
    <button type="button" class="add-more-btn" id="addMoreFiles">+ Add more files</button>
  `;

  picked.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.remove);
      editorFiles.splice(idx, 1);
      renderFilePicker();
    });
  });
  picked.querySelectorAll('[data-dismiss-err]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.dismissErr);
      editorFileErrors.splice(idx, 1);
      renderFilePicker();
    });
  });
  picked.querySelector('#addMoreFiles')?.addEventListener('click', pickAndAppendFiles);
}

function syncKindUI() {
  for (const btn of document.querySelectorAll('#kindPicker .chip')) {
    btn.classList.toggle('active', btn.dataset.kind === editorKind);
  }
  const meta = KINDS[editorKind];
  $('fValue').placeholder = meta.valuePlaceholder;
  // Kind-specific label hint (URL → "Restash homepage", Crypto → "My ETH wallet", etc.)
  $('fLabel').placeholder = meta.labelPlaceholder || '';

  // Crypto kind reveals the visual chain picker (for chain logo + tag).
  const isCrypto = editorKind === 'cryptoAddress';
  $('fChainRow').classList.toggle('hidden', !isCrypto);

  // Contact kind swaps the single Value field for the structured field group.
  const isContact = editorKind === 'contact';
  $('fContactRow').classList.toggle('hidden', !isContact);

  // Environment kind swaps the Value field for the targets editor.
  const isEnv = editorKind === 'environment';
  $('fEnvRow').classList.toggle('hidden', !isEnv);

  // File kind swaps the text Value field for the file picker zone.
  const isFile = editorKind === 'file';
  $('fValueRow').classList.toggle('hidden', isFile || isContact || isEnv);
  $('fFileRow').classList.toggle('hidden', !isFile);

  // Agent kind reveals the curated starter-template chips above the fields.
  const isAgent = editorKind === 'agent';
  $('fAgentRow').classList.toggle('hidden', !isAgent);

  // Command: monospace value so shell syntax reads cleanly. Agent: taller.
  $('fValue').classList.toggle('mono', editorKind === 'command');
  $('fValue').rows = isAgent ? 9 : 3;
  const valueLabel = $('fValueRow')?.querySelector('span');
  if (valueLabel) {
    valueLabel.textContent = editorKind === 'command' ? 'Command'
      : isAgent ? 'Template (Markdown)'
      : 'Value';
  }
}

function closeEditor() {
  editorBackdrop.classList.add('hidden');
  window.restash.setEditorWindow?.(false);
  state.editing = null;
  focusSearch();
}

async function saveFromEditor() {
  const label = $('fLabel').value.trim();
  const isFile = editorKind === 'file';
  const isContact = editorKind === 'contact';
  const isEnv = editorKind === 'environment';
  // Crypto: tag = chain code. Other kinds don't use tag.
  const tag = editorKind === 'cryptoAddress' ? (editorChain || undefined) : undefined;
  const validIds = new Set(availableStashes.map((s) => s.id));
  const stashIds = Array.from(editorStashIds).filter((id) => validIds.has(id));

  // Structured contact fields (only meaningful for the contact kind).
  const contact = {
    email: $('fContactEmail').value.trim(),
    phone: $('fContactPhone').value.trim(),
    company: $('fContactCompany').value.trim(),
    wallet: $('fContactWallet').value.trim(),
  };
  // The pasted value for a contact = its most useful single field.
  const contactValue = contact.email || contact.phone || contact.wallet || contact.company || '';

  // Environment: keep only targets with a value (URL or chosen app).
  const envTargets = editorEnvTargets
    .map((t) => ({
      type: t.type === 'app' ? 'app' : 'site',
      value: (t.value || '').trim(),
      ...(t.path ? { path: t.path } : {}),
      ...(t.type !== 'app' && t.profile ? { profile: t.profile } : {}),
    }))
    .filter((t) => t.value || t.path);

  // Validation: file → ≥1 file; contact → ≥1 field; env → ≥1 target; else value.
  if (isFile) {
    if (!label || !editorFiles.length) return;
  } else if (isContact) {
    if (!label || !contactValue) return;
  } else if (isEnv) {
    if (!label || !envTargets.length) return;
    // Cap site count at 6 — past that, browsers race window/tab creation and
    // some sites silently fail to open. Apps don't have the same problem.
    const siteCount = envTargets.filter((t) => t.type === 'site').length;
    if (siteCount > 6) {
      toast(`Environment capped at 6 sites — you have ${siteCount}. Remove some to save.`);
      return;
    }
  } else {
    const value = $('fValue').value.trim();
    if (!label || !value) return;
  }

  if (isFile) {
    const fileFields = { files: editorFiles.map((f) => ({ ...f })) };
    // Keep `value` populated with the first stored path for back-compat with
    // anything that still reads item.value (share preview, etc.).
    const value = editorFiles[0]?.storedPath || '';
    if (state.editing) {
      Object.assign(state.editing, { kind: 'file', label, value, tag, stashIds, ...fileFields });
      // Clear legacy single-file fields to avoid stale data.
      delete state.editing.originalName;
      delete state.editing.mime;
      delete state.editing.size;
    } else {
      state.items.push({
        id: uid(),
        kind: 'file',
        label,
        value,
        tag,
        stashIds,
        ...fileFields,
        createdAt: Date.now(),
        lastUsedAt: null,
        pins: {},
      });
    }
  } else if (isContact) {
    if (state.editing) {
      Object.assign(state.editing, { kind: 'contact', label, value: contactValue, tag: undefined, stashIds, contact });
      // Switching away from file — drop stale file fields.
      delete state.editing.files;
      delete state.editing.originalName;
      delete state.editing.mime;
      delete state.editing.size;
    } else {
      state.items.push({
        id: uid(),
        kind: 'contact',
        label,
        value: contactValue,
        stashIds,
        contact,
        createdAt: Date.now(),
        lastUsedAt: null,
        pins: {},
      });
    }
  } else if (isEnv) {
    const env = { targets: envTargets, urlMode: editorEnvUrlMode === 'separate' ? 'separate' : 'window' };
    // value = newline summary of targets, so search + row peek have something.
    const value = envTargets.map((t) => t.value).join('\n');
    if (state.editing) {
      Object.assign(state.editing, { kind: 'environment', label, value, tag: undefined, stashIds, env });
      delete state.editing.contact;
      // Switching away from file — drop stale file fields.
      delete state.editing.files;
      delete state.editing.originalName;
      delete state.editing.mime;
      delete state.editing.size;
    } else {
      state.items.push({
        id: uid(),
        kind: 'environment',
        label,
        value,
        stashIds,
        env,
        createdAt: Date.now(),
        lastUsedAt: null,
        pins: {},
      });
    }
  } else {
    const value = $('fValue').value.trim();
    if (state.editing) {
      Object.assign(state.editing, { kind: editorKind, label, value, tag, stashIds });
      // Switching away from contact — drop the stale structured object.
      delete state.editing.contact;
      // Switching away from file — drop stale file fields.
      delete state.editing.files;
      delete state.editing.originalName;
      delete state.editing.mime;
      delete state.editing.size;
    } else {
      state.items.push({
        id: uid(),
        kind: editorKind,
        label,
        value,
        tag,
        stashIds,
        createdAt: Date.now(),
        lastUsedAt: null,
        pins: {},
      });
    }
  }
  await persist();
  closeEditor();
  render();
}

async function deleteFromEditor() {
  if (!state.editing) return;
  state.items = state.items.filter((i) => i.id !== state.editing.id);
  await persist();
  closeEditor();
  render();
}

// ---------- QR ----------
async function openQR(item) {
  $('qrLabel').textContent = item.label;
  $('qrValue').textContent = item.value;
  try {
    const dataURL = await window.restash.qrDataURL(item.value);
    $('qrImg').src = dataURL;
  } catch {
    $('qrImg').removeAttribute('src');
  }
  qrBackdrop.classList.remove('hidden');
}

function closeQR() {
  qrBackdrop.classList.add('hidden');
  // Defer focusing search so it doesn't fight with macOS focus shifting after
  // the modal click. Avoids race conditions when the popover was inactive.
  setTimeout(() => {
    try { focusSearch(); } catch {}
  }, 0);
}

// Belt-and-suspenders: global click delegation. Even if the direct
// addEventListener wiring is somehow lost between renders, anything in
// the document with data-close="qr" closes the QR modal.
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-close]');
  if (!target) return;
  const which = target.dataset.close;
  if (which === 'qr') { e.preventDefault(); closeQR(); }
  else if (which === 'editor') { e.preventDefault(); closeEditor(); }
  else if (which === 'settings') { e.preventDefault(); closeSettings(); }
  else if (which === 'update') { e.preventDefault(); closeUpdateCard(); }
  else if (which === 'star') { e.preventDefault(); closeStarCard(); }
});

// What's new opens the release page. Install downloads that release and
// replaces the app in /Applications.
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-update-whatsnew]')) {
    window.restash.openExternal(_updateReleaseUrl);
    return;
  }
  const getBtn = e.target.closest('[data-update-get]');
  if (!getBtn) return;
  if (!_updateDownloadUrl) {
    window.restash.openExternal(_updateReleaseUrl);
    closeUpdateCard();
    return;
  }
  getBtn.disabled = true;
  getBtn.textContent = 'Downloading…';
  window.restash.installUpdate(_updateDownloadUrl).then((result) => {
    if (result && result.ok) return;
    getBtn.disabled = false;
    getBtn.textContent = 'Install';
    toast('Couldn’t install — opening the download');
    window.restash.openExternal(_updateDownloadUrl || _updateReleaseUrl);
  }).catch(() => {
    getBtn.disabled = false;
    getBtn.textContent = 'Install';
    toast('Couldn’t install — opening the download');
    window.restash.openExternal(_updateDownloadUrl || _updateReleaseUrl);
  });
});
if (updateBackdrop) {
  updateBackdrop.addEventListener('click', (e) => {
    if (e.target === updateBackdrop) closeUpdateCard();
  });
}
window.restash.onUpdateProgress?.((progress) => {
  const getBtn = document.querySelector('[data-update-get]');
  if (!getBtn) return;
  const total = Number(progress && progress.total) || 0;
  const received = Number(progress && progress.received) || 0;
  if (total > 0) getBtn.textContent = `Downloading ${Math.min(100, Math.round((received / total) * 100))}%`;
});

// Support card — primary button opens the repo to star; outside-click dismisses.
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-support-star]')) {
    window.restash.openExternal(REPO_URL);
    closeStarCard();
  }
});
if (starBackdrop) {
  starBackdrop.addEventListener('click', (e) => {
    if (e.target === starBackdrop) closeStarCard();
  });
}

// ---------- settings ----------
const settingsBackdrop = $('settingsBackdrop');
let recording = false;
let recordedAccel = null;

function showSettingsTab(name) {
  const tab = name === 'memory' ? 'memory' : 'general';
  if (tab !== 'memory') stopCleanRecording();
  if (tab !== 'general') {
    stopRecording();
    stopQRRecording();
  }
  for (const btn of document.querySelectorAll('[data-settings-tab]')) {
    const on = btn.dataset.settingsTab === tab;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  }
  $('settingsPaneGeneral')?.classList.toggle('hidden', tab !== 'general');
  $('settingsPaneMemory')?.classList.toggle('hidden', tab !== 'memory');
  const body = settingsBackdrop?.querySelector('.modal-body');
  if (body) body.scrollTop = 0;
}

function openSettings(tab) {
  showSettingsTab(tab === 'memory' ? 'memory' : 'general');
  setHotkeyDisplay(state.hotkey);
  setQRHotkeyDisplay(state.qrHotkey);
  setCleanHotkeyDisplay(state.cleanHotkey);
  hideHotkeyStatus();
  hideQRHotkeyStatus();
  hideCleanHotkeyStatus();
  paintAuto(state.memoryAutoBytes);
  paintMenuRam(state.memoryMenuRam);
  renderSizePresets('list');
  renderSizePresets('grid');
  renderClipHistorySeg();
  refreshAccessUI();
  settingsBackdrop.classList.remove('hidden');
}

// Reflect the saved clipboard-memory count on the segmented control.
function renderClipHistorySeg() {
  const seg = $('clipHistorySeg');
  if (!seg) return;
  for (const btn of seg.querySelectorAll('button')) {
    btn.classList.toggle('on', Number(btn.dataset.n) === state.clipHistoryMax);
  }
}

function closeSettings() {
  stopRecording();
  stopQRRecording();
  stopCleanRecording();
  settingsBackdrop.classList.add('hidden');
  focusSearch();
}

function setHotkeyDisplay(accel) {
  $('hotkeyDisplay').textContent = prettyHotkey(accel);
  $('hotkeyDisplay').classList.remove('recording');
}

function hideHotkeyStatus() {
  $('hotkeyStatus').classList.add('hidden');
}

function showHotkeyStatus(kind, message) {
  const el = $('hotkeyStatus');
  el.className = `hotkey-status ${kind}`;
  el.textContent = message;
  el.classList.remove('hidden');
}

function startRecording() {
  recording = true;
  recordedAccel = null;
  $('hotkeyDisplay').textContent = 'Press a combo…';
  $('hotkeyDisplay').classList.add('recording');
  $('hotkeyRecordBtn').textContent = 'Cancel';
  hideHotkeyStatus();
}

function stopRecording() {
  recording = false;
  recordedAccel = null;
  $('hotkeyRecordBtn').textContent = 'Change…';
  setHotkeyDisplay(state.hotkey);
}

async function commitRecordedHotkey(accel) {
  // Soft-warn: combo would register but hijack a common app shortcut.
  if (isSoftWarn(accel)) {
    const ok = confirm(
      `${prettyHotkey(accel)} is a common app shortcut (e.g. Save, Copy, Paste).\n\n` +
      `Setting it as Restash's global hotkey will hijack it EVERYWHERE on your Mac — ` +
      `every app's ${prettyHotkey(accel)} will open Restash instead of doing its normal action.\n\n` +
      `Use it anyway?`
    );
    if (!ok) {
      stopRecording();
      return;
    }
  }

  // Hard check: ask the main process to actually try registering it.
  const result = await window.restash.setHotkey(accel);
  if (result.ok) {
    state.hotkey = result.hotkey;
    setHotkeyDisplay(state.hotkey);
    showHotkeyStatus('ok', `Saved. Press ${prettyHotkey(state.hotkey)} anywhere to open Restash.`);
    updateHintBar();
    recording = false;
    recordedAccel = null;
    $('hotkeyRecordBtn').textContent = 'Change…';
  } else {
    showHotkeyStatus('error',
      result.reason === 'in-use'
        ? `${prettyHotkey(accel)} is already used by another app or by macOS. Pick another combo.`
        : `Could not register ${prettyHotkey(accel)}.`
    );
    stopRecording();
  }
}

async function resetHotkey() {
  const result = await window.restash.resetHotkey();
  if (result.ok) {
    state.hotkey = result.hotkey;
    setHotkeyDisplay(state.hotkey);
    showHotkeyStatus('ok', `Reset to default ${prettyHotkey(state.hotkey)}.`);
    updateHintBar();
  } else {
    showHotkeyStatus('error', `Could not register default hotkey.`);
  }
}

// ---------- QR-decoder hotkey recorder (parallel to the summon one) ----------
let qrRecording = false;
let qrRecordedAccel = null;
let cleanRecording = false;
let cleanRecordedAccel = null;

function setQRHotkeyDisplay(accel) {
  $('qrHotkeyDisplay').textContent = prettyHotkey(accel);
  $('qrHotkeyDisplay').classList.remove('recording');
}
function hideQRHotkeyStatus() { $('qrHotkeyStatus').classList.add('hidden'); }
function showQRHotkeyStatus(kind, message) {
  const el = $('qrHotkeyStatus');
  el.className = `hotkey-status ${kind}`;
  el.textContent = message;
  el.classList.remove('hidden');
}
function startQRRecording() {
  qrRecording = true;
  qrRecordedAccel = null;
  $('qrHotkeyDisplay').textContent = 'Press a combo…';
  $('qrHotkeyDisplay').classList.add('recording');
  $('qrHotkeyRecordBtn').textContent = 'Cancel';
  hideQRHotkeyStatus();
}
function stopQRRecording() {
  qrRecording = false;
  qrRecordedAccel = null;
  $('qrHotkeyRecordBtn').textContent = 'Change…';
  setQRHotkeyDisplay(state.qrHotkey);
}
async function commitRecordedQRHotkey(accel) {
  if (isSoftWarn(accel)) {
    const ok = confirm(
      `${prettyHotkey(accel)} is a common app shortcut. Setting it as the QR-decoder hotkey ` +
      `will hijack it everywhere on your Mac. Use it anyway?`
    );
    if (!ok) { stopQRRecording(); return; }
  }
  const result = await window.restash.setQRHotkey(accel);
  if (result.ok) {
    state.qrHotkey = result.hotkey;
    setQRHotkeyDisplay(state.qrHotkey);
    showQRHotkeyStatus('ok', `Saved. Press ${prettyHotkey(state.qrHotkey)} anywhere to scan a QR.`);
    qrRecording = false;
    qrRecordedAccel = null;
    $('qrHotkeyRecordBtn').textContent = 'Change…';
  } else {
    showQRHotkeyStatus('error',
      result.reason === 'in-use'
        ? `${prettyHotkey(accel)} is already used by another app or by macOS. Pick another combo.`
        : `Could not register ${prettyHotkey(accel)}.`
    );
    stopQRRecording();
  }
}
async function resetQRHotkey() {
  const result = await window.restash.resetQRHotkey();
  if (result.ok) {
    state.qrHotkey = result.hotkey;
    setQRHotkeyDisplay(state.qrHotkey);
    showQRHotkeyStatus('ok', `Reset to default ${prettyHotkey(state.qrHotkey)}.`);
  } else {
    showQRHotkeyStatus('error', `Could not register default QR hotkey.`);
  }
}

function setCleanHotkeyDisplay(accel) {
  const label = prettyHotkey(accel);
  const display = $('cleanHotkeyDisplay');
  if (display) {
    display.textContent = label;
    display.classList.remove('recording');
  }
}
function hideCleanHotkeyStatus() { $('cleanHotkeyStatus')?.classList.add('hidden'); }
function showCleanHotkeyStatus(kind, message) {
  const el = $('cleanHotkeyStatus');
  if (!el) return;
  el.className = `hotkey-status ${kind}`;
  el.textContent = message;
  el.classList.remove('hidden');
}
function startCleanRecording() {
  cleanRecording = true;
  cleanRecordedAccel = null;
  const display = $('cleanHotkeyDisplay');
  if (display) {
    display.textContent = 'Press a combo…';
    display.classList.add('recording');
  }
  const btn = $('cleanHotkeyRecordBtn');
  if (btn) btn.textContent = 'Cancel';
  hideCleanHotkeyStatus();
}
function stopCleanRecording() {
  cleanRecording = false;
  cleanRecordedAccel = null;
  const btn = $('cleanHotkeyRecordBtn');
  if (btn) btn.textContent = 'Change…';
  setCleanHotkeyDisplay(state.cleanHotkey);
}
async function commitRecordedCleanHotkey(accel) {
  if (isSoftWarn(accel)) {
    const ok = confirm(
      `${prettyHotkey(accel)} is a common app shortcut. Setting it as the recycle hotkey ` +
      `will hijack it everywhere on your Mac. Use it anyway?`
    );
    if (!ok) { stopCleanRecording(); return; }
  }
  const result = await window.restash.setCleanHotkey(accel);
  if (result.ok) {
    state.cleanHotkey = result.hotkey;
    setCleanHotkeyDisplay(state.cleanHotkey);
    showCleanHotkeyStatus('ok', `Saved. A tap steps through Restash and Memory. Hold it to recycle.`);
    cleanRecording = false;
    cleanRecordedAccel = null;
    const btn = $('cleanHotkeyRecordBtn');
    if (btn) btn.textContent = 'Change…';
  } else {
    showCleanHotkeyStatus('error',
      result.reason === 'in-use'
        ? `${prettyHotkey(accel)} is already used by another app or by macOS. Pick another combo.`
        : `Could not register ${prettyHotkey(accel)}.`
    );
    stopCleanRecording();
  }
}
async function resetCleanHotkey() {
  const result = await window.restash.resetCleanHotkey();
  if (result.ok) {
    state.cleanHotkey = result.hotkey;
    setCleanHotkeyDisplay(state.cleanHotkey);
    showCleanHotkeyStatus('ok', `Reset to default ${prettyHotkey(state.cleanHotkey)}.`);
  } else {
    showCleanHotkeyStatus('error', 'Could not register the default recycle hotkey.');
  }
}

let accessNeedsRelaunch = false;
let accessPoll = 0;

function stopAccessPoll() {
  if (!accessPoll) return;
  clearInterval(accessPoll);
  accessPoll = 0;
}

function startAccessPoll() {
  if (accessPoll) return;
  const started = Date.now();
  accessPoll = setInterval(() => {
    if (Date.now() - started > 180000) {
      stopAccessPoll();
      return;
    }
    refreshAccessUI(false);
  }, 1200);
}

async function refreshAccessUI(prompt = false) {
  try {
    accessGranted = await window.restash.checkAccessibility(prompt);
  } catch {
    accessGranted = false;
  }
  if (accessGranted) {
    accessNeedsRelaunch = false;
    stopAccessPoll();
  }
  const banner = $('accessBanner');
  if (banner) banner.classList.toggle('hidden', accessGranted);
  const label = banner && banner.querySelector('.access-text');
  const grantBtn = $('accessGrantBtn');
  if (accessGranted) {
    if (label) label.textContent = 'Allow Restash to paste into apps';
    if (grantBtn) grantBtn.textContent = 'Grant';
  } else if (accessNeedsRelaunch) {
    if (label) label.textContent = 'Relaunch Restash to use the permission you granted.';
    if (grantBtn) grantBtn.textContent = 'Relaunch';
  } else {
    if (label) label.textContent = 'Allow Restash to paste into apps';
    if (grantBtn) grantBtn.textContent = 'Grant';
  }

  const statusText = $('accessStatusText');
  if (statusText) {
    const waiting = !accessGranted && accessNeedsRelaunch;
    statusText.textContent = accessGranted
      ? 'Granted — auto-paste enabled'
      : waiting
        ? 'Granted in Settings — relaunch Restash to finish'
        : 'Not granted — auto-paste is disabled';
    statusText.classList.toggle('granted', accessGranted);
    statusText.classList.toggle('denied', !accessGranted);
  }
  const openBtn = $('accessOpenBtn');
  if (openBtn) {
    openBtn.classList.toggle('hidden', accessGranted);
    openBtn.textContent = accessNeedsRelaunch ? 'Relaunch' : 'Open Settings';
  }
}

function updateHintBar() {
  const hb = document.querySelector('.hintbar');
  if (!hb) return;
  const spans = hb.querySelectorAll('span');
  if (spans.length >= 3) {
    spans[spans.length - 1].innerHTML = `<kbd>${prettyHotkey(state.hotkey)}</kbd> open`;
  }
}

function focusSearch() {
  searchEl.focus();
  searchEl.select();
}

// ---------- wiring ----------
function wire() {
  searchEl.addEventListener('input', (e) => {
    state.search = e.target.value;
    state.selectedId = null; // force re-pick to first match
    render();
  });

  // Dropdown footer (list mode only). Delegated click handler.
  dropdownFooter?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'new') return openEditor(null);
    if (act === 'awake') return openAwake();
    if (act === 'theme') return toggleTheme();
    if (act === 'settings') return openSettings();
    if (act === 'updates') return handleUpdatesCheck();
    if (act === 'star') return openStarCard();
    if (act === 'quit') return window.restash.quit();
  });

  // Right-click tray menu items relay to renderer through these IPC events.
  window.restash.onOpenSettings(() => openSettings());
  window.restash.onOpenUpdates(() => handleUpdatesCheck());
  window.restash.onOpenAwake?.(() => openAwake());

  // Main process tells us which mode to render before each show.
  window.restash.onModeSet((mode) => applyMode(mode));

  // Drag-to-resize handles + the modal-open watcher that hides them.
  wireResizeHandles();
  watchModals();
  // QR decoder pushes a result via main → renderer; stash it and re-render
  // so the qr-mode panel reflects what was decoded.
  window.restash.onQRResult?.((payload) => { state.qrResult = payload; render(); });
  // Subsequent hotkey presses while the popover is open cycle through stashes —
  // grid mode slides the numpad, list mode flips the chip bar at the top.
  window.restash.onStashCycle?.((payload) => {
    const direction = payload?.direction ?? 1;
    if (state.mode === 'grid') cycleStash(direction);
    else cycleListStash(direction);
  });
  // Stash edit window persists changes then closes; main pings us to refresh.
  window.restash.onStashesChanged?.(async () => {
    try {
      availableStashes = await window.restash.listStashes();
      state.items = await window.restash.loadItems();
    } catch {}
    render();
  });

  $('settingsCloseBtn').addEventListener('click', closeSettings);
  $('contactSupportBtn')?.addEventListener('click', () =>
    window.restash.openExternal('mailto:coopedlabs@gmail.com?subject=Restash%20support'));
  $('viewGithubBtn')?.addEventListener('click', () =>
    window.restash.openExternal('https://github.com/cooped-labs/restash'));

  // Stash edit lives in its own BrowserWindow (stash-edit.html). When the
  // user clicks Done / Delete there, main emits stashes:changed; we refresh
  // via that handler (wired in init).

  settingsBackdrop.addEventListener('click', (e) => {
    if (e.target === settingsBackdrop) closeSettings();
  });
  $('hotkeyRecordBtn').addEventListener('click', () => {
    if (recording) stopRecording();
    else startRecording();
  });
  $('hotkeyResetBtn').addEventListener('click', resetHotkey);

  // QR-decoder hotkey recorder buttons.
  $('qrHotkeyRecordBtn').addEventListener('click', () => {
    if (qrRecording) stopQRRecording(); else startQRRecording();
  });
  $('qrHotkeyResetBtn').addEventListener('click', resetQRHotkey);
  $('cleanHotkeyRecordBtn')?.addEventListener('click', () => {
    if (cleanRecording) stopCleanRecording(); else startCleanRecording();
  });
  $('cleanHotkeyResetBtn')?.addEventListener('click', resetCleanHotkey);
  for (const btn of document.querySelectorAll('[data-settings-tab]')) {
    btn.addEventListener('click', () => showSettingsTab(btn.dataset.settingsTab));
  }
  window.restash.onMemoryHotkey?.((detail) => {
    stepRecycleHotkey(!!(detail && detail.opened), !!(detail && detail.hold));
  });
  window.restash.onMemoryAuto?.((result) => {
    if (menuPage === 'memory' && !memoryClearing) {
      memoryResult((result && result.message) || '');
      refreshMemory();
    }
  });

  // Clipboard memory: segmented "Recent items" control + Clear history.
  $('clipHistorySeg')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-n]');
    if (!btn) return;
    const n = Number(btn.dataset.n);
    if (n === state.clipHistoryMax) return;
    state.clipHistoryMax = n;
    renderClipHistorySeg();
    try { await window.restash.clipboardHistory.setMax(n); } catch {}
    // Main trims + broadcasts; re-render Recent so the change is immediate.
    if (state.mode === 'list') renderRecent();
  });
  $('clipClearBtn')?.addEventListener('click', async () => {
    if (!state.clipHistory.length) { toast('No recent copies to clear'); return; }
    const ok = window.confirm('Clear all captured clipboard copies? This cannot be undone.');
    if (!ok) return;
    try { await window.restash.clipboardHistory.clear(); } catch {}
    state.clipHistory = [];
    if (state.mode === 'list') renderRecent();
    toast('Cleared recent copies');
  });

  $('accessGrantBtn').addEventListener('click', async () => {
    if (accessNeedsRelaunch) {
      try { await window.restash.relaunch(); } catch {}
      return;
    }
    // First click: trigger the macOS prompt by calling check(prompt=true).
    // macOS keeps the old answer for this launch, so the next step is a relaunch.
    await refreshAccessUI(true);
    if (accessGranted) return;
    await window.restash.openAccessibilitySettings();
    accessNeedsRelaunch = true;
    refreshAccessUI(false);
    startAccessPoll();
  });
  $('accessOpenBtn').addEventListener('click', async () => {
    if (accessNeedsRelaunch) {
      try { await window.restash.relaunch(); } catch {}
      return;
    }
    await window.restash.openAccessibilitySettings();
    accessNeedsRelaunch = true;
    refreshAccessUI(false);
    startAccessPoll();
  });
  window.addEventListener('focus', () => {
    if (!accessGranted) refreshAccessUI(false);
  });

  // kindPicker buttons are generated by renderKindPicker() on editor open;
  // their listeners are wired there.
  $('saveBtn').addEventListener('click', saveFromEditor);
  $('cancelBtn').addEventListener('click', closeEditor);
  $('delBtn').addEventListener('click', deleteFromEditor);
  editorBackdrop.addEventListener('click', (e) => {
    if (e.target === editorBackdrop) closeEditor();
  });
  $('qrCloseBtn').addEventListener('click', closeQR);
  qrBackdrop.addEventListener('click', (e) => {
    if (e.target === qrBackdrop) closeQR();
  });

  document.addEventListener('keydown', (e) => {
    const editorOpen = !editorBackdrop.classList.contains('hidden');
    const qrOpen = !qrBackdrop.classList.contains('hidden');
    const settingsOpen = !settingsBackdrop.classList.contains('hidden');
    const awakeOpen = $('awakeBackdrop') && !$('awakeBackdrop').classList.contains('hidden');
    const updateOpen = updateBackdrop && !updateBackdrop.classList.contains('hidden');
    const starOpen = starBackdrop && !starBackdrop.classList.contains('hidden');

    // Either hotkey recorder (summon or QR) swallows everything while active.
    if (recording || qrRecording || cleanRecording) {
      e.preventDefault();
      e.stopPropagation();
      const slot = cleanRecording ? 'clean' : qrRecording ? 'qr' : 'summon';
      const displayEl = slot === 'clean' ? $('cleanHotkeyDisplay') : slot === 'qr' ? $('qrHotkeyDisplay') : $('hotkeyDisplay');
      const stopFn   = slot === 'clean' ? stopCleanRecording : slot === 'qr' ? stopQRRecording : stopRecording;
      const statusFn = slot === 'clean' ? showCleanHotkeyStatus : slot === 'qr' ? showQRHotkeyStatus : showHotkeyStatus;
      const commitFn = slot === 'clean' ? commitRecordedCleanHotkey : slot === 'qr' ? commitRecordedQRHotkey : commitRecordedHotkey;

      if (e.key === 'Escape') { stopFn(); return; }
      if (isModifier(e.key)) {
        const partial = [];
        if (e.metaKey) partial.push('Command');
        if (e.ctrlKey) partial.push('Control');
        if (e.altKey) partial.push('Alt');
        if (e.shiftKey) partial.push('Shift');
        displayEl.textContent = partial.length ? prettyHotkey(partial.join('+') + '+…') : 'Press a combo…';
        return;
      }
      const accel = eventToAccelerator(e);
      const v = validateAccelerator(accel);
      if (!v.ok) { statusFn('error', v.message); return; }
      displayEl.textContent = prettyHotkey(accel);
      displayEl.classList.remove('recording');
      if (slot === 'clean') cleanRecordedAccel = accel;
      else if (slot === 'qr') qrRecordedAccel = accel;
      else recordedAccel = accel;
      commitFn(accel);
      return;
    }

    if (e.key === 'Escape') {
      if (starOpen) closeStarCard();
      else if (updateOpen) closeUpdateCard();
      else if (editorOpen) closeEditor();
      else if (qrOpen) closeQR();
      else if (awakeOpen) closeAwake();
      else if (settingsOpen) closeSettings();
      else window.restash.hideWindow();
      return;
    }

    if (editorOpen || qrOpen || settingsOpen || awakeOpen || updateOpen || starOpen) return;

    const typing = e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]');
    if (!typing && eventMatchesAccel(e, state.cleanHotkey)) {
      e.preventDefault();
      noteLocalRecycleKey(true);
      return;
    }
    // R opens Memory while Restash is already open. The shortcut's third press recycles.
    if (!typing && e.key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
        && document.body.classList.contains('mode-list') && menuPage !== 'memory') {
      e.preventDefault();
      showMenuPage('memory', true);
      return;
    }
    if (e.metaKey && e.key === ',') {
      e.preventDefault();
      openSettings();
      return;
    }
    if (e.metaKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      openEditor(null);
      return;
    }
    // Grid mode: bare digit keys paste the numpad slot of the active page.
    // On the Recent page (RES-33), 1–9 paste the FROZEN top-9 recent clips.
    if (state.mode === 'grid' && /^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const idx = parseInt(e.key, 10) - 1;
      const pages = gridPages();
      const page = pages[clampGridPageIdx()];
      if (page && page.recent) {
        const recents = recentsForModal();
        if (recents[idx]) pasteRecentEntry(recents[idx]);
      } else if (page) {
        const items = itemsForStash(page);
        if (items[idx]) pasteItem(items[idx]);
      }
      return;
    }
    // List mode: ⌘1-9 paste.
    if (e.metaKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      const items = filtered();
      const idx = parseInt(e.key, 10) - 1;
      if (items[idx]) pasteItem(items[idx]);
      return;
    }
    // Grid mode: ←/→ cycle pages (Recent ↔ stashes), wrapping.
    if (state.mode === 'grid' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      cycleStash(e.key === 'ArrowRight' ? 1 : -1);
      return;
    }
    // Grid mode + Recent page: ↑/↓ move the selection within the list.
    if (state.mode === 'grid' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const pages = gridPages();
      if (pages[clampGridPageIdx()]?.recent) {
        e.preventDefault();
        const n = recentsForModal().length;
        if (n) {
          state.recentSelIdx = Math.max(0, Math.min(n - 1, state.recentSelIdx + (e.key === 'ArrowDown' ? 1 : -1)));
          refreshRecentSel();
        }
        return;
      }
      // Other grid pages don't use a row selection — swallow to avoid list moves.
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelection(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelection(-1);
      return;
    }
    if (e.key === 'Enter') {
      // Grid mode + Recent page: Enter pastes the selected recent clip.
      if (state.mode === 'grid') {
        const pages = gridPages();
        if (pages[clampGridPageIdx()]?.recent) {
          const recents = recentsForModal();
          const entry = recents[state.recentSelIdx];
          if (entry) { e.preventDefault(); pasteRecentEntry(entry); }
        }
        return;
      }
      const item = selectedItem();
      if (item) {
        e.preventDefault();
        pasteItem(item);
      }
    }
  });

  // Each time the popover appears, reset state and focus the search box.
  window.restash.onPopoverShown((detail) => {
    // Always summon to a clean state. If a modal (Settings / Editor / QR) was
    // left open when the popover last auto-hid on blur, it would otherwise
    // still be on top — making the hotkey look like it "opens Settings".
    const awakeWasOpen = $('awakeBackdrop') && !$('awakeBackdrop').classList.contains('hidden');
    document.querySelectorAll('.backdrop').forEach((b) => b.classList.add('hidden'));
    if (awakeWasOpen) window.restash.awakePanel?.(false);
    state.search = '';
    searchEl.value = '';
    state.selectedId = null;
    // RES-33: freeze the Recent page's 1–9 mapping for THIS summon. Snapshot
    // the current clipboard history now; it stays stable while the modal is
    // open and re-ranks on the next summon.
    state.recentSnapshot = Array.isArray(state.clipHistory) ? state.clipHistory.slice() : [];
    state.recentSelIdx = 0;
    // Every summon of the cursor modal lands on page 0 (Recent).
    state.gridPageIdx = 0;
    refreshAccessUI();
    render();
    openSummonedMenu(detail);
  });

  // Apply the initial mode so the correct UI shell is shown before any
  // mode:set event arrives from main.
  applyMode('list');
  wireMenuPager();
}

// ---------- Memory page (swipe right from the stash list) ----------
let menuPage = 'stash';
let memoryTimer = 0;
let memoryConfirmId = null;
let memoryActing = false;
let memoryClearing = false;
let memorySampleGen = 0;
let memoryHot = null;
let memorySnapshot = null;
let memoryShift = null;
let memoryShiftGen = 0;

const MEM_LAP_MS = 5200;
const MEM_AUTO = [
  { bytes: 0, label: 'Off' },
  { bytes: 2 * 1024 ** 3, label: '2 GB' },
  { bytes: 4 * 1024 ** 3, label: '4 GB' },
  { bytes: 6 * 1024 ** 3, label: '6 GB' },
];

function paintMenuRam(on) {
  const btn = $('memMenuToggle');
  if (!btn) return;
  btn.setAttribute('aria-pressed', on !== false ? 'true' : 'false');
}

function paintAuto(bytes) {
  const root = $('memAuto');
  if (!root) return;
  const current = MEM_AUTO.some((choice) => choice.bytes === bytes) ? bytes : 0;
  for (const btn of root.querySelectorAll('button[data-bytes]')) {
    btn.classList.toggle('on', Number(btn.dataset.bytes) === current);
    btn.setAttribute('aria-pressed', btn.classList.contains('on') ? 'true' : 'false');
  }
}

function buildAuto() {
  const root = $('memAuto');
  if (!root || root.childElementCount) return;
  for (const choice of MEM_AUTO) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.bytes = String(choice.bytes);
    btn.textContent = choice.label;
    root.appendChild(btn);
  }
  paintAuto(state.memoryAutoBytes);
}
const MEM_PNG_ICON = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const MEM_KINDS = [
  {
    id: 'free',
    label: 'Free',
    field: 'freeBytes',
    text: 'Not holding anything. A small free number is normal, because macOS fills spare RAM with cache.',
  },
  {
    id: 'app',
    label: 'App',
    field: 'appBytes',
    text: 'Memory apps are using right now. Quitting an app returns this.',
  },
  {
    id: 'wired',
    label: 'Wired',
    field: 'wiredBytes',
    text: 'Locked by macOS. It cannot be compressed or moved out of RAM.',
  },
  {
    id: 'compressed',
    label: 'Compressed',
    field: 'compressedBytes',
    text: 'App memory squeezed smaller so more can stay in RAM.',
  },
  {
    id: 'cache',
    label: 'Cache',
    field: 'cacheBytes',
    text: 'Files kept ready to reopen. macOS gives this back first.',
  },
];

function formatMem(bytes) {
  if (!Number.isInteger(bytes) || bytes < 0) return '—';
  const gb = bytes / (1024 ** 3);
  if (gb >= 10) return `${gb.toFixed(0)} GB`;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  return `${Math.max(1, Math.round(bytes / (1024 ** 2)))} MB`;
}

const MEM_SHIFT_FLOOR = 32 * 1024 * 1024;
const MEM_SHIFT_HOLD_MS = 10000;

function breakdownShift(before, after) {
  if (!before || !after) return null;
  const shift = {};
  for (const kind of MEM_KINDS) {
    const from = before[kind.field];
    const to = after[kind.field];
    if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
    const delta = to - from;
    if (Math.abs(delta) < MEM_SHIFT_FLOOR) continue;
    shift[kind.id] = delta;
  }
  return Object.keys(shift).length ? shift : null;
}

function formatShift(bytes) {
  if (!Number.isInteger(bytes) || bytes === 0) return '';
  return `${bytes > 0 ? '+' : '−'}${formatMem(Math.abs(bytes))}`;
}

// The plus and minus marks show where the last recycle moved RAM, then leave.
function holdMemoryShift(shift) {
  memoryShift = shift && Object.keys(shift).length ? shift : null;
  const gen = ++memoryShiftGen;
  if (!memoryShift) return;
  setTimeout(() => {
    if (gen !== memoryShiftGen || memoryClearing) return;
    memoryShift = null;
    if (memorySnapshot) paintMemory(memorySnapshot);
  }, MEM_SHIFT_HOLD_MS);
}

let recycleStepAt = 0;
let localRecycleDown = false;
let localRecycleTimer = 0;
const RECYCLE_HOLD_MS = 420;

// The menu's own key events are a fallback for when the global shortcut is
// not registered. A tap steps. Holding recycles. A message from the main
// process wins, so one press is not counted twice.
function noteLocalRecycleKey(down) {
  if (!down) return;
  if (localRecycleDown) return;
  localRecycleDown = true;
  localRecycleTimer = setTimeout(() => {
    localRecycleTimer = 0;
    localRecycleDown = false;
    if (Date.now() - recycleStepAt < 280) return;
    stepRecycleHotkey(false, true);
  }, RECYCLE_HOLD_MS);
}

function finishLocalRecycleKey() {
  if (!localRecycleDown && !localRecycleTimer) return;
  const pending = localRecycleTimer;
  localRecycleDown = false;
  localRecycleTimer = 0;
  if (pending) clearTimeout(pending);
  if (!pending) return;
  setTimeout(() => {
    if (Date.now() - recycleStepAt < 280) return;
    stepRecycleHotkey(false, false);
  }, 60);
}

document.addEventListener('keyup', (e) => {
  if (!localRecycleDown) return;
  const key = e.key;
  const modifier = key === 'Meta' || key === 'Control' || key === 'Alt' || key === 'Shift';
  if (modifier || key.length === 1) finishLocalRecycleKey();
});

// First press opens Restash. The next opens Memory. The one after that recycles.
// Holding the shortcut recycles without waiting for the later presses.
function stepRecycleHotkey(opened, hold) {
  if (localRecycleTimer) {
    clearTimeout(localRecycleTimer);
    localRecycleTimer = 0;
  }
  localRecycleDown = false;
  const now = Date.now();
  if (!hold && now - recycleStepAt < 280) return;
  recycleStepAt = now;
  const blocked = ['editorBackdrop', 'qrBackdrop', 'settingsBackdrop', 'awakeBackdrop', 'updateBackdrop', 'starBackdrop']
    .some((id) => {
      const el = $(id);
      return el && !el.classList.contains('hidden');
    });
  if (blocked) return;
  if (hold) {
    document.body.classList.add('mode-list');
    document.body.classList.remove('mode-grid', 'mode-qr');
    showMenuPage('memory', false);
    cleanMemory(true);
    return;
  }
  if (opened || !document.body.classList.contains('mode-list')) {
    showMenuPage('stash', false);
    return;
  }
  if (menuPage !== 'memory') {
    showMenuPage('memory', true);
    return;
  }
  cleanMemory();
}

// A held recycle opens the menu on Memory. A later show event must not
// send that opening back to the stash while the recycle is on screen.
function openSummonedMenu(detail) {
  if ((detail && detail.page === 'memory') || memoryClearing) {
    showMenuPage('memory', false);
    return;
  }
  showMenuPage('stash', false);
  focusSearch();
}

function showMenuPage(page, animate) {
  const track = $('menuTrack');
  const memory = $('memoryPage');
  const stash = $('stashPage');
  if (!track || !memory || !stash) return;
  const listMode = document.body.classList.contains('mode-list');
  menuPage = page === 'memory' && listMode ? 'memory' : 'stash';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  track.style.transition = animate && !reduce ? '' : 'none';
  if (listMode) track.style.transform = menuPage === 'memory' ? 'translateX(0)' : 'translateX(-50%)';
  memory.inert = menuPage !== 'memory';
  stash.inert = menuPage === 'memory';
  memory.toggleAttribute('aria-hidden', menuPage !== 'memory');
  const jump = $('pageJump');
  if (jump) {
    const toMemory = menuPage !== 'memory';
    jump.textContent = toMemory ? 'Memory' : 'Stash';
    jump.title = toMemory ? 'Open Memory' : 'Back to Stash';
    jump.setAttribute('aria-label', jump.title);
  }
  if (menuPage === 'memory') {
    searchEl?.blur();
    refreshMemory();
    if (memoryTimer) clearInterval(memoryTimer);
    memoryTimer = setInterval(refreshMemory, 2000);
  } else {
    if (memoryTimer) clearInterval(memoryTimer);
    memoryTimer = 0;
  }
}

async function refreshMemory() {
  if (menuPage !== 'memory' || memoryActing || memoryClearing) return;
  if (!window.restash || !window.restash.memoryStatus) return;
  const gen = ++memorySampleGen;
  try {
    const status = await window.restash.memoryStatus();
    if (gen !== memorySampleGen || memoryClearing || memoryActing || menuPage !== 'memory') return;
    memorySnapshot = status;
    paintMemory(status);
  } catch {
    if (gen !== memorySampleGen || memoryClearing || menuPage !== 'memory') return;
    memorySnapshot = { supported: false };
    paintMemory(memorySnapshot);
  }
}

function paintMemory(status) {
  const stateEl = $('memState');
  const figure = $('memFigure');
  const caption = $('memCaption');
  const fill = $('memFill');
  const meter = document.querySelector('.mem-meter');
  const apps = $('memApps');
  if (!stateEl || !figure || !apps) return;
  const klass = status && status.classification;
  const label = klass === 'short' ? 'Short' : klass === 'critical' ? 'Critical' : klass === 'fine' ? 'Fine' : 'Unknown';
  stateEl.textContent = status && status.supported === false ? 'macOS' : label;
  stateEl.classList.toggle('is-short', klass === 'short');
  stateEl.classList.toggle('is-critical', klass === 'critical');
  const free = status && status.breakdown && status.breakdown.freeBytes;
  figure.textContent = Number.isInteger(free) && free >= 0
    ? (free === 0 ? '0 MB' : formatMem(free))
    : '—';
  const physical = status && status.physicalBytes;
  const totalEl = $('memTotal');
  if (totalEl) totalEl.textContent = Number.isInteger(physical) && physical > 0 ? formatMem(physical) : '';
  const available = status && status.availableBytes;
  if (meter) {
    meter.classList.toggle('is-short', klass === 'short');
    meter.classList.toggle('is-critical', klass === 'critical');
  }
  const known = Number.isInteger(physical) && physical > 0 && Number.isInteger(available);
  if (known) {
    const used = Math.max(0, physical - available);
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, Math.round((used / physical) * 100)))}%`;
  } else if (fill) {
    fill.style.width = '0';
  }
  const splitOn = paintMemorySplit(status);
  $('memoryPage')?.classList.toggle('has-breakdown', splitOn);
  if (caption) {
    caption.hidden = splitOn;
    if (!splitOn) {
      if (known) caption.textContent = `${formatMem(Math.max(0, physical - available))} in use of ${formatMem(physical)}`;
      else caption.textContent = status && status.supported === false ? 'Memory runs on a Mac.' : 'Reading this Mac…';
    }
  }
  apps.replaceChildren();
  const rows = status && Array.isArray(status.rows) ? status.rows : [];
  if (!rows.length) {
    const empty = document.createElement('div');
    empty.className = 'mem-empty';
    empty.textContent = status && status.supported === false ? '' : 'No other apps are using much memory.';
    if (empty.textContent) apps.appendChild(empty);
    return;
  }
  const actionable = klass === 'fine' || klass === 'short' || klass === 'critical';
  for (const row of rows) {
    apps.appendChild(memoryRow({
      ...row,
      canQuit: actionable && row.canQuit,
      canForceQuit: actionable && row.canForceQuit,
    }));
  }
}

function memoryIconSrc(icon) {
  return typeof icon === 'string' && MEM_PNG_ICON.test(icon) ? icon : '';
}

function memoryMonogram(name) {
  const text = String(name || 'App').trim();
  const first = Array.from(text)[0] || 'A';
  return first.toUpperCase();
}

function paintMemoryExplain() {
  const explain = $('memExplain');
  const kinds = $('memKinds');
  const bar = $('memBar');
  const hot = memoryHot;
  if (kinds) {
    for (const btn of kinds.querySelectorAll('.mem-kind')) {
      btn.classList.toggle('is-hot', btn.dataset.kind === hot);
    }
  }
  if (bar) {
    for (const seg of bar.querySelectorAll('.mem-seg')) {
      seg.classList.toggle('is-hot', seg.dataset.kind === hot);
    }
  }
  const text = $('memExplainText');
  if (!explain || !text) return;
  const kind = MEM_KINDS.find((item) => item.id === hot);
  if (kind) text.textContent = kind.text;
  explain.classList.toggle('is-open', !!kind);
}

function memoryKindFocused(kinds) {
  const active = document.activeElement;
  if (!active || !kinds || !kinds.contains(active) || !active.classList.contains('mem-kind')) return null;
  return active.dataset.kind || null;
}

function buildMemoryKinds(kinds) {
  for (const kind of MEM_KINDS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mem-kind';
    btn.dataset.kind = kind.id;
    btn.setAttribute('aria-describedby', 'memExplain');
    const label = document.createElement('span');
    label.className = 'mem-kind-label';
    label.textContent = kind.label;
    const size = document.createElement('span');
    size.className = 'mem-kind-size';
    const delta = document.createElement('span');
    delta.className = 'mem-kind-delta';
    btn.append(label, size, delta);
    btn.addEventListener('pointerenter', () => {
      memoryHot = kind.id;
      paintMemoryExplain();
    });
    btn.addEventListener('pointerleave', () => {
      if (memoryHot !== kind.id) return;
      memoryHot = memoryKindFocused(kinds);
      paintMemoryExplain();
    });
    btn.addEventListener('focus', () => {
      memoryHot = kind.id;
      paintMemoryExplain();
    });
    btn.addEventListener('blur', () => {
      if (memoryHot !== kind.id) return;
      memoryHot = btn.matches(':hover') ? kind.id : null;
      paintMemoryExplain();
    });
    kinds.appendChild(btn);
  }
}

function paintMemorySplit(status) {
  const split = $('memSplit');
  const bar = $('memBar');
  const kinds = $('memKinds');
  const breakdown = status && status.breakdown;
  if (!split || !bar || !kinds || !breakdown || typeof breakdown !== 'object' || Array.isArray(breakdown)) {
    if (split) split.hidden = true;
    memoryHot = null;
    paintMemoryExplain();
    return false;
  }
  split.hidden = false;
  let total = 0;
  for (const kind of MEM_KINDS) {
    const bytes = breakdown[kind.field];
    if (Number.isInteger(bytes) && bytes > 0) total += bytes;
  }
  bar.replaceChildren();
  for (const kind of MEM_KINDS) {
    const bytes = breakdown[kind.field];
    if (!Number.isInteger(bytes) || bytes <= 0 || total <= 0) continue;
    const seg = document.createElement('span');
    seg.className = `mem-seg mem-seg-${kind.id}`;
    seg.dataset.kind = kind.id;
    seg.style.flex = `${bytes} 0 0`;
    seg.style.minWidth = '4px';
    seg.addEventListener('pointerenter', () => {
      memoryHot = kind.id;
      paintMemoryExplain();
    });
    seg.addEventListener('pointerleave', () => {
      if (memoryHot !== kind.id) return;
      memoryHot = memoryKindFocused(kinds);
      paintMemoryExplain();
    });
    bar.appendChild(seg);
  }
  if (!kinds.childElementCount) buildMemoryKinds(kinds);
  for (const kind of MEM_KINDS) {
    const size = kinds.querySelector(`[data-kind="${kind.id}"] .mem-kind-size`);
    const bytes = breakdown[kind.field];
    if (size) {
      size.textContent = !Number.isInteger(bytes) || bytes < 0
        ? '—'
        : bytes === 0 ? '0 MB' : formatMem(bytes);
    }
    const deltaEl = kinds.querySelector(`[data-kind="${kind.id}"] .mem-kind-delta`);
    if (deltaEl) {
      const delta = memoryShift && memoryShift[kind.id];
      const text = formatShift(delta);
      deltaEl.textContent = text;
      deltaEl.classList.toggle('is-up', delta > 0);
      deltaEl.classList.toggle('is-down', delta < 0);
    }
  }
  paintMemoryExplain();
  return true;
}

function memoryRow(row) {
  const el = document.createElement('div');
  el.className = 'mem-row';
  if (memoryConfirmId === row.rowId) el.classList.add('is-confirm');
  const iconSrc = memoryIconSrc(row.icon);
  if (iconSrc) {
    const img = document.createElement('img');
    img.className = 'mem-logo';
    img.alt = '';
    img.draggable = false;
    img.src = iconSrc;
    el.appendChild(img);
  } else {
    const mark = document.createElement('span');
    mark.className = 'mem-mark';
    mark.textContent = memoryMonogram(row.name);
    el.appendChild(mark);
  }
  const name = document.createElement('div');
  name.className = 'mem-name';
  name.textContent = row.name || 'App';
  const size = document.createElement('div');
  size.className = 'mem-size';
  size.textContent = formatMem(row.rssBytes);
  const actions = document.createElement('div');
  actions.className = 'mem-actions';
  if (memoryConfirmId === row.rowId) {
    const ask = document.createElement('button');
    ask.type = 'button';
    ask.className = 'mem-quit is-danger';
    ask.textContent = 'Force Quit';
    ask.addEventListener('click', () => runMemoryAction('force', row));
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'mem-cancel';
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => {
      memoryConfirmId = null;
      if (memorySnapshot) paintMemory(memorySnapshot);
    });
    actions.append(ask, cancel);
  } else {
    if (row.canQuit) {
      const quit = document.createElement('button');
      quit.type = 'button';
      quit.className = 'mem-quit';
      quit.textContent = 'Quit';
      quit.addEventListener('click', () => runMemoryAction('quit', row));
      actions.appendChild(quit);
    }
    if (row.canForceQuit) {
      const force = document.createElement('button');
      force.type = 'button';
      force.className = 'mem-force';
      force.textContent = 'Force Quit';
      force.addEventListener('click', () => {
        memoryConfirmId = row.rowId;
        if (memorySnapshot) paintMemory(memorySnapshot);
      });
      actions.appendChild(force);
    }
  }
  el.append(name, size);
  if (actions.childElementCount) el.appendChild(actions);
  return el;
}

function memoryResult(text) {
  const el = $('memResult');
  if (el) el.textContent = text || '';
}

async function runMemoryAction(kind, row) {
  if (memoryActing) return;
  memoryActing = true;
  memoryConfirmId = null;
  memoryResult(kind === 'force' ? 'Force Quit' : 'Quit');
  const call = kind === 'force' ? window.restash.memoryForceQuit : window.restash.memoryQuit;
  try {
    const result = await call(row.rowId);
    const before = formatMem(result && result.beforeBytes);
    const after = formatMem(result && result.afterBytes);
    const measured = result && Number.isInteger(result.beforeBytes) && Number.isInteger(result.afterBytes)
      ? ` Available ${before} → ${after}.`
      : '';
    memoryResult(`${(result && result.message) || 'Done.'}${measured}`);
  } catch {
    memoryResult('That did not finish.');
  } finally {
    memoryActing = false;
    refreshMemory();
  }
}

async function cleanMemory(fromHold) {
  if (memoryActing || memoryClearing) return;
  if (!window.restash || !window.restash.memoryStatus) return;
  const showActivity = !!fromHold;
  memoryClearing = true;
  holdMemoryShift(null);
  const beforeBreak = memorySnapshot && memorySnapshot.breakdown;
  const gen = ++memorySampleGen;
  memoryResult('Recycling…');
  const btn = $('memClean');
  const page = $('memoryPage');
  if (btn) {
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
  }
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (showActivity) window.restash.memoryActivity?.(true, reduce)?.catch(() => {});
  if (!reduce) {
    const pager = $('menuPager');
    if (pager) pager.scrollTop = 0;
    page?.style.setProperty('--mem-lap', `${MEM_LAP_MS}ms`);
    page?.classList.add('is-clearing');
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
  }
  const started = Date.now();
  let status = { supported: false };
  let disk = null;
  try {
    if (window.restash.memoryClean) {
      try { disk = await window.restash.memoryClean(); } catch { disk = null; }
    }
    try {
      const mem = await window.restash.memoryStatus();
      if (mem) status = mem;
    } catch { /* the result line still reports the clean */ }
  } catch {
    status = { supported: false };
  }
  try {
    if (!reduce) {
      const elapsed = Date.now() - started;
      const into = elapsed % MEM_LAP_MS;
      const remain = into === 0 ? 0 : MEM_LAP_MS - into;
      // Finish the first out-and-back. After that, only coast when the
      // return is already close, so a finished recycle does not start again.
      const left = elapsed < MEM_LAP_MS || remain <= 1400 ? remain : 0;
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left));
    }
    if (gen === memorySampleGen) {
      memorySnapshot = status;
      holdMemoryShift(breakdownShift(beforeBreak, status && status.breakdown));
      paintMemory(status);
      memoryResult((disk && disk.message) || 'Recycle did not finish.');
    }
  } finally {
    if (showActivity) window.restash.memoryActivity?.(false)?.catch(() => {});
    page?.classList.remove('is-clearing');
    memoryClearing = false;
    if (btn) {
      btn.disabled = false;
      btn.removeAttribute('aria-busy');
    }
  }
}

function wireMenuPager() {
  const pager = $('menuPager');
  const track = $('menuTrack');
  if (!pager || !track) return;
  let tracking = false;
  let locked = false;
  let startX = 0;
  let startY = 0;
  let dx = 0;

  function listPager() {
    return document.body.classList.contains('mode-list') && !document.body.classList.contains('modal-open');
  }

  pager.addEventListener('pointerdown', (e) => {
    if (!listPager() || e.button !== 0) return;
    if (e.target.closest('input, textarea, button, a')) return;
    tracking = true;
    locked = false;
    dx = 0;
    startX = e.clientX;
    startY = e.clientY;
  });
  pager.addEventListener('pointermove', (e) => {
    if (!tracking) return;
    const x = e.clientX - startX;
    const y = e.clientY - startY;
    if (!locked) {
      if (Math.abs(x) < 8 && Math.abs(y) < 8) return;
      if (Math.abs(y) > Math.abs(x)) { tracking = false; return; }
      locked = true;
      pager.setPointerCapture?.(e.pointerId);
      track.style.transition = 'none';
    }
    dx = x;
    const width = pager.clientWidth || 1;
    const base = menuPage === 'memory' ? 0 : -width;
    let next = base + dx;
    if (next > 0) next *= 0.35;
    if (next < -width) next = -width + (next + width) * 0.35;
    track.style.transform = `translateX(${next}px)`;
  });
  const end = () => {
    if (!tracking) return;
    const wasLocked = locked;
    const moved = dx;
    tracking = false;
    locked = false;
    if (!wasLocked) return;
    const width = pager.clientWidth || 1;
    if (menuPage === 'stash' && moved > width * 0.18) showMenuPage('memory', true);
    else if (menuPage === 'memory' && moved < -width * 0.18) showMenuPage('stash', true);
    else showMenuPage(menuPage, true);
  };
  pager.addEventListener('pointerup', end);
  pager.addEventListener('pointercancel', end);

  // A trackpad swipe is a horizontal wheel, not a pointer drag. With macOS
  // natural scrolling, fingers moving right report a negative deltaX, and
  // the page to the left (Memory) follows the finger.
  let wheelX = 0;
  let wheelAt = 0;
  let wheelLock = 0;
  pager.addEventListener('wheel', (e) => {
    if (!listPager()) return;
    const now = Date.now();
    const dx = e.deltaMode === 1 ? e.deltaX * 16 : e.deltaX;
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (now < wheelLock) {
      if (Math.abs(dx) > Math.abs(dy)) e.preventDefault();
      return;
    }
    if (now - wheelAt > 160) wheelX = 0;
    wheelAt = now;
    if (Math.abs(dy) > Math.abs(dx)) {
      wheelX = 0;
      return;
    }
    wheelX += dx;
    if (Math.abs(wheelX) < 48) return;
    e.preventDefault();
    const direction = wheelX;
    wheelX = 0;
    wheelLock = now + 500;
    if (direction < 0 && menuPage === 'stash') showMenuPage('memory', true);
    else if (direction > 0 && menuPage === 'memory') showMenuPage('stash', true);
  }, { passive: false });

  $('pageJump')?.addEventListener('click', () => {
    if (!listPager()) return;
    showMenuPage(menuPage === 'memory' ? 'stash' : 'memory', true);
  });
  $('memClean')?.addEventListener('click', () => {
    cleanMemory();
  });
  $('memSettings')?.addEventListener('click', () => openSettings('memory'));
  buildAuto();
  $('memMenuToggle')?.addEventListener('click', async () => {
    const btn = $('memMenuToggle');
    if (!btn || !window.restash.memoryMenu) return;
    const next = btn.getAttribute('aria-pressed') !== 'true';
    try {
      const result = await window.restash.memoryMenu(next);
      if (result && result.ok) {
        state.memoryMenuRam = result.memoryMenuRam !== false;
        paintMenuRam(state.memoryMenuRam);
      }
    } catch { /* the switch stays where it was */ }
  });
  $('memAuto')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-bytes]');
    if (!btn || !window.restash.memoryAuto) return;
    const bytes = Number(btn.dataset.bytes);
    try {
      const result = await window.restash.memoryAuto(bytes);
      if (result && result.ok) {
        state.memoryAutoBytes = result.memoryAutoBytes;
        paintAuto(state.memoryAutoBytes);
      }
    } catch { /* the choice stays where it was */ }
  });
  showMenuPage('stash', false);
}

// ---------- Awake (macOS lid-closed sessions) ----------
let awakeStatus = null;
let awakeSeconds = 3600;
let awakeDefaultApplied = false;
let awakeBusy = false;
let awakeShownEnd = null;
let awakeReturnTimer = 0;
let awakeOutTimer = 0;
let awakeIntroCount = null;
let awakeTourGen = 0;
let awakeTourTimers = [];
let awakeSwapTimer = 0;
let awakeInTimer = 0;
let awakePulseTimer = 0;

const AWAKE_RETURN_MS = 6500;
const AWAKE_TOUR = [
  { id: 'time', cap: 'Pick a time', ms: 2500 },
  { id: 'tap', cap: 'Tap Keep It Awake', ms: 2500 },
  { id: 'lid', cap: 'Close the screen', ms: 2400 },
  { id: 'bot', cap: 'Agents keep working', ms: 2700 },
];

function formatAwakeLeft(totalSec) {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) return `${hours}:${pad(mins)}:${pad(secs)}`;
  return `${mins}:${pad(secs)}`;
}

function awakeReady(status) {
  return !!(status && status.setup && status.setup.sudoers && status.setup.agent);
}

function awakeIntroSeen() {
  if (awakeIntroCount != null) return awakeIntroCount;
  try { return Number(localStorage.getItem('restash-awake-intro-2') || 0); }
  catch { return 0; }
}

function markAwakeIntro() {
  const n = Math.min(2, awakeIntroSeen() + 1);
  awakeIntroCount = n;
  try { localStorage.setItem('restash-awake-intro-2', String(n)); } catch { /* private mode */ }
  syncAwakeFooter();
  return n;
}

function setAwakeWait(on) {
  const wait = $('awakeWait');
  if (!wait) return;
  wait.classList.toggle('is-on', !!on);
  wait.setAttribute('aria-hidden', on ? 'false' : 'true');
}

function takeAwakeStatus(status) {
  awakeStatus = status || { supported: false };
  if (!awakeDefaultApplied && awakeStatus.defaultSeconds) {
    awakeSeconds = awakeStatus.defaultSeconds;
    awakeDefaultApplied = true;
  }
  if (awakeStatus.phase === 'active' || awakeStatus.phase === 'ending') setAwakeWait(false);
  renderAwake();
}

function syncAwakeFooter() {
  const btn = $('awakeBtn');
  const status = awakeStatus;
  if (!btn) return;
  const footerEnd = $('footerEnd');
  if (!status || !status.supported) {
    btn.classList.add('hidden');
    footerEnd?.classList.add('hidden');
    return;
  }
  const sessionOn = status.phase === 'active' || status.phase === 'ending' || status.phase === 'starting';
  const label = $('awakeBtnLabel');
  if (label) label.textContent = 'Awake';
  const time = $('awakeBtnTime');
  if (time) {
    time.textContent = (status.phase === 'active' && status.remainingSec != null)
      ? formatAwakeLeft(status.remainingSec)
      : (sessionOn ? '…' : '');
  }
  btn.classList.remove('hidden');
  btn.classList.toggle('awake-live', sessionOn);
  footerEnd?.classList.toggle('hidden', !sessionOn);
  $('awakeNew')?.classList.toggle('is-gone', sessionOn || awakeIntroSeen() >= 2);
  if (footerEnd) footerEnd.disabled = awakeBusy || status.phase === 'ending' || status.phase === 'starting';
  if (status.phase === 'blocked') btn.title = status.message || 'Awake needs attention';
  else if (sessionOn) btn.title = 'Awake session';
  else btn.title = 'Keep this Mac awake';
}

function renderAwakeButton() {
  syncAwakeFooter();
}

function mountAwakeSheet() {
  const host = $('awakeBody');
  if (!host || host.dataset.mounted) return;
  host.dataset.mounted = '1';
  const hours = Math.floor(awakeSeconds / 3600);
  const mins = Math.floor((awakeSeconds % 3600) / 60);
  host.innerHTML = `
    <p class="awake-lead" id="awakeLead">
      <span class="lead-line is-on" id="leadIdle">Keep your machine awake <span class="quiet">while it's closed</span></span>
      <span class="lead-line" id="leadReady">Awake is now activated.<span class="quiet">You can close your laptop.</span></span>
    </p>
    <p class="awake-note" id="awakeNote"></p>
    <div class="time-stage">
      <div class="awake-clock is-on" id="awakeClock">
        <label class="awake-unit">
          <input id="awakeHours" type="number" min="0" max="720" inputmode="numeric" value="${hours}" aria-label="Hours" />
          <span>hours</span>
        </label>
        <span class="awake-colon">:</span>
        <label class="awake-unit">
          <input id="awakeMinutes" type="number" min="0" max="59" inputmode="numeric" value="${String(mins).padStart(2, '0')}" aria-label="Minutes" />
          <span>min</span>
        </label>
      </div>
      <div class="awake-count" id="awakeCount"></div>
    </div>`;
}

function setAwakeOn(el, on) {
  if (el) el.classList.toggle('is-on', !!on);
}

function paintAwakeSheet(animate) {
  mountAwakeSheet();
  const status = awakeStatus || {};
  const counting = status.phase === 'active' || status.phase === 'ending';
  const showEnd = counting || status.phase === 'blocked';
  setAwakeOn($('leadIdle'), !counting);
  setAwakeOn($('leadReady'), counting);
  setAwakeOn($('awakeClock'), !counting);
  setAwakeOn($('awakeCount'), counting);
  setAwakeOn($('awakePrimaryBtn'), !showEnd);
  setAwakeOn($('awakeEnd'), showEnd);
  const count = $('awakeCount');
  if (count && counting) count.textContent = formatAwakeLeft(status.remainingSec);
  const note = $('awakeNote');
  if (note) {
    let text = '';
    let bad = false;
    if (status.phase === 'blocked') {
      text = status.message || 'Awake needs attention.';
      bad = true;
    } else if (status.phase === 'starting') {
      text = 'Turning sleep off…';
    } else if (!counting && status.warning) {
      text = status.warning;
    }
    note.textContent = text;
    note.classList.toggle('bad', bad);
  }
  const label = $('awakeCtaLabel');
  if (label) label.textContent = 'Keep It Awake';
  const primary = $('awakePrimaryBtn');
  if (primary) primary.disabled = awakeBusy || status.phase === 'starting';
  const end = $('awakeEnd');
  if (end) end.disabled = awakeBusy || status.phase === 'ending';
  const remove = $('awakeRemoveBtn');
  if (remove) {
    const showRemove = !showEnd && status.phase !== 'starting' && status.setup && (status.setup.sudoers || status.setup.agent);
    remove.classList.toggle('hidden', !showRemove);
  }
  if (animate && awakeShownEnd !== null && awakeShownEnd !== showEnd) pulseAwakeSwap();
  awakeShownEnd = showEnd;
}

function pulseAwakeSwap() {
  const sheet = $('awakeBackdrop');
  if (!sheet) return;
  sheet.classList.remove('is-swap');
  if (awakeSwapTimer) clearTimeout(awakeSwapTimer);
  void sheet.offsetWidth;
  sheet.classList.add('is-swap');
  awakeSwapTimer = setTimeout(() => sheet.classList.remove('is-swap'), 320);
}

function renderAwake() {
  syncAwakeFooter();
  const backdrop = $('awakeBackdrop');
  if (!backdrop || backdrop.classList.contains('hidden')) return;
  paintAwakeSheet(true);
}

function cancelAwakeReturn() {
  if (awakeReturnTimer) clearTimeout(awakeReturnTimer);
  awakeReturnTimer = 0;
}

function stopAwakeTour() {
  awakeTourGen += 1;
  awakeTourTimers.forEach(clearTimeout);
  awakeTourTimers = [];
  const tour = $('awakeTour');
  if (!tour) return;
  tour.classList.remove('is-on', 'is-closing');
  tour.setAttribute('aria-hidden', 'true');
}

function closeAwake() {
  cancelAwakeReturn();
  stopAwakeTour();
  setAwakeWait(false);
  const sheet = $('awakeBackdrop');
  if (awakeOutTimer) { clearTimeout(awakeOutTimer); awakeOutTimer = 0; }
  sheet?.classList.remove('is-in', 'is-swap', 'is-out');
  sheet?.classList.add('hidden');
  awakeShownEnd = null;
  window.restash.awakePanel?.(false);
  focusSearch();
}

function returnAwakeToList() {
  const sheet = $('awakeBackdrop');
  if (!sheet || sheet.classList.contains('hidden') || sheet.classList.contains('is-out')) return;
  sheet.classList.remove('is-in', 'is-swap');
  void sheet.offsetWidth;
  sheet.classList.add('is-out');
  if (awakeOutTimer) clearTimeout(awakeOutTimer);
  awakeOutTimer = setTimeout(() => {
    awakeOutTimer = 0;
    closeAwake();
  }, 320);
}

function scheduleAwakeReturn() {
  cancelAwakeReturn();
  awakeReturnTimer = setTimeout(() => {
    awakeReturnTimer = 0;
    if (!awakeStatus || awakeStatus.phase !== 'active') return;
    returnAwakeToList();
  }, AWAKE_RETURN_MS);
}

function openAwake() {
  const backdrop = $('awakeBackdrop');
  if (!backdrop || !awakeStatus || !awakeStatus.supported) return;
  const wasClosed = backdrop.classList.contains('hidden');
  cancelAwakeReturn();
  if (awakeOutTimer) { clearTimeout(awakeOutTimer); awakeOutTimer = 0; }
  backdrop.classList.remove('hidden', 'is-out');
  window.restash.awakePanel?.(true);
  if (wasClosed) awakeShownEnd = null;
  paintAwakeSheet(false);
  syncAwakeFooter();
  if (wasClosed) {
    backdrop.classList.remove('is-in');
    void backdrop.offsetWidth;
    backdrop.classList.add('is-in');
    if (awakeInTimer) clearTimeout(awakeInTimer);
    awakeInTimer = setTimeout(() => backdrop.classList.remove('is-in'), 280);
  }
  const busy = awakeStatus.phase === 'active' || awakeStatus.phase === 'starting' || awakeStatus.phase === 'ending';
  if (wasClosed && !busy && awakeIntroSeen() < 2) playAwakeTour();
}

function readAwakeClock() {
  const hours = Math.max(0, parseInt($('awakeHours')?.value, 10) || 0);
  const mins = Math.min(59, Math.max(0, parseInt($('awakeMinutes')?.value, 10) || 0));
  const sec = hours * 3600 + mins * 60;
  if (sec >= 60) awakeSeconds = Math.min(sec, 30 * 86400);
}

function showTourFrame(scene) {
  const known = AWAKE_TOUR.some((item) => item.id === scene) ? scene : 'time';
  document.querySelectorAll('.tour-scene').forEach((el) => {
    el.classList.toggle('is-on', el.dataset.scene === known);
  });
  const item = AWAKE_TOUR.find((entry) => entry.id === known);
  const cap = $('tourCap');
  if (cap && item) cap.textContent = item.cap;
  const index = AWAKE_TOUR.findIndex((entry) => entry.id === known);
  const dots = $('tourDots');
  if (dots) [...dots.children].forEach((dot, i) => dot.classList.toggle('is-on', i === index));
}

function pulseAwakeCta() {
  const cta = $('awakePrimaryBtn');
  if (!cta || !cta.classList.contains('is-on')) return;
  cta.classList.remove('is-pulse');
  void cta.offsetWidth;
  cta.classList.add('is-pulse');
  if (awakePulseTimer) clearTimeout(awakePulseTimer);
  awakePulseTimer = setTimeout(() => cta.classList.remove('is-pulse'), 2900);
}

function finishAwakeTour() {
  const tour = $('awakeTour');
  if (!tour) return;
  tour.classList.remove('is-on', 'is-closing');
  tour.setAttribute('aria-hidden', 'true');
  const backdrop = $('awakeBackdrop');
  const open = backdrop && !backdrop.classList.contains('hidden');
  const phase = awakeStatus && awakeStatus.phase;
  if (open && phase !== 'active' && phase !== 'ending' && phase !== 'starting' && phase !== 'blocked') pulseAwakeCta();
}

function endAwakeTour() {
  awakeTourGen += 1;
  awakeTourTimers.forEach(clearTimeout);
  awakeTourTimers = [];
  const tour = $('awakeTour');
  if (!tour || !tour.classList.contains('is-on') || tour.classList.contains('is-closing')) {
    if (tour && !tour.classList.contains('is-on')) finishAwakeTour();
    return;
  }
  tour.classList.add('is-closing');
  tour.setAttribute('aria-hidden', 'true');
  awakeTourTimers.push(setTimeout(finishAwakeTour, 460));
}

function playAwakeTour() {
  const tour = $('awakeTour');
  if (!tour || tour.classList.contains('is-on')) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    markAwakeIntro();
    pulseAwakeCta();
    return;
  }
  markAwakeIntro();
  const mine = ++awakeTourGen;
  tour.classList.add('is-on');
  tour.setAttribute('aria-hidden', 'false');
  showTourFrame(AWAKE_TOUR[0].id);
  let at = 0;
  for (let i = 1; i < AWAKE_TOUR.length; i++) {
    at += AWAKE_TOUR[i - 1].ms;
    const scene = AWAKE_TOUR[i].id;
    awakeTourTimers.push(setTimeout(() => {
      if (awakeTourGen !== mine) return;
      showTourFrame(scene);
    }, at));
  }
  at += AWAKE_TOUR[AWAKE_TOUR.length - 1].ms;
  awakeTourTimers.push(setTimeout(() => {
    if (awakeTourGen !== mine) return;
    endAwakeTour();
  }, at));
}

async function runAwake(action, opts) {
  if (awakeBusy) return;
  awakeBusy = true;
  if (opts && opts.armReturn) setAwakeWait(true);
  paintAwakeSheet($('awakeBackdrop') && !$('awakeBackdrop').classList.contains('hidden'));
  syncAwakeFooter();
  let result = null;
  try {
    result = await action();
    if (result && result.ok === false && result.message) toast(result.message);
  } catch (err) {
    toast(err && err.message ? err.message : 'Awake failed');
  } finally {
    awakeBusy = false;
    const started = opts && opts.armReturn && result && result.ok && result.code === 'active';
    if (!started) setAwakeWait(false);
    try { takeAwakeStatus(await window.restash.awakeStatus()); } catch { syncAwakeFooter(); }
    if (started) {
      setAwakeWait(false);
      const backdrop = $('awakeBackdrop');
      if (backdrop && !backdrop.classList.contains('hidden')) scheduleAwakeReturn();
    }
  }
}

function wireAwake() {
  const body = $('awakeBody');
  if (!body || body.dataset.wired) return;
  body.dataset.wired = '1';
  body.addEventListener('input', (e) => {
    if (e.target.id === 'awakeHours' || e.target.id === 'awakeMinutes') readAwakeClock();
  });
  body.addEventListener('focusout', (e) => {
    if (e.target.id !== 'awakeMinutes') return;
    const n = Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0));
    e.target.value = String(n).padStart(2, '0');
  });
  $('awakeCloseBtn')?.addEventListener('click', () => {
    stopAwakeTour();
    cancelAwakeReturn();
    returnAwakeToList();
  });
  $('awakeBackdrop')?.addEventListener('click', (e) => {
    if (e.target === $('awakeBackdrop')) {
      stopAwakeTour();
      cancelAwakeReturn();
      returnAwakeToList();
    }
  });
  $('tourSkip')?.addEventListener('click', endAwakeTour);
  $('awakeEnd')?.addEventListener('click', () => {
    cancelAwakeReturn();
    runAwake(() => window.restash.awakeEnd());
  });
  $('footerEnd')?.addEventListener('click', (e) => {
    e.stopPropagation();
    cancelAwakeReturn();
    runAwake(() => window.restash.awakeEnd());
  });
  $('awakePrimaryBtn')?.addEventListener('click', () => {
    $('awakePrimaryBtn')?.classList.remove('is-pulse');
    if (awakeBusy) return;
    if (awakeStatus && (awakeStatus.phase === 'active' || awakeStatus.phase === 'starting' || awakeStatus.phase === 'ending')) return;
    readAwakeClock();
    runAwake(async () => {
      if (!awakeReady(awakeStatus)) {
        const setup = await window.restash.awakeSetup();
        if (!setup || setup.ok === false) return setup;
      }
      return window.restash.awakeStart(awakeSeconds);
    }, { armReturn: true });
  });
  $('awakeRemoveBtn')?.addEventListener('click', () => runAwake(() => window.restash.awakeRemoveSetup()));
}


// ---------- boot ----------
(async function init() {
  state.items = await window.restash.loadItems();

  // Migrate legacy single-file items (saved before multi-file support) into
  // the new `files: []` shape. Old: { value, originalName, mime, size }.
  // New:  { files: [{ storedPath, originalName, mime, size }] }.
  let touchedFiles = false;
  for (const it of (state.items || [])) {
    if (it.kind === 'file' && !Array.isArray(it.files)) {
      it.files = it.value ? [{
        storedPath: it.value,
        originalName: it.originalName || it.value.split('/').pop() || 'file',
        mime: it.mime,
        size: it.size,
      }] : [];
      touchedFiles = true;
    }
  }
  if (touchedFiles) await persist();

  if (!state.items || state.items.length === 0) {
    state.items = [
      { id: uid(), kind: 'url', label: 'Example site', value: 'https://example.com', createdAt: Date.now(), pins: { all: 0 } },
      { id: uid(), kind: 'cryptoAddress', label: 'Example ETH wallet', value: '0x0000000000000000000000000000000000000000', tag: 'ETH', createdAt: Date.now() - 1000 },
      { id: uid(), kind: 'text', label: 'Email signature', value: '—\nYour Name\nyou@example.com', createdAt: Date.now() - 2000 },
    ];
    await persist();
  }
  // Pull the live hotkey + theme + user stashes from main.
  try {
    const s = await window.restash.loadSettings();
    state.hotkey   = s.currentHotkey   || s.hotkey   || state.hotkey;
    state.qrHotkey = s.currentQRHotkey || s.qrHotkey || state.qrHotkey || 'Command+Shift+F';
    state.cleanHotkey = s.currentCleanHotkey || s.cleanHotkey || state.cleanHotkey;
    state.memoryAutoBytes = Number.isInteger(s.memoryAutoBytes) ? s.memoryAutoBytes : 0;
    state.memoryMenuRam = s.memoryMenuRam !== false;
    setCleanHotkeyDisplay(state.cleanHotkey);
    paintAuto(state.memoryAutoBytes);
    paintMenuRam(state.memoryMenuRam);
    state.menuSize    = s.menuSize || null;
    state.gridSize    = s.gridSize || null;
    state.clipHistoryMax = (typeof s.clipboardHistoryMax === 'number') ? s.clipboardHistoryMax : 3;
    applyTheme(s.theme || 'light');
  } catch {}
  // Quiet, cached background update check — badges the ↻ button if a newer
  // GitHub release exists. Errors (incl. the private-repo 404) stay silent.
  backgroundUpdateCheck();
  // Live star count → inline ★ {count} on the footer button. Silent on
  // private/offline (just shows a bare ★).
  loadStarCount();
  // Clipboard memory: load captured history + subscribe to live updates.
  try { state.clipHistory = await window.restash.clipboardHistory.load(); } catch { state.clipHistory = []; }
  window.restash.clipboardHistory.onUpdated((items) => {
    state.clipHistory = Array.isArray(items) ? items : [];
    if (state.mode === 'list') renderRecent();
  });
  // When the stash-edit window (or any other window) mutates items.json,
  // main broadcasts 'items:changed'. Reload from disk and re-render so the
  // popover's next persist() doesn't blind-overwrite that external change
  // with our stale in-memory array (last-writer-wins clobber).
  if (typeof window.restash.onItemsChanged === 'function') {
    window.restash.onItemsChanged(async () => {
      try {
        const fresh = await window.restash.loadItems();
        if (Array.isArray(fresh)) {
          state.items = fresh;
          render();
        }
      } catch {}
    });
  }
  try {
    availableStashes = await window.restash.listStashes();
  } catch { availableStashes = []; }

  // ---- migrate legacy pin data into the unified per-stash item.pins map ----
  // Older builds stored pins two ways: a global item.pinned flag (+pinnedOrder)
  // and a per-stash pinnedItemIds list on the stash record. Fold both into
  // item.pins, then drop the dead fields. Runs once; idempotent after.
  {
    let dirty = false;
    const byId = new Map((state.items || []).map((i) => [i.id, i]));
    for (const s of availableStashes) {
      if (Array.isArray(s.pinnedItemIds)) {
        s.pinnedItemIds.forEach((id, idx) => {
          const it = byId.get(id);
          if (it) {
            if (!it.pins) it.pins = {};
            if (!(s.id in it.pins)) { it.pins[s.id] = idx; dirty = true; }
          }
        });
      }
    }
    const legacyGlobal = (state.items || []).filter(
      (i) => i.pinned && (!i.pins || !('all' in i.pins))
    );
    sortItems(legacyGlobal).forEach((i, idx) => {
      if (!i.pins) i.pins = {};
      i.pins.all = (typeof i.pinnedOrder === 'number') ? i.pinnedOrder : idx;
      dirty = true;
    });
    for (const i of (state.items || [])) {
      if ('pinned' in i)      { delete i.pinned; dirty = true; }
      if ('pinnedOrder' in i) { delete i.pinnedOrder; dirty = true; }
    }
    if (dirty) await persist();
  }

  wire();
  wireAwake();
  try { takeAwakeStatus(await window.restash.awakeStatus()); } catch { renderAwakeButton(); }
  window.restash.onAwakeStatus?.((status) => takeAwakeStatus(status));
  updateHintBar();
  await refreshAccessUI();
  render();
  focusSearch();
})();
