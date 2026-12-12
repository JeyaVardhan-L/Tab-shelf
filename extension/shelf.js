import { h, glyph, tile, send, toast, attempt, plural, dialog, confirmBox, menu, segmented, seek, endless, dayName, clock, shortDate, wordsOf, settle, pref, frame, enter, leave } from './lib/ui.js';
import { palette } from './lib/palette.js';
import { all, change, settings, announce, onChange, kvGet } from './lib/db.js';
import { isSavable, pageKey } from './lib/url.js';
import { aiFile, csvFile, parseAnswer, matchAnswer, download, dayOf } from './lib/files.js';
import { backup, weekly } from './lib/backup.js';
import { organise, sendable, PROVIDERS } from './lib/ai.js';

let items = [];
let kept = [];       // everything kept, archived pages included
let drawnOnce = false;
let shown = [];      // everything that matches, in the order drawn
let live = new Set(); // pages open in a tab right now
const picked = new Set();
let filter = location.hash === '#archived' ? 'archived' : 'all';  // all | fav | new | archived | cat:<name>
let foldCats = pref.get('foldCats', 'open') === 'shut';
let groupBy = pref.get('groupBy', 'date');
let view = pref.get('view', 'cards');
let lastPick = null;

const find = seek('Search your Shelf', settle(() => render()), () => { render(true); if (shown[0]) attempt(open)([shown[0]]); });
find.input.value = new URLSearchParams(location.search).get('q') || '';
const act = (name, icon, label, run) => h('button', { class: 'btn small', 'data-act': name, onclick: run }, glyph(icon), label);
const { main, sub, extra, meter } = frame({
  page: 'shelf', title: 'Shelf', art: true,
  acts: [act('organise', 'sort', 'Organise', () => organiseBox()), act('download', 'down', 'Export', () => fileBox(shown, 'what is showing')), act('undo', 'undo', 'Undo last store', () => attempt(undo)())],
  tools: [find.el,
    segmented('Group by', [['date', 'Date'], ['category', 'Category'], ['site', 'Site']], groupBy, (v) => { groupBy = v; pref.set('groupBy', v); render(); }),
    segmented('View', [['cards', 'Cards', 'cards'], ['list', 'List', 'list']], view, (v) => { view = v; pref.set('view', v); render(); })]
});
const bar = h('div', { class: 'bar', hidden: true });
document.body.append(bar);

async function load() {
  kept = await all('shelf');
  items = kept;
  for (const i of items) i.find = [i.title, i.host, i.url, i.about, i.aiSummary, i.note, i.category, i.snippet].join(' ').toLowerCase();
  const alive = new Set(items.map((i) => i.key));
  for (const k of picked) if (!alive.has(k)) picked.delete(k);
  canUndo();
  await look();
  render(true);
}

// Which stored pages are open in a tab?
async function look() {
  const tabs = await chrome.tabs.query({});
  live = new Set(tabs.map((t) => t.url || t.pendingUrl).filter(isSavable).map(pageKey));
  drawMeter(tabs);
}

// How heavy Chrome is right now, with the two quickest ways to make it lighter.
let meterWas = '';
function drawMeter(tabs) {
  const awake = tabs.filter((t) => !t.discarded && t.status !== 'unloaded').length;
  const web = tabs.filter((t) => isSavable(t.url || ''));
  const spare = web.length - new Set(web.map((t) => pageKey(t.url))).size;
  const now = [awake, tabs.length, spare].join();
  if (now === meterWas) return;
  meterWas = now;
  const bar = h('i');
  bar.style.width = Math.round((awake / Math.max(1, tabs.length)) * 100) + '%';
  meter.replaceChildren(h('div', { class: 'meter', title: 'Tabs that are loaded and using memory. The toolbar menu can close repeats and sleep the rest.' },
    h('div', { class: 'meter-top' }, h('b', {}, String(awake)), h('span', {}, `of ${plural(tabs.length, 'tab')} awake`)), h('div', { class: 'meter-bar' }, bar),
    spare ? h('span', { class: 'hint' }, `${plural(spare, 'tab')} open twice`) : null));
}
const drawLive = () => {
  for (const el of main.querySelectorAll('[data-key]')) {
    const on = live.has(el.dataset.key);
    el.classList.toggle('live', on);
    const b = el.querySelector('.open-btn span');
    if (b) b.textContent = on ? 'Switch' : 'Open';
  }
  drawSub();
};
const recheck = settle(async () => { await look(); drawLive(); }, 500);
chrome.tabs.onUpdated.addListener((id, c) => { if (c.url || c.status === 'complete') recheck(); });
chrome.tabs.onRemoved.addListener(recheck);

