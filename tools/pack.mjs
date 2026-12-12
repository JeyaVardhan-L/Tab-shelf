// Makes the Chrome Web Store upload: dist/tab-shelf-<version>.zip, with manifest.json at the top.
// The store gives the extension its own ID, so the fixed-ID "key" is left out of the upload.
// Run: node tools/pack.mjs   (plain Node 22, no packages)
import { readdirSync, readFileSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, crc32 } from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ext = join(root, 'extension');
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
delete manifest.key;

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const full = join(dir, name);
    if (name.startsWith('.') || name === 'Thumbs.db') continue;
    if (statSync(full).isDirectory()) walk(full);
    else files.push(relative(ext, full).split(sep).join('/'));
  }
})(ext);

// A small, standard zip writer: deflated entries, forward-slash paths, no extras.
const local = [], central = [];
let offset = 0;
const stamp = (() => { const d = new Date(); return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; })();
for (const name of files) {
  const raw = name === 'manifest.json' ? Buffer.from(JSON.stringify(manifest, null, 2) + '\n') : readFileSync(join(ext, name));
  const packed = deflateRawSync(raw, { level: 9 });
  const path = Buffer.from(name);
  const crc = crc32(raw);
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
  head.writeUInt16LE(stamp.time, 10); head.writeUInt16LE(stamp.date, 12); head.writeUInt32LE(crc, 14);
  head.writeUInt32LE(packed.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(path.length, 26);
  local.push(head, path, packed);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(8, 10);
  cen.writeUInt16LE(stamp.time, 12); cen.writeUInt16LE(stamp.date, 14); cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(packed.length, 20); cen.writeUInt32LE(raw.length, 24); cen.writeUInt16LE(path.length, 28); cen.writeUInt32LE(offset, 42);
  central.push(cen, path);
  offset += head.length + path.length + packed.length;
}
const cenSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);

mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', `tab-shelf-${manifest.version}.zip`);
writeFileSync(out, Buffer.concat([...local, ...central, end]));
console.log(`${relative(root, out)}: ${files.length} files, ${Math.round(statSync(out).size / 1024)} KB, no key`);
