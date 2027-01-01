/* What's different inside the Android and iPhone apps: playing with the screen off, the lock screen, and the phone's own
   music. In a browser or on a computer none of this does anything. (MIT) */
'use strict';
const Phone = (() => {
  const android = globalThis.EDXShell, apple = globalThis.webkit?.messageHandlers?.shell, on = !!(android || apple); if (!on) return { on: false, ios: false };
  const send = m => android ? android.post(JSON.stringify(m)) : apple.postMessage(m); let gone = false, asked = false;
  // the app keeps the page running when it's out of sight, so the page has to be told not to draw
  Object.defineProperty(document, 'hidden', { get: () => gone }); Object.defineProperty(document, 'visibilityState', { get: () => gone ? 'hidden' : 'visible' });
  const say = soon(() => { const i = Player.now, d = Player.deck; if (!i) return send({ op: 'playing', none: true }); if (!asked && !d.paused) { asked = true; send({ op: 'ask-notify' }); } send({ op: 'playing', title: Player.title(i) || 'EDX Player', artist: Player.artist(i) || Sources.NAMES[i.kind] || '', album: i.album || '', playing: !d.paused, pos: d.time || 0, dur: !d.live && Number.isFinite(d.duration) ? d.duration : 0, rate: d.rate || 1 }); }, 120);
  const cover = async () => { const i = Player.now; let data = null; try { let u = i && await Art.url(i); if (u) { if (/^https?:/.test(u)) u = Host.via(u); const b = await createImageBitmap(await (await fetch(u)).blob()), n = Math.min(512, b.width, b.height), c = new OffscreenCanvas(n, n), s = Math.min(b.width, b.height); c.getContext('2d').drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, n, n); const a = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: .85 })).arrayBuffer()); let t = ''; for (let k = 0; k < a.length; k += 8192) t += String.fromCharCode(...a.subarray(k, k + 8192)); data = btoa(t); } } catch {} if (i === Player.now) send({ op: 'cover', data }); };
  for (const e of ['now', 'state', 'seek', 'named', 'rate']) hear(e, say); if (android) { hear('now', cover); hear('named', i => { if (i === Player.now && i.kind !== 'radio') cover(); }); }
  const bar = soon(() => { const c = getComputedStyle(document.documentElement).getPropertyValue('--deep').trim(); if (/^#[0-9a-f]{6}$/i.test(c)) send({ op: 'theme', bg: c, dark: parseInt(c.slice(1, 3), 16) < 128 }); }, 200); hear('look', bar); hear('ready', bar);
  globalThis.goBack = () => { const m = document.querySelector('.menu'), d = [...document.querySelectorAll('dialog[open]')].at(-1); if (m) { m.remove(); return true; } if (d) { d.close(); return true; } if (!Dock.shown('library')) { Dock.show('library'); return true; } return false; };
  let waiting = null;
  return {
    on, ios: !android, send,
    /** YouTube's rules only let it play while it's in sight. Everything else goes on. */
    away(v) { gone = v; if (v && Player.now?.kind === 'youtube' && !Player.paused) Player.toggle(); if (!v) tellAll('state'); },
    press(what, at) { const p = Player.paused; ({ play: () => p && Player.toggle(), pause: () => !p && Player.toggle(), next: () => Player.next(), prev: () => Player.prev(), seek: () => Player.seek(at) })[what]?.(); },
    async folder() { if (!android) return void dialog('Your music', 'small', h('p', {}, 'Open the Files app and put songs in On My iPhone, EDX Player. Then come back and press Look again.'), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'main', onclick: busy(() => Library.scan(true)) }, 'Look again'))); const l = await new Promise(r => { waiting = r; send({ op: 'music' }); }); if (!l.length) return toast('Android didn\'t allow it. You can change that in the phone\'s settings, under Apps, EDX Player, Permissions.', null, 9000); for (const p of l) Host.roots = await Host.call('root', { path: p, flag: true }); await Library.scan(true); tellAll('library'); },
    folders(l) { waiting?.(l); waiting = null; },
  };
})();