async function undo() {
  const r = await send({ type: 'undo' });
  toast(r.reopened ? `${plural(r.reopened, 'tab')} reopened.` : 'Undone.');
  await canUndo();
}

// Undo is greyed out when there is nothing to take back.
async function canUndo() {
  const b = document.querySelector('[data-act="undo"]');
  if (!b) return;
  const u = await kvGet('undo').catch(() => null);
  b.disabled = !u;
  b.title = u ? 'Takes back the last store or the last tabs closed' : 'Nothing to undo';
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) canUndo(); });

// ---------- Drawing ----------

const passes = (i) => filter === 'archived' ? !!i.buried : !i.buried && (filter === 'all' || (filter === 'fav' && i.fav) || (filter === 'new' && !i.lastOpened) || filter === 'cat:' + (i.category || ''));
const onShelf = () => items.filter((i) => !i.buried);

function drawSub() {
  const list = onShelf();
  const now = list.filter((i) => live.has(i.key)).length;
  const today = dayOf(Date.now());
  sub.textContent = filter === 'archived' ? 'Archived pages stay searchable here. Move one back to put it on the Shelf again.'
    : list.length ? [plural(list.length, 'page'), `${list.filter((i) => dayOf(i.lastSaved) === today).length} stored today`, now ? `${now} open now` : ''].filter(Boolean).join(' · ')
    : 'Nothing stored yet';
}

function drawSide(found) {
  const names = new Map();
  const active = found.filter((i) => !i.buried);
  for (const i of active) names.set(i.category || '', (names.get(i.category || '') || 0) + 1);
  const row = (v, g, label, n) => {
    const b = h('button', { class: 'pickcat', 'aria-pressed': String(filter === v), onclick: () => pick(v) }, glyph(v.startsWith('cat:') ? 'tag' : g), h('span', { class: 'cut', title: label }, label), h('small', {}, n.toLocaleString()));
    if (v.startsWith('cat:')) { b.dataset.drop = '1'; dropOn(b, (list) => edit(list.map((i) => i.key), { category: v.slice(4) }), v === 'cat:' ? 'Category cleared' : `Moved to ${label}`); }
    if (v === 'fav') b.dataset.drop = '1';
    if (v === 'fav') dropOn(b, (list) => edit(list.map((i) => i.key), { fav: true }), 'Added to Favourites');
    if (v === 'archived') { b.dataset.drop = '1'; dropOn(b, (list) => archive(list.filter((i) => !i.buried))); }
    return b;
  };
  const cats = [...names].filter(([k]) => k).sort((a, b) => b[1] - a[1]);
  const branches = h('div', { class: 'branches' + (foldCats ? ' folded' : '') }, cats.map(([k, n]) => row('cat:' + k, 'tag', k, n)), names.get('') ? row('cat:', 'tag', 'Not sorted', names.get('')) : null);
  const head = h('button', { class: 'branch-head', 'aria-expanded': String(!foldCats), onclick: () => {
    foldCats = !foldCats; pref.set('foldCats', foldCats ? 'shut' : 'open');
    head.setAttribute('aria-expanded', String(!foldCats)); branches.classList.toggle('folded', foldCats);
  } }, glyph('chev'), 'Categories');
  extra.replaceChildren(
    h('div', { class: 'caption' }, 'Show'),
    row('all', 'all', 'Everything', active.length), row('fav', 'star', 'Favourites', active.filter((i) => i.fav).length), row('new', 'eye', 'Not opened yet', active.filter((i) => !i.lastOpened).length),
    row('archived', 'archive', 'Archived', found.length - active.length),
    ...(cats.length ? [head, branches] : []), newCat);
}

