// Decides when two links are "the same page", and what is safe to keep or share.

const TRACKING = /^(utm_.*|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|yclid|twclid|ttclid|igshid|igsh|mc_cid|mc_eid|_hsenc|_hsmi|hsctatracking|mkt_tok|vero_id|oly_enc_id|oly_anon_id|_ga|_gl|ref_src|ref_url|spm|cmpid)$/i;

// Link parts that may act like a password. Never put in files or AI requests.
const SECRET = /^(.*token.*|.*secret.*|.*passw(or)?d.*|pwd|auth|authorization|auth[-_].*|authkey|api[-_]?key|access[-_]?key|sig|signature|x-amz-.*|x-goog-.*|jwt|session.*|sid|sso.*|code|otp|ticket|saml.*|state|nonce|credential.*|magic.*|invite.*|reset.*|confirm.*|verif.*)$/i;

const HASH_ROUTED = new Set(['mail.google.com', 'web.telegram.org']);

export function isSavable(url) {
  return typeof url === 'string' && /^(https?|file):\/\//i.test(url);
}

export function hostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return 'Local file';
    return u.hostname.replace(/^www\./, '');
  } catch { return ''; }
}

// The identity of a page: same key means "don't store it twice".
export function pageKey(url) {
  let u;
  try { u = new URL(url); } catch { return String(url); }
  if (u.protocol === 'file:') return 'file://' + u.pathname.toLowerCase();

  let host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\.(youtube|facebook|wikipedia)\./, '$1.');
  let path = u.pathname.replace(/\/+$/, '');
  let params = [...u.searchParams].filter(([k]) => !TRACKING.test(k));

  if (host === 'youtu.be') {
    host = 'youtube.com';
    params = [['v', path.slice(1)]];
    path = '/watch';
  } else if (host === 'youtube.com' && path === '/watch') {
    params = params.filter(([k]) => k === 'v');
  } else if (host === 'open.spotify.com') {
    params = [];
  } else if (/^google\./.test(host) && path === '/search') {
    params = params.filter(([k]) => ['q', 'tbm', 'udm'].includes(k));
  } else if (/^amazon\./.test(host)) {
    const m = path.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
    if (m) { path = '/dp/' + m[1].toUpperCase(); params = []; }
  }
  params.sort((a, b) => (a[0] + '=' + a[1] < b[0] + '=' + b[1] ? -1 : 1));
  const query = params.length ? '?' + params.map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&') : '';
  const keepHash = /^#(\/|!)/.test(u.hash) || HASH_ROUTED.has(host);
  const port = u.port ? ':' + u.port : '';
  return host + port + path + query + (keepHash ? u.hash : '');
}

// Short stable label for a page, used in AI files so answers can be matched back.
export function idOf(key) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0');
}

// A version of the link that is fine to put in a file for an AI.
export function shareableUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return '(local file)';
    u.username = ''; u.password = '';
    for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k) || SECRET.test(k)) u.searchParams.delete(k);
    if (!/^#(\/|!)/.test(u.hash) || /token|code=|secret/i.test(u.hash)) u.hash = '';
    return u.href;
  } catch { return ''; }
}

// Private site rules: "example.com" covers its subdomains, "*bank*" matches anywhere in the host name.
export function isPrivate(url, rules) {
  let host;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return (rules || []).some((raw) => {
    const r = String(raw).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
    if (!r) return false;
    if (r.includes('*')) {
      const re = new RegExp('^' + r.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
      return re.test(host);
    }
    return host === r || host.endsWith('.' + r);
  });
}
