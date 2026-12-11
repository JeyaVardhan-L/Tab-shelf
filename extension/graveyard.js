import { h, glyph, icon, tile, send, toast, attempt, plural, dialog, confirmBox, menu, segmented, seek, endless, shortDate, wordsOf, settle, pref, frame, enter, leave } from './lib/ui.js';
import { all, change, announce, onChange, settings } from './lib/db.js';
import { aiFile, csvFile, download, dayOf } from './lib/files.js';
import { palette } from './lib/palette.js';

// Every website you kept, once. Some pages are still on the Shelf, some were put away.
let pages = [];
let shown = [];
let filter = 'all';                        // all | shelf | away
let view = pref.get('keptView', 'sites');  // sites | pages
const picked = new Set();
let openSite = null;

const find = seek('Search the websites you keep', settle(() => render()), () => shown[0] && attempt(open)([shown[0]]));
const act = (name, g, label, run) => h('button', { class: 'btn small', 'data-act': name, onclick: run }, glyph(g), label);
const { main, sub, extra } = frame({
  page: 'graveyard', title: 'Graveyard', art: true,
  acts: [act('download', 'down', 'Download', () => fileBox(picked.size ? chosen() : shown))],
  tools: [find.el, segmented('Arrange', [['sites', 'Sites'], ['pages', 'Pages']], view, (v) => { view = v; pref.set('keptView', v); picked.clear(); render(); })]
});
const bar = h('div', { class: 'bar', hidden: true });
document.body.append(bar);

async function load() {
  pages = await all('shelf');
  for (const p of pages) p.find = [p.title, p.host, p.url, p.about, p.aiSummary, p.note, p.category].join(' ').toLowerCase();
  const alive = new Set(pages.map((p) => p.key));
  for (const k of picked) if (!alive.has(k)) picked.delete(k);
  render(true);
}

const when = (p) => p.buried || p.lastSaved;
const passes = (p) => filter === 'all' || (filter === 'away') === !!p.buried;
const chosen = () => pages.filter((p) => picked.has(p.key)).sort((a, b) => when(b) - when(a));
const bigTile = (url) => h('span', { class: 'tile big' }, icon(url));

let drawing = 0;
let drawnOnce = false;
function render(stay) {
  const run = ++drawing;
  const y = stay ? scrollY : 0;
  const words = wordsOf(find.input.value);
  const found = pages.filter((p) => words.every((w) => p.find.includes(w)));
  const row = (v, g, label, n) => h('button', { class: 'pickcat', 'aria-pressed': String(filter === v), onclick: () => { filter = v; scrollTo(0, 0); render(); } }, glyph(g), h('span', { class: 'cut' }, label), h('small', {}, n.toLocaleString()));
  const away = found.filter((p) => p.buried).length;
  extra.replaceChildren(h('div', { class: 'caption' }, 'Show'), row('all', 'all', 'Everything kept', found.length), row('shelf', 'shelf', 'On the Shelf', found.length - away), row('away', 'grave', 'Put away', away));

  shown = found.filter(passes).sort((a, b) => when(b) - when(a));
  const sites = new Map();
  for (const p of shown) sites.has(p.host) ? sites.get(p.host).push(p) : sites.set(p.host, [p]);
  sub.textContent = shown.length ? `${plural(sites.size, 'website')} · ${plural(shown.length, 'page')}, each kept once` : 'Websites you keep will rest here';
  main.replaceChildren();
  if (!shown.length) {
    main.append(h('div', { class: 'empty' }, h('h2', {}, pages.length ? 'Nothing here' : 'Nothing kept yet'),
      h('p', {}, !pages.length ? 'Store some tabs and their websites appear here.' : filter === 'away' && !words.length ? 'Use "Put away" on the Shelf to rest a page here without deleting it.' : 'Try fewer words, or choose Everything kept.')));
  }
  const steps = [];
  if (view === 'sites') {
    const ordered = [...sites].sort((a, b) => b[1].length - a[1].length || when(b[1][0]) - when(a[1][0]));
    for (let n = 0; n < ordered.length; n += 60) steps.push(() => h('div', { class: 'grid stones', style: 'margin-top:14px' }, ordered.slice(n, n + 60).map(([host, ps], i) => stone(host, ps, n + i))));
  } else {
    for (let n = 0; n < shown.length; n += 60) steps.push(() => h('div', { class: 'rows', style: 'margin-top:12px' }, shown.slice(n, n + 60).map((p) => line(p, true))));
  }
  let at = 0;
  const next = () => {
    if (run !== drawing) return;
    let made = 0;
    while (at < steps.length && (made < 2 || (y && document.documentElement.scrollHeight < y + innerHeight + 200))) { main.append(steps[at++]()); made++; }
    if (at < steps.length) endless(main, next);
  };
  next();
  if (y) scrollTo(0, y);
  else if (!stay || !drawnOnce) enter(main);
  drawnOnce = true;
  drawBar();
  openSite?.redraw();
}