// Drag cards onto the sidebar, or onto Chrome's tab strip to open them.
let dragged = [];
function dropOn(el, run, said) {
  el.addEventListener('dragover', (e) => { if (dragged.length) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; el.classList.add('over'); } });
  el.addEventListener('dragleave', () => el.classList.remove('over'));
  el.addEventListener('drop', attempt(async (e) => {
    e.preventDefault();
    el.classList.remove('over');
    const list = dragged;
    if (!list.length) return;
    await run(list);
    if (said) toast(`${said}: ${plural(list.length, 'page')}.`);
  }));
}
function draggable(el, i) {
  el.draggable = true;
  el.addEventListener('dragstart', (e) => {
    dragged = picked.has(i.key) ? chosen() : [i];
    e.dataTransfer.effectAllowed = 'copyLink';
    e.dataTransfer.setData('text/uri-list', dragged.map((x) => x.url).join('\r\n'));
    e.dataTransfer.setData('text/plain', dragged.map((x) => x.url).join('\n'));
    const ghost = h('div', { class: 'ghost' }, dragged.length > 1 ? plural(dragged.length, 'page') : i.title);
    document.body.append(ghost);
    e.dataTransfer.setDragImage(ghost, 16, 16);
    setTimeout(() => ghost.remove());
    document.body.classList.add('dragging');
  });
  el.addEventListener('dragend', () => { dragged = []; document.body.classList.remove('dragging'); });
}
const newCat = h('div', { class: 'pickcat newcat' }, glyph('plus'), h('span', { class: 'cut' }, 'New category'));
dropOn(newCat, (list) => moveBox(list));

const byDate = (a, b) => b.lastSaved - a.lastSaved || a.order - b.order;

function groups() {
  if (groupBy === 'date') {
    const out = new Map();
    const favs = filter === 'all' ? shown.filter((i) => i.fav) : [];
    if (favs.length) out.set('fav', { name: 'Favourites', list: favs });
    const top = new Set(favs);
    for (const i of shown) {
      if (top.has(i)) continue;
      const d = dayOf(i.lastSaved);
      if (!out.has(d)) out.set(d, { name: dayName(i.lastSaved), list: [], dated: true });
      out.get(d).list.push(i);
    }
    return [...out.values()];
  }
  const out = new Map();
  for (const i of shown) {
    const k = groupBy === 'site' ? i.host : i.category || 'Not sorted';
    if (!out.has(k)) out.set(k, { name: k, list: [] });
    out.get(k).list.push(i);
  }
  return [...out.values()].sort((a, b) => (a.name === 'Not sorted') - (b.name === 'Not sorted') || b.list.length - a.list.length);
}

let drawing = 0;
function render(stay) {
  const run = ++drawing;
  const y = stay ? scrollY : 0;
  const words = wordsOf(find.input.value);
  const found = items.filter((i) => words.every((w) => i.find.includes(w)));
  if (filter.startsWith('cat:') && !items.some(passes)) filter = 'all';
  document.body.classList.toggle('archived-view', filter === 'archived');
  drawSide(found);
  drawSub();
  shown = found.filter(passes).sort(byDate);
  main.replaceChildren();

  const gs = groups();
  for (const g of gs) {
    g.batches = new Map();
    for (const i of g.list) {
      const b = g.dated ? i.batch + '/' + i.win : '';
      if (!g.batches.has(b)) g.batches.set(b, []);
      g.batches.get(b).push(i);
    }
  }
  shown = gs.flatMap((g) => [...g.batches.values()].flat());
  if (!shown.length) {
    const empty = !onShelf().length && filter !== 'archived';
    main.append(h('div', { class: 'empty' },
      h('h2', {}, words.length ? 'Nothing matches' : filter === 'archived' ? 'Nothing archived' : empty ? 'Your Shelf is empty' : 'Nothing here yet'),
      h('p', {}, words.length ? 'Try fewer words.' : filter === 'archived' ? 'Archive a page from its ••• menu to keep it searchable without cluttering the Shelf.'
        : empty ? 'Store the tabs you have open. They close, and wait here by date until you need them.' : 'Pick Everything to see all your pages.'),
      words.length || (filter !== 'all' && !empty) ? h('button', { class: 'btn', onclick: () => { find.input.value = ''; pick('all'); } }, 'Show everything')
        : empty ? h('button', { class: 'btn main', onclick: attempt(storeHere) }, glyph('shelf'), 'Store the tabs in this window') : null));
  }
  // Small steps: a group heading or 60 pages at a time.
  const steps = [];
  for (const g of gs) {
    steps.push({ el: () => heading(g) });
    for (const b of g.batches.values()) {
      if (g.batches.size > 1) steps.push({ el: () => batchLine(b) });
      for (let n = 0; n < b.length; n += 60) steps.push({ el: () => h('div', { class: view === 'cards' ? 'grid' : 'rows', style: n ? 'margin-top:12px' : '' }, b.slice(n, n + 60).map((i, k) => (view === 'cards' ? card(i, k) : line(i)))), n: Math.min(60, b.length - n) });
    }
  }
  let at = 0;
  const next = () => {
    if (run !== drawing) return;
    let made = 0;
    while (at < steps.length && (made < 90 || (y && document.documentElement.scrollHeight < y + innerHeight + 200))) { main.append(steps[at].el()); made += steps[at].n || 0; at++; }
    drawLive();
    if (at < steps.length) endless(main, next);
  };
  next();
  if (y) scrollTo(0, y); else if (!stay || !drawnOnce) enter(main);
  drawnOnce = true;
  drawBar();
}

