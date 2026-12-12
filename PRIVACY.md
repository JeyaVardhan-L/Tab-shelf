# Privacy

Tab Shelf keeps your data in your own Chrome profile and does not run analytics, tracking, ads, or remote code.

## Where your data lives

- **Local storage:** Your stored pages, notes, categories, and settings stay inside your Chrome profile (`IndexedDB` and `chrome.storage.local`). Uninstalling the extension deletes the Shelf.
- **Weekly backups:** When enabled, weekly backup files are saved locally to your Downloads folder.
- **Snaps:** Snaps are written as Chrome bookmarks in a "Tab Shelf snaps" folder, so they travel only through your own Chrome bookmark sync if you have sync turned on.
- **Optional AI sorting:** Nothing is sent to any AI service unless you set it up with your own API key and press **Sort**. When you press Sort, Tab Shelf sends only the title, site name, and short description of pages (never links, notes, or full page text) to the provider you chose.
- **Your AI key:** It stays in Chrome's local extension storage, goes only to the provider it belongs to, and is never put in a backup.
- **Private sites:** Pages matching your Private sites list are never read for descriptions and never included in AI files or AI requests.
- **Optional site access:** Access to all websites (`<all_urls>`) is optional and requested only if you turn on page descriptions. When enabled, it is used solely to read a short summary when you store a page.

## Permissions explained

- `tabs`: Read open tab titles and URLs to store them, switch to open pages, close duplicates, or put inactive tabs to sleep.
- `storage`: Save your extension settings, device name, and undo history in Chrome storage.
- `unlimitedStorage`: Allow your Shelf in `IndexedDB` to grow past the small default storage quota.
- `scripting`: Read a page's short description when storing it (only if you granted optional site access and the site is not private).
- `favicon`: Display site icons next to your stored pages and snap tabs.
- `downloads`: Save exported files and optional weekly backups to your Downloads folder.
- `contextMenus`: Add the "Store this page on the Shelf" and "Store this link on the Shelf" right-click menu items.
- `bookmarks`: Save and read your window snaps inside a Chrome bookmark folder.
- `tabGroups`: Save and restore tab group names and colors when taking or opening snaps.
- `alarms`: Run periodic background checks for auto-snap and weekly backups.
- `notifications`: Show "Continue from another computer" prompts and report when a quick store fails.
- `idle`: Detect when your computer goes idle or locks so auto-snap can update right away.
- `<all_urls>` (optional host permission): Allow reading a page's short description when you store it, if you opt in.
