<p align="center"><img src="docs/hero.png" alt="Tab Shelf: the Shelf page with stored pages by date, and the toolbar menu" width="100%"></p>

<h3 align="center">Close tabs without losing them.</h3>

<p align="center">
Tab Shelf is a Chrome extension for people who keep forty tabs open in three windows.<br>
Store them on a shelf by date, find any page in a second, and pick up your windows on another computer.
</p>

<p align="center">
<a href="https://github.com/JeyaVardhan-L/Tab-shelf/actions/workflows/ci.yml"><img src="https://github.com/JeyaVardhan-L/Tab-shelf/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<img src="https://img.shields.io/badge/Chrome-MV3-e4dfda?labelColor=12130f" alt="Chrome MV3">
<img src="https://img.shields.io/badge/dependencies-0-e4dfda?labelColor=12130f" alt="No dependencies">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e4dfda?labelColor=12130f" alt="MIT"></a>
</p>

---

## What it does

| | |
|---|---|
| **Store** | One click stores this window, one tab, the tabs you select, or every window. The tabs close and Chrome gets its memory back. Undo brings them back. |
| **No repeats** | A page you store twice is kept once and moved to today. Tracking bits in addresses are ignored. |
| **Find** | Search titles, sites, descriptions and your notes from the toolbar menu, the Shelf (`/`), anywhere with `Ctrl K`, or the address bar (`ts` then space). |
| **Organise** | Favourites, categories, notes and an Archived shelf for pages you want to keep but not see. Group by date, category or site. Drag cards onto the sidebar. |
| **Snaps** | Save every window, with tab groups and pinned tabs, as a Chrome bookmark folder. With bookmark sync on, another computer offers to **continue from here**. |
| **Export** | A file made for ChatGPT, Claude or Gemini, a spreadsheet, or a full backup. Optional AI sorting with your own free key. |

<p align="center"><img src="docs/popup.png" alt="The toolbar menu" width="340"></p>

## Install

Tab Shelf is not on the Chrome Web Store yet, so it is installed by hand. It takes a minute.

1. Download this repository: **Code → Download ZIP**, then unzip it. Or `git clone https://github.com/JeyaVardhan-L/Tab-shelf.git`.
2. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin Tab Shelf to the toolbar. A short welcome screen asks three questions, and you are done.

**On Ubuntu or another Linux:** the steps are the same in Chrome or Chromium. To carry windows between computers, sign in to the same Chrome account on both and keep bookmark sync on, then turn on *Keep my snap up to date automatically* on each computer.

## Shortcuts

| | |
|---|---|
| `Alt Shift S` | Open the toolbar menu |
| `Alt Shift D` | Store this tab |
| `Alt Shift A` | Open the Shelf |
| `Ctrl K` | Find a page or an action |
| `/` | Search the Shelf |
| `ts` + space | Search from the address bar |
| `Ctrl A`, `Shift`+click, `Delete`, `Esc` | Select all, select a range, delete, clear |

## Privacy

Everything stays in your Chrome profile. There are no accounts, analytics or servers. Snaps travel only through your own Chrome bookmark sync, and AI sorting runs only when you press **Sort**. Reading pages for descriptions is optional, and private sites such as banks and mail are never read. The details are in [PRIVACY.md](PRIVACY.md).

Your Shelf is deleted if you remove the extension, so keep the weekly backup on (Settings → Backup and restore).

## For developers

Plain JavaScript modules, with no build step and no dependencies.

```
extension/
  manifest.json      permissions, shortcuts, address bar keyword
  bg.js              storing, undo, opening, snaps, auto-snap, notifications
  popup.*            toolbar menu: Store, Find, Snaps
  shelf.*            the Shelf page
  settings.*         settings and the welcome screen
  lib/               storage, addresses, files, AI, snaps, backup, interface pieces
  ui.css             the whole look
tests/
  unit/              node:test, no packages
  e2e/run.mjs        loads the real extension in Chromium and clicks through it
  e2e/shots.mjs      makes the pictures in docs/
```

```sh
node --test tests/unit/*.test.mjs
node tests/e2e/run.mjs        # needs playwright-core and a Chromium
node tools/pack.mjs           # store upload: dist/tab-shelf-<version>.zip
node tools/store-shots.mjs    # store pictures in docs/store/
```

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## License

[MIT](LICENSE)