function stone(host, ps, n) {
  const away = ps.filter((p) => p.buried).length;
  const el = h('button', { class: 'card stone glow', 'data-host': host, onclick: () => drawer(host) },
    bigTile(ps[0].url), h('b', { class: 'cut' }, host || 'Unknown'),
    h('span', { class: 'about' }, ps.slice(0, 3).map((p) => p.title).join(' · ')),
    h('span', { class: 'badges' }, h('span', { class: 'badge' }, plural(ps.length, 'page')), away ? h('span', { class: 'badge line' }, `${away} put away`) : null));
  el.style.setProperty('--n', Math.min(n, 24));
  return el;
}

// Everything from one website, sliding in from the side.
function drawer(host) {
  const d = h('dialog', { class: 'drawer', 'aria-label': host });
  const body = h('div', {});
  const redraw = () => {
    const ps = pages.filter((p) => p.host === host && passes(p)).sort((a, b) => when(b) - when(a));
    if (!ps.length) return d.close();
    const home = /^https?:/.test(ps[0].url) ? new URL(ps[0].url).origin + '/' : null;
    body.replaceChildren(
      h('div', { class: 'drawer-head' }, bigTile(ps[0].url), h('div', { style: 'flex:1;min-width:0' }, h('h2', {}, host), h('span', { class: 'hint' }, plural(ps.length, 'page'))),
        h('button', { class: 'btn small plain', onclick: () => d.close() }, 'Close')),
      h('div', { class: 'drawer-acts' }, h('button', { class: 'btn main', onclick: () => openMany(ps) }, ps.length > 1 ? `Open all ${ps.length}` : 'Open'),
        home ? h('button', { class: 'btn', onclick: () => attempt(open)([{ url: home }]) }, 'Visit site') : null),
      h('div', { class: 'stack', style: 'gap:2px' }, ps.map((p) => line(p))));
  };
  d.append(body);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { d.remove(); openSite = null; });
  document.body.append(d);
  openSite = { redraw };
  redraw();
  d.showModal();
}

function line(p, withPick) {
  const el = h('div', { class: 'row' + (p.buried ? ' away' : '') + (picked.has(p.key) ? ' on' : ''), 'data-key': p.key });
  const c = withPick ? h('input', { class: 'pick', type: 'checkbox', checked: picked.has(p.key), 'aria-label': 'Select ' + p.title, onchange: () => { c.checked ? picked.add(p.key) : picked.delete(p.key); el.classList.toggle('on', c.checked); drawBar(); } }) : null;
  el.append(...[c, withPick ? tile(p.url) : null,
    h('div', { class: 'mid' }, h('a', { class: 'title', href: p.url, title: p.url, onclick: (e) => { if (e.ctrlKey || e.shiftKey || e.metaKey) return; e.preventDefault(); attempt(open)([p]); } }, p.title),
      h('div', { class: 'sub' }, h('span', { class: 'cut' }, [withPick ? p.host : '', p.buried ? `put away ${shortDate(p.buried)}` : `stored ${shortDate(p.lastSaved)}`, p.category].filter(Boolean).join(' · ')))),
    h('div', { class: 'go' },
      p.buried ? h('button', { class: 'btn small plain', onclick: () => attempt(back)([p], el) }, 'Put back') : h('span', { class: 'badge line' }, 'On Shelf'),
      h('button', { class: 'btn small open-btn', onclick: () => attempt(open)([p]) }, glyph('open'), h('span', {}, 'Open')),
      h('button', { class: 'btn small plain round', 'aria-label': 'More for ' + p.title, onclick: (e) => menu(e.currentTarget, [
        { icon: 'behind', label: 'Open in background', run: () => attempt(open)([p], { behind: true }) },
        { icon: 'window', label: 'Open in new window', run: () => attempt(open)([p], { newWindow: true }) },
        { icon: 'link', label: 'Copy link', run: attempt(async () => { await navigator.clipboard.writeText(p.url); toast('Link copied.'); }) },
        p.buried ? { icon: 'shelf', label: 'Put back on Shelf', run: () => attempt(back)([p], el) } : { icon: 'grave', label: 'Put away', run: () => attempt(putAway)([p]) },
        { icon: 'trash', label: 'Delete for good', bad: true, run: () => attempt(remove)([p], el) }
      ]) }, glyph('more')))].filter(Boolean));
  return el;
}