const toggleAll = (list) => { const on = list.every((i) => picked.has(i.key)); list.forEach((i) => (on ? picked.delete(i.key) : picked.add(i.key))); render(true); };
const heading = (g) => h('div', { class: 'group' }, h('h2', {}, g.name), h('span', { class: 'hint' }, plural(g.list.length, 'page')),
  h('div', { class: 'more' }, h('button', { class: 'btn small plain', onclick: () => toggleAll(g.list) }, g.list.every((i) => picked.has(i.key)) ? 'Unselect' : 'Select all'), h('button', { class: 'btn small plain', onclick: () => openBox(g.list) }, glyph('open'), 'Open all')));
const batchLine = (b) => h('div', { class: 'batch' }, h('span', {}, `Stored at ${clock(b[0].lastSaved)}${b[0].wins > 1 ? ` · window ${b[0].win}` : ''} · ${plural(b.length, 'page')}`),
  h('button', { class: 'btn small plain', onclick: () => (b.length === 1 ? attempt(open)(b, { newWindow: true }) : openBox(b)) }, glyph('window'), 'Open as a window'));

function titleLink(i) {
  return h('a', { class: 'title', href: i.url, title: i.url, draggable: false, onclick: (e) => { if (e.ctrlKey || e.shiftKey || e.metaKey) return; e.preventDefault(); attempt(open)([i]); } }, i.title);
}
function picker(i, el) {
  const c = h('input', { class: 'pick', type: 'checkbox', checked: picked.has(i.key), 'aria-label': 'Select ' + i.title });
  c.addEventListener('click', (e) => {
    // Shift+click selects everything in between.
    const from = lastPick && shown.findIndex((x) => x.key === lastPick);
    const to = shown.indexOf(i);
    if (e.shiftKey && from >= 0 && from !== to) {
      for (const x of shown.slice(Math.min(from, to), Math.max(from, to) + 1)) c.checked ? picked.add(x.key) : picked.delete(x.key);
      lastPick = i.key;
      for (const x of main.querySelectorAll('[data-key]')) { const on = picked.has(x.dataset.key); x.classList.toggle('on', on); x.querySelector('.pick').checked = on; }
    } else {
      c.checked ? picked.add(i.key) : picked.delete(i.key);
      lastPick = i.key;
      el().classList.toggle('on', c.checked);
    }
    drawBar();
  });
  return c;
}
const openBtn = (i) => h('button', { class: 'btn small open-btn', onclick: () => attempt(open)([i]) }, glyph('open'), h('span', {}, 'Open'));
const moreBtn = (i) => h('button', { class: 'btn small plain round', 'aria-label': 'More for ' + i.title, onclick: (e) => cardMenu(e.currentTarget, i) }, glyph('more'));
const favBtn = (i) => h('button', { class: 'btn small plain round fav', 'aria-label': 'Favourite', title: 'Favourite', 'aria-pressed': String(!!i.fav), onclick: () => attempt(edit)([i.key], { fav: !i.fav }) }, glyph('star'));
const badges = (i) => [i.category ? h('span', { class: 'badge' }, h('span', { class: 'cut' }, i.category)) : null, h('span', { class: 'badge line live-badge' }, h('span', { class: 'dot' }), 'Open now'), i.saveCount > 1 ? h('span', { class: 'badge line' }, `Stored ${i.saveCount}×`) : null];

