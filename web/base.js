/* Small helpers everything else uses: elements, icons, notices, dialogs and dates. (MIT) */
'use strict';
const $ = id => document.getElementById(id);
/** Makes an element. Text always goes in as text, never as HTML. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag), later = [];
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'data') Object.assign(e.dataset, v);
    else if (k === 'value' && tag !== 'option') later.push(() => e.value = v); // a text area has no value attribute
    else if (k in e && typeof v !== 'string' && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false)); for (const f of later) f(); return e;
}
/** Empties an element and fills it again, leaving out anything that isn't there. */
const fill = (e, ...kids) => e.replaceChildren(...kids.flat(9).filter(x => x != null && x !== false && x !== ''));
const PATHS = {
  play: 'M7 4.5v15l12-7.5z', get: 'M12 4v11M7 10.500l5 5 5-5M5 20h14', tick: 'M5 12.500l4.500 4.500L19 7.500', pod: 'M12 9a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM10.500 17h3l-.500 5h-2zM7.500 16a6 6 0 1 1 9 0M5 19a10 10 0 1 1 14 0', gift: 'M4 9h16v4H4zM5.500 13v7h13v-7M12 9v11M12 9c-5 0-5.500-5-2.500-5S12 9 12 9zM12 9c5 0 5.500-5 2.500-5S12 9 12 9z', pause: 'M7 5h3.500v14H7zM13.500 5H17v14h-3.500z', stop: 'M6 6h12v12H6z', next: 'M5 5v14l10-7zM18 5v14', prev: 'M19 5v14L9 12zM6 5v14', open: 'M12 5l8 9H4zM4 18h16', shuffle: 'M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3', repeat: 'M4 12V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 12v3a3 3 0 0 1-3 3H5M8 21l-3-3 3-3', one: 'M4 12V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 12v3a3 3 0 0 1-3 3H5M8 21l-3-3 3-3M11 10.500l1.500-1v5.500', vol: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11', mute: 'M4 10v4h4l5 4V6L8 10zM17 10l4 4M21 10l-4 4', popout: 'M14 4h6v6M20 4l-8 8M18 13v6H5V6h6', mini: 'M3 5h18v14H3zM12 12h7v5h-7z', list: 'M4 7h11M4 12h11M4 17h7M18 12v7M18 12l3 1.500', eq: 'M6 4v16M12 4v16M18 4v16M4 9h4M10 14h4M16 7h4', mix: 'M7.500 12a4.500 4.500 0 1 0 .1 0M16.500 12a4.500 4.500 0 1 0 .1 0M7.500 16.500v.1M16.500 16.500v.1M4 5h16', words: 'M4 6h16M4 11h11M4 16h14M18 11v.1', grid: 'M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM4 16h4v4H4z', lib: 'M5 4v16M9 4v16M13 4l5.500 15.500', radio: 'M4 9h16v11H4zM6 9l11-5M8.500 14.500a2 2 0 1 0 .1 0M14 13h3M14 16h3', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5', palette: 'M12 3a9 9 0 1 0 0 18c2 0 2-1.500 1.500-2.500-.8-1.600.3-3 2-3H18a3 3 0 0 0 3-3C21 7 17 3 12 3zM7.500 12v.1M9.500 8v.1M14.500 8v.1', layout: 'M4 4h16v16H4zM4 9h16M10 9v11', cam2: 'M4 8h4l2-3h4l2 3h4v11H4zM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 10h4M4 14h4M16 10h4M16 14h4', note: 'M9 18V6l10-2v12M6.500 20.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM16.500 18.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', moon: 'M19 14a8 8 0 1 1-9-10 6.500 6.500 0 0 0 9 10z', folder: 'M3 6h6l2 2h10v11H3z', link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1',
  plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', hash: 'M9 4L7 20M17 4l-2 16M4 9h16M3.5 15h16', voice: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3', micoff: 'M9 9v3a3 3 0 0 0 5 2.2M15 11V6a3 3 0 0 0-5.7-1.3M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.7 3M12 18v3M3 3l18 18', ear: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15a2 2 0 0 1 4 0v3a2 2 0 0 1-4 0zM16 15a2 2 0 0 1 4 0v3a2 2 0 0 1-4 0z', earoff: 'M4 15v-3a8 8 0 0 1 12.6-6.5M19.4 9A8 8 0 0 1 20 12v3M4 15a2 2 0 0 1 4 0v3a2 2 0 0 1-4 0zM16 16v2a2 2 0 0 0 3.5 1M3 3l18 18',
  cam: 'M3 7h12v10H3zM15 11l6-4v10l-6-4', screen: 'M3 5h18v12H3zM8 21h8M12 17v4M12 14V8M9 11l3-3 3 3', hang: 'M4 14c4-5 12-5 16 0l-2.5 2.5-3-1.5v-2a9 9 0 0 0-5 0v2l-3 1.5z', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.500M18 14.500c2.200.8 3.500 2.700 3.500 5.500', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', clip: 'M19 11l-7 7a4 4 0 0 1-6-6l8-8a3 3 0 0 1 4 4l-8 8a1 1 0 0 1-2-2l7-7',
  smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.500 14c1.500 2.500 5.500 2.500 7 0M9 9.500v.1M15 9.500v.1', send: 'M4 12l16-8-6 16-3-7z', reply: 'M10 7L4 12l6 5v-3c5 0 8 1 10 4-.5-6-4-8-10-8z', edit: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13', more: 'M6 12v.1M12 12v.1M18 12v.1', down: 'M6 9l6 6 6-6', invite: 'M10 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3.500 20c0-4 3-6 6.500-6 1.500 0 2.800.4 4 1.100M18 14v6M15 17h6', star: 'M12 4l2.500 5.200 5.500.7-4 3.900 1 5.600-5-2.800-5 2.800 1-5.600-4-3.900 5.500-.7z', bot: 'M5 9h14v10H5zM12 9V5M9 13v2M15 13v2M2.500 12v4M21.500 12v4', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', file: 'M6 3h8l4 4v14H6zM14 3v4h4', get: 'M12 4v11M7 11l5 5 5-5M5 20h14', home: 'M4 11l8-7 8 7M6 10v10h12V10', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.500 2h-15zM10 21h4', full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', flag: 'M6 21V4h11l-2 4 2 4H6' };
function icon(n) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', PATHS[n] || ''); s.append(p); return s; }
/** A round button with only an icon. Its name is what screen readers and the tooltip say. */
const ib = (n, label, onclick, more = {}) => h('button', { type: 'button', class: 'ib ' + (more.class || ''), 'aria-label': label, title: label, onclick, ...(more.pressed != null ? { 'aria-pressed': String(more.pressed) } : {}), disabled: more.disabled }, icon(n));

function toast(text, action, ms = 5000) {
  let t; const done = new Promise(res => { const off = v => { clearTimeout(t); d.remove(); res(v); }, d = h('div', { class: 'toast' }, h('span', {}, text), action && h('button', { type: 'button', onclick: () => off(true) }, action)); $('toasts').append(d); try { $('toasts').hidePopover(); } catch {} try { $('toasts').showPopover(); } catch {} while ($('toasts').children.length > 4) $('toasts').firstChild.remove(); t = setTimeout(() => off(false), ms); }); return done;
}
const oops = e => { console.warn(e); toast(e?.message || String(e), null, 8000); };
/** Runs something from a button: no double presses, and mistakes are said out loud. */
const busy = f => async function (ev) { ev?.preventDefault?.(); const b = ev?.submitter || ev?.currentTarget; if (b?.disabled) return; if (b && 'disabled' in b) b.disabled = true; try { return await f.call(this, ev); } catch (e) { oops(e); } finally { if (b && 'disabled' in b) b.disabled = false; } };

/** A dialog that closes with Escape or a press outside, and cleans up after itself. */
function dialog(title, cls, ...kids) {
  const d = h('dialog', { 'aria-label': title, class: cls || '' }, h('header', {}, h('h2', {}, title), ib('close', 'Close', () => d.close())), h('div', { class: 'sheet' }, kids));
  d.addEventListener('close', () => d.remove()); d.addEventListener('pointerdown', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } });
  document.body.append(d); d.showModal(); return d;
}
const ask = (title, text, yes, risk) => new Promise(r => { let v = false; const d = dialog(title, 'small', h('p', {}, text), h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button', { type: 'button', class: risk ? 'risk' : 'main', onclick: () => { v = true; d.close(); } }, yes))); d.addEventListener('close', () => r(v)); });
/** One question with one answer, or null. */
const prompt1 = (title, label, value, yes, opt = {}) => new Promise(r => { let v = null; const i = h('input', { value: value || '', maxlength: String(opt.max || 200), placeholder: opt.hint || '', autocomplete: 'off', required: !opt.empty, type: opt.type || 'text' }), d = dialog(title, 'small', h('form', { onsubmit: e => { e.preventDefault(); v = i.value.trim(); d.close(); } }, h('label', {}, label, i), h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => d.close() }, 'Cancel'), h('button', { class: 'main' }, yes || 'Save')))); i.select(); d.addEventListener('close', () => r(v)); });
/** Names in a row, as people write them. */
const and = l => new Intl.ListFormat('en').format(l), OFFLINE = 'Nothing could be reached. Check that you\'re online, then try again.';
/** A menu beside a button or the pointer: [[label, run, risk]], null for a line. */
function menu(at, items) {
  const doc = at.ownerDocument || document, win = doc.defaultView; doc.querySelector('.menu')?.remove(); const was = doc.activeElement;
  const m = h('div', { class: 'menu', role: 'menu' }, items.map(i => i ? !i[1] ? h('b', { class: 'quiet' }, i[0]) : h('button', { type: 'button', role: 'menuitem', class: i[2] === 'on' ? 'on' : i[2] ? 'risk' : '', onclick: () => { off(); i[1](); } }, i[0]) : h('hr')));
  const off = () => { m.remove(); win.removeEventListener('pointerdown', out, true); was?.focus?.({ preventScroll: true }); }, out = e => { if (!m.contains(e.target)) off(); };
  (doc.fullscreenElement || doc.querySelector('dialog[open]:last-of-type') || doc.body).append(m); const r = at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.clientX, bottom: at.clientY, top: at.clientY, right: at.clientX };
  m.style.left = Math.max(6, Math.min(r.left, win.innerWidth - m.offsetWidth - 6)) + 'px'; m.style.top = (r.bottom + m.offsetHeight + 8 > win.innerHeight ? Math.max(6, r.top - m.offsetHeight - 4) : r.bottom + 4) + 'px';
  m.onkeydown = e => { const b = [...m.querySelectorAll('button')], i = b.indexOf(doc.activeElement); if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); off(); } else if (e.key === 'ArrowDown') { e.preventDefault(); b[(i + 1) % b.length].focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); b[(i - 1 + b.length) % b.length].focus(); } };
  m.querySelector('button')?.focus(); setTimeout(() => win.addEventListener('pointerdown', out, true));
}
/** Makes a parent hold exactly these children, moving only what's out of place, so a playing video isn't disturbed. */
function keepIn(parent, kids) { let at = parent.firstChild; for (const k of kids) { if (k === at) at = at.nextSibling; else parent.insertBefore(k, at); } while (at) { const n = at.nextSibling; at.remove(); at = n; } }

