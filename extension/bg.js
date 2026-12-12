import { pageKey, isSavable, hostOf, isPrivate } from './lib/url.js';
import { all, get, change, kvGet, kvSet, settings, announce } from './lib/db.js';
import { describePage } from './lib/describe.js';
import * as snaps from './lib/snaps.js';

const ownPage = (name) => chrome.runtime.getURL(name);

// ---------- Saving ----------

let queue = Promise.resolve();
const inTurn = (fn) => (queue = queue.then(fn, fn));

const within = (promise, ms, fallback) =>
  Promise.race([promise, new Promise((r) => setTimeout(() => r(fallback), ms))]);

async function eachLimited(list, limit, fn) {
  const items = [...list];
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (items.length) await fn(items.shift());
  }));
}

// Page descriptions need site access, which is optional and asked for in Settings.
const canRead = () => chrome.permissions.contains({ origins: ['<all_urls>'] }).catch(() => false);
async function describe(tab, rules) {
  if (tab.discarded || tab.status === 'unloaded' || !/^https?:/i.test(tab.url) || isPrivate(tab.url, rules)) return null;
  const run = chrome.scripting.executeScript({ target: { tabId: tab.id }, func: describePage })
    .then((r) => r?.[0]?.result || null, () => null);
  return within(run, 1500, null);
}

async function save({ tabIds, close }) {
  const opts = await settings();
  const got = (await Promise.all(tabIds.map((id) => chrome.tabs.get(id).catch(() => null)))).filter(Boolean);
  const tabs = [];
  let skipped = 0;
  for (const t of got) {
    const url = t.url || t.pendingUrl || '';
    if (isSavable(url) && !t.incognito) tabs.push({ ...t, url });
    else skipped++;
  }
  if (!tabs.length) return { ok: false, error: 'There are no web pages to store here.' };

  const info = new Map();
  if (await canRead()) await eachLimited(tabs, 8, async (t) => info.set(t.id, await describe(t, opts.privateSites)));

  const now = Date.now();
  const batch = now.toString(36);
  const windowOrder = [...new Set(tabs.map((t) => t.windowId))];
  const byKey = new Map();
  for (const t of tabs) {
    const key = pageKey(t.url);
    const d = info.get(t.id);
    const seen = byKey.get(key);
    if (seen && !(d?.about && !seen.d?.about)) continue;
    byKey.set(key, { t, d });
  }

  const before = [];
  let fresh = 0;
  await change('shelf', [...byKey.keys()], (old, key) => {
    before.push({ key, old: old || null });
    if (!old) fresh++;
    const { t, d } = byKey.get(key);
    const order = tabs.indexOf(t);
    return {
      note: '', category: '', aiSummary: '', fav: false, firstSaved: now, saveCount: 0, lastOpened: 0,
      ...old,
      key,
      url: t.url,
      title: (t.title || old?.title || d?.heading || hostOf(t.url)).slice(0, 300),
      host: hostOf(t.url),
      about: d?.about || old?.about || (d?.heading && d.heading !== t.title ? d.heading : ''),
      snippet: d?.snippet || old?.snippet || '',
      lastSaved: now,
      buried: 0,
      saveCount: (old?.saveCount || 0) + 1,
      batch,
      win: windowOrder.indexOf(t.windowId) + 1,
      wins: windowOrder.length,
      order
    };
  });

  // Only close what is confirmed to be in storage.
  const closed = [];
  let kept = 0;
  if (close) {
    const doomed = [];
    for (const t of tabs) {
      const key = pageKey(t.url);
      const live = await chrome.tabs.get(t.id).catch(() => null);
      if (!live) continue;
      if (pageKey(live.url || live.pendingUrl || '') !== key || (await get('shelf', key))?.batch !== batch ||
          (opts.keepPinned && live.pinned) || (opts.keepAudible && live.audible)) { kept++; continue; }
      doomed.push(live);
      closed.push({ id: live.id, url: t.url, windowId: live.windowId, index: live.index, pinned: live.pinned });
    }
    await kvSet('undo', { time: now, batch, before, closed });
    if (doomed.length) {
      // Never let the last Chrome window disappear.
      const dying = new Set(doomed.map((t) => t.id));
      const every = await chrome.tabs.query({});
      const survivors = every.filter((t) => !dying.has(t.id));
      if (!survivors.length) await chrome.tabs.create({ windowId: doomed[0].windowId, url: ownPage('shelf.html') });
      else await showShelf(doomed[0].windowId, dying);
      await Promise.all(doomed.map((t) => chrome.tabs.remove(t.id).catch(() => {})));
    }
  } else {
    await kvSet('undo', { time: now, batch, before, closed });
  }
  announce('shelf');
  return { ok: true, stored: byKey.size, fresh, repeats: tabs.length - byKey.size, again: byKey.size - fresh, closed: closed.length, kept, skipped };
}