function card(i, k) {
  const el = h('article', { class: 'card glow' + (picked.has(i.key) ? ' on' : '') + (i.buried ? ' archived' : ''), 'data-key': i.key },
    h('div', { class: 'head' }, tile(i.url), h('span', { class: 'cut', title: `First stored ${shortDate(i.firstSaved)}${i.lastOpened ? ', last opened ' + shortDate(i.lastOpened) : ''}` }, i.host), favBtn(i), picker(i, () => el)),
    titleLink(i),
    i.aiSummary || i.about ? h('div', { class: 'about', title: i.aiSummary ? i.about : '' }, i.aiSummary || i.about) : null,
    i.note ? h('div', { class: 'note', title: i.note }, i.note) : null,
    h('div', { class: 'foot' }, h('div', { class: 'badges' }, badges(i)), openBtn(i), moreBtn(i)));
  el.style.setProperty('--n', Math.min(k, 24));
  draggable(el, i);
  return el;
}
function line(i) {
  const el = h('div', { class: 'row' + (picked.has(i.key) ? ' on' : '') + (i.buried ? ' archived' : ''), 'data-key': i.key }, picker(i, () => el), tile(i.url),
    h('div', { class: 'mid' }, titleLink(i), h('div', { class: 'sub' }, h('span', { class: 'cut' }, [i.host, i.note || i.aiSummary || i.about].filter(Boolean).join(' · ')))),
    h('div', { class: 'go' }, badges(i).slice(0, 2), favBtn(i), openBtn(i), moreBtn(i)));
  draggable(el, i);
  return el;
}

function cardMenu(btn, i) {
  menu(btn, [
    { icon: 'behind', label: 'Open in background', run: () => attempt(open)([i], { behind: true }) },
    { icon: 'window', label: 'Open in new window', run: () => attempt(open)([i], { newWindow: true }) },
    { icon: 'link', label: 'Copy link', run: () => attempt(copyLinks)([i]) },
    { icon: 'edit', label: 'Edit note and category', run: () => editBox(i) },
    '-',
    i.buried ? { icon: 'shelf', label: 'Move back to Shelf', run: () => unarchive([i]) } : { icon: 'archive', label: 'Archive', run: () => archive([i]) },
    { icon: 'trash', label: 'Delete', bad: true, run: () => remove([i]) }
  ]);
}

const chosen = () => shown.filter((i) => picked.has(i.key)).concat(items.filter((i) => picked.has(i.key) && !shown.includes(i)).sort(byDate));

function drawBar() {
  bar.hidden = !picked.size;
  document.body.classList.toggle('picking', picked.size > 0);
  if (!picked.size) return;
  const c = chosen();
  const away = c.filter((i) => i.buried), here = c.filter((i) => !i.buried);
  bar.replaceChildren(h('b', {}, `${picked.size.toLocaleString()} selected`),
    h('button', { class: 'btn main', onclick: () => openBox(chosen()) }, 'Open'),
    h('button', { class: 'btn', onclick: () => moveBox(chosen()) }, 'Set category'),
    h('button', { class: 'btn', onclick: () => organiseBox(chosen()) }, 'Organise'),
    h('button', { class: 'btn', onclick: () => fileBox(chosen(), 'the selected pages') }, 'Export'),
    h('button', { class: 'btn', onclick: () => attempt(copyLinks)(chosen()) }, 'Copy links'),
    here.length ? h('button', { class: 'btn', onclick: () => archive(here) }, 'Archive') : null,
    away.length ? h('button', { class: 'btn', onclick: () => unarchive(away) }, 'Move back to Shelf') : null,
    h('button', { class: 'btn bad', onclick: () => remove(chosen()) }, 'Delete'),
    h('span', { class: 'sep' }),
    h('button', { class: 'btn plain', onclick: () => { shown.forEach((i) => picked.add(i.key)); render(true); } }, 'Select all'),
    h('button', { class: 'btn plain round', 'aria-label': 'Clear selection', title: 'Clear selection (Esc)', onclick: () => { picked.clear(); render(true); } }, glyph('x')));
}

// ---------- Actions ----------

async function open(list, how = {}) {
  const r = await send({ type: 'open', urls: list.map((i) => i.url), ...how });
  if (r.switched) toast('It was already open, so I switched to it.');
  else if (list.length > 1 || how.behind) toast(`${plural(r.opened, 'tab')} opened.`);
}

