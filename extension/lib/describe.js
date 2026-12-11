// Runs inside a page for a moment at save time and returns a short description of it.
// It must not use anything from outside itself: Chrome copies only this function into the page.
export function describePage() {
  const clean = (s, n) => {
    s = (s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;
  };
  const meta = (...names) => {
    for (const n of names) {
      const v = document.querySelector(`meta[name="${n}"],meta[property="${n}"]`)?.content?.trim();
      if (v) return v;
    }
    return '';
  };
  const text = (sel) => document.querySelector(sel)?.textContent?.trim() || '';
  const host = location.hostname.replace(/^www\./, '');

  // Single-page sites often leave the previous page's description behind.
  let stale = false;
  const declared = document.querySelector('link[rel="canonical"]')?.href || meta('og:url');
  if (declared) {
    try {
      const d = new URL(declared, location.href);
      const v = (u) => u.searchParams.get('v') || '';
      if (d.hostname.replace(/^www\.|^m\./, '') === host.replace(/^m\./, '') &&
          (d.pathname.replace(/\/$/, '') !== location.pathname.replace(/\/$/, '') || v(d) !== v(new URL(location.href)))) stale = true;
    } catch {}
  }

  const heading = clean(text('main h1, article h1, h1'), 140);
  let about = '';

  if (/(^|\.)youtube\.com$/.test(host) && location.pathname === '/watch') {
    const channel = clean(text('ytd-watch-metadata ytd-channel-name a, #owner #channel-name a'), 60);
    const info = clean(text('#description-inline-expander #attributed-snippet-text, #description-inline-expander yt-attributed-string'), 200);
    about = [channel && 'Video by ' + channel, info].filter(Boolean).join('. ');
  } else if (host === 'chatgpt.com' || host === 'chat.openai.com') {
    const q = clean(text('[data-message-author-role="user"]'), 200);
    if (q) about = 'You asked: ' + q;
  } else if (host === 'claude.ai') {
    const q = clean(text('[data-testid="user-message"]'), 200);
    if (q) about = 'You asked: ' + q;
  }

  if (!about && !stale) about = clean(meta('og:description', 'description', 'twitter:description'), 260);

  let snippet = '';
  const root = document.querySelector('article') || document.querySelector('main') || document.body;
  if (root) {
    let seen = 0;
    for (const p of root.querySelectorAll('p')) {
      if (++seen > 60 || snippet.length > 500) break;
      const t = (p.textContent || '').replace(/\s+/g, ' ').trim();
      if (t.length > 60 && !/cookie|subscribe|sign up|javascript/i.test(t.slice(0, 120))) snippet += (snippet ? ' ' : '') + t;
    }
  }
  snippet = clean(snippet, 500);
  if (about.length < 25 && snippet) about = clean(snippet, 260);
  return { about, heading, snippet };
}