async function open(list, how = {}) {
  const r = await send({ type: 'open', urls: list.map((p) => p.url), ...how });
  if (r.switched) toast('It was already open, so I switched to it.');
  else if (list.length > 1 || how.behind) toast(`${plural(r.opened, 'tab')} opened.`);
}
function openMany(c) {
  if (c.length === 1) return attempt(open)(c);
  const go = () => open(c, { asleep: c.length > 5, many: true });
  c.length > 5 ? confirmBox(`Open ${c.length} pages?`, 'They open asleep, so they use almost no memory until you click them.', 'Open', () => { toast(`Opening ${plural(c.length, 'tab')}…`); return go(); }) : attempt(go)();
}

const set = async (list, buried) => {
  await change('shelf', list.map((p) => p.key), (old) => old && { ...old, buried });
  announce('shelf');
  await load();
};
async function back(list, el) {
  await leave(el);
  await set(list, 0);
  toast(`${plural(list.length, 'page')} back on the Shelf.`, { label: 'Undo', run: attempt(() => set(list, Date.now())) });
}
async function putAway(list) {
  await set(list, Date.now());
  toast(`${plural(list.length, 'page')} put away.`, { label: 'Undo', run: attempt(() => set(list, 0)) });
}
async function remove(list, el) {
  const keep = new Map(list.map(({ find: _, ...p }) => [p.key, p]));
  await leave(el);
  await change('shelf', [...keep.keys()], () => null);
  for (const k of keep.keys()) picked.delete(k);
  announce('shelf');
  await load();
  toast(`${plural(list.length, 'page')} deleted.`, { label: 'Undo', run: attempt(async () => { await change('shelf', [...keep.keys()], (old, k) => old || keep.get(k)); announce('shelf'); await load(); }) });
}

function drawBar() {
  bar.hidden = !picked.size;
  if (!picked.size) return;
  const c = chosen();
  bar.replaceChildren(...[h('b', {}, `${picked.size.toLocaleString()} selected`),
    h('button', { class: 'btn main', onclick: () => openMany(c) }, 'Open'),
    c.some((p) => p.buried) ? h('button', { class: 'btn', onclick: () => attempt(back)(c.filter((p) => p.buried)) }, 'Put back') : null,
    c.some((p) => !p.buried) ? h('button', { class: 'btn', onclick: () => attempt(putAway)(c.filter((p) => !p.buried)) }, 'Put away') : null,
    h('button', { class: 'btn', onclick: () => fileBox(c) }, 'Download'),
    h('button', { class: 'btn bad', onclick: () => attempt(remove)(c) }, 'Delete'),
    h('button', { class: 'btn plain', onclick: () => { shown.forEach((p) => picked.add(p.key)); render(true); } }, 'All'),
    h('button', { class: 'btn plain', onclick: () => { picked.clear(); render(true); } }, 'Clear')].filter(Boolean));
}

function fileBox(ps) {
  dialog('Download', (d, close) => {
    const option = (title, text, run) => h('div', { class: 'choice' }, h('div', {}, h('b', {}, title), h('div', {}, h('small', {}, text))), h('button', { class: 'btn', onclick: attempt(run) }, 'Download'));
    d.append(h('p', {}, `${plural(ps.length, 'page')}, using your current search and selection.`), h('div', { class: 'stack' },
      option('File for an AI', 'Ask it to find, summarise or organise. Private sites are left out.', async () => {
        const f = aiFile(ps, { title: 'Graveyard (every website I kept)', privateSites: (await settings()).privateSites });
        download(`kept-websites-for-ai-${dayOf(Date.now())}.md`, f.text, 'text/markdown');
        close();
        toast(`${plural(f.count, 'page')} in the file, about ${Math.round(f.text.length / 4000) || 1}k tokens.`);
      }),
      option('Spreadsheet (CSV)', 'Opens in Excel or Google Sheets. Includes private sites.', async () => { download(`kept-websites-${dayOf(Date.now())}.csv`, csvFile(ps), 'text/csv'); close(); })),
      h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Close')));
  });
}

palette({ pages: () => pages, open: (p, how) => attempt(open)([p], how), actions: [{ icon: 'down', label: 'Download', run: () => fileBox(shown) }] });

let missed = false;
const busyWith = () => document.querySelector('dialog[open]:not(.drawer), .menu');
onChange((what) => { if (what !== 'shelf') return; if (busyWith()) missed = true; else load(); });
window.addEventListener('dialog-closed', () => { if (missed) { missed = false; load(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picked.size && !document.querySelector('dialog[open], .menu')) { picked.clear(); render(true); } });
await load();
