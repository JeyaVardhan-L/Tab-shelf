import { h, glyph, toast, attempt, plural, segmented, pref, frame, confirmBox, send, dialog } from './lib/ui.js';
import { settings, saveSettings, count, clear, kvGet } from './lib/db.js';
import { palette } from './lib/palette.js';
import { PROVIDERS, listModels, test, endpoint } from './lib/ai.js';
import { backup, restore } from './lib/backup.js';

let s = await settings();
// Saves, says so quietly, and hands any error back to the caller so a control can be put back.
async function keep(patch, said = 'Saved.') {
  try { s = await saveSettings(patch); if (said) toast(said); } catch (e) { toast(e.message || String(e)); throw e; }
}
const check = (key, label, hint) => {
  const c = h('input', { type: 'checkbox', checked: s[key], onchange: () => keep({ [key]: c.checked }).catch(() => { c.checked = !c.checked; }) });
  return h('label', { class: 'check' }, c, h('span', {}, label, hint && h('div', { class: 'hint' }, hint)));
};
const section = (id, title, ...kids) => h('section', { class: 'panel', id }, h('h2', {}, title), ...kids);

// ---------- Site access ----------
// Descriptions come from reading each page as it is stored. That needs access to every site,
// which Chrome asks you for here and nowhere else.

const SITES = { origins: ['<all_urls>'] };
const readBox = h('input', { type: 'checkbox', checked: await chrome.permissions.contains(SITES), onchange: async () => {
  try {
    const ok = readBox.checked ? await chrome.permissions.request(SITES) : !(await chrome.permissions.remove(SITES));
    readBox.checked = ok;
    toast(ok ? 'Descriptions are on. New pages you store get a short description.' : 'Descriptions are off. Pages are stored with their title and address only.');
  } catch (e) { readBox.checked = !readBox.checked; toast(e.message); }
} });
const readCheck = h('label', { class: 'check' }, readBox, h('span', {}, 'Add a short description to each stored page',
  h('div', { class: 'hint' }, 'Reads the page summary when you store it, so search finds more. Chrome asks you to allow reading websites. Private sites below are never read.')));

// ---------- AI ----------

const ai = s.ai;
const provider = h('select', { class: 'field', 'aria-label': 'Service' }, Object.entries(PROVIDERS).map(([k, p]) => h('option', { value: k }, p.name)));
provider.value = ai.provider;
const base = h('input', { class: 'field', value: ai.baseUrl, spellcheck: false, placeholder: 'https://…/v1', 'aria-label': 'Address' });
const key = h('input', { class: 'field', type: 'password', value: ai.key, autocomplete: 'off', placeholder: 'Paste your key', 'aria-label': 'Key' });
const model = h('select', { class: 'field', 'aria-label': 'Model' }, ai.model ? h('option', { value: ai.model }, ai.model) : h('option', { value: '' }, 'Press "Load models" first'));
const on = h('input', { type: 'checkbox', checked: ai.on, onchange: () => keep({ ai: { on: on.checked } }).catch(() => { on.checked = !on.checked; }) });
const status = h('p', { class: 'hint', role: 'status' });
const keyLink = h('a', { target: '_blank', rel: 'noreferrer' });
const form = () => ({ provider: provider.value, baseUrl: base.value.trim(), key: key.value.trim(), model: model.value });
const drawProvider = () => {
  const p = PROVIDERS[provider.value];
  base.readOnly = provider.value !== 'custom';
  keyLink.hidden = !p.keys;
  keyLink.href = p.keys || '#';
  keyLink.textContent = `Get a free key from ${p.name}`;
};
provider.onchange = () => {
  base.value = PROVIDERS[provider.value].baseUrl;
  key.value = '';
  model.replaceChildren(h('option', { value: '' }, 'Press "Load models" first'));
  drawProvider();
  keep({ ai: form() }).catch(() => {});
};
base.onchange = key.onchange = model.onchange = () => keep({ ai: form() }).catch(() => {});
drawProvider();

