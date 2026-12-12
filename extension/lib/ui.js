// Small building blocks shared by every page. Text is always added as text, never as HTML.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (tag === 'img') el.draggable = false;
  el.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

const PATHS = {
  shelf: 'M4 20h16M6 16V6h3v10M11 16V9h3v7M16 16V4h3v12',
  grave: 'M6 20V10a6 6 0 0 1 12 0v10M4 20h16M12 9v5M10 11h4',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4',
  open: 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  window: 'M4 6a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 9h16',
  moon: 'M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v1M12 20v1M3 12h1M20 12h1M5.6 5.6l.7.7M17.7 17.7l.7.7M5.6 18.4l.7-.7M17.7 6.3l.7-.7',
  star: 'M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.600 9z',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  sort: 'M4 6h16M4 12h10M4 18h6',
  cards: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  behind: 'M8 8V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3M4 9a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z',
  all: 'M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 17l8 4 8-4',
  eye: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5',
  tag: 'M4 4h8l8 8-8 8-8-8zM8 8h.01',
  plus: 'M12 5v14M5 12h14',
  key: 'M4 12h.01M8 9h8M8 12h8M8 15h5',
  archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  chev: 'M6 9l6 6 6-6',
  x: 'M6 6l12 12M18 6L6 18',
  snap: 'M4 8a2 2 0 0 1 2-2h2l2-2h4l2 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM12 10a3 3 0 1 0 0 6 3 3 0 0 0 0-6'
};
export function glyph(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', name === 'more' ? 'i dots' : name === 'chev' ? 'i chev' : 'i');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', PATHS[name]);
  s.append(p);
  return s;
}

// Comes from Chrome's own icon store, so nothing is downloaded.
export function icon(url) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', url);
  u.searchParams.set('size', '32');
  return h('img', { class: 'icon', src: u.href, alt: '', loading: 'lazy' });
}
export const tile = (url) => h('span', { class: 'tile' }, icon(url));

export async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) throw new Error(r?.error || 'Something went wrong. Please try again.');
  return r;
}

let toastTimer;
// One quiet, always-present live region, so screen readers hear every message.
let voice;
export function speak(text) {
  if (!voice) { voice = h('div', { class: 'sr-only', role: 'status', 'aria-live': 'polite' }); document.body.append(voice); }
  voice.textContent = '';
  setTimeout(() => { voice.textContent = text; }, 60);
}
export function toast(text, action) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', popover: 'manual' }, h('span', {}, text),
    action && h('button', { onclick: () => { el.remove(); action.run(); } }, action.label));
  // In the top layer, above any dialog, and still there after the dialog closes.
  document.body.append(el);
  el.showPopover?.();
  speak(action ? `${text} ${action.label} is available.` : text);
  // It waits while the pointer or keyboard is on it, so Undo can still be reached.
  const later = () => { clearTimeout(toastTimer); toastTimer = setTimeout(() => el.remove(), action ? 9000 : 4500); };
  const hold = () => clearTimeout(toastTimer);
  el.addEventListener('pointerenter', hold); el.addEventListener('focusin', hold);
  el.addEventListener('pointerleave', later); el.addEventListener('focusout', later);
  later();
}
export const attempt = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message || String(e)); } };
export const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

export function dialog(title, build) {
  const d = h('dialog');
  d.append(h('h2', {}, title), h('button', { class: 'btn small plain round x', 'aria-label': 'Close', title: 'Close', onclick: () => d.close() }, glyph('x')));
  build(d, () => d.close());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => { d.remove(); window.dispatchEvent(new Event('dialog-closed')); });
  document.body.append(d);
  d.showModal();
  return d;
}
export function confirmBox(title, text, yes, run, bad) {
  dialog(title, (d, close) => d.append(h('p', {}, text), h('div', { class: 'end' },
    h('button', { class: 'btn', onclick: close }, 'Cancel'),
    h('button', { class: 'btn ' + (bad ? 'line bad' : 'main'), onclick: () => { close(); attempt(run)(); } }, yes))));
}

