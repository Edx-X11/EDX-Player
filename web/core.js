/* What everything stands on: the program behind the window if there is one, saved things and settings. (MIT) */
'use strict';
/** The program this window belongs to. On the web version it isn't there, and what needs it says so. */
const Host = {
  on: false, info: {}, roots: [], links: [],
  async call(name, body = {}) { if (!this.on && name !== 'start') throw new Error('That needs EDX Player for computers. This is the web version.'); const r = await fetch('api/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: (body = JSON.stringify(body)), keepalive: name === 'save' && body.length < 2e4 }), v = await r.json(); if (!r.ok) throw new Error(v?.error || 'The program didn\'t answer.'); return v; },
  async start() {
    try { const v = await this.call('start'); this.info = v.info; this.roots = v.roots || []; this.links = v.links || []; this.on = true; } catch { this.on = false; return; }
    const go = n => { const s = new WebSocket(`ws://${location.host}/ws`); s.onmessage = e => { const m = JSON.parse(e.data); tellAll('host.' + m.op, m.data); }; s.onopen = () => { n = 0; tellAll('host.up'); }; s.onclose = () => { tellAll('host.down'); setTimeout(() => go(n + 1), Math.min(10000, 800 * 2 ** n)); }; }; go(0);
  },
  file: p => 'file?p=' + encodeURIComponent(p),
  /** An address as this window should fetch it: through the program, so the equaliser can hear it. */
  via(u) { return this.on ? 'stream?u=' + encodeURIComponent(u) : u; },
};

/** Saved things, in the program's encrypted folder or this browser. */
const Store = {
  async load(k, or) { try { const v = Host.on ? await Host.call('load', { key: k }) : JSON.parse(localStorage.getItem('edxp.' + k)); return v ?? or; } catch { return or; } },
  going: new Set(), async settled() { while (this.going.size) await Promise.all(this.going); },
  save(k, v) { if (Host.on) { const p = Host.call('save', { key: k, value: v }).catch(oops).finally(() => this.going.delete(p)); this.going.add(p); return p; } try { localStorage.setItem('edxp.' + k, JSON.stringify(v)); } catch { toast('This browser has no room left to save that.'); } },
};
/** Bigger things that can be made again: waveforms, covers, and files dropped in on the web version. */
const Shelf = {
  db: null, open() { return this.db ||= new Promise((ok, no) => { const r = indexedDB.open('edx-player', 1); r.onupgradeneeded = () => { for (const s of ['waves', 'art', 'files']) r.result.createObjectStore(s); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
  async get(s, k) { try { const d = await this.open(); return await new Promise((ok, no) => { const r = d.transaction(s).objectStore(s).get(k); r.onsuccess = () => ok(r.result); r.onerror = no; }); } catch { return undefined; } },
  async put(s, k, v) { try { const d = await this.open(); await new Promise((ok, no) => { const t = d.transaction(s, 'readwrite'); t.objectStore(s).put(v, k); t.oncomplete = ok; t.onerror = no; }); } catch (e) { console.warn(e); } },
};

const Settings = {
  v: {
    volume: .8, muted: false, shuffle: false, repeat: 'off', fade: 0, fadeMatch: true, fadeSwap: true, gapless: true, level: true,
    eq: { on: false, n: 10, pre: 0, g: [] }, bass: 0, warmth: 0, width: 1, keylock: true, limiter: true,
    look: '', base: 'rose', tint: true, glow: true, css: '', size: 15, dots: true, skin: '', skinScale: 2, themes: [], plugins: [], visuals: [],
    around: false, vis: 'milk', visCycle: 30, visPreset: '', wave: 'bands', time: 'left',
    lyricsFind: false, lyricsStyle: 'scroll', subSize: 100, subDelay: 0,
    ytdlp: false, saveOk: false, torrentOk: false, torrentShare: true, discord: '', discordOn: false, lastfm: null, lbToken: '', scrobble: false,
    vrc: false, vrcTo: '', vrcText: '♪ {title}\n{artist}\n{bar} {time}/{length}', vrcPaused: false, vrcAvatar: false,
    spotify: null, spotifyId: '', youtubeKey: '', jamendoId: '', nick: '', resume: true, places: true, podTidy: true, updates: true, boxed: false, effects: false, layout: null, layoutName: 'Listen', seen: false,
  },
  async load() { const v = await Store.load('settings', {}); for (const k in this.v) if (v[k] !== undefined) this.v[k] = v[k]; },
  save: saving(() => Store.save('settings', Settings.v), 400),
  set(k, v) { this.v[k] = v; this.save(); tellAll('settings', k); },
};

const time = s => { if (!Number.isFinite(s)) return '--:--'; const n = s < 0; s = Math.floor(Math.abs(s)); const H = s / 3600 | 0, m = (s / 60 | 0) % 60; return (n ? '-' : '') + (H ? H + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => x.toString(16).padStart(2, '0')).join('');
const escapeX = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), db = x => 10 ** (x / 20);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** A slider with its name and value, which goes back to normal on a double press. */
function slider(label, v, lo, hi, step, set, show = x => x, or = 0) {
  const out = h('output', {}, show(v)), i = h('input', { type: 'range', min: String(lo), max: String(hi), step: String(step), value: String(v), 'aria-label': label, oninput: () => { out.textContent = show(+i.value); set(+i.value); }, ondblclick: () => i.put(or, true) });
  i.put = (x, say) => { i.value = x; out.textContent = show(+i.value); if (say) set(+i.value); }; const l = h('label', { class: 'slide' }, h('span', {}, label), i, out); l.put = i.put; l.input = i; return l;
}
const check = (label, v, set, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!v, onchange: e => set(e.target.checked) }), h('span', {}, label, hint && h('small', { class: 'quiet' }, hint)));
const choose = (label, v, list, set) => h('label', { class: 'field' }, h('span', {}, label), h('select', { onchange: e => set(e.target.value) }, list.map(([k, n]) => h('option', { value: k, selected: k === v }, n))));
