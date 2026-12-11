import { h, toast, attempt, plural, segmented, pref, frame, confirmBox, send } from './lib/ui.js';
import { settings, saveSettings, count, clear } from './lib/db.js';
import { palette } from './lib/palette.js';
import { PROVIDERS, listModels, test, endpoint } from './lib/ai.js';

let s = await settings();
const keep = attempt(async (patch) => { s = await saveSettings(patch); });
const check = (key, label, hint) => {
  const c = h('input', { type: 'checkbox', checked: s[key], onchange: () => keep({ [key]: c.checked }) });
  return h('label', { class: 'check' }, c, h('span', {}, label, hint && h('div', { class: 'hint' }, hint)));
};

const sites = h('textarea', { class: 'field', style: 'min-height:170px', value: s.privateSites.join('\n'), spellcheck: false, 'aria-label': 'Private sites' });
const saveSites = attempt(async () => {
  const rules = [...new Set(sites.value.split('\n').map((x) => x.trim().toLowerCase()).filter(Boolean))];
  await keep({ privateSites: rules });
  toast('Saved.');
});

// ---------- AI ----------

const ai = s.ai;
const provider = h('select', { class: 'field' }, Object.entries(PROVIDERS).map(([k, p]) => h('option', { value: k }, p.name)));
provider.value = ai.provider;
const base = h('input', { class: 'field', value: ai.baseUrl, spellcheck: false, placeholder: 'https://…/v1' });
const key = h('input', { class: 'field', type: 'password', value: ai.key, autocomplete: 'off', placeholder: 'Paste your key' });
const model = h('select', { class: 'field' }, ai.model ? h('option', { value: ai.model }, ai.model) : h('option', { value: '' }, 'Press "Load models"'));
const on = h('input', { type: 'checkbox', checked: ai.on, onchange: () => keep({ ai: { on: on.checked } }) });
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
  model.replaceChildren(h('option', { value: '' }, 'Press "Load models"'));
  drawProvider();
  keep({ ai: form() });
};
base.onchange = key.onchange = model.onchange = () => keep({ ai: form() });
drawProvider();

const work = (label, fn) => attempt(async () => {
  status.textContent = label;
  try { endpoint(form(), ''); await fn(); } catch (e) { status.textContent = e.message?.includes('Invalid URL') ? 'That address is not valid.' : e.message; }
});
const load = work('Loading…', async () => {
  const ids = await listModels(form());
  if (!ids.length) throw new Error('No chat models were listed.');
  const keepModel = model.value;
  model.replaceChildren(h('option', { value: '' }, 'Choose a model'), ...ids.map((id) => h('option', { value: id }, id)));
  if (ids.includes(keepModel)) model.value = keepModel;
  status.textContent = `${plural(ids.length, 'model')} found. Choose one, then press Test.`;
});
const tryIt = work('Testing…', async () => {
  if (!model.value) throw new Error('Choose a model first.');
  await test(form());
  await keep({ ai: { ...form(), on: true } });
  on.checked = true;
  status.textContent = 'It works. "Sort automatically" is now available under Organise on the Shelf.';
});

// Earlier versions copied Chrome's history here. Nothing uses that copy any more, so it is yours to delete.
const oldHistory = h('section', { class: 'panel', hidden: true });
async function drawOld() {
  const n = await count('grave');
  oldHistory.hidden = !n;
  oldHistory.replaceChildren(h('h2', {}, 'Old history copy'), h('p', { class: 'hint' }, `An earlier version copied ${plural(n, 'page')} from Chrome’s history. Nothing uses it now. Deleting it does not touch Chrome’s own history or your stored pages.`),
    h('div', { class: 'end' }, h('button', { class: 'btn line bad', onclick: () => confirmBox('Delete the old history copy?', `${plural(n, 'page')} will be removed. This cannot be undone.`, 'Delete', async () => { await clear('grave'); await drawOld(); toast('Deleted.'); }, true) }, 'Delete copy')));
}
await drawOld();

