// Storage. Everything lives in this Chrome profile, nothing is uploaded.
let opening;

function open() {
  opening ||= new Promise((resolve, reject) => {
    const r = indexedDB.open('tabshelf', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('shelf', { keyPath: 'key' });
      r.result.createObjectStore('grave', { keyPath: 'key' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      resolve(r.result);
    };
    r.onerror = () => { opening = null; reject(r.error); };
  });
  return opening;
}

const ask = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function all(store) { return ask((await open()).transaction(store).objectStore(store).getAll()); }
export async function get(store, key) { return ask((await open()).transaction(store).objectStore(store).get(key)); }
export async function count(store) { return ask((await open()).transaction(store).objectStore(store).count()); }

// Read, change and write back several records as one all-or-nothing step.
// fn(oldRecord | undefined, key) returns the new record, null to delete, or undefined to leave alone.
export async function change(store, keys, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const key of keys) {
      const r = os.get(key);
      r.onsuccess = () => {
        const next = fn(r.result, key);
        if (next === null) os.delete(key);
        else if (next !== undefined) os.put(next);
      };
    }
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('Storage step failed'));
  });
}

export async function clear(store) { return ask((await open()).transaction(store, 'readwrite').objectStore(store).clear()); }
export async function kvGet(key) { return ask((await open()).transaction('kv').objectStore('kv').get(key)); }
export async function kvSet(key, value) { return ask((await open()).transaction('kv', 'readwrite').objectStore('kv').put(value, key)); }

export const DEFAULTS = {
  closeAfterSave: true,
  keepPinned: true,
  keepAudible: true,
  weeklyBackup: true,
  autoSnap: false,
  keepSnaps: 10,
  privateSites: [
    '*bank*', 'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'mail.yahoo.com', 'web.whatsapp.com',
    'web.telegram.org', 'messages.google.com', 'accounts.google.com', 'paypal.com'
  ],
  ai: { on: false, provider: 'nvidia', baseUrl: 'https://integrate.api.nvidia.com/v1', key: '', model: '' }
};

export async function settings() {
  const { settings: s } = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...(s || {}), ai: { ...DEFAULTS.ai, ...(s?.ai || {}) } };
}

export async function saveSettings(patch) {
  const cur = await settings();
  const next = { ...cur, ...patch, ai: { ...cur.ai, ...(patch.ai || {}) } };
  await chrome.storage.local.set({ settings: next });
  return next;
}

// One channel per page: a page never hears its own announcements, only other pages'.
let channel;
const tune = () => (channel ||= new BroadcastChannel('tabshelf'));
export function announce(what) {
  try { tune().postMessage(what); } catch {}
}
export function onChange(fn) {
  tune().addEventListener('message', (e) => fn(e.data));
}
