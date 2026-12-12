// End-to-end check of the real extension in Chromium.
// Run: node tests/e2e/run.mjs   (needs playwright-core and a Chromium; set CHROMIUM=path and PLAYWRIGHT=path if not found)
// Screenshots land in tests/e2e/out/.
import http from 'node:http';
import { mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const ext = join(here, '..', '..', 'extension');
const out = join(here, 'out');
mkdirSync(out, { recursive: true });
const pw = process.env.PLAYWRIGHT || 'playwright-core';
const { chromium } = await import(pw.includes(':') || pw.startsWith('/') ? pathToFileURL(pw).href : pw);

// A few plain pages to store.
const server = http.createServer((req, res) => {
  const n = req.url.slice(1) || 'home';
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><title>Page ${n}</title><meta name="description" content="About page ${n}"><h1>Page ${n}</h1>`);
}).listen(0);
const site = `http://127.0.0.1:${server.address().port}`;

const profile = join(os.tmpdir(), 'tabshelf-e2e-' + Date.now());
const ctx = await chromium.launchPersistentContext(profile, {
  // Without CHROMIUM set, the full Chromium build Playwright installs; its lighter headless shell cannot load extensions.
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 860 }
});
let sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
const id = new URL(sw.url()).host;
const page = (p) => `chrome-extension://${id}/${p}`;
const errors = [];
const watch = (p, name) => { p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(`${name} console: ${m.text()}`); }); return p; };

