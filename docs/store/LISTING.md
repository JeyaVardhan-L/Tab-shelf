# Chrome Web Store listing

Everything to paste into the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), tab by tab.
Upload: `dist/tab-shelf-<version>.zip`, made by `node tools/pack.mjs` (the fixed-ID key is left out; the store assigns its own ID).

## Package

Upload `dist/tab-shelf-1.5.2.zip`.

## Store listing

**Title** (from the manifest): Tab Shelf

**Summary** (from the manifest, 118 of 132 characters):
Store tabs on a shelf by date without repeats, find them again in seconds, and carry your windows to another computer.

**Category:** Productivity → Workflow & Planning
**Language:** English

**Description:**

```
Too many tabs open? Tab Shelf puts them on a shelf, sorted by the day you stored them, and closes them so Chrome is light again. Nothing is lost: every page stays one search away.

STORE IN ONE CLICK
• Store this tab, this window, every window, or only the tabs you tick.
• A page is never kept twice. Storing it again just moves it to today.
• Undo is right there if you change your mind.
• Close repeated tabs, or put the ones you are not using to sleep.

FIND ANYTHING
• Search titles, sites, notes and categories as you type.
• Press Ctrl+K anywhere on the Shelf for quick find, or type "ts" and a space in the address bar.
• Group by date, category or site, in cards or a compact list.
• Star favourites, add notes, and archive pages you want to keep but not see.

CARRY YOUR WINDOWS TO ANOTHER COMPUTER
• A snap saves your windows, tab groups included, as Chrome bookmarks.
• With Chrome sync on, they appear on your other computers. Open them there in one click.
• Turn on auto-snap and your latest windows are always waiting.

YOUR DATA STAYS WITH YOU
• Everything is kept in your own Chrome profile. No account, no server, no tracking, no ads.
• Weekly backups to your Downloads folder, and restore from any backup.
• Export to a spreadsheet, or to a file you can give to any AI chat.
• Optional AI sorting uses your own API key and sends only titles, site names and short descriptions, never links or notes.
• Mark private sites so they are never read or sent anywhere.

Keyboard shortcuts: Alt+Shift+S opens the menu, Alt+Shift+D stores this tab, Alt+Shift+A opens the Shelf.

Open source under the MIT licence: https://github.com/JeyaVardhan-L/Tab-shelf
```

**Graphics** (all in `docs/store/`):

| Field | File |
|---|---|
| Store icon (128×128) | `extension/icons/128.png` |
| Screenshot 1 | `1-shelf.png` |
| Screenshot 2 | `2-categories.png` |
| Screenshot 3 | `3-find.png` |
| Screenshot 4 | `4-store.png` |
| Screenshot 5 | `5-snaps.png` |
| Small promo tile (440×280) | `promo-small-440x280.png` |
| Marquee promo tile (1400×560, optional) | `marquee-1400x560.png` |

Remake them any time with `node tools/store-shots.mjs`.

**Official URL:** leave as none
**Homepage URL:** https://github.com/JeyaVardhan-L/Tab-shelf
**Support URL:** https://github.com/JeyaVardhan-L/Tab-shelf/issues
**Mature content:** No

## Privacy practices

**Single purpose:**
Tab Shelf saves open tabs to a local, searchable shelf so they can be closed and reopened later, and saves windows as bookmark snaps so they can be reopened on another computer.

**Permission justifications:**

| Permission | Justification |
|---|---|
| tabs | Reads the titles and addresses of open tabs so they can be stored, switched to, closed after storing, checked for repeats, or put to sleep. |
| storage | Keeps settings, this computer's name and the last Undo step in Chrome's extension storage. |
| unlimitedStorage | Lets the Shelf, kept in IndexedDB in the user's profile, grow beyond the small default quota for people with thousands of pages. |
| scripting | When the user turns on page descriptions and grants site access, reads a page's meta description once while storing it. Never runs on private sites. |
| favicon | Shows each site's icon next to stored pages and snap tabs. |
| downloads | Saves backups and exports (spreadsheet, AI file) to the Downloads folder when the user asks, and the optional weekly backup. |
| contextMenus | Adds "Store this page" and "Store this link" to the right-click menu, and Shelf shortcuts to the toolbar button's menu. |
| bookmarks | Snaps are saved as bookmarks in a "Tab Shelf snaps" folder, and read back to reopen them, including snaps from the user's other computers via Chrome sync. |
| tabGroups | Saves tab group names and colours in a snap and recreates them when the snap is opened. |
| alarms | Runs the weekly backup and the auto-snap check on a schedule. |
| notifications | Tells the user when another computer has newer windows to continue from, and when a store from the keyboard shortcut fails. |
| idle | Takes the auto-snap as soon as the computer locks or goes idle, so another computer gets the latest windows. |
| Host permission (optional `<all_urls>`) | Optional, asked for only when the user turns on page descriptions in Settings. Used solely to read a short description of a page when it is stored. It can be turned off at any time. |

**Remote code:** No, I am not using remote code. (All code is in the package. The optional AI feature only sends text to an API and reads back text.)

**Data usage.** Tick these:

- **Web history:** the titles and addresses of tabs the user chooses to store. Kept only on the device. Sent nowhere, except titles and site names when the user presses Sort with their own AI key.
- **Website content:** short page descriptions. Kept only on the device. Sent to the user's chosen AI provider only when they press Sort.

Leave everything else unticked: personally identifiable info, health, financial, authentication, personal communications, location, user activity.
The AI key is typed by the user for their own account, stays in local storage and goes only to the provider it belongs to.

Then tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:** https://github.com/JeyaVardhan-L/Tab-shelf/blob/main/PRIVACY.md

## Distribution

**Visibility:** Public (or Unlisted to try it first: only people with the link can install it).
**Regions:** All regions.

## After it is published

The store copy has a new ID, so the Shelf moves one last time:

1. In the unpacked Tab Shelf: Settings → Back up now.
2. Install Tab Shelf from the store.
3. In the store copy: Settings → Restore from a file, then add the AI key again if you use it.
4. Remove the unpacked copy from `chrome://extensions`, so two copies don't both snap and add menu items.

## Shipping an update

1. Raise `version` in `extension/manifest.json` and add a CHANGELOG entry.
2. `node tools/pack.mjs`
3. Dashboard → Package → Upload new package → Submit for review.