function openBox(list) {
  if (list.length === 1) return attempt(open)(list);
  const closedNow = list.filter((i) => !live.has(i.key));
  dialog(`Open ${plural(list.length, 'page')}`, (d, close) => {
    const asleep = h('input', { type: 'checkbox', checked: list.length > 5 });
    const skip = h('input', { type: 'checkbox', checked: true });
    const go = (newWindow) => {
      const some = skip.checked ? closedNow : list;
      close();
      if (!some.length) return toast('They are all open already.');
      if (asleep.checked) toast(`Opening ${plural(some.length, 'tab')}…`);
      attempt(open)(some, { newWindow, asleep: asleep.checked, many: true });
    };
    d.append(h('label', { class: 'check' }, asleep, h('span', {}, 'Open them asleep', h('div', { class: 'hint' }, 'Each one loads briefly, then uses almost no memory until you click it.'))),
      closedNow.length < list.length ? h('label', { class: 'check' }, skip, h('span', {}, `Skip ${list.length - closedNow.length} already open`)) : '',
      h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
        h('button', { class: 'btn line', onclick: () => go(false) }, 'In this window'),
        h('button', { class: 'btn main', onclick: () => go(true) }, 'In a new window')));
  });
}

function pick(v) {
  filter = v;
  history.replaceState(null, '', v === 'archived' ? '#archived' : location.pathname);
  scrollTo(0, 0);
  render();
}
async function storeHere() {
  const tabs = (await chrome.tabs.query({ currentWindow: true })).filter((t) => isSavable(t.url || ''));
  if (!tabs.length) throw new Error('There are no web pages in this window to store.');
  const r = await send({ type: 'save', tabIds: tabs.map((t) => t.id), close: (await settings()).closeAfterSave });
  toast(`${plural(r.stored, 'page')} stored.`, { label: 'Undo', run: attempt(undo) });
}

async function edit(keys, patch) {
  await change('shelf', keys, (old) => old && { ...old, ...patch });
  announce('shelf');
  await load();
}

const categoryField = (value) => {
  const names = [...new Set(items.map((i) => i.category).filter(Boolean))].sort();
  const id = 'cats' + Math.random().toString(36).slice(2);
  const field = h('input', { class: 'field', value, maxLength: 40, placeholder: 'For example: Work, Learning, Shopping' });
  field.setAttribute('list', id);
  return { field, names: h('datalist', { id }, names.map((n) => h('option', { value: n }))) };
};

function editBox(i) {
  dialog(i.title, (d, close) => {
    const note = h('textarea', { class: 'field', value: i.note, maxLength: 2000, placeholder: 'Why did you keep this?' });
    const c = categoryField(i.category);
    d.append(h('div', { class: 'stack' }, h('label', {}, 'Your note', note), h('label', {}, 'Category', c.field, c.names)),
      h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
        h('button', { class: 'btn main', onclick: () => { close(); attempt(async () => { await edit([i.key], { note: note.value.trim(), category: c.field.value.trim() }); toast('Saved.'); })(); } }, 'Save')));
  });
}

function moveBox(list) {
  dialog(`Category for ${plural(list.length, 'page')}`, (d, close) => {
    const c = categoryField('');
    d.append(c.field, c.names, h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'),
      h('button', { class: 'btn main', onclick: () => { const v = c.field.value.trim(); close(); attempt(async () => { await edit(list.map((i) => i.key), { category: v }); toast(v ? `${plural(list.length, 'page')} moved to ${v}.` : 'Category cleared.'); })(); } }, 'Save')));
  });
}

async function copyLinks(list) {
  await navigator.clipboard.writeText(list.length === 1 ? list[0].url : list.map((i) => `${i.title}\n${i.url}`).join('\n\n'));
  toast(list.length === 1 ? 'Link copied.' : 'Links copied.');
}

const elsOf = (list) => { const k = new Set(list.map((i) => i.key)); return [...main.querySelectorAll('[data-key]')].filter((el) => k.has(el.dataset.key)); };
// Off the Shelf, but still kept and searchable under Archived.
const archive = attempt(async (list) => {
  const keys = list.map((i) => i.key);
  await leave(elsOf(list));
  for (const k of keys) picked.delete(k);
  await edit(keys, { buried: Date.now() });
  toast(`${plural(list.length, 'page')} archived.`, { label: 'Undo', run: attempt(() => edit(keys, { buried: 0 })) });
});
const unarchive = attempt(async (list) => {
  const keys = list.map((i) => i.key);
  await leave(elsOf(list));
  for (const k of keys) picked.delete(k);
  await edit(keys, { buried: 0 });
  toast(`${plural(list.length, 'page')} back on the Shelf.`, { label: 'Undo', run: attempt(() => edit(keys, { buried: Date.now() })) });
});