const clock = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const short = t => clock(t).replace(/\s?[AP]\.?M\.?$/i, '');
const dayName = t => { const d = new Date(t), n = new Date(), y = new Date(n - 864e5); return d.toDateString() === n.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === n.getFullYear() ? {} : { year: 'numeric' }) }); };
const bytes = n => n < 1000 ? Math.round(n) + ' B' : n < 1e6 ? Math.round(n / 1e3) + ' kB' : n < 1e9 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e9).toFixed(2) + ' GB';
const copyText = async t => { try { await navigator.clipboard.writeText(t); } catch { const a = h('textarea', { value: t }); (document.querySelector('dialog[open]') || document.body).append(a); a.select(); document.execCommand('copy'); a.remove(); } toast('Copied'); };
/** An address's %20s as people write them, or as it came when they're broken. */
const plainly = s => { try { return decodeURIComponent(s); } catch { return s; } };
const wait = ms => new Promise(r => setTimeout(r, ms));
/** Runs soon, once, however often it's asked. */
const soon = (f, ms = 0) => { let t = 0; const g = () => { if (!t) t = ms ? setTimeout(() => { t = 0; f(); }, ms) : requestAnimationFrame(() => { t = 0; f(); }); }; g.flush = () => { if (t && ms) { clearTimeout(t); t = 0; f(); } }; return g; };
/** Like soon, for saving things: what's still waiting is saved at once when the window closes or goes out of sight. */
const saving = (f, ms) => { const g = soon(f, ms); saving.all.push(g); return g; }; saving.all = []; for (const [w, e] of [[window, 'pagehide'], [document, 'visibilitychange']]) w.addEventListener(e, () => { if (e === 'pagehide' || document.hidden) for (const g of saving.all) g.flush(); });
/** The app's own messages between its parts. */
const Wire = new EventTarget(), tellAll = (type, detail) => Wire.dispatchEvent(Object.assign(new Event(type), { detail })), hear = (type, f) => Wire.addEventListener(type, e => f(e.detail));
