import { h, speak, glyph, icon, tile, send, plural, segmented, wordsOf, settle, dayName, clock, pref, menu, confirmBox } from './lib/ui.js';
import { settings, saveSettings, kvGet, all } from './lib/db.js';
import { isSavable, pageKey } from './lib/url.js';
import { dayOf } from './lib/files.js';
import { weekly } from './lib/backup.js';

const opts = await settings();
const me = await chrome.windows.getCurrent();
const urlOf = (t) => t.url || t.pendingUrl || '';
const web = (t) => isSavable(urlOf(t));
const usable = (t) => web(t) && !(opts.keepPinned && t.pinned);

// What is open right now. Read again after every action, so the numbers never go stale.
let windows = [], every = [];
async function look() {
  windows = (await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })).filter((w) => !w.incognito);
  windows.sort((a, b) => (b.id === me.id) - (a.id === me.id));
  every = windows.flatMap((w) => w.tabs);
}
await look();

const picked = new Set();
const say = h('div', { class: 'pad', hidden: true });
const tell = (text, { bad, actions = [] } = {}) => {
  say.hidden = false;
  speak(text);
  say.replaceChildren(h('div', { class: 'say' + (bad ? ' bad' : '') }, h('span', {}, text),
    actions.length ? h('span', { class: 'two-acts' }, actions.map((a) => h('button', { onclick: a.run }, a.label))) : null));
};

let busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  refresh();
  try { await fn(); } catch (e) { tell(e.message, { bad: true }); }
  busy = false;
  await look();
  shelf = null;
  drawStore();
}
const toShelf = { label: 'Open Shelf', run: () => go('shelf.html') };
const undoIt = { label: 'Undo', run: () => run(async () => {
  tell('Bringing them back…');
  const r = await send({ type: 'undo' });
  tell(r.reopened ? `${plural(r.reopened, 'tab')} reopened.` : 'Undone.');
}) };
const save = (ids) => run(async () => {
  tell(`Storing ${plural(ids.length, 'tab')}…`);
  const r = await send({ type: 'save', tabIds: ids, close: close.checked });
  picked.clear();
  const bits = [`${plural(r.stored, 'page')} on the Shelf`];
  if (r.again) bits.push(`${r.again} already there, moved to today`);
  if (r.repeats) bits.push(`${plural(r.repeats, 'repeat')} merged`);
  if (r.kept) bits.push(`${r.kept} left open`);
  tell(bits.join(', ') + '.', { actions: [undoIt, toShelf] });
});

// ---------- Store ----------

const close = h('input', { type: 'checkbox', checked: opts.closeAfterSave, onchange: () => saveSettings({ closeAfterSave: close.checked }) });
const bigBtn = h('button', { class: 'btn main big' });
const oneBtn = h('button', { class: 'btn', title: 'Only the tab you are looking at' }, 'This tab');
const someBtn = h('button', { class: 'btn', title: 'Tick windows or tabs below first' });
const allBtn = h('button', { class: 'btn', title: 'Every tab in every window' });
const dupBtn = h('button', { class: 'btn line', title: 'Keeps one tab of each page' });
const napBtn = h('button', { class: 'btn line', title: 'Frees memory. Tabs stay in place and reload when clicked.' });
const wins = h('div', { class: 'wins' });
let syncs = [];
let now = {};

function drawStore() {
  const mine = (windows.find((w) => w.id === me.id)?.tabs || []).filter(usable);
  const current = every.find((t) => t.windowId === me.id && t.active);
  const total = every.filter(usable);
  const webTabs = every.filter(web);
  const repeats = webTabs.length - new Set(webTabs.map((t) => pageKey(urlOf(t)))).size;
  const sleepy = every.filter((t) => /^https?:/i.test(urlOf(t)) && !t.active && !t.discarded && !t.audible && !t.pinned);
  now = { mine, current, total, repeats, sleepy };
  const alive = new Set(total.map((t) => t.id));
  for (const id of picked) if (!alive.has(id)) picked.delete(id);

  bigBtn.replaceChildren(glyph('shelf'), mine.length ? `Store this window · ${plural(mine.length, 'tab')}` : 'No web pages in this window');
  bigBtn.onclick = () => save(mine.map((t) => t.id));
  oneBtn.onclick = () => save([current.id]);
  someBtn.onclick = () => save([...picked]);
  allBtn.textContent = `All windows · ${total.length}`;
  allBtn.onclick = () => save(total.map((t) => t.id));
  dupBtn.textContent = repeats ? `Close ${plural(repeats, 'repeat')}` : 'No repeats open';
  dupBtn.onclick = () => run(async () => {
    const r = await send({ type: 'closeRepeats' });
    tell(`${plural(r.closed, 'repeat')} closed.`, { actions: r.closed ? [undoIt] : [] });
  });
  napBtn.textContent = sleepy.length ? `Sleep ${plural(sleepy.length, 'other tab')}` : 'Nothing to sleep';
  napBtn.onclick = () => tell('Sleeping tabs reload when clicked. Half-typed text on them may be lost.', { actions: [{ label: 'Sleep them', run: () => run(async () => {
    tell('Putting tabs to sleep…');
    const r = await send({ type: 'sleep' });
    tell(`${plural(r.slept, 'tab')} asleep.`);
  }) }] });

  syncs = [];
  wins.replaceChildren(...windows.map(windowRow).filter(Boolean));
  refresh();
}

