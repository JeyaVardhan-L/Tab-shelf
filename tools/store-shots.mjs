// Makes the Chrome Web Store pictures in docs/store/:
// five 1280x800 screenshots, the 440x280 small promo tile and the 1400x560 marquee.
// Run: node tools/store-shots.mjs   (same PLAYWRIGHT and CHROMIUM settings as tests/e2e/run.mjs)
import http from 'node:http';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import os from 'node:os';
import { seed } from '../tests/e2e/demo.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'extension');
const out = join(root, 'docs', 'store');
mkdirSync(out, { recursive: true });
const pw = process.env.PLAYWRIGHT || 'playwright-core';
const { chromium } = await import(pw.includes(':') || pw.startsWith('/') ? pathToFileURL(pw).href : pw);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Headless Chromium plays animations slowly, so let them finish before a picture.
const settled = (p) => p.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))));

const server = http.createServer((req, res) => {
  const n = decodeURIComponent(req.url.slice(1)) || 'home';
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><title>${n}</title><h1>${n}</h1>`);
}).listen(0);
const site = `http://127.0.0.1:${server.address().port}`;
const profile = join(os.tmpdir(), 'tabshelf-store-' + Date.now());
const ctx = await chromium.launchPersistentContext(profile, {
  ...(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : { channel: 'chromium' }), headless: true,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1280, height: 800 }
});

const font = 'data:font/woff2;base64,' + readFileSync(join(ext, 'fonts', 'Geist-Variable.woff2')).toString('base64');
const png = (buf) => 'data:image/png;base64,' + buf.toString('base64');
const icon = png(readFileSync(join(ext, 'icons', '128.png')));
const cubes = 'data:image/webp;base64,' + readFileSync(join(ext, 'art', 'cubes.webp')).toString('base64');
const base = `@font-face { font-family: Geist; src: url(${font}); font-weight: 100 900; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #12130f; color: #e4dfda; font-family: Geist; overflow: hidden; position: relative; }
  .grid { position: absolute; inset: 0; background-image: linear-gradient(rgb(228 223 218 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(228 223 218 / .05) 1px, transparent 1px); background-size: 56px 56px; mask-image: radial-gradient(800px 560px at 70% 45%, #000, transparent); }
  h1 { font-weight: 600; letter-spacing: -.04em; margin: 0; }
  p { color: #a19c95; margin: 0; }
  .shot { position: absolute; border-radius: 16px; box-shadow: 0 0 0 1px rgb(228 223 218 / .14), 0 40px 90px rgb(0 0 0 / .6); }`;

// A popup picture beside a short caption, on the app's own canvas.
async function framed(file, title, text, shot) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.setContent(`<!doctype html><style>${base}
    body { width: 1280px; height: 800px; }
    .copy { position: absolute; left: 96px; top: 50%; transform: translateY(-50%); width: 520px; }
    h1 { font-size: 60px; line-height: 1; margin-bottom: 22px; }
    p { font-size: 23px; line-height: 1.45; }
    .shot { left: 730px; top: 50%; transform: translateY(-50%); width: 420px; }</style>
    <div class="grid"></div><div class="copy"><h1>${title}</h1><p>${text}</p></div><img class="shot" src="${png(shot)}">`);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: join(out, file) });
  await p.close();
}