// Snaps live in bookmarks, so they reach every computer with this Chrome account.
const snapPanel = h('section', { class: 'panel', id: 'snaps' });
async function drawSnapPanel() {
  const { list, device } = await send({ type: 'snaps' });
  const name = h('input', { class: 'field', value: device, maxLength: 40, 'aria-label': 'This computer' });
  const auto = h('input', { type: 'checkbox', checked: s.autoSnap, onchange: async () => { await keep({ autoSnap: auto.checked }); if (auto.checked) await send({ type: 'autoSnapNow' }).catch(() => {}); drawSnapPanel(); } });
  const keepN = h('select', { class: 'field', 'aria-label': 'Snaps to keep', onchange: () => keep({ keepSnaps: Number(keepN.value) }) }, [3, 5, 10, 20, 50].map((n) => h('option', { value: n }, `Keep the newest ${n}`)));
  keepN.value = String(s.keepSnaps);
  snapPanel.replaceChildren(h('h2', {}, 'Snaps'),
    h('p', { class: 'hint' }, 'A snap keeps every window and tab as a bookmark folder called "Tab Shelf snaps". With bookmarks sync on, it appears on every computer signed in to this Chrome account.'),
    h('div', { class: 'two' }, 'This computer', h('div', { style: 'display:flex;gap:8px' }, name, h('button', { class: 'btn', onclick: attempt(async () => { await send({ type: 'rename', name: name.value }); toast('Saved.'); drawSnapPanel(); }) }, 'Save')),
      'Keep', keepN),
    h('label', { class: 'check' }, auto, h('span', {}, 'Keep a snap of this computer up to date', h('div', { class: 'hint' }, 'Checked every minute, and only rewritten when your tabs changed. Other computers then offer to continue from here when Chrome starts.'))),
    h('div', { class: 'hint', style: 'margin-top:8px' }, list.length ? `${plural(list.length, 'snap')} saved.` : 'No snaps yet.'),
    list.length ? h('div', { class: 'end' }, h('button', { class: 'btn line bad', onclick: () => confirmBox('Delete every snap?', `${plural(list.length, 'snap')} will be removed from your bookmarks on every computer. This cannot be undone.`, 'Delete all', async () => { await send({ type: 'clearSnaps' }); toast('Snaps deleted.'); drawSnapPanel(); }, true) }, 'Delete all snaps')) : '');
}
await drawSnapPanel().catch(() => {});

const { main } = frame({ page: 'settings', title: 'Settings' });
main.classList.add('panels');
const keys = [['Open the Tab Shelf menu', 'Alt+Shift+S'], ['Store this tab', 'Alt+Shift+D'], ['Open the Shelf', 'Alt+Shift+A'], ['Find and open from the address bar', 'ts, then space'], ['Quick find', 'Ctrl+K'], ['Search on a page', '/'], ['Open the first search result', 'Enter'], ['Select a range', 'Shift+click'], ['Delete what is selected', 'Delete']];
main.append(...[
  h('section', { class: 'panel' }, h('h2', {}, 'Look'),
    h('div', { class: 'two', style: 'margin:4px 0' }, 'Artwork', h('div', {}, segmented('Artwork', [['on', 'Show'], ['off', 'Hide']], pref.get('art', 'on'), (v) => pref.set('art', v))),
      'Motion', h('div', {}, segmented('Motion', [['on', 'On'], ['off', 'Off']], document.documentElement.dataset.motion, (v) => { pref.set('motion', v); document.documentElement.dataset.motion = v; })))),
  h('section', { class: 'panel' }, h('h2', {}, 'Storing tabs'),
    check('keepPinned', 'Leave pinned tabs alone'),
    check('keepAudible', 'Keep tabs open while they are playing sound'),
    check('weeklyBackup', 'Save a backup file every week', 'Goes to Downloads, in "TabShelf backups". Removing the extension deletes your Shelf, so this is your safety copy.')),
  snapPanel,
  oldHistory,
  h('section', { class: 'panel' }, h('h2', {}, 'Private sites'),
    h('p', { class: 'hint' }, 'One per line. Use * for "anything", as in *bank*. These are never read for descriptions, and never put in AI files or sent to an AI. You can still store them on the Shelf.'),
    sites, h('div', { class: 'end' }, h('button', { class: 'btn main', onclick: saveSites }, 'Save list'))),
  h('section', { class: 'panel' }, h('h2', {}, 'Shortcuts'), h('div', { class: 'keys' }, keys.flatMap(([a, b]) => [h('span', {}, a), h('kbd', {}, b)])),
    h('p', { class: 'hint' }, 'Change the Alt ones at chrome://extensions/shortcuts.')),
  h('section', { class: 'panel', id: 'ai' }, h('h2', {}, 'AI sorting (optional)'),
    h('p', { class: 'hint' }, 'Runs only when you press Sort. It sends the title, site and description of each page to the service below, and these can be personal. Your key is kept in this Chrome profile, not encrypted.'),
    h('label', { class: 'check' }, on, 'Allow AI sorting'),
    h('div', { class: 'two' }, 'Service', provider, 'Address', base, 'Key', h('div', {}, key, keyLink), 'Model', model),
    h('div', { class: 'end' }, h('button', { class: 'btn', onclick: load }, 'Load models'), h('button', { class: 'btn main', onclick: tryIt }, 'Test')), status)]);
palette({});
if (location.hash === '#ai') document.getElementById('ai').scrollIntoView();