// Leaves a Shelf tab behind in the window being emptied, reusing one if it is already there.
async function showShelf(windowId, dying) {
  const here = await chrome.tabs.query({ windowId });
  const shelf = here.find((t) => (t.url || '').startsWith(ownPage('shelf.html')));
  if (shelf) return chrome.tabs.update(shelf.id, { active: true });
  if (here.every((t) => dying.has(t.id)) || here.some((t) => t.active && dying.has(t.id))) {
    return chrome.tabs.create({ windowId, url: ownPage('shelf.html'), active: true });
  }
}

async function undo() {
  const u = await kvGet('undo');
  if (!u) return { ok: false, error: 'Nothing to undo.' };
  await kvSet('undo', null);
  const old = new Map(u.before.map((b) => [b.key, b.old]));
  await change('shelf', [...old.keys()], (cur, key) => {
    if (!cur || cur.batch !== u.batch) return undefined;
    const o = old.get(key);
    if (o) return { ...o, note: cur.note, category: cur.category, aiSummary: cur.aiSummary, fav: cur.fav };
    // A new page you already wrote on stays; only the store itself is undone.
    return cur.note || cur.category || cur.fav ? undefined : null;
  });
  // Windows that still exist get their tabs back in place, the rest are rebuilt.
  const groups = new Map();
  for (const c of u.closed) groups.set(c.windowId, [...(groups.get(c.windowId) || []), c]);
  for (const [windowId, list] of groups) {
    list.sort((a, b) => a.index - b.index);
    const alive = await chrome.windows.get(windowId).catch(() => null);
    const r = await openTabs({ urls: list.map((c) => c.url), pinned: list.map((c) => c.pinned), windowId: alive ? windowId : undefined, newWindow: !alive, asleep: list.length > 5, many: true, quiet: true });
    // Back where they were, left to right.
    if (alive && r.ok) for (const [n, id] of r.ids.entries()) if (id !== null) await chrome.tabs.move(id, { index: list[n].index }).catch(() => {});
  }
  announce('shelf');
  return { ok: true, reopened: u.closed.length };
}

// Stores a link without opening it.
async function saveLink(url, title) {
  if (!isSavable(url)) return { ok: false, error: 'That link cannot be stored.' };
  const now = Date.now();
  const key = pageKey(url);
  const batch = now.toString(36);
  const before = [];
  await change('shelf', [key], (old) => {
    before.push({ key, old: old || null });
    return { title: (title || hostOf(url) + decodePath(url)).slice(0, 300), about: '', snippet: '', note: '', category: '', aiSummary: '', fav: false, firstSaved: now, lastOpened: 0, ...old,
      key, url, host: hostOf(url), lastSaved: now, buried: 0, saveCount: (old?.saveCount || 0) + 1, batch, win: 1, wins: 1, order: 0 };
  });
  await kvSet('undo', { time: now, batch, before, closed: [] });
  announce('shelf');
  return { ok: true, stored: 1 };
}
function decodePath(url) {
  try { return decodeURIComponent(new URL(url).pathname); } catch { return ''; }
}

// ---------- Lighter tabs ----------

// Keeps one tab of each page: the one you are looking at, then a pinned one, then the most recent.
async function closeRepeats() {
  const best = new Map();
  const extra = [];
  const focused = (await chrome.windows.getLastFocused().catch(() => null))?.id;
  const rank = (t) => (t.active && t.windowId === focused ? 8 : 0) + (t.audible ? 4 : 0) + (t.pinned ? 2 : 0) + (t.active ? 1 : 0);
  for (const t of await chrome.tabs.query({})) {
    if (!isSavable(t.url) || t.incognito) continue;
    const key = pageKey(t.url);
    const b = best.get(key);
    if (!b) { best.set(key, t); continue; }
    const wins = rank(t) > rank(b) || (rank(t) === rank(b) && (t.lastAccessed || 0) > (b.lastAccessed || 0));
    extra.push(wins ? b : t);
    if (wins) best.set(key, t);
  }
  const doomed = extra.filter((t) => !t.audible && !t.pinned);
  if (doomed.length) {
    await kvSet('undo', { time: Date.now(), batch: '', before: [], closed: doomed.map((t) => ({ id: t.id, url: t.url, windowId: t.windowId, index: t.index, pinned: false })) });
    await Promise.all(doomed.map((t) => chrome.tabs.remove(t.id).catch(() => {})));
  }
  return { ok: true, closed: doomed.length };
}