function refresh() {
  syncs.forEach((f) => f());
  const { mine = [], current, total = [], repeats, sleepy = [] } = now;
  someBtn.disabled = busy || !picked.size;
  someBtn.textContent = picked.size ? `Selected · ${picked.size}` : 'Selected';
  bigBtn.disabled = busy || !mine.length;
  oneBtn.disabled = busy || !current || !web(current);
  allBtn.disabled = busy || !total.length;
  dupBtn.disabled = busy || !repeats;
  napBtn.disabled = busy || !sleepy.length;
}

function windowRow(w, n) {
  const tabs = w.tabs.filter(usable);
  if (!tabs.length && w.id !== me.id) return null;
  const whole = h('input', { type: 'checkbox', disabled: !tabs.length, 'aria-label': 'Select every tab in this window', onchange: () => {
    for (const t of tabs) whole.checked ? picked.add(t.id) : picked.delete(t.id);
    refresh();
  } });
  syncs.push(() => {
    const c = tabs.filter((t) => picked.has(t.id)).length;
    whole.checked = c > 0 && c === tabs.length;
    whole.indeterminate = c > 0 && c < tabs.length;
  });
  const box = h('div', { class: 'tabs', hidden: true });
  let built = false;
  const more = h('button', { class: 'btn small plain', 'aria-expanded': 'false', disabled: !tabs.length, onclick: () => {
    if (!built) {
      built = true;
      for (const t of tabs) {
        const c = h('input', { type: 'checkbox', onchange: () => { c.checked ? picked.add(t.id) : picked.delete(t.id); refresh(); } });
        syncs.push(() => { c.checked = picked.has(t.id); });
        box.append(h('label', { title: t.title || urlOf(t) }, c, icon(urlOf(t)), h('span', { class: 'cut' }, t.title || urlOf(t))));
      }
    }
    box.hidden = !box.hidden;
    more.replaceChildren(box.hidden ? 'Show tabs' : 'Hide tabs');
    more.setAttribute('aria-expanded', String(!box.hidden));
    refresh();
  } }, 'Show tabs');
  const active = w.tabs.find((t) => t.active);
  const here = w.id === me.id;
  return h('div', { class: 'win' }, h('div', { class: 'head' },
    h('label', {}, whole, h('span', { class: 'cut' }, h('b', {}, here ? 'This window' : `Window ${n + 1}`), ` · ${tabs.length}${here ? '' : ' · ' + (active?.title || '')}`)), more), box);
}

const storePane = h('div', {}, h('div', { class: 'pad' }, bigBtn, h('div', { class: 'split' }, oneBtn, someBtn, allBtn),
  wins, h('label', { class: 'check' }, close, h('span', {}, 'Close the tabs after storing')),
  h('div', { class: 'caption', style: 'padding:12px 2px 6px' }, 'Tidy what is open'), h('div', { class: 'split two-up' }, dupBtn, napBtn)));

// ---------- Find ----------

let shelf = null, archived = [];
let hitAt = 0;
const hits = h('div', { class: 'hits', role: 'listbox', 'aria-label': 'Stored pages' });
const query = h('input', { class: 'field', type: 'search', placeholder: 'Search the pages you stored', 'aria-label': 'Search the pages you stored', spellcheck: false, oninput: settle(() => { hitAt = 0; drawHits(); }, 90) });
const openNow = () => new Set(every.map(urlOf).filter(isSavable).map(pageKey));