let passed = 0, failed = 0;
const ok = (cond, what) => { if (cond) { passed++; console.log('PASS', what); } else { failed++; console.log('FAIL', what); } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  // First run opens the welcome screen.
  const welcome = watch(await ctx.newPage(), 'settings');
  await welcome.goto(page('settings.html#welcome'));
  await welcome.waitForSelector('dialog.welcome', { timeout: 5000 });
  ok(await welcome.locator('dialog.welcome .step').count() === 3, 'welcome shows three steps');
  await welcome.screenshot({ path: join(out, 'welcome.png') });
  await welcome.click('dialog.welcome button:has-text("Skip")');
  ok(await welcome.locator('#backup button:has-text("Back up now")').count() === 1, 'settings has Back up now');
  ok(await welcome.locator('#backup button:has-text("Restore from a file")').count() === 1, 'settings has Restore');
  await welcome.screenshot({ path: join(out, 'settings.png'), fullPage: true });

  // Nothing stored yet, so there is nothing to undo.
  const blank = watch(await ctx.newPage(), 'blank shelf');
  await blank.goto(page('shelf.html'));
  await blank.waitForSelector('[data-act="undo"]');
  await wait(300);
  ok(await blank.locator('[data-act="undo"]').isDisabled(), 'Undo is greyed out with nothing to undo');
  await blank.close();

  // Some tabs to store, in this window.
  for (const n of ['alpha', 'beta', 'gamma', 'beta']) { const p = await ctx.newPage(); await p.goto(`${site}/${n}`); }
  const popup = watch(await ctx.newPage(), 'popup');
  await popup.setViewportSize({ width: 400, height: 640 });
  await popup.goto(page('popup.html'));
  await popup.waitForSelector('.btn.main.big');
  await popup.click('.seg button:has-text("Store")');
  await popup.screenshot({ path: join(out, 'popup-store.png') });
  ok(/Close 1 repeat/.test(await popup.locator('.split.two-up .btn').first().textContent()), 'popup counts one repeat');

  // Toggling auto-snap must not lock the Store buttons any more.
  await popup.click('.seg button:has-text("Snaps")');
  await popup.click('text=Keep my snap up to date automatically');
  await wait(800);
  await popup.screenshot({ path: join(out, 'popup-snaps.png') });
  ok(await popup.locator('.snap .folder').count() >= 1, 'auto snap shows as a folder');
  await popup.click('.seg button:has-text("Store")');
  ok(!(await popup.locator('.btn.main.big').first().isDisabled()), 'store button still enabled after another action');

  // Store everything, without closing so the test keeps its pages.
  const box = popup.locator('.check input[type=checkbox]').first();
  if (await box.isChecked()) await box.uncheck();
  await popup.click('.split .btn:has-text("All windows")');
  await popup.waitForSelector('.say:has-text("on the Shelf")', { timeout: 15000 });
  await wait(200);
  ok(/on the Shelf/.test(await popup.locator('.sr-only[role=status]').textContent()), 'screen readers hear the store message');
  ok(await popup.locator('.say button:has-text("Open Shelf")').count() === 1, 'store message offers Open Shelf');
  ok(!(await popup.locator('.btn.main.big').first().isDisabled()), 'popup is usable after storing');
  await popup.click('.seg button:has-text("Find")');
  await popup.fill('input[type=search]', 'gamma');
  await wait(300);
  ok(await popup.locator('.hit').count() === 1, 'find shows the stored page');
  await popup.screenshot({ path: join(out, 'popup-find.png') });

  // The Shelf.
  const shelf = watch(await ctx.newPage(), 'shelf');
  await shelf.goto(page('shelf.html'));
  await shelf.waitForSelector('.card');
  ok(await shelf.locator('.card').count() === 3, 'shelf shows three pages, repeat merged');
  ok(await shelf.locator('.side a[href="graveyard.html"]').count() === 0, 'no Graveyard link');
  ok(!(await shelf.locator('[data-act="undo"]').isDisabled()), 'Undo is ready after a store');

  // A menu closed with Escape hands focus back to its button, and says it is open while open.
  const more = shelf.locator('.card').first().locator('button[aria-label^="More for"]');
  await shelf.locator('.card').first().hover();
  await more.click();
  ok(await more.getAttribute('aria-expanded') === 'true', 'menu button says its menu is open');
  await shelf.keyboard.press('End');
  await shelf.keyboard.press('Escape');
  await wait(200);
  ok(await more.evaluate((b) => b === document.activeElement && b.getAttribute('aria-expanded') === 'false'), 'Escape returns focus to the menu button');
  await shelf.mouse.move(700, 500);
  await shelf.screenshot({ path: join(out, 'shelf.png') });

  // Archive one, find it under Archived, restore it.
  await shelf.locator('.card').first().hover();
  await shelf.locator('.card').first().locator('button[aria-label^="More for"]').click();
  await shelf.click('.menu button:has-text("Archive")');
  await wait(500);
  ok(await shelf.locator('.card').count() === 2, 'archived page leaves the Shelf');
  await shelf.click('.pickcat:has-text("Archived")');
  await wait(300);
  ok(await shelf.locator('.card').count() === 1 && /#archived$/.test(shelf.url()), 'Archived filter shows it');
  await shelf.locator('.card').first().hover();
  await shelf.locator('.card').first().locator('button[aria-label^="More for"]').click();
  await shelf.click('.menu button:has-text("Move back to Shelf")');
  await wait(500);
  await shelf.click('.pickcat:has-text("Everything")');
  await wait(300);
  ok(await shelf.locator('.card').count() === 3, 'restored page is back');

  // Ctrl+A with nothing selected.
  await shelf.locator('main').click({ position: { x: 5, y: 5 } });
  await shelf.keyboard.press('Control+a');
  await wait(200);
  ok(await shelf.locator('.bar:not([hidden])').count() === 1 && /3 selected/.test(await shelf.locator('.bar b').textContent()), 'Ctrl+A selects all');
  await shelf.screenshot({ path: join(out, 'shelf-selected.png') });
  await shelf.keyboard.press('Escape');

  // Export has no Restore any more, and points to Settings.
  await shelf.click('.hero .acts button:has-text("Export")');
  ok(await shelf.locator('dialog:has-text("Restore a backup")').count() === 0, 'export no longer hides Restore');
  ok(await shelf.locator('dialog a:has-text("Backup and restore")').count() === 1, 'export links to backup settings');
  ok(await shelf.locator('dialog .x').count() === 1, 'dialogs have a close button');
  await shelf.screenshot({ path: join(out, 'shelf-export.png') });
  await shelf.locator('dialog .x').click();

  // Address bar fallback: the Shelf reads ?q=.
  await shelf.goto(page('shelf.html?q=beta'));
  await shelf.waitForSelector('.card');
  ok(await shelf.locator('.card').count() === 1, 'shelf search from address');

  // Deleting many pages asks first.
  await shelf.goto(page('shelf.html'));
  await shelf.waitForSelector('.card');
  await shelf.locator('main').click({ position: { x: 5, y: 5 } });
  await shelf.keyboard.press('Control+a');
  await shelf.keyboard.press('Delete');
  await wait(300);
  ok(await shelf.locator('dialog:has-text("Delete 3 pages?")').count() === 1, 'deleting many pages asks first');
  await shelf.click('dialog button:has-text("Cancel")');
  ok(await shelf.locator('.card').count() === 3, 'cancel keeps the pages');
  await shelf.keyboard.press('Escape');

  // Backups carry settings and the computer name, never the AI key.
  const text = await shelf.evaluate(async () => {
    const { saveSettings } = await import('./lib/db.js');
    await saveSettings({ ai: { key: 'test-key-not-real' } });
    return (await import('./lib/backup.js')).backupText();
  });
  const data = JSON.parse(text);
  ok(data.version === 3 && data.shelf.length === 3 && data.settings && data.device, 'backup has pages, settings and computer name');
  ok(!text.includes('test-key-not-real'), 'backup leaves the AI key out');

  // A message outlives the dialog it came from.
  await shelf.click('.hero .acts button:has-text("Export")');
  await shelf.click('dialog .choice:has-text("Spreadsheet") button');
  await wait(300);
  ok(await shelf.locator('dialog[open]').count() === 0 && await shelf.locator('.toast:has-text("Spreadsheet saved")').isVisible(), 'toast stays after its dialog closes');

  // Not now keeps that computer quiet, even when its auto snap is rewritten.
  const fake = async (made) => sw.evaluate(async (made) => {
    const [root] = (await chrome.bookmarks.search({ title: 'Tab Shelf snaps' })).filter((n) => !n.url);
    for (const old of (await chrome.bookmarks.getChildren(root.id)).filter((n) => n.title === 'Auto · Other PC')) await chrome.bookmarks.removeTree(old.id);
    const s = await chrome.bookmarks.create({ parentId: root.id, title: 'Auto · Other PC' });
    const w = await chrome.bookmarks.create({ parentId: s.id, title: 'Window 1' });
    await chrome.bookmarks.create({ parentId: w.id, title: 'Far page', url: 'https://example.com/far' });
    return s.id;
  }, made);
  await fake();
  const p2 = watch(await ctx.newPage(), 'popup2');
  await p2.goto(page('popup.html'));
  await p2.waitForSelector('.say.away', { timeout: 5000 });
  ok(/Continue from Other PC/.test(await p2.locator('.say.away').textContent()), 'another computer is offered');
  await p2.click('.say.away button:has-text("Not now")');
  await wait(300);
  await fake();
  await p2.reload();
  // The popup reopens on whichever mode was used last, so wait for something every mode shows.
  await p2.waitForSelector('footer button');
  await wait(1000);
  ok(await p2.locator('.say.away').count() === 0, 'Not now still holds after that computer snaps again');

  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) {
  failed++;
  console.log('FAIL crashed:', e.message);
  console.log(errors.join('\n'));
} finally {
  await ctx.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
