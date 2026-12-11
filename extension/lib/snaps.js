// Snaps: every window and tab at one moment, kept as a bookmark folder.
// Chrome syncs bookmarks with your Google account, so a snap made here can be opened on another computer.
//
// Other bookmarks / Tab Shelf snaps / <snap> / Window 1 / [Group: name (colour) /] tabs
// A pinned tab's title starts with the pin sign.

export const ROOT = 'Tab Shelf snaps';
const PIN = '\u{1F4CC} ';
const COLOURS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
const GROUP = /^Group: (.*) \((grey|blue|red|yellow|green|pink|purple|cyan|orange)\)$/;
const keepable = (url) => /^(https?|file|ftp):/i.test(url || '');

// Every folder called "Tab Shelf snaps". Two computers can each make one before they sync.
async function roots(make) {
  const found = (await chrome.bookmarks.search({ title: ROOT })).filter((n) => !n.url).sort((a, b) => a.dateAdded - b.dateAdded);
  if (found.length || !make) return found;
  const [top] = await chrome.bookmarks.getTree();
  const other = top.children.find((c) => c.folderType === 'other') || top.children[1] || top.children[0];
  return [await chrome.bookmarks.create({ parentId: other.id, title: ROOT })];
}

// What is open right now, window by window.
export async function capture() {
  const wins = (await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] })).filter((w) => !w.incognito);
  const focused = wins.find((w) => w.focused)?.id;
  wins.sort((a, b) => (b.id === focused) - (a.id === focused) || a.id - b.id);
  const names = new Map();
  if (chrome.tabGroups) for (const g of await chrome.tabGroups.query({})) names.set(g.id, { title: g.title || 'Group', color: COLOURS.includes(g.color) ? g.color : 'grey' });
  const out = [];
  for (const w of wins) {
    const tabs = w.tabs.map((t) => ({ url: t.url || t.pendingUrl, title: (t.title || t.url || '').slice(0, 250), pinned: t.pinned, group: t.groupId > -1 ? names.get(t.groupId) : null }))
      .filter((t) => keepable(t.url));
    if (tabs.length) out.push({ tabs });
  }
  return out;
}
export const fingerprint = (wins) => JSON.stringify(wins.map((w) => w.tabs.map((t) => [t.url, t.pinned, t.group?.title, t.group?.color])));

async function write(parentId, title, wins) {
  const snap = await chrome.bookmarks.create({ parentId, title, index: 0 });
  for (let i = 0; i < wins.length; i++) {
    const folder = await chrome.bookmarks.create({ parentId: snap.id, title: `Window ${i + 1}` });
    let group = null, groupKey = '';
    for (const t of wins[i].tabs) {
      const k = t.group ? t.group.title + '\n' + t.group.color : '';
      if (k !== groupKey) {
        groupKey = k;
        group = t.group ? await chrome.bookmarks.create({ parentId: folder.id, title: `Group: ${t.group.title} (${t.group.color})` }) : null;
      }
      await chrome.bookmarks.create({ parentId: (group || folder).id, title: (t.pinned ? PIN : '') + t.title, url: t.url });
    }
  }
  return snap;
}

function stamp(t = Date.now()) {
  return new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export async function snap({ device, label, auto }) {
  const wins = await capture();
  if (!wins.length) throw new Error('There are no web pages open to snap.');
  const [root] = await roots(true);
  const title = auto ? `Auto · ${device}` : `${label ? label + ' · ' : ''}${stamp()} · ${device}`;
  const made = await write(root.id, title, wins);
  if (auto) {
    // The new automatic snap is written before the old one is removed.
    for (const s of await list()) if (s.auto && s.device === device && s.id !== made.id) await chrome.bookmarks.removeTree(s.id).catch(() => {});
  }
  return { id: made.id, windows: wins.length, tabs: wins.reduce((n, w) => n + w.tabs.length, 0) };
}

// Reads a snap back from its bookmarks.
export async function read(id) {
  const [node] = await chrome.bookmarks.getSubTree(id);
  const wins = [];
  const tabOf = (b, group) => ({ url: b.url, title: b.title.startsWith(PIN) ? b.title.slice(PIN.length) : b.title, pinned: b.title.startsWith(PIN), group });
  const loose = [];
  for (const c of node.children || []) {
    if (c.url) { if (keepable(c.url)) loose.push(tabOf(c, null)); continue; }
    const tabs = [];
    for (const d of c.children || []) {
      if (d.url) { if (keepable(d.url)) tabs.push(tabOf(d, null)); continue; }
      const m = d.title.match(GROUP);
      const group = m ? { title: m[1], color: m[2] } : { title: d.title, color: 'grey' };
      for (const e of d.children || []) if (e.url && keepable(e.url)) tabs.push(tabOf(e, group));
    }
    if (tabs.length) wins.push({ tabs });
  }
  if (loose.length) wins.push({ tabs: loose });
  return { title: node.title, wins };
}

export async function list() {
  const out = [];
  for (const r of await roots(false)) {
    const [tree] = await chrome.bookmarks.getSubTree(r.id);
    for (const s of tree.children || []) {
      if (s.url) continue;
      let windows = 0, tabs = 0;
      const peek = [];
      const look = (c) => { if (c.url && peek.length < 3) peek.push(c.url); };
      for (const w of s.children || []) {
        if (w.url) { tabs++; look(w); continue; }
        const n = (w.children || []).reduce((k, c) => { if (c.url) { look(c); return k + 1; } (c.children || []).forEach(look); return k + (c.children || []).filter((x) => x.url).length; }, 0);
        if (n) { windows++; tabs += n; }
      }
      const auto = s.title.startsWith('Auto · ');
      const parts = s.title.split(' · ');
      out.push({ id: s.id, title: s.title, auto, device: auto ? s.title.slice(7) : parts.length > 1 ? parts[parts.length - 1] : '', made: s.dateAdded, windows, tabs, peek });
    }
  }
  return out.sort((a, b) => b.made - a.made);
}

export async function remove(id) { await chrome.bookmarks.removeTree(id); }

export async function clearAll() {
  for (const r of await roots(false)) await chrome.bookmarks.removeTree(r.id);
}

// Keeps the newest few snaps made by hand. Automatic ones are one per computer anyway.
export async function prune(keep) {
  const mine = (await list()).filter((s) => !s.auto);
  for (const s of mine.slice(keep)) await chrome.bookmarks.removeTree(s.id).catch(() => {});
}

// Puts tabs into named, coloured groups once a window is open.
export async function regroup(windowId, tabs, ids) {
  if (!chrome.tabGroups) return;
  const runs = [];
  tabs.forEach((t, i) => {
    if (!t.group || !ids[i] || t.pinned) return;
    const last = runs[runs.length - 1];
    if (last && last.key === t.group.title + t.group.color && last.end === i - 1) { last.ids.push(ids[i]); last.end = i; }
    else runs.push({ key: t.group.title + t.group.color, group: t.group, ids: [ids[i]], end: i });
  });
  const problems = [];
  for (const r of runs) {
    const gid = await chrome.tabs.group({ tabIds: r.ids, createProperties: { windowId } }).catch((e) => { problems.push(e.message); return null; });
    if (gid !== null) await chrome.tabGroups.update(gid, { title: r.group.title, color: r.group.color }).catch((e) => problems.push(e.message));
  }
  return { groups: runs.length, problems };
}