// Deleting several at once goes through a question first; Undo alone is too easy to miss.
const remove = (list) => (list.length > 1
  ? confirmBox(`Delete ${plural(list.length, 'page')}?`, 'They are removed from the Shelf and from Archived. You can undo this for a few seconds afterwards, or restore a backup.', 'Delete', () => removeNow(list), true)
  : removeNow(list));
const removeNow = attempt(async (list) => {
  await leave(elsOf(list));
  const back = new Map(list.map(({ find: _, ...i }) => [i.key, i]));
  await change('shelf', [...back.keys()], () => null);
  for (const k of back.keys()) picked.delete(k);
  announce('shelf');
  await load();
  toast(`${plural(list.length, 'page')} deleted.`, { label: 'Undo', run: attempt(async () => {
    await change('shelf', [...back.keys()], (old, k) => old || back.get(k));
    announce('shelf');
    await load();
  }) });
});

// ---------- Files ----------

const today = () => dayOf(Date.now());

function fileBox(list, what) {
  dialog('Export', (d, close) => {
    const option = (title, text, run, label = 'Download') => h('div', { class: 'choice' }, h('div', {}, h('b', {}, title), h('div', {}, h('small', {}, text))), h('button', { class: 'btn', onclick: attempt(run) }, label));
    d.append(h('p', {}, `The first two contain ${what} (${plural(list.length, 'page')}).`), h('div', { class: 'stack' },
      option('File for an AI', 'Give it to ChatGPT, Claude, Gemini or any other and ask it to search, summarise or organise. Private sites are left out.', async () => {
        const f = aiFile(list, { privateSites: (await settings()).privateSites });
        download(`tab-shelf-for-ai-${today()}.md`, f.text, 'text/markdown');
        close();
        toast(`${plural(f.count, 'page')} in the file, about ${Math.round(f.text.length / 4000) || 1}k tokens.${f.hidden ? ` ${f.hidden} private left out.` : ''}`);
      }),
      option('Spreadsheet (CSV)', 'Opens in Excel or Google Sheets. Includes private sites.', async () => { download(`tab-shelf-${today()}.csv`, csvFile(list), 'text/csv'); close(); toast('Spreadsheet saved to Downloads.'); }),
      option('Full backup', 'Everything you keep, including archived pages. Restore it from Settings.', async () => { await backup(false); close(); toast('Backup saved to Downloads.'); })));
    d.append(h('div', { class: 'end' }, h('a', { class: 'btn plain', href: 'settings.html#backup' }, 'Backup and restore settings'), h('button', { class: 'btn', onclick: close }, 'Close')));
  });
}

// ---------- Organise ----------

async function applyRows(found) {
  await change('shelf', [...found.keys()], (old, k) => {
    const r = found.get(k);
    return old && { ...old, category: r.category || old.category, aiSummary: r.summary || old.aiSummary };
  });
  announce('shelf');
}