// A small menu under (or above) the button that opened it.
export function menu(anchor, entries) {
  document.querySelector('.menu')?.remove();
  const el = h('div', { class: 'menu', popover: 'auto', role: 'menu' }, entries.filter(Boolean).map((e) => e === '-' ? h('hr') :
    h('button', { role: 'menuitem', class: e.bad ? 'bad' : '', onclick: () => { el.hidePopover(); e.run(); } }, glyph(e.icon), e.label)));
  (anchor.closest('dialog') || document.body).append(el);
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'true');
  el.addEventListener('toggle', (e) => {
    if (e.newState !== 'closed') return;
    anchor.setAttribute('aria-expanded', 'false');
    // Back to the button that opened it, unless the choice moved focus somewhere on purpose.
    const lost = !document.activeElement || document.activeElement === document.body || el.contains(document.activeElement);
    el.remove();
    if (lost && anchor.isConnected) anchor.focus();
    window.dispatchEvent(new Event('dialog-closed'));
  });
  el.addEventListener('keydown', (e) => {
    const all = [...el.querySelectorAll('button')];
    const at = all.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[(to + all.length) % all.length].focus();
  });
  el.showPopover();
  const a = anchor.getBoundingClientRect();
  el.style.left = Math.max(8, Math.min(a.right - el.offsetWidth, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = (a.bottom + el.offsetHeight + 10 > innerHeight ? Math.max(8, a.top - el.offsetHeight - 6) : a.bottom + 6) + 'px';
  el.querySelector('button')?.focus();
}

export function segmented(label, options, value, onpick) {
  const thumb = h('span', { class: 'thumb' });
  const el = h('div', { class: 'seg', role: 'group', 'aria-label': label }, thumb);
  const buttons = [];
  const slide = () => { const b = buttons.find((x) => x.getAttribute('aria-pressed') === 'true'); if (b?.offsetWidth) { thumb.style.width = b.offsetWidth + 'px'; thumb.style.transform = `translateX(${b.offsetLeft}px)`; } };
  const set = (v) => { buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); slide(); };
  for (const [v, text, g] of options) {
    const b = h('button', { title: g ? text : undefined, 'aria-label': g ? text : undefined, onclick: () => { set(v); onpick(v); } }, g ? glyph(g) : text);
    b.dataset.v = v;
    buttons.push(b);
    el.append(b);
  }
  set(value);
  new ResizeObserver(slide).observe(el);
  return el;
}

// One pastel per name, always the same one.
const TINTS = ['#f3b6c6', '#f9cda8', '#f2e0a0', '#b9d7b0', '#a5d8d8', '#a9c6f0', '#bab8f2', '#d9b8ea'];
export function tintOf(name) {
  let n = 7;
  for (const c of String(name || '')) n = (Math.imul(n, 31) + c.codePointAt(0)) >>> 0;
  return TINTS[n % TINTS.length];
}

