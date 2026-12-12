// Backup files: written from the Shelf every week, and by hand from Settings.
import { h, plural, confirmBox, toast, send } from './ui.js';
import { all, change, announce, kvGet, kvSet, settings, saveSettings, DEFAULTS } from './db.js';
import { backupFile, readBackup, mergeShelf, download, dayOf } from './files.js';

const inPopup = () => location.pathname.endsWith('popup.html');

export async function backupText() {
  const { ai, ...rest } = await settings();
  const { key: _, ...aiSafe } = ai;
  const device = await send({ type: 'snaps' }).then((r) => r.device, () => '');
  return backupFile(await all('shelf'), { settings: { ...rest, ai: aiSafe }, device });
}

// Returns false when it chose not to try (the toolbar menu with a large Shelf); throws when Chrome refused.
export async function backup(quiet) {
  const text = await backupText();
  const day = dayOf(Date.now());
  try {
    if (!quiet) download(`tab-shelf-backup-${day}.json`, text, 'application/json');
    else if (inPopup()) {
      // The toolbar menu closes at any moment, so it hands over a data address, and only for a small file.
      const bytes = new TextEncoder().encode(text);
      if (bytes.length > 1.5e6) return false;
      let bin = '';
      for (let n = 0; n < bytes.length; n += 0x8000) bin += String.fromCharCode(...bytes.subarray(n, n + 0x8000));
      await chrome.downloads.download({ url: 'data:application/json;base64,' + btoa(bin), filename: `TabShelf backups/tab-shelf-backup-${day}.json`, conflictAction: 'overwrite', saveAs: false });
    } else {
      const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      await chrome.downloads.download({ url, filename: `TabShelf backups/tab-shelf-backup-${day}.json`, conflictAction: 'overwrite', saveAs: false });
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    }
  } catch (e) {
    await kvSet('backupError', { time: Date.now(), message: e.message || String(e) });
    throw e;
  }
  await kvSet('lastBackup', Date.now());
  await kvSet('backupError', null);
  return true;
}

// Runs from the Shelf and the toolbar menu, so people who rarely open the Shelf still get one.
export async function weekly() {
  const last = await kvGet('lastBackup');
  if (!(await settings()).weeklyBackup || (last && Date.now() - last < 7 * 864e5)) return;
  if (!(await all('shelf')).length) return;
  try { await backup(true); } catch { /* recorded in backupError, shown in Settings and on the Shelf */ }
}

function pickFile(accept) {
  return new Promise((res) => {
    const f = h('input', { type: 'file', accept });
    f.onchange = () => res(f.files[0]);
    f.addEventListener('cancel', () => res(null));
    f.click();
  });
}

// Asks for a file, shows what it holds, and merges it in on Restore. Calls done() afterwards.
export async function restore(done) {
  const file = await pickFile('.json');
  if (!file) return;
  let data;
  try { data = readBackup(await file.text()); } catch { throw new Error('That is not a Tab Shelf backup file.'); }
  if (!data.shelf.length && !data.settings) throw new Error('That backup has no pages in it.');
  const what = [data.shelf.length ? plural(data.shelf.length, 'page') : '', data.settings ? 'your settings' : ''].filter(Boolean).join(' and ');
  confirmBox('Restore this backup?', `It brings back ${what}. Pages you already have are combined, not repeated. Your AI key is never in a backup, so add it again in Settings if you use AI sorting.`, 'Restore', async () => {
    for (let n = 0; n < data.shelf.length; n += 500) {
      const part = new Map();
      for (const r of data.shelf.slice(n, n + 500)) part.set(r.key, mergeShelf(part.get(r.key), r));
      await change('shelf', [...part.keys()], (old, k) => mergeShelf(old, part.get(k)));
    }
    if (data.settings) {
      const cur = await settings();
      const pick = Object.fromEntries(Object.keys(DEFAULTS).filter((k) => k in data.settings && typeof data.settings[k] === typeof DEFAULTS[k]).map((k) => [k, data.settings[k]]));
      if (pick.ai) pick.ai = { ...Object.fromEntries(Object.keys(DEFAULTS.ai).filter((k) => k !== 'key' && typeof pick.ai[k] === typeof DEFAULTS.ai[k]).map((k) => [k, pick.ai[k]])), key: cur.ai.key };
      await saveSettings(pick);
    }
    if (data.device) await send({ type: 'rename', name: data.device }).catch(() => {});
    announce('shelf');
    toast('Backup restored.');
    await done?.();
  });
}