async function sleepOthers() {
  let slept = 0;
  const list = (await chrome.tabs.query({ active: false, discarded: false, pinned: false, audible: false })).filter((t) => /^https?:/i.test(t.url || ''));
  await eachLimited(list, 6, async (t) => { if (await chrome.tabs.discard(t.id).catch(() => null)) slept++; });
  return { ok: true, slept };
}

// ---------- Opening ----------

function settled(tabId, ms) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(timer); resolve(); };
    const on = (id, change) => { if (id === tabId && (change.status === 'complete')) done(); };
    const timer = setTimeout(done, ms);
    chrome.tabs.onUpdated.addListener(on);
    chrome.tabs.get(tabId).then((t) => { if (t.status === 'complete' && !t.pendingUrl && t.url && t.url !== 'about:blank') done(); }, done);
  });
}

function titled(tabId, ms) {
  return new Promise((resolve) => {
    const done = () => { chrome.tabs.onUpdated.removeListener(on); clearTimeout(timer); resolve(); };
    const on = (id, c, t) => { if (id === tabId && (c.status === 'complete' || (t.url && t.title && t.title !== t.url && t.favIconUrl))) done(); };
    const timer = setTimeout(done, ms);
    chrome.tabs.onUpdated.addListener(on);
  });
}

async function openTabs({ urls, pinned = [], windowId, newWindow, asleep, behind, many, quiet, ordered }) {
  const list = urls.map((url, i) => ({ url, pinned: !!pinned[i], at: i })).filter((x) => isSavable(x.url));
  const ids = new Array(urls.length).fill(null);
  if (!list.length) return { ok: false, error: 'Nothing to open.' };
  let target = windowId;
  const markOpened = async () => {
    if (quiet) return;
    await change('shelf', [...new Set(list0.map((x) => pageKey(x.url)))], (old) => old && { ...old, lastOpened: Date.now() });
  };
  const list0 = [...list];
  const single = list.length === 1 && !newWindow && !asleep && !many;
  if (newWindow) {
    const first = list.shift();
    const w = await chrome.windows.create({ url: first.url, focused: true });
    target = w.id;
    ids[first.at] = w.tabs?.[0]?.id ?? null;
    if (first.pinned && w.tabs?.[0]) await chrome.tabs.update(w.tabs[0].id, { pinned: true });
  }
  if (single && !behind) {
    const key = pageKey(list[0].url);
    const already = (await chrome.tabs.query({})).find((t) => isSavable(t.url) && pageKey(t.url) === key);
    if (already) {
      await chrome.tabs.update(already.id, { active: true });
      await chrome.windows.update(already.windowId, { focused: true });
      await markOpened();
      return { ok: true, opened: 1, switched: true };
    }
  }
  // A few at a time, so opening 40 tabs doesn't stall the laptop.
  let opened = newWindow ? 1 : 0;
  await eachLimited(list, asleep ? 6 : 4, async (x) => {
    const t = await chrome.tabs.create({ url: x.url, windowId: target, active: single && !behind, pinned: x.pinned }).catch(() => null);
    if (!t) return;
    ids[x.at] = t.id;
    opened++;
    if (single) return;
    // A sleeping tab only needs its title and icon, so it is put to sleep as soon as it has them.
    await (asleep ? titled(t.id, 6000) : settled(t.id, 4000));
    if (asleep) {
      const live = await chrome.tabs.get(t.id).catch(() => null);
      if (live && !live.active && isSavable(live.url || live.pendingUrl)) {
        const slept = await chrome.tabs.discard(t.id).catch(() => null);
        if (slept?.id) ids[x.at] = slept.id;   // a sleeping tab can come back with a new id
      }
    }
  });
  // Tabs that loaded at different speeds are put back in their original order.
  if (ordered) for (const id of ids) if (id !== null) await chrome.tabs.move(id, { index: -1 }).catch(() => {});
  await markOpened();
  return { ok: true, opened, ids, windowId: target };
}

// ---------- Snaps ----------