async function openHit(p, behind) {
  try {
    await send({ type: 'open', urls: [p.url], behind });
    if (!behind) window.close();
    else tell('Opened in the background.');
  } catch (e) { tell(e.message, { bad: true }); }
}
function drawHits() {
  if (!shelf) return;
  const words = wordsOf(query.value);
  const live = openNow();
  const match = (p) => words.every((w) => p.find.includes(w));
  const a = shelf.filter(match).slice(0, 60);
  const b = words.length ? archived.filter(match).slice(0, 30) : [];
  hits.replaceChildren();
  const row = (p, sub) => {
    const el = h('div', { class: 'hit', role: 'option', title: p.url, onclick: (e) => openHit(p, e.ctrlKey || e.metaKey), onauxclick: (e) => { if (e.button === 1) openHit(p, true); } },
      tile(p.url), h('div', {}, h('b', { class: 'cut' }, p.title || p.url), h('small', { class: 'cut' }, sub)),
      live.has(p.key) ? h('span', { class: 'badge line' }, h('span', { class: 'dot' }), 'Open') : null);
    el.page = p;
    return el;
  };
  if (a.length) hits.append(h('div', { class: 'caption' }, words.length ? 'On the Shelf' : 'Newest first'), ...a.map((i) => row(i, `${i.host} · ${dayOf(i.lastSaved) === dayOf(Date.now()) ? clock(i.lastSaved) : dayName(i.lastSaved)}${i.category ? ' · ' + i.category : ''}`)));
  if (b.length) hits.append(h('div', { class: 'caption' }, 'Archived'), ...b.map((p) => row(p, `${p.host} · archived ${dayName(p.buried)}`)));
  if (!a.length && !b.length) hits.append(h('div', { class: 'empty', style: 'padding:56px 20px' }, words.length ? 'Nothing matches. Try fewer words.' : 'Nothing stored yet. Store a window first.'));
  mark();
}
function mark() {
  const list = [...hits.querySelectorAll('.hit')];
  hitAt = Math.max(0, Math.min(hitAt, list.length - 1));
  list.forEach((el, i) => el.setAttribute('aria-selected', String(i === hitAt)));
  list[hitAt]?.scrollIntoView({ block: 'nearest' });
  return list[hitAt];
}
query.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); hitAt += e.key === 'ArrowDown' ? 1 : -1; mark(); }
  if (e.key === 'Enter') { drawHits(); const el = mark(); if (el) openHit(el.page, e.ctrlKey); }
});
const openPane = h('div', { hidden: true }, h('div', { class: 'pad' }, h('div', { class: 'seek' }, glyph('search'), query)), hits,
  h('div', { class: 'pad hint', style: 'padding-bottom:4px' }, h('kbd', {}, 'Enter'), ' opens  ', h('kbd', {}, 'Ctrl Enter'), ' opens behind'));

// ---------- Snaps ----------

const snapList = h('div', { class: 'snaps' });
const snapBtn = h('button', { class: 'btn main big', onclick: () => run(async () => {
  tell('Snapping…');
  const r = await send({ type: 'snap' });
  tell(`Snapped ${plural(r.windows, 'window')} and ${plural(r.tabs, 'tab')}.`);
  await drawSnaps();
}) });
const when = (t) => `${dayName(t)}, ${clock(t)}`;
const folder = (s) => h('span', { class: 'folder', 'aria-hidden': 'true' }, h('span', { class: 'back' }),
  ...(s.peek?.length ? s.peek : ['', '', '']).slice(0, 3).map((u) => h('span', { class: 'paper' }, u ? icon(u) : null)), h('span', { class: 'front' }));
async function openSnap(s, replace) {
  try {
    tell(`Opening ${plural(s.tabs, 'tab')}…`);
    await send({ type: 'openSnap', id: s.id, replace });
    window.close();
  } catch (e) { tell(e.message, { bad: true }); }
}
async function drawSnaps() {
  snapBtn.replaceChildren(glyph('snap'), `Snap all windows · ${plural(windows.length, 'window')}, ${plural(every.filter(web).length, 'tab')}`);
  const { list, device } = await send({ type: 'snaps' });
  snapList.replaceChildren(...(list.length ? list.map((s) => h('div', { class: 'snap' }, folder(s),
    h('div', { class: 'mid' }, h('b', { class: 'cut' }, s.auto ? (s.device === device ? 'This computer' : s.device) : s.title.split(' · ').slice(0, -1).join(' · ') || s.title),
      h('small', { class: 'cut' }, [s.auto ? 'Kept up to date' : s.device === device ? 'This computer' : s.device || 'Another computer', plural(s.windows, 'window'), plural(s.tabs, 'tab'), when(s.made)].join(' · '))),
    h('button', { class: 'btn small', onclick: () => openSnap(s, false) }, 'Open'),
    h('button', { class: 'btn small plain round', 'aria-label': 'More for this snap', onclick: (e) => menu(e.currentTarget, [
      { icon: 'window', label: 'Open and close my windows', run: () => confirmBox('Swap your windows for this snap?', 'Your current windows are snapped first, so you can get them back. Then they close.', 'Swap', () => openSnap(s, true)) },
      { icon: 'trash', label: 'Delete snap', bad: true, run: () => confirmBox('Delete this snap?', 'It is removed from your bookmarks on every computer. This cannot be undone.', 'Delete', async () => { await send({ type: 'deleteSnap', id: s.id }); await drawSnaps(); }, true) }
    ]) }, glyph('more'))))
    : [h('div', { class: 'empty', style: 'padding:24px 12px' }, 'No snaps yet. Snap here, then open it on any computer signed in to the same Chrome account.')]));
}
const autoBox = h('input', { type: 'checkbox', checked: opts.autoSnap, onchange: () => run(async () => {
  await saveSettings({ autoSnap: autoBox.checked });
  if (autoBox.checked) { await send({ type: 'autoSnapNow' }); tell('Your snap now keeps itself up to date.'); }
  await drawSnaps();
}) });
const snapPane = h('div', { hidden: true }, h('div', { class: 'pad' }, snapBtn,
  h('label', { class: 'check' }, autoBox, h('span', {}, 'Keep my snap up to date automatically', h('div', { class: 'hint' }, 'Updates when your tabs settle and when you step away, so another computer gets your latest windows.'))),
  h('div', { class: 'caption', style: 'padding:12px 2px 6px' }, 'Your snaps'), snapList,
  h('p', { class: 'hint', style: 'margin:10px 2px 0' }, 'Snaps are bookmarks, so they sync to every computer using this Chrome account. ',
    h('a', { href: '#', onclick: (e) => { e.preventDefault(); go('settings.html#snaps'); } }, 'Snap settings'))));