const back = h('button', { class: 'btn', hidden: true, onclick: () => attempt(send)({ type: 'page', name: 'shelf.html' }) }, glyph('shelf'), 'Back to the Shelf');
const work = (label, fn) => attempt(async () => {
  status.textContent = label;
  try { endpoint(form(), ''); await fn(); } catch (e) { status.textContent = e.message?.includes('Invalid URL') ? 'That address is not valid.' : e.message; }
});
const load = work('Loading…', async () => {
  const ids = await listModels(form());
  if (!ids.length) throw new Error('No chat models were listed.');
  const was = model.value;
  model.replaceChildren(h('option', { value: '' }, 'Choose a model'), ...ids.map((id) => h('option', { value: id }, id)));
  if (ids.includes(was)) model.value = was;
  await keep({ ai: form() }, '');
  status.textContent = `${plural(ids.length, 'model')} found. Choose one, then press Test.`;
});
const tryIt = work('Testing…', async () => {
  if (!model.value) throw new Error('Choose a model first.');
  await test(form());
  await keep({ ai: { ...form(), on: true } }, '');
  on.checked = true;
  back.hidden = false;
  status.textContent = 'It works. "Sort automatically" is now under Organise on the Shelf.';
});

async function backupState() {
  const last = await kvGet('lastBackup');
  const err = await kvGet('backupError');
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return h('p', { class: 'hint' + (err ? ' bad-text' : '') }, err ? `The last backup failed (${when(err.time)}): ${err.message}. Press "Back up now".` : last ? `Last backup: ${when(last)}.` : 'No backup yet.');
}

// ---------- Old history copy ----------
// Earlier versions copied Chrome's history here. Nothing uses it now; this panel shows only while a copy is left.

const oldHistory = h('section', { class: 'panel', hidden: true });
async function drawOld() {
  const n = await count('grave');
  oldHistory.hidden = !n;
  oldHistory.replaceChildren(h('h2', {}, 'Old history copy'), h('p', { class: 'hint' }, `An earlier version copied ${plural(n, 'page')} from Chrome’s history. Nothing uses it now. Deleting it does not touch Chrome’s own history or your stored pages.`),
    h('div', { class: 'end' }, h('button', { class: 'btn line bad', onclick: () => confirmBox('Delete the old history copy?', `${plural(n, 'page')} will be removed. This cannot be undone.`, 'Delete', async () => { await clear('grave'); await drawOld(); toast('Deleted.'); }, true) }, 'Delete copy')));
}
await drawOld();

// ---------- Snaps ----------

const snapPanel = h('section', { class: 'panel', id: 'snaps' });
async function drawSnapPanel() {
  let list = [], device = '';
  try { ({ list, device } = await send({ type: 'snaps' })); } catch (e) {
    snapPanel.replaceChildren(h('h2', {}, 'Snaps'), h('p', { class: 'hint' }, `Snaps could not be read: ${e.message}`));
    return;
  }
  const name = h('input', { class: 'field', value: device, maxLength: 40, 'aria-label': 'This computer' });
  const rename = attempt(async () => { await send({ type: 'rename', name: name.value }); toast('Saved. Other computers will see this name.'); await drawSnapPanel(); });
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') rename(); });
  const auto = h('input', { type: 'checkbox', checked: s.autoSnap, onchange: attempt(async () => {
    await keep({ autoSnap: auto.checked }, '');
    if (auto.checked) await send({ type: 'autoSnapNow' }).catch((e) => toast(`Turned on. The first snap waits: ${e.message}`));
    toast(auto.checked ? 'Your snap now keeps itself up to date.' : 'Automatic snaps are off.');
    await drawSnapPanel();
  }) });
  const keepN = h('select', { class: 'field', 'aria-label': 'Snaps to keep', onchange: () => keep({ keepSnaps: Number(keepN.value) }).catch(() => {}) }, [3, 5, 10, 20, 50].map((n) => h('option', { value: n }, `The newest ${n}`)));
  keepN.value = String(s.keepSnaps);
  snapPanel.replaceChildren(h('h2', {}, 'Snaps'),
    h('p', { class: 'hint' }, 'A snap keeps every window and tab as a bookmark folder called "Tab Shelf snaps". With bookmark sync on, it appears on every computer signed in to this Chrome account. Open snaps from the toolbar menu.'),
    h('div', { class: 'two' }, 'This computer', h('div', { style: 'display:flex;gap:8px' }, name, h('button', { class: 'btn', onclick: rename }, 'Save')),
      'Snaps to keep', keepN),
    h('label', { class: 'check' }, auto, h('span', {}, 'Keep my snap up to date automatically', h('div', { class: 'hint' }, 'Updates two minutes after your tabs settle, at most every ten minutes, and straight away when you step away or lock the computer. Other computers then offer to continue from here.'))),
    h('div', { class: 'hint', style: 'margin-top:8px' }, list.length ? `${plural(list.length, 'snap')} saved.` : 'No snaps yet.'),
    list.length ? h('div', { class: 'end' }, h('button', { class: 'btn line bad', onclick: () => confirmBox('Delete every snap?', `${plural(list.length, 'snap')} will be removed from your bookmarks on every computer. This cannot be undone.`, 'Delete all', async () => { await send({ type: 'clearSnaps' }); toast('Snaps deleted.'); await drawSnapPanel(); }, true) }, 'Delete all snaps')) : '');
}
await drawSnapPanel();

