import test from 'node:test';
import assert from 'node:assert/strict';
import { isSavable, hostOf, pageKey, idOf, shareableUrl, isPrivate } from '../../extension/lib/url.js';

test('isSavable accepts web and file URLs and rejects browser schemes', () => {
  assert.equal(isSavable('https://example.com/path'), true);
  assert.equal(isSavable('file:///C:/docs/index.html'), true);
  assert.equal(isSavable('chrome://settings'), false);
  assert.equal(isSavable('about:blank'), false);
});

test('hostOf strips www, labels local files, and handles invalid input', () => {
  assert.equal(hostOf('https://www.example.com/a'), 'example.com');
  assert.equal(hostOf('file:///tmp/notes.html'), 'Local file');
  assert.equal(hostOf('not a url'), '');
});

test('pageKey normalizes tracking params, query order, and trailing slashes', () => {
  assert.equal(
    pageKey('https://www.example.com/post/?utm_source=x&fbclid=123&b=2&a=1'),
    'example.com/post?a=1&b=2'
  );
  assert.equal(pageKey('file:///C:/Docs/Page.HTML'), 'file:///c:/docs/page.html');
});

test('pageKey strips section fragments but keeps hash routes and hash-routed apps', () => {
  assert.equal(pageKey('https://example.com/doc#heading'), 'example.com/doc');
  assert.equal(pageKey('https://example.com/app#/inbox'), 'example.com/app#/inbox');
  assert.equal(pageKey('https://mail.google.com/mail/u/0/#starred'), 'mail.google.com/mail/u/0#starred');
});

test('pageKey normalizes YouTube, Amazon, Spotify, and Google Search links', () => {
  assert.equal(pageKey('https://youtu.be/dQw4w9WgXcQ?si=abc'), 'youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(pageKey('https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=30s'), 'youtube.com/watch?v=dQw4w9WgXcQ');
  assert.equal(
    pageKey('https://www.amazon.com/Item-Name/dp/b08n5wrwnw/ref=sr_1_1?qid=99'),
    'amazon.com/dp/B08N5WRWNW'
  );
  assert.equal(pageKey('https://open.spotify.com/track/123?si=xyz'), 'open.spotify.com/track/123');
  assert.equal(pageKey('https://www.google.com/search?q=tabs&oq=tabs'), 'google.com/search?q=tabs');
});

test('idOf returns a stable 11-character base-36 id', () => {
  const id = idOf('example.com/post');
  assert.equal(id, idOf('example.com/post'));
  assert.notEqual(id, idOf('example.com/other'));
  assert.match(id, /^[0-9a-z]{11}$/);
});

test('shareableUrl removes credentials, tracking params, secrets, and sensitive hashes', () => {
  assert.equal(
    shareableUrl('https://user:pass@example.com/cb?utm_medium=email&access_token=xyz&page=2#token=abc'),
    'https://example.com/cb?page=2'
  );
  assert.equal(shareableUrl('https://example.com/#/docs'), 'https://example.com/#/docs');
  assert.equal(shareableUrl('https://example.com/#/auth?secret=1'), 'https://example.com/');
  assert.equal(shareableUrl('file:///C:/private.html'), '(local file)');
});

test('isPrivate matches domains, subdomains, and wildcard rules', () => {
  assert.equal(isPrivate('https://mail.example.com/inbox', ['example.com']), true);
  assert.equal(isPrivate('https://notexample.com/', ['example.com']), false);
  assert.equal(isPrivate('https://mybank.co.uk/login', ['*bank*']), true);
  assert.equal(isPrivate('https://wiki.internal.corp/home', ['*.internal.*']), true);
  assert.equal(isPrivate('https://news.ycombinator.com/', ['*bank*', '*.internal.*']), false);
});