async function device() {
  let name = await kvGet('device');
  if (!name) {
    const os = /Windows/.test(navigator.userAgent) ? 'Windows' : /Mac/.test(navigator.userAgent) ? 'Mac' : /CrOS/.test(navigator.userAgent) ? 'Chromebook' : 'Linux';
    name = `${os} ${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    await kvSet('device', name);
  }
  return name;
}

async function takeSnap({ label, auto } = {}) {
  const name = await device();
  if (auto) {
    const now = snaps.fingerprint(await snaps.capture());
    if (now === (await kvGet('autoSnapWas')) && (await snaps.list()).some((s) => s.auto && s.device === name)) return { ok: true, unchanged: true };
    const r = await snaps.snap({ device: name, auto: true });
    await kvSet('autoSnapWas', now);
    await kvSet('snappedAt', Date.now());
    return { ok: true, ...r };
  }
  const r = await snaps.snap({ device: name, label });
  await kvSet('snappedAt', Date.now());
  await snaps.prune((await settings()).keepSnaps);
  return { ok: true, ...r };
}

// ---------- Continue from another computer ----------
// When Chrome starts, the newest snap made on another computer since this one last snapped is offered once.
// The time this computer last snapped is fixed when Chrome starts, so a snap made here a minute later
// does not hide an offer whose bookmarks were still syncing in.

const OFFER = 'elsewhere';
async function since() {
  let { since: t } = await chrome.storage.session.get('since');
  if (t === undefined) { t = (await kvGet('snappedAt')) || 0; await chrome.storage.session.set({ since: t }); }
  return t;
}
async function elsewhere() {
  const name = await device();
  const t = await since();
  const done = (await kvGet('handled')) || [];
  const fresh = Date.now() - 14 * 864e5;
  // A computer you answered is quiet for the rest of this Chrome session: its auto snap is rewritten
  // every few minutes with a new id, and asking again each time would be nagging.
  const { quiet = {} } = await chrome.storage.session.get('quiet');
  const s = (await snaps.list()).find((x) => x.device && x.device !== name && x.tabs && x.made > t && x.made > fresh && !done.includes(x.id) && !quiet[x.device]);
  return s || null;
}
async function handled(id) {
  const done = (await kvGet('handled')) || [];
  await kvSet('handled', [id, ...done.filter((x) => x !== id)].slice(0, 50));
  const s = (await snaps.list()).find((x) => x.id === id);
  if (s?.device) {
    const { quiet = {} } = await chrome.storage.session.get('quiet');
    await chrome.storage.session.set({ quiet: { ...quiet, [s.device]: Date.now() } });
  }
  chrome.notifications?.clear(OFFER);
}
const offerText = (s) => `${s.windows} window${s.windows === 1 ? '' : 's'}, ${s.tabs} tab${s.tabs === 1 ? '' : 's'} · snapped ${new Date(s.made).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })}`;
async function offer() {
  const s = await elsewhere().catch(() => null);
  if (!s || !chrome.notifications || (await kvGet('offered')) === s.id) return;
  chrome.notifications.create(OFFER, {
    type: 'basic', iconUrl: 'icons/128.png', requireInteraction: true, priority: 2,
    title: `Continue from ${s.device}?`, message: offerText(s),
    buttons: [{ title: 'Open these windows' }, { title: 'Not now' }]
  }, () => kvSet('offered', s.id));
}
let offerTimer;
const offerSoon = () => { clearTimeout(offerTimer); offerTimer = setTimeout(offer, 4000); };
async function answerOffer(open) {
  const id = (await kvGet('offered')) || (await elsewhere().catch(() => null))?.id;
  chrome.notifications.clear(OFFER);
  if (!id) return;
  if (open) await openSnap({ id, tidy: true }).catch((e) => warn('Could not open that snap', e.message));
  else await handled(id);
}

// Opens a snap as new windows. With replace, the windows open now are snapped first, then closed.
// With tidy, windows holding nothing but new tab pages are closed afterwards.
async function openSnap({ id, replace, tidy }) {
  const { wins } = await snaps.read(id);
  if (!wins.length) return { ok: false, error: 'This snap has no pages in it.' };
  const now = (await chrome.windows.getAll({ windowTypes: ['normal'], populate: true })).filter((w) => !w.incognito);
  const blank = (t) => /^(chrome:\/\/(newtab|new-tab-page)\/?|about:blank|chrome-search:\/\/local-ntp)/i.test(t.url || t.pendingUrl || '') || !(t.url || t.pendingUrl);
  const old = replace ? now.map((w) => w.id) : tidy ? now.filter((w) => w.tabs.every(blank)).map((w) => w.id) : [];
  if (replace) await takeSnap({ label: 'Before opening a snap' }).catch(() => {});
  await handled(id);
  let opened = 0;
  for (const w of wins) {
    const r = await openTabs({ urls: w.tabs.map((t) => t.url), pinned: w.tabs.map((t) => t.pinned), newWindow: true, asleep: w.tabs.length > 3, many: true, quiet: true, ordered: true });
    if (!r.ok) continue;
    opened += r.opened;
    await snaps.regroup(r.windowId, w.tabs, r.ids);
  }
  if (!opened) return { ok: false, error: 'None of the pages could be opened.' };
  for (const wid of old) await chrome.windows.remove(wid).catch(() => {});
  return { ok: true, windows: wins.length, opened };
}

// Auto-snap waits until tabs have been still for two minutes, and rewrites at most every ten,
// unless the computer goes idle or locks: then it snaps straight away, so the latest tabs travel.
const STILL = 2 * 60000, GAP = 10 * 60000;
const touched = () => chrome.storage.session.set({ touched: Date.now() });
// When Chrome starts it is still reopening tabs, so the clock starts then, not at zero.
chrome.storage.session.get('touched').then(({ touched: t }) => { if (t === undefined) touched(); });
async function autoSnap(now) {
  if (!(await settings()).autoSnap) return;
  if (!now) {
    const { touched: t = 0 } = await chrome.storage.session.get('touched');
    const last = (await kvGet('snappedAt')) || 0;
    if (Date.now() - t < STILL || Date.now() - last < GAP) return;
  }
  await inTurn(() => takeSnap({ auto: true })).catch(() => {});
}
for (const ev of [chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onMoved, chrome.tabs.onAttached]) ev.addListener(touched);
chrome.tabs.onUpdated.addListener((id, c) => { if (c.url || c.pinned !== undefined || c.groupId !== undefined) touched(); });
chrome.idle?.setDetectionInterval(120);
chrome.idle?.onStateChanged.addListener((state) => { if (state !== 'active') autoSnap(true); });

// A notification for quick actions that have no page of their own, such as the right-click menu.
function warn(title, message) {
  chrome.notifications?.create('', { type: 'basic', iconUrl: 'icons/128.png', title, message: message || 'Please try again.' });
}

// ---------- Wiring ----------

async function openPage(name) {
  const url = ownPage(name);
  const bare = (u) => (u || '').split('#')[0].split('?')[0];
  const open = (await chrome.tabs.query({})).find((t) => bare(t.url) === bare(url));
  if (open) {
    await chrome.tabs.update(open.id, open.url === url ? { active: true } : { active: true, url });
    await chrome.windows.update(open.windowId, { focused: true });
  } else await chrome.tabs.create({ url });
  return { ok: true };
}

const actions = {
  save: (m) => inTurn(() => save(m)),
  undo: () => inTurn(undo),
  open: (m) => openTabs(m),
  page: (m) => openPage(m.name),
  closeRepeats: () => inTurn(closeRepeats),
  sleep: () => sleepOthers(),
  snap: (m) => inTurn(() => takeSnap({ label: m.label })),
  snaps: async () => ({ ok: true, list: await snaps.list(), device: await device() }),
  openSnap: (m) => openSnap(m),
  deleteSnap: async (m) => { await snaps.remove(m.id); return { ok: true }; },
  clearSnaps: async () => { await snaps.clearAll(); await kvSet('autoSnapWas', ''); return { ok: true }; },
  // The old name's auto snap would otherwise look like another computer, so it goes.
  rename: async (m) => {
    const name = String(m.name || '').replace(/·/g, '-').trim().slice(0, 40);
    if (!name) return { ok: false, error: 'Give this computer a name.' };
    const was = await device();
    if (was === name) return { ok: true };
    await kvSet('device', name);
    await kvSet('autoSnapWas', '');
    for (const s of await snaps.list()) if (s.auto && s.device === was) await snaps.remove(s.id).catch(() => {});
    if ((await settings()).autoSnap) await inTurn(() => takeSnap({ auto: true })).catch(() => {});
    return { ok: true };
  },
  autoSnapNow: () => inTurn(() => takeSnap({ auto: true })),
  canRead: async () => ({ ok: true, yes: await canRead() }),
  elsewhere: async () => { const s = await elsewhere(); return { ok: true, snap: s, text: s && offerText(s) }; },
  notNow: async (m) => { await handled(m.id); return { ok: true }; }
};

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(ownPage('')) || !actions[m?.type]) return false;
  actions[m.type](m).then(reply, (e) => reply({ ok: false, error: e?.message || String(e) }));
  return true;
});

async function setUp() {
  await chrome.storage.local.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
  await chrome.alarms.create('autosnap', { delayInMinutes: 1, periodInMinutes: 1 });
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: 'shelf', title: 'Open Shelf', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'archived', title: 'Show archived pages', contexts: ['action'] });
  chrome.contextMenus.create({ id: 'store-page', title: 'Store this page on the Shelf', contexts: ['page'], documentUrlPatterns: ['http://*/*', 'https://*/*'] });
  chrome.contextMenus.create({ id: 'store-link', title: 'Store this link on the Shelf', contexts: ['link'], targetUrlPatterns: ['http://*/*', 'https://*/*'] });
}
chrome.runtime.onInstalled.addListener(async (d) => {
  await setUp();
  if (d.reason === 'install') await openPage('settings.html#welcome');
  offerSoon();
});
chrome.runtime.onStartup.addListener(async () => { await setUp(); offerSoon(); });
// Snaps from other computers arrive as bookmarks, often a little after Chrome starts.
chrome.bookmarks.onCreated.addListener(offerSoon);
chrome.notifications?.onClicked.addListener((n) => { if (n === OFFER) answerOffer(true); });
chrome.notifications?.onButtonClicked.addListener((n, i) => { if (n === OFFER) answerOffer(i === 0); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'autosnap') autoSnap(); });
// Alarms can be lost when Chrome restores a session without a fresh start, so check on every wake.
chrome.alarms.get('autosnap').then((a) => { if (!a) chrome.alarms.create('autosnap', { delayInMinutes: 1, periodInMinutes: 1 }); });
chrome.contextMenus.onClicked.addListener((i, tab) => {
  if (i.menuItemId === 'store-page') inTurn(() => save({ tabIds: [tab.id], close: false })).then(tick, tick);
  else if (i.menuItemId === 'store-link') inTurn(() => saveLink(i.linkUrl, i.linkText || i.selectionText)).then(tick, tick);
  else openPage(i.menuItemId === 'archived' ? 'shelf.html#archived' : 'shelf.html');
});

// A short sign on the toolbar icon that it worked.
// A failure also says why, since there is no page open to show it.
let tickTimer;
async function tick(r) {
  await chrome.action.setBadgeBackgroundColor({ color: r?.ok ? '#171717' : '#e7000b' });
  await chrome.action.setBadgeText({ text: r?.ok ? '\u2713' : '!' });
  if (!r?.ok) warn('Not stored', r?.error || r?.message);
  clearTimeout(tickTimer);
  tickTimer = setTimeout(() => chrome.action.setBadgeText({ text: '' }), 1800);
}

// Type "ts" then a space in the address bar to find and open a stored page.
const xml = (s) => String(s).replace(/[\u0000-\u001f]/g, ' ').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]);
async function lookUp(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (s) => words.every((w) => s.toLowerCase().includes(w));
  const found = (await all('shelf')).filter((i) => has([i.title, i.url, i.about, i.note, i.category].join(' ')));
  found.sort((a, b) => !!a.buried - !!b.buried || b.lastSaved - a.lastSaved);
  return found.slice(0, 6).map((p) => ({ p, from: p.buried ? 'Archived' : 'Shelf' }));
}
chrome.omnibox.setDefaultSuggestion({ description: 'Search your Tab Shelf: type a few words from a title or site' });
chrome.omnibox.onInputChanged.addListener(async (text, suggest) => {
  const found = await lookUp(text);
  suggest(found.map(({ p, from }) => ({ content: p.url, description: `${xml((p.title || p.host).slice(0, 90))} <dim>${xml(p.host)} (${from})</dim>` })));
});
chrome.omnibox.onInputEntered.addListener(async (text, how) => {
  const url = isSavable(text) ? text : (await lookUp(text))[0]?.p.url;
  if (!url) return openPage('shelf.html?q=' + encodeURIComponent(text.trim()));
  await openTabs({ urls: [url], behind: how === 'newBackgroundTab' });
});
chrome.commands.onCommand.addListener((c) => { if (c === 'open-shelf') openPage('shelf.html');
  if (c === 'store-tab') chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(async ([t]) => {
    if (t) inTurn(async () => save({ tabIds: [t.id], close: (await settings()).closeAfterSave })).then(tick, tick);
  });
});