// ---------- Page ----------

const { main } = frame({ page: 'settings', title: 'Settings' });
main.classList.add('panels');
const keys = [['Open the toolbar menu', 'Alt+Shift+S'], ['Store this tab', 'Alt+Shift+D'], ['Open the Shelf', 'Alt+Shift+A'], ['Find from the address bar', 'ts, then space'], ['Find a page or action', 'Ctrl+K'], ['Search the Shelf', '/'], ['Select everything showing', 'Ctrl+A'], ['Select a range', 'Shift+click'], ['Delete what is selected', 'Delete'], ['Clear the selection', 'Esc']];
main.append(...[
  section('look', 'Look',
    h('div', { class: 'two', style: 'margin:8px 0 0' }, 'Artwork', h('div', {}, segmented('Artwork', [['on', 'Show'], ['off', 'Hide']], pref.get('art', 'on'), (v) => { pref.set('art', v); toast('Saved. Shows next time a page opens.'); })),
      'Motion', h('div', {}, segmented('Motion', [['on', 'On'], ['off', 'Off']], document.documentElement.dataset.motion, (v) => { pref.set('motion', v); document.documentElement.dataset.motion = v; })))),
  section('storing', 'Storing tabs',
    check('closeAfterSave', 'Close tabs after storing them', 'The usual way to free memory. Undo brings them back.'),
    check('keepPinned', 'Leave pinned tabs alone'),
    check('keepAudible', 'Keep tabs open while they are playing sound'),
    readCheck),
  snapPanel,
  section('backup', 'Backup and restore',
    h('p', { class: 'hint' }, 'Your Shelf lives only in this Chrome profile. Removing the extension deletes it, so keep a backup.'),
    check('weeklyBackup', 'Save a backup every week', 'Goes to Downloads, in "TabShelf backups", as a new file named by date. Settings come along too, except your AI key.'),
    await backupState(),
    h('div', { class: 'end' },
      h('button', { class: 'btn', onclick: attempt(async () => { await restore(); }) }, 'Restore from a file'),
      h('button', { class: 'btn main', onclick: attempt(async () => { await backup(false); toast('Backup saved to Downloads.'); }) }, glyph('down'), 'Back up now'))),
  oldHistory,
  section('private', 'Private sites',
    h('p', { class: 'hint' }, 'One per line. Use * for "anything", as in *bank*. These are never read for descriptions, never put in AI files and never sent to an AI. You can still store them.'),
    (() => {
      const sites = h('textarea', { class: 'field', style: 'min-height:170px', value: s.privateSites.join('\n'), spellcheck: false, 'aria-label': 'Private sites' });
      const saveSites = () => keep({ privateSites: [...new Set(sites.value.split('\n').map((x) => x.trim().toLowerCase()).filter(Boolean))] }, 'Private sites saved.').catch(() => {});
      return [sites, h('div', { class: 'end' }, h('button', { class: 'btn main', onclick: saveSites }, 'Save list'))];
    })()),
  section('keys', 'Shortcuts', h('div', { class: 'keys' }, keys.flatMap(([a, b]) => [h('span', {}, a), h('kbd', {}, b)])),
    h('div', { class: 'end' }, h('button', { class: 'btn line', onclick: () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }) }, 'Change the Alt shortcuts'))),
  section('ai', 'AI sorting (optional)',
    h('p', { class: 'hint' }, 'Runs only when you press Sort. It sends the title, site and description of each page to the service below, and these can be personal. Your key is kept in this Chrome profile, not encrypted.'),
    h('label', { class: 'check' }, on, 'Allow AI sorting'),
    h('div', { class: 'two' }, 'Service', provider, 'Address', base, 'Key', h('div', {}, key, keyLink), 'Model', model),
    h('div', { class: 'end' }, back, h('button', { class: 'btn', onclick: load }, 'Load models'), h('button', { class: 'btn main', onclick: tryIt }, 'Test')), status)]);
