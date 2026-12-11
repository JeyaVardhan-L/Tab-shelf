import test from 'node:test';
import assert from 'node:assert/strict';
import { idOf } from '../../extension/lib/url.js';
import {
  dayOf,
  aiFile,
  csvFile,
  backupFile,
  readBackup,
  mergeShelf,
  parseAnswer,
  matchAnswer
} from '../../extension/lib/files.js';

test('dayOf formats local YYYY-MM-DD dates', () => {
  const t = new Date(2026, 4, 9, 14, 30).getTime();
  assert.equal(dayOf(t), '2026-05-09');
});

test('aiFile hides private sites and cleans exported links', () => {
  const t = new Date(2026, 11, 10, 9, 0).getTime();
  const items = [
    {
      key: 'example.com/article?id=1',
      url: 'https://example.com/article?id=1&utm_source=nl',
      title: 'Good Article',
      host: 'example.com',
      about: 'Short summary',
      note: 'Read later',
      saveCount: 2,
      buried: 0,
      lastSaved: t
    },
    {
      key: 'mybank.com/home',
      url: 'https://mybank.com/home',
      title: 'Bank',
      host: 'mybank.com',
      about: 'Balance',
      saveCount: 1,
      buried: 0,
      lastSaved: t - 1000
    }
  ];
  const res = aiFile(items, { privateSites: ['*bank*'], now: t });
  assert.equal(res.count, 1);
  assert.equal(res.hidden, 1);
  assert.match(res.text, /1 from private sites left out\./);
  assert.ok(res.text.includes(`[${idOf('example.com/article?id=1')}]`));
  assert.ok(res.text.includes('link: https://example.com/article?id=1'));
  assert.ok(!res.text.includes('mybank.com'));
});

test('csvFile escapes quotes, newlines, and spreadsheet formulas', () => {
  const t = new Date(2026, 11, 10, 9, 5).getTime();
  const csv = csvFile([
    {
      title: 'A, "B"',
      host: 'example.com',
      url: 'https://example.com/',
      about: '=CMD()',
      category: 'Work',
      note: 'Line 1\nLine 2',
      firstSaved: t,
      lastSaved: t,
      saveCount: 1,
      buried: 123
    }
  ]);
  assert.ok(csv.startsWith('\ufeffTitle,Site,Link,About,Category,Note,First stored,Last stored,Times stored,Where\r\n'));
  const row = csv.split('\r\n')[1];
  assert.ok(row.includes('"A, ""B"""'));
  assert.ok(row.includes("'=CMD()"));
  assert.ok(row.includes('"Line 1\nLine 2"'));
  assert.ok(row.endsWith(',1,Archived'));
});

test('backupFile and readBackup round-trip savable items and reject bad files', () => {
  const json = backupFile([
    {
      url: 'https://www.example.com/p?utm_source=x',
      title: 'Example',
      note: 'hi',
      fav: true,
      saveCount: 3,
      firstSaved: 100,
      lastSaved: 200
    },
    { url: 'chrome://settings', title: 'Settings' }
  ]);
  const { shelf } = readBackup(json);
  assert.equal(shelf.length, 1);
  assert.equal(shelf[0].key, 'example.com/p');
  assert.equal(shelf[0].host, 'example.com');
  assert.equal(shelf[0].fav, true);
  assert.equal(shelf[0].saveCount, 3);

  assert.throws(() => readBackup('{not json'), SyntaxError);
  assert.throws(() => readBackup(JSON.stringify({ app: 'other', shelf: [] })), /not a Tab Shelf backup/);
});

test('mergeShelf prefers newer metadata while keeping user-written fields', () => {
  const older = {
    key: 'k',
    url: 'https://a.com',
    title: 'Old',
    note: 'Keep me',
    category: 'Docs',
    aiSummary: '',
    fav: true,
    about: 'Old about',
    firstSaved: 100,
    lastSaved: 200,
    saveCount: 2
  };
  const newer = {
    key: 'k',
    url: 'https://a.com',
    title: 'New',
    note: '',
    category: '',
    aiSummary: 'Sum',
    fav: false,
    about: '',
    firstSaved: 150,
    lastSaved: 300,
    saveCount: 1
  };
  const merged = mergeShelf(older, newer);
  assert.equal(merged.title, 'New');
  assert.equal(merged.note, 'Keep me');
  assert.equal(merged.category, 'Docs');
  assert.equal(merged.aiSummary, 'Sum');
  assert.equal(merged.fav, true);
  assert.equal(merged.firstSaved, 100);
  assert.equal(merged.saveCount, 2);
});

test('parseAnswer extracts JSON from markdown fences, wrappers, and think blocks', () => {
  const fenced = `<think>reasoning</think>\n\`\`\`json\n[{"id": "[abc12345678]", "category": " Dev   Tools ", "summary": "Useful   reference"}]\n\`\`\``;
  assert.deepEqual(parseAnswer(fenced), [
    { id: 'abc12345678', category: 'Dev Tools', summary: 'Useful reference' }
  ]);

  const wrapped = 'Result: {"items": [{"id": 42, "category": "News", "summary": "Daily brief"}]}';
  assert.deepEqual(parseAnswer(wrapped), [
    { id: '42', category: 'News', summary: 'Daily brief' }
  ]);
  assert.deepEqual(parseAnswer('No JSON here.'), []);
});

test('matchAnswer maps known ids and counts unknown ids', () => {
  const item1 = { key: 'example.com/1' };
  const item2 = { key: 'example.com/2' };
  const rows = [
    { id: idOf(item1.key), category: 'Reading', summary: 'Nice post' },
    { id: idOf(item2.key), category: '', summary: '' },
    { id: 'unknown00000', category: 'Other', summary: 'Missing' }
  ];
  const { found, unknown } = matchAnswer(rows, [item1, item2]);
  assert.equal(unknown, 1);
  assert.equal(found.size, 1);
  assert.deepEqual(found.get(item1.key), rows[0]);
});