// ---- motion, all of it short and only when something happens ----
export const moves = () => document.documentElement.dataset.motion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
export function enter(host) {
  if (!moves()) return;
  host.classList.remove('enter');
  void host.offsetWidth;
  host.classList.add('enter');
  clearTimeout(host.entering);
  host.entering = setTimeout(() => host.classList.remove('enter'), 900);
}
export async function leave(...els) {
  if (!moves()) return;
  await Promise.all(els.flat().filter(Boolean).map((el) => el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.94) translateY(6px)' }], { duration: 170, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})));
}
// A soft light that follows the pointer over a card.
document.addEventListener('pointermove', (e) => {
  const el = e.target.closest?.('.glow');
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', e.clientX - r.left + 'px');
  el.style.setProperty('--my', e.clientY - r.top + 'px');
}, { passive: true });

// A faint grid behind every page that lights up around the pointer and ripples on click.
export function gridlight() {
  const el = h('div', { class: 'gridlight idle', 'aria-hidden': 'true' });
  document.body.prepend(el);
  let asked = 0, rest;
  document.addEventListener('pointermove', (e) => {
    if (!moves() || asked) return;
    asked = requestAnimationFrame(() => {
      asked = 0;
      el.style.setProperty('--gx', e.clientX + 'px');
      el.style.setProperty('--gy', e.clientY + 'px');
      el.classList.remove('idle');
      clearTimeout(rest);
      rest = setTimeout(() => el.classList.add('idle'), 1400);
    });
  }, { passive: true });
  document.addEventListener('pointerleave', () => el.classList.add('idle'));
  document.addEventListener('pointerdown', (e) => {
    if (!moves() || e.target.closest('button, a, input, select, textarea, label, dialog, .card, .row')) return;
    const ring = h('i');
    ring.style.left = e.clientX + 'px'; ring.style.top = e.clientY + 'px';
    el.append(ring);
    setTimeout(() => ring.remove(), 800);
  });
}

// The artifact: a cube cluster that drifts slightly with the pointer.
export function artifact() {
  const el = h('div', { class: 'artifact', 'aria-hidden': 'true' }, h('img', { src: 'art/cubes.webp', alt: '' }));
  if (moves() && !sessionStorage.getItem('arrived')) { el.classList.add('float-in'); setTimeout(() => el.classList.remove('float-in'), 1100); try { sessionStorage.setItem('arrived', '1'); } catch {} }
  let asked = 0;
  const shift = (x, y) => { if (!asked) asked = requestAnimationFrame(() => { asked = 0; el.style.setProperty('--px', x.toFixed(3)); el.style.setProperty('--py', y.toFixed(3)); }); };
  return { el, follow(host) {
    host.addEventListener('pointermove', (e) => { if (!moves()) return; const r = host.getBoundingClientRect(); shift((e.clientX - r.left) / r.width - .5, (e.clientY - r.top) / r.height - .5); }, { passive: true });
    host.addEventListener('pointerleave', () => shift(0, 0));
  } };
}

// A live clock, redrawn once a minute.
function readout() {
  const big = h('span', {}), part = h('small', {}), label = h('span', { class: 'hud' });
  const draw = () => {
    const d = new Date();
    const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatToParts(d);
    big.textContent = parts.filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim();
    part.textContent = parts.find((p) => p.type === 'dayPeriod')?.value || '';
    label.textContent = 'Local time · ' + d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    setTimeout(draw, 60000 - (Date.now() % 60000) + 20);
  };
  draw();
  return [label, h('div', { class: 'time' }, big, part)];
}

export function seek(placeholder, oninput, onenter) {
  const input = h('input', { class: 'field', type: 'search', placeholder, 'aria-label': placeholder, oninput, spellcheck: false });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') onenter?.();
    if (e.key === 'Escape') { if (input.value) { input.value = ''; oninput(); } else input.blur(); e.stopPropagation(); }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.key === '/' && !typing && !document.querySelector('dialog[open]')) { e.preventDefault(); input.focus(); input.select(); }
  });
  return { el: h('div', { class: 'seek' }, glyph('search'), input, h('kbd', {}, '/')), input };
}

// Shows more as you scroll.
export function endless(host, run) {
  const mark = h('div', { style: 'height:1px' });
  host.append(mark);
  const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); mark.remove(); run(); } }, { rootMargin: '800px' });
  o.observe(mark);
}

const startOfDay = (t) => new Date(t).setHours(0, 0, 0, 0);
export function dayName(t) {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(t)) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' });
}
export const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const shortDate = (t) => (t && isFinite(t) ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'unknown');

// Waits for a short gap in typing before doing heavy work.
export function settle(fn, ms = 140) {
  let t;
  return () => { clearTimeout(t); t = setTimeout(fn, ms); };
}
export const wordsOf = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);

export const pref = {
  get(k, d) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} }
};

// The frame around every full page: sidebar, picture, toolbar.
export function frame({ page, title, art, acts = [], tools = [] }) {
  const link = (name, label, g) => h('a', { href: name + '.html', 'aria-current': page === name ? 'page' : undefined }, glyph(g), label);
  const extra = h('div', { class: 'extra' });
  const sub = h('p', {});
  const meter = h('div', { class: 'meter-slot' });
  const showArt = art && pref.get('art', 'on') === 'on';
  const main = h('div', { class: 'body' });
  const pic = showArt ? artifact() : null;
  const hero = h('header', { class: 'hero' + (showArt ? '' : ' bare') }, pic?.el,
    h('div', { class: 'acts' }, acts), h('div', { class: 'readout' }, ...readout(), h('h1', {}, title), sub));
  pic?.follow(hero);
  document.body.append(h('div', { class: 'frame' },
    h('aside', { class: 'side' },
      h('a', { class: 'brand', href: 'shelf.html' }, h('img', { src: 'icons/48.png', alt: '' }), h('span', {}, 'Tab Shelf')),
      link('shelf', 'Shelf', 'shelf'), link('settings', 'Settings', 'gear'),
      extra, h('div', { class: 'foot' }, meter,
        h('button', { class: 'pickcat', onclick: () => window.dispatchEvent(new Event('palette')) }, glyph('search'), h('span', { class: 'cut' }, 'Quick find'), h('kbd', {}, 'Ctrl K')))),
    h('main', { class: 'page' }, hero, tools.length ? h('div', { class: 'tools' }, tools) : null, main)));
  gridlight();
  return { main, sub, extra, meter };
}