async function organiseBox(list) {
  const opts = await settings();
  const scope = list || shown;
  const unsorted = scope.filter((i) => !i.category);
  dialog('Organise', (d, close) => {
    const part = list || !unsorted.length ? scope : unsorted;
    const ready = opts.ai.on && opts.ai.baseUrl && opts.ai.model;
    const safe = sendable(part, opts.privateSites);
    const skip = part.length - safe.length;
    const where = opts.ai.provider === 'custom' ? 'your AI service' : PROVIDERS[opts.ai.provider]?.name || 'your AI service';
    d.append(h('div', { class: 'stack' },
      h('div', { class: 'choice' }, h('div', {}, h('b', {}, 'Use your own AI chat (no setup)'), h('div', {}, h('small', {}, 'Download the file, give it to any AI and ask it to organise. Then paste its answer here.'))),
        h('div', { class: 'stack' }, h('button', { class: 'btn', onclick: attempt(async () => { const f = aiFile(scope, { privateSites: opts.privateSites }); download(`tab-shelf-for-ai-${today()}.md`, f.text, 'text/markdown'); toast(`File saved with ${plural(f.count, 'page')}. Give it to your AI, then paste its answer.`); }) }, '1. Get file'), h('button', { class: 'btn', onclick: () => { close(); answerBox(); } }, '2. Paste answer'))),
      h('div', { class: 'choice' }, h('div', {}, h('b', {}, ready ? `Sort automatically with ${where}` : 'Sort automatically'),
        h('div', {}, h('small', {}, ready
          ? `Sends the title, site and description of ${plural(safe.length, list || !unsorted.length ? 'page' : 'unsorted page')} to ${where}. Links, notes and page text are not sent.${skip ? ` ${skip} private left out.` : ''}`
          : 'Needs a free AI key. Add one in Settings.'))),
        ready ? h('button', { class: 'btn main', disabled: !safe.length, onclick: () => { close(); runAi(safe, opts); } }, 'Sort') : h('button', { class: 'btn main', onclick: () => attempt(send)({ type: 'page', name: 'settings.html#ai' }) }, 'Set up'))),
      h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Close')));
  });
}

function answerBox() {
  dialog('Paste the AI’s answer', (d, close) => {
    const area = h('textarea', { class: 'field', 'aria-label': 'Answer', placeholder: 'Paste the whole answer here' });
    const status = h('p', {}, 'Nothing changes until you press Apply.');
    const apply = h('button', { class: 'btn main', disabled: true }, 'Apply');
    let found;
    area.oninput = () => {
      const m = matchAnswer(parseAnswer(area.value), kept);
      found = m.found;
      apply.disabled = !found.size;
      const cats = new Set([...found.values()].map((r) => r.category).filter(Boolean));
      status.textContent = found.size ? `Will update ${plural(found.size, 'page')} in ${cats.size} ${cats.size === 1 ? 'category' : 'categories'}.${m.unknown ? ` ${m.unknown} not recognised and ignored.` : ''}` : 'No list found yet. Ask the AI to answer in the JSON form described in the file.';
    };
    apply.onclick = () => { close(); attempt(async () => { await applyRows(found); await load(); toast(`${plural(found.size, 'page')} organised.`); })(); };
    d.append(area, status, h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Cancel'), apply));
  });
}

function runAi(list, opts) {
  const stop = new AbortController();
  const box = dialog('Sorting your tabs', (d, close) => {
    const status = h('p', { role: 'status' }, `0 of ${list.length}`);
    const btn = h('button', { class: 'btn', onclick: close }, 'Stop');
    d.append(status, h('div', { class: 'end' }, btn));
    organise(list, {
      ai: opts.ai, signal: stop.signal,
      categories: [...new Set(items.map((i) => i.category).filter(Boolean))],
      onStep: (n, of, extraText) => (status.textContent = `${n} of ${of}. ${extraText || ''}`),
      onRows: applyRows
    }).then((r) => { status.textContent = `Done. ${plural(r.changed, 'page')} organised.${r.missed ? ` ${r.missed} got no usable answer, so they stay as they were.` : ''}`; },
      (e) => { status.textContent = e.name === 'AbortError' ? 'Stopped.' : `${e.message} Anything already sorted is kept.`; })
      .finally(() => { btn.textContent = 'Close'; load().catch(() => {}); });
  });
  box.addEventListener('close', () => stop.abort());
}

// ---------- Start ----------

palette({
  pages: () => items, open: (p, how) => attempt(open)([p], how),
  actions: [
    { icon: 'sort', label: 'Organise', run: () => organiseBox() }, { icon: 'down', label: 'Export', run: () => fileBox(shown, 'what is showing') }, { icon: 'undo', label: 'Undo the last store', run: () => attempt(undo)() },
    { icon: 'archive', label: 'Show archived pages', run: () => pick('archived') }, { icon: 'all', label: 'Show everything', run: () => pick('all') }
  ]
});
window.addEventListener('hashchange', () => pick(location.hash === '#archived' ? 'archived' : 'all'));

const busyWith = () => document.querySelector('dialog[open], .menu');
let missed = false;
onChange((what) => { if (what !== 'shelf') return; if (busyWith()) missed = true; else load(); });
window.addEventListener('dialog-closed', () => { if (missed) { missed = false; load(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden && missed && !busyWith()) { missed = false; load(); } });
document.addEventListener('keydown', (e) => {
  if (busyWith() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox') return;
  if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && shown.length) { e.preventDefault(); shown.forEach((i) => picked.add(i.key)); render(true); }
  if (!picked.size) return;
  if (e.key === 'Escape') { picked.clear(); render(true); }
  if (e.key === 'Delete') remove(chosen());
});
await load();

await weekly();
const failed = await kvGet('backupError');
if (failed) toast(`Your weekly backup could not be saved: ${failed.message}`, { label: 'Fix in Settings', run: () => { location.href = 'settings.html#backup'; } });
