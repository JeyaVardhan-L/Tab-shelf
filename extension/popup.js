import { h, glyph, icon, tile, send, plural, segmented, wordsOf, settle, dayName, clock, pref } from './lib/ui.js';
import { settings, saveSettings, kvGet, all } from './lib/db.js';
import { menu, confirmBox } from './lib/ui.js';
import { isSavable, pageKey } from './lib/url.js';
import { dayOf } from './lib/files.js';

const opts = await settings();
const me = await chrome.windows.getCurrent();
const windows = (await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })).filter((w) => !w.incognito);
windows.sort((a, b) => (b.id === me.id) - (a.id === me.id));
const every = windows.flatMap((w) => w.tabs);
const urlOf = (t) => t.url || t.pendingUrl || '';
const web = (t) => isSavable(urlOf(t));
const usable = (t) => web(t) && !(opts.keepPinned && t.pinned);

const picked = new Set();
const say = h('div', { class: 'pad', hidden: true });
const tell = (text, { bad, action } = {}) => {
  say.hidden = false;
  say.replaceChildren(h('div', { class: 'say' + (bad ? ' bad' : ''), role: 'status' }, h('span', {}, text), action && h('button', { onclick: action.run }, action.label)));
};

// Once something has been stored or undone, the numbers below are out of date.
let busy = false;
let finished = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  refresh();
  try { await fn(); finished = true; } catch (e) { tell(e.message, { bad: true }); }
  busy = false;
  refresh();
}
const undoIt = { label: 'Undo', run: () => run(async () => {
  tell('Bringing them back…');
  const r = await send({ type: 'undo' });
  tell(r.reopened ? `${plural(r.reopened, 'tab')} reopened.` : 'Undone.');
}) };
const save = (ids) => run(async () => {
  tell(`Storing ${plural(ids.length, 'tab')}…`);
  const r = await send({ type: 'save', tabIds: ids, close: close.checked });
  const bits = [`${plural(r.stored, 'page')} on the Shelf`];
  if (r.again) bits.push(`${r.again} already there, moved to today`);
  if (r.repeats) bits.push(`${plural(r.repeats, 'repeat')} merged`);
  if (r.kept) bits.push(`${r.kept} left open`);
  tell(bits.join(', ') + '.', { action: undoIt });
});

// ---------- Store ----------

const mine = (windows.find((w) => w.id === me.id)?.tabs || []).filter(usable);
const current = every.find((t) => t.windowId === me.id && t.active);
const total = every.filter(usable);
const spare = (list) => list.length - new Set(list.map((t) => pageKey(urlOf(t)))).size;
const repeats = spare(every.filter(web));
const sleepy = every.filter((t) => /^https?:/i.test(urlOf(t)) && !t.active && !t.discarded && !t.audible && !t.pinned);

const close = h('input', { type: 'checkbox', checked: opts.closeAfterSave, onchange: () => saveSettings({ closeAfterSave: close.checked }) });
const bigBtn = h('button', { class: 'btn main big', onclick: () => save(mine.map((t) => t.id)) }, `Store this window (${plural(mine.length, 'tab')})`);
const oneBtn = h('button', { class: 'btn', onclick: () => save([current.id]) }, 'This tab');
const someBtn = h('button', { class: 'btn', onclick: () => save([...picked]) });
const allBtn = h('button', { class: 'btn', title: 'Every tab in every window', onclick: () => save(total.map((t) => t.id)) }, `All (${total.length})`);
const dupBtn = h('button', { class: 'btn line', title: 'Keeps one tab of each page', onclick: () => run(async () => {
  const r = await send({ type: 'closeRepeats' });
  tell(`${plural(r.closed, 'repeat')} closed.`, { action: r.closed ? undoIt : undefined });
}) }, `Close repeats (${repeats})`);
const napBtn = h('button', { class: 'btn line', onclick: () => tell('Sleeping tabs reload when clicked. Half-typed text there may be lost.', { action: { label: 'Sleep', run: () => run(async () => {
  tell('Putting tabs to sleep…');
  const r = await send({ type: 'sleep' });
  tell(`${plural(r.slept, 'tab')} asleep.`);
}) } }) }, `Sleep others (${sleepy.length})`);

