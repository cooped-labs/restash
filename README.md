<div align="center">

<img src="assets/brand/app/256.png" width="104" alt="Restash" />

# Restash

### Stash anything. Paste it anywhere.

A macOS menu-bar + Dock app that keeps the things you reach for — wallet
addresses, links, snippets, commands, contacts, files, AI agent prompts, even
whole browser/app *environments* — one hotkey away from any app you're in.

[![Latest release](https://img.shields.io/github/v/release/cooped-labs/restash?label=release&color=2ea44f)](https://github.com/cooped-labs/restash/releases/latest)
[![Stars](https://img.shields.io/github/stars/cooped-labs/restash?color=f0b400)](https://github.com/cooped-labs/restash/stargazers)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
![Platform: macOS](https://img.shields.io/badge/macOS%2012%2B-Apple%20Silicon-black)

</div>

---

> ### Install in one line:
> ```sh
> brew install --cask cooped-labs/restash/restash
> ```
> Prefer a direct download? Grab **`Restash-1.3.0-arm64.dmg`** from the
> [Releases](https://github.com/cooped-labs/restash/releases) page and drag **Restash** into **Applications**.
> Building from source? See [Building from source](#building-from-source).

---

## Install

Requires **macOS 12+ on Apple Silicon**. No Node, Xcode, or other tooling needed.

**Homebrew (recommended):**

```sh
brew install --cask cooped-labs/restash/restash
```

**Or download the DMG:**

1. Download **`Restash-1.3.0-arm64.dmg`** from the
   [Releases](https://github.com/cooped-labs/restash/releases) page.
2. Open the DMG and drag **Restash** into **Applications**.
3. Launch **Restash** from Applications.

Restash then lives in the **menu bar and the Dock**. Press **⌃⇧V** for the
cursor numpad. Full first-run details: **[`AGENTS.md`](AGENTS.md)**.

### Permissions (all dialogs say "Restash")

| Permission | Required? | Why |
|---|---|---|
| **Accessibility** | ✅ | Paste saved items into the app you're in |
| **Automation / Apple Events** | ✅ | Focus the target app to paste; read open tabs for Environments |
| **Screen Recording** | ⚪ | Only for "This desktop" Environment capture |

## Why Restash

Your clipboard holds **one** thing and forgets it the moment you copy the next.
Restash is the opposite: a small, fast vault for the things you paste over and
over. Summon it at your cursor, press a number, and it's pasted into whatever
app had focus — Mail, a terminal, a wallet, a DM.

## Features

| | |
|---|---|
| 🎯 **Cursor numpad** | Press the global hotkey and a 3×3 pad appears at your cursor. Keys `1`–`9` paste instantly. |
| 📋 **Menu-bar dropdown** | A searchable list — type, hit `↵`, it's pasted. Fully resizable. |
| 🕘 **Clipboard memory** | Auto-capture your last *N* copies — text, images (with thumbnails), and files. Videos are kept by-reference with one-tap Save. |
| 🗂 **Stashes** | Group items (Work, Wallets, Personal…). Each stash has its own 9-slot numpad; cycle with one hotkey. |
| 🌐 **Environments** | Save a set of sites + apps and open them in one click. Capture **this desktop** (current Space) or **everything open**, and reopen each tab in its assigned **Chrome profile**. |
| 🤖 **Agent templates** | Save Markdown AI personas (Strategist, Researcher, CEO…) and drop them into Claude / ChatGPT / Cursor in a tap. |
| 🔳 **QR decoder** | Drag a box around any on-screen QR code — Restash decodes it and detects the type (URL, crypto, Wi-Fi, contact). |
| 📎 **Multi-file items** | Stash a set of files; one paste attaches all of them in Finder, Mail, or Slack. |
| 🪙 **Crypto-aware** | Wallet items show authentic chain badges (BTC, ETH, SOL +7) and middle-truncate long addresses. |
| 🌗 **Light & dark** | A clean off-white flat design, both modes. |
| ◎ **Awake** | A timed session that keeps a MacBook awake with the lid closed, for an agent that still has work to do. |
| 🧠 **Memory** | Free memory, where it sits, and the apps using it. One switch from the stash. |
| ♻️ **Recycle** | Clears rebuildable caches and brings free memory back. ⌘R steps there. Hold ⌘R to open Memory and recycle. |

## How it works

```
1.  ⌃⇧V            →  numpad appears at your cursor
2.  press 1–9      →  item is pasted into the app you were in
3.  ⌃⇧V again      →  cycle to the next stash
```

Restash captures the frontmost app before it opens, then re-focuses it and
posts `⌘V` — so the paste always lands where you meant it to.

## Awake

On a MacBook, **Awake** keeps the machine from sleeping with the lid closed for a time you choose, so an agent can finish work you already started. You set the end time. Closing the lid leaves the session running, and opening the lid leaves it running too. For that whole time the display stays awake too, so leaving the screen open or closed does not lock the Mac when the display would have gone to sleep. With the lid closed, the built-in panel can stay lit until the session ends. At the deadline Restash turns sleep back on. If the lid is closed and no external display is connected, it then asks macOS to sleep.

In the menu, choose a duration and tap **Keep It Awake**. The first time, macOS asks for your password. The sheet then says the Mac is awake and you can close it, and returns to the list while the countdown keeps running in the menu bar and on the list. End is on that sheet, on the list, and on the Restash tray menu.

Setup asks for your password once. It installs a sudoers rule for exactly two commands: turn system sleep off, and turn it back on (`pmset -a disablesleep`). The rule is for your user, so any program running as you can use those two commands. A launchd helper checks about once a minute. If Restash quits or crashes, the Mac stays awake until the deadline, the display stays awake with it, and the helper then turns sleep back on and lets the display sleep again. The battery floor (default 10%, or 0 to leave the deadline in charge) is checked only while Restash is open.

Put the Mac on a hard, ventilated surface. A closed bag can overheat it, and the timer is not a heat guarantee. [Apple’s ventilation note](https://support.apple.com/en-us/102336).

The menu-bar app also answers a small command line, using the Restash binary:

```bash
Restash --awake status
Restash --awake start 90m
Restash --awake extend 30m
Restash --awake end
```

A duration is a number of seconds, or a value like `90m`, `2h`, or `1d`. The shortest session is one minute. The longest is 30 days.

The safety shape — write the session to disk before changing sleep, undo with the lid closed, and treat a missing or conflicting power reading as unknown — follows the public behavior of [Insomnia](https://github.com/krishhgg/Insomnia) (MIT). The Restash implementation is original, and Restash stays AGPL-3.0-or-later. Awake is the timed sleep session, plus the display hold that keeps that session from locking the screen. Brightness, audio, Low Power Mode, and freezing other apps stay outside it. The Lock Screen password delay stays the one you already set.

## Memory

**Memory** sits beside the stash. The control at the bottom of the menu says **Memory** on the stash and **Stash** on Memory. The large number is free memory, the same figure Activity Monitor calls free. Under it, Restash splits that Mac into app, compressed, wired, and cache, and lists the apps that are using memory.

**Recycle** deletes rebuildable caches — package managers, browser caches, Xcode DerivedData, and the like — even when the app is still open. A file that app still has locked stays. Recycle does not touch the Trash, Mail, documents, the Desktop, cookies, history, or browser profiles.

The shortcut defaults to **⌘R**. The first press opens Restash. The next opens Memory, or press **R** while Restash is already open. The press after that recycles. Hold the shortcut for about half a second to open the menu on Memory and recycle on that press. While that held recycle runs, the free-memory number in the menu bar steps aside for a turning mark, so the menu bar shows that the work is happening. When it finishes, the number comes back. **⌘R** takes over Reload for as long as Restash is running. Change the shortcut in **Settings → Memory**.

After a recycle, a category that moved by at least 32 MB shows a green plus or a red minus. Those marks leave after 10 seconds. While Recycle runs, the big free-memory number on the page steps aside for a short animation. Reduce Motion skips that motion, and the menu bar says **Recycling** instead of turning.

The menu bar can show free memory beside the Restash logo. It is the same number as the Memory page. **Settings → Memory** has **Show free memory**, on by default. Turn it off and the menu bar is the logo only. An Awake countdown stays in that title, and the free-memory number follows it.

Auto-recycle is off until you pick a line in **Settings → Memory**: under 2 GB, 4 GB, or 6 GB of free memory. Restash then recycles when free memory is under that line, including while the menu is closed, and waits 15 minutes before another automatic one.

## Item types

`URL` · `Crypto wallet` · `Address` · `Text` · `Command` · `Contact` ·
`File` · `Agent template` · `Environment`

## Roadmap

- 📱 **Mobile companion** — cross-device clipboard sync (parked)
- 🔏 **Signed & notarized builds** — one-click install with no Gatekeeper step

## Tech

Electron 33 · Swift helper binaries (native share sheet, multi-file pasteboard,
Vision QR decoding, current-Space window list) · zero servers — items live in a
local file. Free and open source under **AGPL-3.0** (commercial license available).

## Building from source

> Only for working *on* Restash, or building your own bundle. To simply **use**
> it, download the DMG (above).

Requires **Node.js 18+** on Apple Silicon (macOS 12+). No Xcode needed — the
native helpers are prebuilt and committed.

```bash
git clone https://github.com/cooped-labs/restash.git
cd restash
npm install
npm start          # dev build via Electron (prompts read "Electron", not "Restash")
npm run dist       # builds Restash.app + Restash-1.4.0-arm64.dmg into dist/
```

The built app behaves like the release: install it to `/Applications` and every
permission dialog reads **"Restash"**.

## License

Restash is **dual-licensed**:

- **Open source — [GNU AGPL-3.0](LICENSE).** Free to use, modify, and self-host. If you
  distribute Restash or a derivative, or run a modified version as a network service, you
  must make your source available under the AGPL.
- **Commercial license.** For companies that want to embed Restash in a closed-source or
  SaaS product without AGPL obligations, or that need enterprise terms and support, a
  commercial license is available — contact **coopedlabs@gmail.com**.

Copyright © 2026 Progress with Puello LLC.

Contributions are accepted under the [Contributor License Agreement](CLA.md); see
[CONTRIBUTING.md](CONTRIBUTING.md).
