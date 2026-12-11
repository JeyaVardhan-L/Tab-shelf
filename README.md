# Tab Shelf

A Chrome extension that stores tabs by date without repeats, and keeps every website you care about.

## Set up

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose the `extension` folder inside this one.
3. Click the puzzle icon in the toolbar and pin **Tab Shelf**.

Keep this folder where it is. Chrome loads the extension from here.
If it is moved, Chrome treats it as a new extension with an empty Shelf, so download a full backup first.

After a code change, press the reload arrow on the extension's card in `chrome://extensions`.

## Shelf and Graveyard

- The **Shelf** holds the pages you stored, by date, category or site.
- The **Graveyard** shows every website you keep, once. "Put away" takes a page off the Shelf but keeps it here. Chrome's history is not used.

## Shortcuts

- Alt+Shift+S opens the Tab Shelf menu
- Alt+Shift+D stores this tab
- Alt+Shift+A opens the Shelf
- Ctrl+K finds a page or an action
- `ts` then space in the address bar finds and opens a stored page
- `/` jumps to search, Enter opens the first result

Change the Alt ones at `chrome://extensions/shortcuts`.

## Organise with any AI chat

1. Shelf > Organise > **Get file** > File for an AI.
2. Give the file to any AI and say "organise these".
3. Shelf > Organise > **Paste answer**, paste, Apply.

## Organise with a free key (optional)

Settings > AI sorting. Choose a service, paste your own key, **Load models**, choose one, **Test**.
Then Shelf > Organise > **Sort**. Only title, site and description are sent, and only when you press Sort.

## Privacy

Everything stays in this Chrome profile unless you press Sort or share a downloaded file.
Sites in Settings > Private sites are never read for descriptions, put in AI files or sent to an AI.
For ChatGPT and Claude tabs, the description is the first question you asked in that chat.
The spreadsheet and the full backup contain everything, private sites included.

## Credits

Artwork painted by code for this project. Geist font by Vercel, SIL Open Font License (`extension/fonts/Geist-LICENSE.txt`).