try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  const page = (p) => `chrome-extension://${id}/${p}`;

  // 1. The Shelf by date.
  const shelf = await ctx.newPage();
  await shelf.goto(page('shelf.html'));
  await seed(shelf);
  await shelf.reload();
  await shelf.waitForSelector('.card');
  await shelf.mouse.move(560, 560);
  await wait(900);
  await settled(shelf);
  await shelf.screenshot({ path: join(out, '1-shelf.png') });

  // 2. Grouped by category, in the list view.
  await shelf.click('.seg button:has-text("Category")');
  await shelf.click('.seg button[aria-label="List"]');
  await shelf.mouse.move(1200, 120);
  await wait(700);
  await settled(shelf);
  await shelf.screenshot({ path: join(out, '2-categories.png') });
  await shelf.click('.seg button:has-text("Date")');
  await shelf.click('.seg button[aria-label="Cards"]');

  // 3. Quick find.
  await shelf.keyboard.press('Control+k');
  await shelf.waitForSelector('dialog.palette[open]');
  await shelf.keyboard.type('react');
  await wait(500);
  await settled(shelf);
  await shelf.screenshot({ path: join(out, '3-find.png') });
  await shelf.keyboard.press('Escape');

  // 4. The toolbar menu, ready to store a busy window.
  for (const n of ['Roadmap', 'Pull request review', 'Design notes', 'Inbox zero', 'Release checklist', 'Quarterly plan']) { const p = await ctx.newPage(); await p.goto(`${site}/${encodeURIComponent(n)}`); }
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 400, height: 600 });
  await popup.goto(page('popup.html'));
  await popup.click('.seg button:has-text("Store")');
  await popup.waitForSelector('.win');
  await wait(500);
  await settled(popup);
  const clipTo = () => popup.evaluate(() => Math.ceil(document.querySelector('footer').getBoundingClientRect().bottom));
  await framed('4-store.png', 'Clear a window in one click', 'Store every tab, this window, or a few you tick. Repeats are merged, and Undo is right there.',
    await popup.screenshot({ clip: { x: 0, y: 0, width: 400, height: await clipTo() } }));

  // 5. Snaps, with another computer's windows waiting.
  await sw.evaluate(async () => {
    const found = (await chrome.bookmarks.search({ title: 'Tab Shelf snaps' })).filter((n) => !n.url);
    const root = found[0] || await chrome.bookmarks.create({ title: 'Tab Shelf snaps' });
    const s = await chrome.bookmarks.create({ parentId: root.id, title: 'Auto · Work laptop' });
    for (const [w, pages] of [['Window 1', ['Sprint board', 'Team docs', 'Code review']], ['Window 2', ['Calendar', 'Mail']]]) {
      const f = await chrome.bookmarks.create({ parentId: s.id, title: w });
      for (const t of pages) await chrome.bookmarks.create({ parentId: f.id, title: t, url: 'https://example.com/' + encodeURIComponent(t) });
    }
  });
  await popup.click('.seg button:has-text("Snaps")');
  await popup.click('.btn.main.big:visible');
  await popup.waitForSelector('.say:has-text("Snapped")', { timeout: 15000 });
  await popup.reload();
  await popup.click('.seg button:has-text("Snaps")');
  await popup.waitForSelector('.snap .folder');
  await wait(600);
  await settled(popup);
  await framed('5-snaps.png', 'Pick up on another computer', 'Snaps save your windows as Chrome bookmarks, so they follow your Chrome account. Open them anywhere, or let auto-snap keep them current.',
    await popup.screenshot({ clip: { x: 0, y: 0, width: 400, height: await clipTo() } }));

  // Small promo tile, 440x280.
  const tile = await ctx.newPage();
  await tile.setViewportSize({ width: 440, height: 280 });
  await tile.setContent(`<!doctype html><style>${base}
    body { width: 440px; height: 280px; }
    .grid { mask-image: radial-gradient(300px 220px at 80% 30%, #000, transparent); }
    .art { position: absolute; right: -36px; top: -10px; width: 230px; opacity: .95; }
    .copy { position: absolute; left: 32px; bottom: 34px; width: 300px; }
    img.i { width: 44px; height: 44px; border-radius: 10px; margin-bottom: 16px; display: block; }
    h1 { font-size: 40px; line-height: 1; margin-bottom: 10px; }
    p { font-size: 16px; line-height: 1.35; }</style>
    <div class="grid"></div><img class="art" src="${cubes}"><div class="copy"><img class="i" src="${icon}"><h1>Tab Shelf</h1><p>Store tabs by date. Find any page in seconds.</p></div>`);
  await tile.evaluate(() => document.fonts.ready);
  await tile.screenshot({ path: join(out, 'promo-small-440x280.png') });

  // Marquee, 1400x560.
  const shelfShot = readFileSync(join(out, '1-shelf.png'));
  const mq = await ctx.newPage();
  await mq.setViewportSize({ width: 1400, height: 560 });
  await mq.setContent(`<!doctype html><style>${base}
    body { width: 1400px; height: 560px; }
    .copy { position: absolute; left: 80px; top: 50%; transform: translateY(-50%); width: 480px; }
    h1 { font-size: 72px; line-height: .95; margin-bottom: 22px; }
    p { font-size: 22px; line-height: 1.45; }
    .shot { left: 610px; top: 70px; width: 900px; }</style>
    <div class="grid"></div><div class="copy"><h1>Tab Shelf</h1><p>Put forty open tabs on a shelf by date, find any page in a second, and carry your windows to another computer.</p></div><img class="shot" src="${png(shelfShot)}">`);
  await mq.evaluate(() => document.fonts.ready);
  await mq.screenshot({ path: join(out, 'marquee-1400x560.png') });
  console.log('saved docs/store/');
} finally {
  await ctx.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