const syncs = [];
function refresh() {
  syncs.forEach((f) => f());
  const off = busy || finished;
  someBtn.disabled = off || !picked.size;
  someBtn.textContent = `Ticked (${picked.size})`;
  bigBtn.disabled = off || !mine.length;
  oneBtn.disabled = off || !current || !web(current);
  allBtn.disabled = off || !total.length;
  dupBtn.disabled = off || !repeats;
  napBtn.disabled = off || !sleepy.length;
}

function windowRow(w, n) {
  const tabs = w.tabs.filter(usable);
  if (!tabs.length && w.id !== me.id) return null;
  const whole = h('input', { type: 'checkbox', disabled: !tabs.length, onchange: () => {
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
  const more = h('button', { class: 'btn small plain', 'aria-expanded': 'false', onclick: () => {
    if (!built) {
      built = true;
      for (const t of tabs) {
        const c = h('input', { type: 'checkbox', onchange: () => { c.checked ? picked.add(t.id) : picked.delete(t.id); refresh(); } });
        syncs.push(() => { c.checked = picked.has(t.id); });
        box.append(h('label', { title: t.title || urlOf(t) }, c, icon(urlOf(t)), h('span', { class: 'cut' }, t.title || urlOf(t))));
      }
    }
    box.hidden = !box.hidden;
    more.textContent = box.hidden ? 'Tabs' : 'Hide';
    more.setAttribute('aria-expanded', String(!box.hidden));
    refresh();
  } }, 'Tabs');
  const active = w.tabs.find((t) => t.active);
  const here = w.id === me.id;
  return h('div', { class: 'win' }, h('div', { class: 'head' },
    h('label', {}, whole, h('span', { class: 'cut' }, h('b', {}, here ? 'This window' : `Window ${n + 1}`), ` · ${tabs.length}${here ? '' : ' · ' + (active?.title || '')}`)), more), box);
}

const storePane = h('div', {}, h('div', { class: 'pad' }, bigBtn, h('div', { class: 'split' }, oneBtn, someBtn, allBtn),
  h('div', { class: 'wins' }, windows.map(windowRow).filter(Boolean)), h('div', { class: 'split two-up' }, dupBtn, napBtn),
  h('label', { class: 'check' }, close, h('span', {}, 'Close the tabs after storing'))));

// ---------- Open ----------

let shelf, grave;
let hitAt = 0;
const hits = h('div', { class: 'hits', role: 'listbox', 'aria-label': 'Stored pages' });
const query = h('input', { class: 'field', type: 'search', placeholder: 'Search the pages you keep', 'aria-label': 'Search the pages you keep', spellcheck: false, oninput: settle(() => { hitAt = 0; drawHits(); }, 90) });
const openNow = new Set(every.map(urlOf).filter(isSavable).map(pageKey));

async function openHit(p, behind) {
  try {
    await send({ type: 'open', urls: [p.url], behind });
    if (!behind) window.close();
    else tell('Opened in the background.');
  } catch (e) { tell(e.message, { bad: true }); }
}
function drawHits() {
  const words = wordsOf(query.value);
  const match = (p, text) => words.every((w) => text.includes(w));
  const a = shelf.filter((i) => match(i, i.find)).slice(0, 60);
  const b = words.length ? grave.filter((p) => match(p, p.find)).slice(0, 30) : [];
  hits.replaceChildren();
  const row = (p, sub) => {
    const el = h('div', { class: 'hit', role: 'option', title: p.url, onclick: (e) => openHit(p, e.ctrlKey || e.metaKey), onauxclick: (e) => { if (e.button === 1) openHit(p, true); } },
      tile(p.url), h('div', {}, h('b', { class: 'cut' }, p.title || p.url), h('small', { class: 'cut' }, sub)),
      openNow.has(p.key) ? h('span', { class: 'badge line' }, h('span', { class: 'dot' }), 'Open') : null);
    el.page = p;
    return el;
  };
  if (a.length) hits.append(h('div', { class: 'caption' }, 'Shelf'), ...a.map((i) => row(i, `${i.host} · ${dayOf(i.lastSaved) === dayOf(Date.now()) ? clock(i.lastSaved) : dayName(i.lastSaved)}${i.category ? ' · ' + i.category : ''}`)));
  if (b.length) hits.append(h('div', { class: 'caption' }, 'Graveyard'), ...b.map((p) => row(p, `${p.host} · put away ${dayName(p.buried)}`)));
  if (!a.length && !b.length) hits.append(h('div', { class: 'empty', style: 'padding:60px 20px' }, words.length ? 'Nothing matches.' : 'Nothing stored yet.'));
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
  if (e.key === 'Enter') { const el = mark(); if (el) openHit(el.page, e.ctrlKey); }
});
const openPane = h('div', { hidden: true }, h('div', { class: 'pad' }, h('div', { class: 'seek' }, glyph('search'), query)), hits, h('div', { class: 'pad hint', style: 'padding-bottom:10px' }, 'Enter opens, Ctrl+Enter keeps this open'));

// ---------- Snaps ----------

const snapList = h('div', { class: 'snaps' });
const snapBtn = h('button', { class: 'btn main big', onclick: () => run(async () => {
  tell('Snapping…');
  const r = await send({ type: 'snap' });
  tell(`Snapped ${plural(r.windows, 'window')} and ${plural(r.tabs, 'tab')}.`);
  await drawSnaps();
}) }, `Snap all windows (${plural(windows.length, 'window')}, ${plural(every.filter(web).length, 'tab')})`);
const when = (t) => `${dayName(t)}, ${clock(t)}`;
async function openSnap(s, replace) {
  try {
    tell(`Opening ${plural(s.tabs, 'tab')}…`);
    await send({ type: 'openSnap', id: s.id, replace });
    window.close();
  } catch (e) { tell(e.message, { bad: true }); }
}
async function drawSnaps() {
  const { list, device } = await send({ type: 'snaps' });
  snapList.replaceChildren(...(list.length ? list.map((s) => h('div', { class: 'snap' },
    h('div', { class: 'mid' }, h('b', { class: 'cut' }, s.auto ? `Kept up to date · ${s.device}` : s.title.split(' · ').slice(0, -1).join(' · ') || s.title),
      h('small', { class: 'cut' }, `${plural(s.windows, 'window')} · ${plural(s.tabs, 'tab')} · ${s.device === device ? 'this computer' : s.device || 'another computer'}${s.auto ? ' · ' + when(s.made) : ''}`)),
    h('button', { class: 'btn small', onclick: () => openSnap(s, false) }, 'Open'),
    h('button', { class: 'btn small plain round', 'aria-label': 'More for this snap', onclick: (e) => menu(e.currentTarget, [
      { icon: 'window', label: 'Open and close my windows', run: () => confirmBox('Swap your windows for this snap?', 'Your current windows are snapped first, so you can get them back. Then they close.', 'Swap', () => openSnap(s, true)) },
      { icon: 'trash', label: 'Delete snap', bad: true, run: () => confirmBox('Delete this snap?', 'It is removed from your bookmarks on every computer. This cannot be undone.', 'Delete', async () => { await send({ type: 'deleteSnap', id: s.id }); await drawSnaps(); }, true) }
    ]) }, glyph('more'))))
    : [h('div', { class: 'empty', style: 'padding:28px 12px' }, 'No snaps yet. Snap here, then open it on any computer signed in to the same Chrome account.')]));
}
const autoBox = h('input', { type: 'checkbox', checked: opts.autoSnap, onchange: () => run(async () => {
  await saveSettings({ autoSnap: autoBox.checked });
  if (autoBox.checked) { await send({ type: 'autoSnapNow' }); tell('This computer’s snap now keeps itself up to date.'); }
  await drawSnaps();
}) });
const snapPane = h('div', { hidden: true }, h('div', { class: 'pad' }, snapBtn,
  h('label', { class: 'check' }, autoBox, h('span', {}, 'Keep it up to date by itself', h('div', { class: 'hint' }, 'Checks every minute, so another computer always gets your latest tabs.'))),
  h('div', { class: 'caption', style: 'padding:14px 2px 6px' }, 'Your snaps'), snapList,
  h('p', { class: 'hint', style: 'margin:10px 2px' }, 'Snaps are kept as bookmarks, so they sync to every computer where you use this Chrome account.')));

async function show(which) {
  pref.set('popup', which);
  storePane.hidden = which !== 'store';
  openPane.hidden = which !== 'open';
  snapPane.hidden = which !== 'snaps';
  if (which === 'snaps') await drawSnaps().catch((e) => tell(e.message, { bad: true }));
  if (which === 'open') {
    if (!shelf) {
      const kept = await all('shelf');
      shelf = kept.filter((i) => !i.buried);
      grave = kept.filter((i) => i.buried);
      shelf.sort((x, y) => (y.fav ? 1 : 0) - (x.fav ? 1 : 0) || y.lastSaved - x.lastSaved || x.order - y.order);
      grave.sort((x, y) => y.buried - x.buried);
      for (const i of kept) i.find = [i.title, i.host, i.url, i.about, i.aiSummary, i.note, i.category].join(' ').toLowerCase();
    }
    drawHits();
    query.focus();
  }
}

// ---------- Frame ----------

async function go(name) { await send({ type: 'page', name }); window.close(); }
const first = pref.get('popup', 'store');
document.body.append(
  h('header', { class: 'strip' }, pref.get('art', 'on') === 'on' ? h('img', { src: 'art/cubes.webp', alt: '' }) : null, h('b', {}, 'Tab Shelf'), h('span', {}, `${plural(every.length, 'tab')} open`)),
  h('div', { class: 'pad' }, segmented('Mode', [['store', 'Store'], ['open', 'Open stored'], ['snaps', 'Snaps']], first, show)),
  say, storePane, openPane, snapPane,
  h('footer', {},
    h('button', { class: 'btn small plain', onclick: () => go('shelf.html') }, glyph('shelf'), 'Shelf'),
    h('button', { class: 'btn small plain', onclick: () => go('graveyard.html') }, glyph('grave'), 'Graveyard'),
    h('button', { class: 'btn small plain', onclick: () => go('settings.html') }, glyph('gear'), 'Settings')));

// Tabs left open on another computer come first.
const away = await send({ type: 'elsewhere' }).catch(() => ({}));
const u = await kvGet('undo');
if (away.snap) {
  const s = away.snap;
  say.hidden = false;
  say.replaceChildren(h('div', { class: 'say away', role: 'status' },
    h('span', {}, h('b', {}, `Continue from ${s.device}`), h('small', {}, away.text)),
    h('span', { class: 'two-acts' },
      h('button', { onclick: () => run(async () => { tell(`Opening ${plural(s.tabs, 'tab')}…`); await send({ type: 'openSnap', id: s.id, tidy: true }); window.close(); }) }, 'Open'),
      h('button', { onclick: async () => { await send({ type: 'notNow', id: s.id }); say.hidden = true; } }, 'Not now'))));
} else if (u && Date.now() - u.time < 10 * 60000) tell(u.before.length ? `Last stored: ${plural(u.before.length, 'page')}.` : `Last closed: ${plural(u.closed.length, 'tab')}.`, { action: undoIt });
refresh();
await show(first);
