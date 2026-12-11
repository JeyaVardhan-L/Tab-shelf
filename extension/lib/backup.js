// Backup files: written from the Shelf every week, and by hand from Settings.
import { h, plural, confirmBox, toast } from './ui.js';
import { all, change, announce, kvGet, kvSet, settings } from './db.js';
import { backupFile, readBackup, mergeShelf, download, dayOf } from './files.js';

export async function backup(quiet) {
  const text = backupFile(await all('shelf'));
  const day = dayOf(Date.now());
  if (!quiet) download(`tab-shelf-backup-${day}.json`, text, 'application/json');
  else {
    // A data address, not a blob, so the download survives the toolbar menu closing.
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    for (let n = 0; n < bytes.length; n += 0x8000) bin += String.fromCharCode(...bytes.subarray(n, n + 0x8000));
    await chrome.downloads.download({ url: 'data:application/json;base64,' + btoa(bin), filename: `TabShelf backups/tab-shelf-backup-${day}.json`, conflictAction: 'overwrite', saveAs: false });
  }
  await kvSet('lastBackup', Date.now());
}

// Runs from the Shelf and the toolbar menu, so people who rarely open the Shelf still get one.
export async function weekly() {
  const last = await kvGet('lastBackup');
  if (!(await settings()).weeklyBackup || (last && Date.now() - last < 7 * 864e5)) return;
  if (!(await all('shelf')).length) return;
  await backup(true);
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
  confirmBox('Restore this backup?', `It adds ${plural(data.shelf.length, 'page')}. Pages you already have are combined, not repeated.`, 'Restore', async () => {
    for (let n = 0; n < data.shelf.length; n += 500) {
      const part = new Map();
      for (const r of data.shelf.slice(n, n + 500)) part.set(r.key, mergeShelf(part.get(r.key), r));
      await change('shelf', [...part.keys()], (old, k) => mergeShelf(old, part.get(k)));
    }
    announce('shelf');
    toast('Backup restored.');
    await done?.();
  });
}
