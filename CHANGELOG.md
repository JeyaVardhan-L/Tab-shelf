# Changelog

All notable changes to Tab Shelf will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.5.2] - 2026-12-12

### Changed
- Tab Shelf now has a fixed extension ID (phpikeknlpakghlpmodgpbpfgliecmnb), the same in any folder and on any computer. Moving from an older copy takes one backup and restore.
- Faint text is brighter, so it passes the WCAG AA contrast level on every background.
- Taking a page out of Archived is now called "Move back to Shelf", so "Restore" only means restoring a backup.
- The toolbar right-click menu says "Show archived pages", like everywhere else.

### Fixed
- Undo on the Shelf is greyed out when there is nothing to undo.

### Accessibility
- Screen readers now hear every message and toast, through one live region that is always on the page.
- A message with Undo stays while the pointer or keyboard focus is on it.
- Menus say when they are open, support Home and End, and give focus back to their button when they close.
- Search boxes show a clearer focus ring.
- The system "reduce motion" setting now turns off animations, whatever the app's own motion setting is.

### Developer
- GitHub Actions now runs the browser checks in Chromium on every push, and keeps the screenshots when one fails.

## [1.5.1] - 2026-12-12

### Fixed
- Deleting two or more pages at once now asks first.
- Backups are saved more reliably, include your settings and computer name (never the AI key), and a failed backup is shown on the Shelf and in Settings.
- "Not now" keeps a computer quiet for the rest of the Chrome session, even when its auto snap is rewritten.
- Auto-snap waits for Chrome to finish reopening tabs after it starts.
- Undo keeps pages you already added a note, category or star to, and puts tabs back where they were.
- Messages with Undo no longer vanish when the dialog they came from closes.

## [1.5.0] - 2026-12-12

### Added
- Archived filter on the Shelf (replaces the Graveyard page).
- Backup and restore panel in Settings.
- Welcome screen on first install (name this computer, close-after-store, descriptions, auto-snap).
- Snaps shown as folders with tab icons.
- Grid backdrop that follows the pointer.
- Collapsible category tree in the sidebar.
- Notification when a quick store from the right-click menu or `Alt+Shift+D` fails.
- Address bar search falls back to a Shelf search.
- Unit tests and CI workflow.

### Changed
- Whole interface restyled (sentence case, softer cards, hairlines, one easing curve).
- Site access is now optional and asked for only for descriptions.
- Auto-snap waits for tabs to settle (2 min), at most every 10 min, and snaps immediately when idle or locked.
- Snaps open faster (tabs put to sleep as soon as they have a title).
- Weekly backup also runs from the toolbar menu.
- Download renamed Export.
- Put away renamed Archive.

### Fixed
- Toolbar menu no longer locks after one action.
- Search in the toolbar menu refreshes after storing.
- Skip already open no longer reopens everything when all pages are open.
- `Ctrl+A` works with nothing selected.
- Open as a window works for a single page.
- `Enter` in search opens the top result of the current text.
- Clock shows AM/PM correctly.
- Renaming a computer no longer makes its old snap look like another computer.
- Continue-offer notification opens the snap it described.
- Backup file picker no longer hangs when cancelled.
- Settings show errors instead of silently failing.
- Menus closing now refresh pending changes.

### Removed
- Graveyard page.
- Sleep and Close repeats from the Shelf sidebar (they live in the toolbar menu).

## [1.4.0] - 2026-12-11

### Added
- Continue from another computer (notification and banner when another computer's snap syncs in).
- Auto-snap toggle in the toolbar menu.