palette({});

// ---------- First run ----------

async function welcome() {
  const { device } = await send({ type: 'snaps' }).catch(() => ({ device: '' }));
  dialog('Welcome to Tab Shelf', (d, close) => {
    const name = h('input', { class: 'field', value: device, maxLength: 40, 'aria-label': 'Name this computer' });
    const auto = h('input', { type: 'checkbox', checked: s.autoSnap });
    const shut = h('input', { type: 'checkbox', checked: s.closeAfterSave });
    const read = h('input', { type: 'checkbox', checked: false });
    const done = attempt(async () => {
      if (read.checked) await chrome.permissions.request(SITES).catch(() => false);
      await saveSettings({ autoSnap: auto.checked, closeAfterSave: shut.checked });
      if (name.value.trim() && name.value.trim() !== device) await send({ type: 'rename', name: name.value });
      if (auto.checked) await send({ type: 'autoSnapNow' }).catch(() => {});
      close();
      await send({ type: 'page', name: 'shelf.html' });
    });
    d.classList.add('welcome');
    d.append(h('p', {}, 'Three quick choices. You can change any of them here later.'), h('div', { class: 'steps' },
      h('label', { class: 'step' }, h('b', {}, '1. Name this computer'), h('span', { class: 'hint' }, 'Your other computers show this name when they offer to continue your tabs.'), name),
      h('div', { class: 'step' }, h('b', {}, '2. Storing tabs'),
        h('label', { class: 'check' }, shut, h('span', {}, 'Close tabs after storing them', h('div', { class: 'hint' }, 'Frees memory straight away. Undo brings them back.'))),
        h('label', { class: 'check' }, read, h('span', {}, 'Add short descriptions', h('div', { class: 'hint' }, 'Chrome will ask to let Tab Shelf read websites. Optional.')))),
      h('div', { class: 'step' }, h('b', {}, '3. Moving between computers'),
        h('label', { class: 'check' }, auto, h('span', {}, 'Keep my snap up to date automatically', h('div', { class: 'hint' }, 'Your windows travel through Chrome bookmark sync, so another computer can open them.'))))),
      h('div', { class: 'end' }, h('button', { class: 'btn', onclick: close }, 'Skip'), h('button', { class: 'btn main', onclick: done }, 'Done, open my Shelf')));
  });
  history.replaceState(null, '', location.pathname);
}

// Arriving at a section: scroll to it and light it up briefly.
function arrive() {
  const id = location.hash.slice(1);
  if (id === 'welcome') return welcome();
  const el = id && document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: 'start' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
window.addEventListener('hashchange', arrive);
arrive();