async function show(which) {
  pref.set('popup', which);
  storePane.hidden = which !== 'store';
  openPane.hidden = which !== 'open';
  snapPane.hidden = which !== 'snaps';
  if (which === 'snaps') await drawSnaps().catch((e) => tell(e.message, { bad: true }));
  if (which === 'open') {
    query.focus();
    if (!shelf) {
      const kept = await all('shelf');
      for (const i of kept) i.find = [i.title, i.host, i.url, i.about, i.aiSummary, i.note, i.category].join(' ').toLowerCase();
      shelf = kept.filter((i) => !i.buried).sort((x, y) => (y.fav ? 1 : 0) - (x.fav ? 1 : 0) || y.lastSaved - x.lastSaved || x.order - y.order);
      archived = kept.filter((i) => i.buried).sort((x, y) => y.buried - x.buried);
    }
    if (!openPane.hidden) drawHits();
  }
}

// ---------- Frame ----------

async function go(name) { await send({ type: 'page', name }); window.close(); }
const first = pref.get('popup', 'store');
document.body.append(
  h('header', { class: 'strip' }, pref.get('art', 'on') === 'on' ? h('img', { src: 'art/cubes.webp', alt: '' }) : null, h('b', {}, 'Tab Shelf'), h('span', {}, `${plural(every.length, 'tab')} open in ${plural(windows.length, 'window')}`)),
  h('div', { class: 'pad' }, segmented('Mode', [['store', 'Store'], ['open', 'Find'], ['snaps', 'Snaps']], first === 'open' || first === 'snaps' ? first : 'store', show)),
  say, storePane, openPane, snapPane,
  h('footer', {},
    h('button', { class: 'btn small plain', onclick: () => go('shelf.html') }, glyph('shelf'), 'Shelf'),
    h('button', { class: 'btn small plain', onclick: () => go('shelf.html#archived') }, glyph('archive'), 'Archived'),
    h('button', { class: 'btn small plain', onclick: () => go('settings.html') }, glyph('gear'), 'Settings')));

// Tabs left open on another computer come first.
const away = await send({ type: 'elsewhere' }).catch(() => ({}));
const u = await kvGet('undo');
if (away.snap) {
  const s = away.snap;
  say.hidden = false;
  speak(`Continue from ${s.device}?`);
  say.replaceChildren(h('div', { class: 'say away' },
    h('span', {}, h('b', {}, `Continue from ${s.device}`), h('small', {}, away.text)),
    h('span', { class: 'two-acts' },
      h('button', { onclick: () => run(async () => { tell(`Opening ${plural(s.tabs, 'tab')}…`); await send({ type: 'openSnap', id: s.id, tidy: true }); window.close(); }) }, 'Open'),
      h('button', { onclick: () => send({ type: 'notNow', id: s.id }).then(() => { say.hidden = true; }, (e) => tell(e.message, { bad: true })) }, 'Not now'))));
} else if (u && Date.now() - u.time < 10 * 60000) tell(u.before.length ? `Last stored: ${plural(u.before.length, 'page')}.` : `Last closed: ${plural(u.closed.length, 'tab')}.`, { actions: [undoIt] });
drawStore();
await show(first === 'open' || first === 'snaps' ? first : 'store');
weekly().catch(() => {});
