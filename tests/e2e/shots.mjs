// Makes the README pictures from a demo Shelf: docs/shelf.png, docs/popup.png, docs/hero.png.
// Run: node tests/e2e/shots.mjs   (same PLAYWRIGHT and CHROMIUM settings as run.mjs)
import http from 'node:http';
import { mkdirSync, rmSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import os from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const ext = join(root, 'extension');
const docs = join(root, 'docs');
mkdirSync(docs, { recursive: true });
const pw = process.env.PLAYWRIGHT || 'playwright-core';
const { chromium } = await import(pw.includes(':') || pw.startsWith('/') ? pathToFileURL(pw).href : pw);

const demo = [
  ['https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API', 'IndexedDB API - Web APIs', 'A low-level API for storing large amounts of structured data in the browser.', 'Learning', 0, true],
  ['https://react.dev/reference/react/useEffect', 'useEffect – React', 'A React Hook that lets you synchronize a component with an external system.', 'Learning', 0],
  ['https://github.com/JeyaVardhan-L/Tab-shelf', 'Tab Shelf: store tabs by date, carry windows between computers', 'Chrome extension. Plain JavaScript, no build step.', 'Projects', 0],
  ['https://news.ycombinator.com/item?id=1', 'Show HN: I keep 40 tabs open across 3 windows', 'Discussion about tab hoarding and browser memory.', 'Reading', 1],
  ['https://www.figma.com/community/file/1', 'Midnight UI kit – dark interface components', 'Cards, menus and segmented controls in a carbon palette.', 'Design', 1],
  ['https://arxiv.org/abs/1706.03762', 'Attention Is All You Need', 'The Transformer: a model architecture based solely on attention.', 'Reading', 1, true],
  ['https://docs.github.com/en/actions', 'GitHub Actions documentation', 'Automate, customize and run your software workflows.', 'Projects', 2],
  ['https://web.dev/articles/bfcache', 'Back/forward cache', 'Make pages load instantly when users go back and forward.', 'Learning', 2],
  ['https://www.youtube.com/watch?v=1', 'Designing calm interfaces – talk', 'Why quiet interfaces feel faster.', 'Design', 2]
];

const server = http.createServer((req, res) => {
  const n = decodeURIComponent(req.url.slice(1)) || 'home';
  res.setHeader('content-type', 'text/html');
  res.end(`<!doctype html><title>${n}</title><h1>${n}</h1>`);
}).listen(0);
const site = `http://127.0.0.1:${server.address().port}`;
const profile = join(os.tmpdir(), 'tabshelf-shots-' + Date.now());
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROMIUM || undefined, headless: true, deviceScaleFactor: 2,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--headless=new'], viewport: { width: 1360, height: 860 }
});
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const id = new URL(sw.url()).host;
  const page = (p) => `chrome-extension://${id}/${p}`;

  const shelf = await ctx.newPage();
  await shelf.goto(page('shelf.html'));
  await shelf.evaluate(async (rows) => {
    const { change } = await import('./lib/db.js');
    const { pageKey, hostOf } = await import('./lib/url.js');
    const day = 864e5, now = Date.now();
    const recs = rows.map(([url, title, about, category, ago, fav], i) => {
      const t = now - ago * day - i * 7 * 60000;
      return { key: pageKey(url), url, host: hostOf(url), title, about, snippet: '', note: '', category, aiSummary: '', fav: !!fav, firstSaved: t, lastSaved: t, lastOpened: 0, buried: 0, saveCount: 1, batch: String(ago), win: 1, wins: 1, order: i };
    });
    await change('shelf', recs.map((r) => r.key), (_, k) => recs.find((r) => r.key === k));
  }, demo);
  await shelf.reload();
  await shelf.waitForSelector('.card');
  await shelf.mouse.move(620, 520);
  await new Promise((r) => setTimeout(r, 900));
  await shelf.screenshot({ path: join(docs, 'shelf.png') });

  for (const n of ['Roadmap', 'Pull request review', 'Design notes', 'Inbox zero', 'Release checklist']) { const p = await ctx.newPage(); await p.goto(`${site}/${encodeURIComponent(n)}`); }
  const popup = await ctx.newPage();
  await popup.setViewportSize({ width: 400, height: 560 });
  await popup.goto(page('popup.html'));
  await popup.click('.seg button:has-text("Store")');
  await popup.waitForSelector('.win');
  await new Promise((r) => setTimeout(r, 500));
  const tall = await popup.evaluate(() => Math.ceil(document.querySelector('footer').getBoundingClientRect().bottom));
  await popup.screenshot({ path: join(docs, 'popup.png'), clip: { x: 0, y: 0, width: 400, height: tall } });

  // The hero: both pictures on the app's own canvas.
  const b64 = (f) => 'data:image/png;base64,' + readFileSync(join(docs, f)).toString('base64');
  const font = 'data:font/woff2;base64,' + readFileSync(join(ext, 'fonts', 'Geist-Variable.woff2')).toString('base64');
  const hero = await ctx.newPage();
  await hero.setViewportSize({ width: 1600, height: 860 });
  await hero.setContent(`<!doctype html><style>
    @font-face { font-family: Geist; src: url(${font}); font-weight: 100 900; }
    body { margin: 0; width: 1600px; height: 860px; background: #12130f; color: #e4dfda; font-family: Geist; overflow: hidden; position: relative; }
    .grid { position: absolute; inset: 0; background-image: linear-gradient(rgb(228 223 218 / .05) 1px, transparent 1px), linear-gradient(90deg, rgb(228 223 218 / .05) 1px, transparent 1px); background-size: 56px 56px; mask-image: radial-gradient(900px 600px at 70% 40%, #000, transparent); }
    .copy { position: absolute; left: 80px; top: 96px; width: 470px; }
    h1 { font-size: 76px; line-height: .95; letter-spacing: -.045em; font-weight: 600; margin: 0 0 26px; }
    p { font-size: 22px; line-height: 1.45; color: #a19c95; margin: 0 0 30px; }
    .chips { display: flex; flex-wrap: wrap; gap: 10px; }
    .chips span { border-radius: 99px; padding: 9px 15px; font-size: 16px; box-shadow: inset 0 0 0 1px rgb(228 223 218 / .16); color: #e4dfda; }
    .shot { position: absolute; border-radius: 18px; box-shadow: 0 0 0 1px rgb(228 223 218 / .14), 0 40px 90px rgb(0 0 0 / .6); }
    .big { left: 610px; top: 90px; width: 1090px; }
    .small { left: 540px; top: 360px; width: 340px; }
  </style><div class="grid"></div>
  <div class="copy"><h1>Tab Shelf</h1><p>Forty tabs in three windows? Put them on a shelf by date, find any page in a second, and carry your windows to another computer.</p>
  <div class="chips"><span>No repeats</span><span>Search everything</span><span>Snaps across computers</span><span>Optional free AI</span><span>Stays on your device</span></div></div>
  <img class="shot big" src="${b64('shelf.png')}"><img class="shot small" src="${b64('popup.png')}">`);
  await hero.evaluate(() => document.fonts.ready);
  await hero.screenshot({ path: join(docs, 'hero.png') });
  console.log('saved docs/hero.png, docs/shelf.png, docs/popup.png');
} finally {
  await ctx.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
