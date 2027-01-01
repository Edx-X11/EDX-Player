/* The queue and the two decks: what plays, what's next and how one becomes the other. (MIT) */
'use strict';
const Player = (() => {
  const D = Sound.decks; let list = [], at = -1, on = 0, blend = null, ready = null, loop = null, sleepAt = 0, past = [], counted = false, tries = 0, token = 0;
  const S = () => Settings.v, deck = () => D[on], other = () => D[1 - on], now = () => deck().item, mixes = i => i && i.kind !== 'spotify', changed = soon(() => { tellAll('queue'); keep(); spot(); }, 30);
  const keep = saving(() => Store.save('queue', { list: list.slice(0, 20000).map(slim), at }), 600), /** Where you are is saved by itself, so a long queue isn't written again and again. */ spot = saving(() => Store.save('spot', { at, id: list[at]?.id, t: now() && !deck().live ? Math.floor(deck().time) : 0 }), 1200), slim = i => { const { words, looked, failed, ...o } = i; return o; };

  /** Starts something: a place in the queue. */
  async function play(n, from = 0) {
    if (!list[n]) return; const mine = ++token; stopBlend(); const i = list[n], left = from ? 0 : Places.at(i); if (left) { from = left; toast(`Carrying on from ${time(left)}`, 'Start again', 7000).then(v => { if (v && now() === i) seek(0); }); } past.push(list[at]?.id); if (past.length > 200) past.shift(); at = n; counted = false; loop = null; sweep(); Sound.wake();
    try {
      if (ready?.item === i && !from) { const was = deck(); on = 1 - on; ready = null; deck().fade(1); tellAll('now', i); await deck().play(); was.clear(); }
      else { ready = null; other().clear(); deck().fade(1); deck().speed(1); const m = Sources.mount(deck(), i, from); deck().starting = true; tellAll('now', i); await m; if (mine !== token) return; await deck().play(); }
      tries = 0;
    } catch (e) { if (e.gone || mine !== token || e.name === 'AbortError') return; if (e.name === 'NotAllowedError') { toast('Press play to start. The browser waits for a press first.'); } else { i.failed = true; toast(`${i.title || 'That'}: ${e.message}`, null, 9000); if (++tries < 5 && nextOf() != null) setTimeout(() => mine === token && next(), 1200); } }
    finally { deck().starting = false; tellAll('state'); changed(); }
  }
  let bag = []; const nextOf = (peek = true) => {
    if (S().repeat === 'one') return at; if (S().shuffle && list.length > 1) { bag = bag.filter(id => list.some(x => x.id === id)); if (!bag.length) { if (S().repeat === 'off' && shuffled) return null; bag = list.filter(x => x.id !== now()?.id && !x.failed).map(x => x.id).sort(() => Math.random() - .5); shuffled = true; } const id = peek ? bag[0] : bag.shift(); const n = list.findIndex(x => x.id === id); return n < 0 ? null : n; } for (let n = at + 1; n < list.length; n++) if (!list[n].failed) return n; return S().repeat === 'all' && list.length ? 0 : null;
  }; let shuffled = false;
  function next(hand = true) { const n = S().repeat === 'one' && hand ? (at + 1 < list.length ? at + 1 : 0) : nextOf(false); if (n == null) { deck().pause(); if (!hand) { tellAll('state'); } return; } play(n); }
  function prev() { if (deck().time > 4 && deck().seekable) return seek(0); if (S().shuffle) { while (past.length) { const n = list.findIndex(x => x.id === past.pop()); if (n >= 0) { play(n).then(() => past.pop()); return; } } } play(Math.max(0, at - 1)); }
  const toggle = () => { if (!now()) return list.length ? play(Math.max(0, at), resumeAt) : tellAll('want', 'open'); resumeAt = 0; if (deck().paused) { deck().play().catch(oops); if (blend) other().play(); } else { deck().pause(); if (blend) { stopBlend(); } } };
  const stop = () => { stopBlend(); deck().pause(); if (deck().seekable) deck().seek(0); tellAll('state'); };
  function seek(t) { if (!now() || !deck().seekable) return; stopBlend(); deck().seek(t); tellAll('seek'); }
  /** how: now, next or end */
  function add(items, how = 'end') {
    items = items.filter(Boolean).map(i => list.some(x => x.id === i.id) ? { ...i, id: uid() } : i); if (!items.length) return; if (how === 'now') { const n = list.length ? at + 1 : 0; list.splice(n, 0, ...items); play(n); } else if (how === 'next') list.splice(at + 1, 0, ...items); else list.push(...items); dropReady(); changed(); if (how !== 'now') toast(items.length === 1 ? `Added ${items[0].title || 'it'}` : `Added ${items.length}`, null, 2000);
  }
  const replace = (items, n = 0) => { list = items.map(i => ({ ...i, id: uid(), failed: false })); past = []; bag = []; shuffled = false; at = -1; if (list.length) play(n); else changed(); };
  function remove(id) { const n = list.findIndex(x => x.id === id); if (n < 0) return; list.splice(n, 1); if (n < at) at--; else if (n === at) { at--; } dropReady(); changed(); }
  function move(id, to) { const n = list.findIndex(x => x.id === id); if (n < 0) return; const cur = list[at]?.id, [x] = list.splice(n, 1); list.splice(to > n ? to - 1 : to, 0, x); at = list.findIndex(x => x.id === cur); dropReady(); changed(); }
  const clear = () => { const i = list[at]; list = i && !deck().paused ? [i] : []; at = list.length - 1; dropReady(); changed(); };
  const dropReady = () => { if (ready && !blend && ready.item !== list[nextOf()]) { ready = null; other().clear(); } };

  // ---- from one to the next
  async function prepare(n) { if (Sound.plain()) return; const i = list[n], d = other(); if (!i || Places.at(i) || ready?.item === i || !mixes(i) || !mixes(now()) || ['youtube', 'soundcloud', 'mixcloud'].includes(i.kind)) return; ready = { item: i, n }; try { d.speed(1); d.fade(0, .001); await Sources.mount(d, i, 0); if (ready?.item === i) ready.ok = true; } catch { if (ready?.item === i) { ready = null; d.clear(); } } }
  const fold = (a, b) => { let r = a / b; while (r > 1.42) r /= 2; while (r < .71) r *= 2; return r; };
  async function start(secs) {
    const a = deck(), b = other(), n = ready?.n; if (!ready?.ok || blend) return false; const A = a.item, B = b.item, sa = await Sources.study(A), sb = await Sources.study(B); if (blend || !ready?.ok || deck() !== a) return false; blend = { a, b, t0: 0, secs, n }; let lead = 0, go = 0; const ra = sa?.bpm && sb?.bpm ? fold(sa.bpm * a.rate, sb.bpm) : 0;
    if (S().fadeMatch && ra && Math.abs(ra - 1) <= .085) { b.speed(ra); blend.glide = ra; blend.lock = { a: sa, b: sb }; const p = 60 / (sa.bpm * a.rate), ph = ((a.time - sa.first) / a.rate) % p; lead = (p - ph) % p; go = sb.first; if (go) b.seek(go); } b.fade(0, .001); if (S().fadeSwap) b.bass(-24, .001); const me = blend; setTimeout(async () => { if (blend !== me) return; try { await b.play(); } catch { return stopBlend(); } me.t0 = performance.now(); tellAll('blend', me); }, lead * 1000); return true;
  }
  function step() {
    const k = blend; if (!k?.t0) return; const p = Math.min(1, (performance.now() - k.t0) / 1000 / k.secs); k.p = p; if (k.glide && k.lock) { const q = 60 / (k.lock.a.bpm * k.a.rate), x = ((k.a.time - k.lock.a.first) / k.a.rate) % q, y = ((k.b.time - k.lock.b.first) / k.b.rate) % q; let off = x - y; if (off > q / 2) off -= q; if (off < -q / 2) off += q; k.off = (k.off ?? off) * .7 + off * .3; const most = p < .35 ? .09 : .04; k.b.nudge = Math.abs(k.off) < .004 ? 1 : 1 + clamp(k.off * 2, -most, most); k.b.apply(); } /* decks never start on the dot, so the new one is eased on to the beat */ k.a.fade(Math.cos(p * Math.PI / 2)); k.b.fade(Math.sin(p * Math.PI / 2)); if (S().fadeSwap && p > .5 && !k.swapped) { k.swapped = true; k.a.bass(-24, .25); k.b.bass(0, .25); }
    if (p >= 1) { blend = null; ready = null; on = D.indexOf(k.b); S().shuffle && (bag = bag.filter(x => x !== k.b.item.id)); at = list.findIndex(x => x.id === k.b.item.id); counted = false; k.a.clear(); k.b.fade(1); k.b.nudge = 1; k.b.apply(); if (k.glide) ease(k.b); tellAll('now', k.b.item); tellAll('state'); changed(); }
  }
  function ease(d) { const i = d.item, from = d.rate, t0 = performance.now(), t = setInterval(() => { if (d.item !== i || blend) return clearInterval(t); const p = Math.min(1, (performance.now() - t0) / 10000); d.speed(from + (1 - from) * p); tellAll('rate'); if (p === 1) clearInterval(t); }, 200); }
  function stopBlend() { if (!blend) return; const k = blend; blend = null; ready = null; k.b.clear(); k.a.fade(1); k.a.bass(0); }

  setInterval(() => {
    const d = deck(), i = d.item; step(); if (!i || d.paused) return; const t = d.time, long = d.duration; if (loop?.b && (t >= loop.b || t < loop.a - 1)) d.seek(loop.a);
    if (sleepAt && Date.now() > sleepAt) { sleepAt = 0; d.pause(); toast('Good night. The sleep timer stopped the music.', null, 60000); return; }
    if (!counted && t > 30 && (t > 240 || t > long / 2 || (d.live && t > 30))) { counted = true; tellAll('heard', i); }
    if (!d.live && Number.isFinite(long) && !loop && !blend && long > 5) { const left = (long - t) / d.rate, f = Math.min(S().fade, long / 3), n = nextOf(); if (n != null && n !== at && left < f + 15 && left > .5) prepare(n); if (f && left <= f && left > 1 && ready?.ok) start(left - .15); } if (Math.floor(t) % 10 === 0) spot();
  }, 60);
  hear('deck', ({ deck: d, e }) => {
    if (d !== deck()) return; if (e === 'ended') { if (blend) return; if (S().repeat === 'one') { d.seek(0); d.play(); } else next(false); } else if (e === 'error') { if (d.starting || !d.item || (!d.ext && !d.el.getAttribute('src'))) return; if (d.live && !d.ext && (d.item.again = (d.item.again || 0) + 1) < 6) { const i = d.item; toast('The station dropped out. Trying again…', null, 3000); return setTimeout(() => { if (d.item === i) { const n = at; play(n); } }, 2500 * d.item.again); } if (!d.ext) return; d.item.failed = true; toast(`${d.item.title}: ${d.ext?.error || 'it stopped working.'}`, null, 8000); if (++tries < 5 && nextOf() != null) setTimeout(() => d === deck() && next(), 1500); } if (e === 'playing' && d.item) { d.item.again = 0; } if (['play', 'pause', 'durationchange', 'playing', 'waiting'].includes(e)) tellAll('state'); if (e === 'seeked') tellAll('seek');
  });
  hear('host.icy', m => { for (const d of D) if (d.item && (d.item.src === m.url)) { const [x, ...y] = m.title.split(' - '); d.item.song = m.title; d.item.songArtist = y.length ? x.trim() : ''; d.item.songTitle = y.length ? y.join(' - ').trim() : m.title; tellAll('named', d.item); } });
  hear('settings', k => { if (['shuffle', 'repeat'].includes(k)) { bag = []; shuffled = false; dropReady(); } });
  const sweep = () => { for (const i of list) if (i.failed && i.kind === 'youtube') i.failed = false; };
  let resumeAt = 0;
  /** The iPhone moved on by itself while this page slept. */
  function caught(id) { const n = list.findIndex(x => x.id === id), d = deck(); if (n < 0 || n === at) return; past.push(list[at]?.id); at = n; counted = false; loop = null; d.item = list[n]; d.live = !!list[n].live; tellAll('now', list[n]); changed(); }
  /** What comes after this, in the order it'll be played. */
  const ahead = (most = 200) => { if (S().repeat === 'one') return []; if (S().shuffle) { nextOf(); return bag.slice(0, most).map(id => list.find(x => x.id === id)).filter(Boolean); } const l = list.slice(at + 1).filter(i => !i.failed); return (S().repeat === 'all' ? [...l, ...list.slice(0, at + 1)] : l).slice(0, most); };
  return {
    caught, ahead,
    async restore() { const q = await Store.load('queue', null), p = await Store.load('spot', null); if (!q?.list?.length) return; list = q.list; if (p?.id && list[p.at]?.id === p.id) Object.assign(q, p); at = clamp(q.at ?? 0, 0, list.length - 1); resumeAt = S().resume ? q.t || 0 : 0; tellAll('queue'); tellAll('now', null); },
    play, next, prev, toggle, stop, seek, add, replace, remove, move, clear, prepare, get list() { return list; }, get at() { return at; }, get now() { return now(); }, get waiting() { return now() || list[at]; }, get deck() { return deck(); }, get other() { return other(); }, get blend() { return blend; }, get ready() { return ready; }, get resumeAt() { return now() ? 0 : resumeAt; }, get paused() { return deck().paused; },
    /** The mixer moved the crossfader all the way across by hand: that deck leads now. */
    adopt(d) { const was = deck(); if (d === was || !d.item) return; blend = null; ready = null; on = D.indexOf(d); at = list.findIndex(x => x.id === d.item.id); counted = false; was.clear(); d.fade(1); tellAll('now', d.item); tellAll('state'); changed(); },
    /** Blends into what's next, now. */
    async mix(secs) { const n = nextOf(); if (n == null || n === at) return toast('There\'s nothing after this one.'); if (!mixes(now()) || !mixes(list[n])) { toast('Spotify doesn\'t allow its music to be mixed, so this just changes over.'); return next(); } if (!['file', 'blob', 'web', 'torrent', 'page', 'radio'].includes(list[n].kind) || deck().paused) return next(); await prepare(n); for (let i = 0; i < 100 && !ready?.ok && ready; i++) await wait(100); if (!await start(secs || S().fade || 8)) next(); },
    /** First press marks A, the second B, the third lets go. */
    ab() { if (!now() || !deck().seekable) return; const t = deck().time; if (!loop) loop = { a: t }; else if (!loop.b && t > loop.a + .3) loop.b = t; else loop = null; tellAll('loop'); return loop; }, get loop() { return loop; }, set loop(v) { loop = v; tellAll('loop'); },
    sleep(m) { sleepAt = m ? Date.now() + m * 60000 : 0; tellAll('sleep'); }, get sleepAt() { return sleepAt; },
    speed(r) { deck().speed(Math.round(r * 100) / 100); tellAll('rate'); }, changed,
    title: i => i?.songTitle || i?.title || '', artist: i => i?.songTitle ? i.songArtist || i.title : i?.artist || '',
  };
})();

/* Media keys, lock screens and the system's own controls. */
(() => {
  const m = navigator.mediaSession; if (!m) return; const acts = { play: () => Player.paused && Player.toggle(), pause: () => !Player.paused && Player.toggle(), stop: Player.stop, nexttrack: () => Player.next(), previoustrack: Player.prev, seekto: e => Player.seek(e.seekTime), seekbackward: e => Player.seek(Player.deck.time - (e.seekOffset || 10)), seekforward: e => Player.seek(Player.deck.time + (e.seekOffset || 10)) }; for (const k in acts) try { m.setActionHandler(k, acts[k]); } catch {}
  const show = async () => { const i = Player.now; if (!i) { m.metadata = null; return; } const u = await Art.url(i).catch(() => ''); if (i !== Player.now) return; m.metadata = new MediaMetadata({ title: Player.title(i), artist: Player.artist(i), album: i.album || '', artwork: u ? [{ src: new URL(u, location.href).href, sizes: '512x512' }] : [] }); document.title = (Player.title(i) ? Player.title(i) + ' · ' : '') + 'EDX Player'; }; hear('now', show); hear('named', show);
  const state = () => { m.playbackState = !Player.now ? 'none' : Player.paused ? 'paused' : 'playing'; const d = Player.deck; try { if (Player.now && Number.isFinite(d.duration) && d.duration > 0) m.setPositionState({ duration: d.duration, position: clamp(d.time, 0, d.duration), playbackRate: d.rate }); else m.setPositionState(); } catch {} }; hear('state', state); hear('seek', state);
})();

/* Telling others: Discord, Last.fm and ListenBrainz. All off until you turn them on. */
const Share = (() => {
  let quiet = 0; const web = async i => { const u = await Art.url(i).catch(() => ''); return /^https:/.test(u) ? u : ''; };
  const discord = soon(async () => { if (!Host.on || !Settings.v.discordOn) return; const i = Player.now, d = Player.deck; try { if (!i || d.paused) return await Host.call('discord', { key: Settings.v.discord }); const s = Date.now() - d.time * 1000; await Host.call('discord', { key: Settings.v.discord, play: { title: Player.title(i) || 'Something', artist: Player.artist(i), album: i.album || Sources.NAMES[i.kind], art: await web(i), start: Math.round(s), end: d.live || !d.duration ? 0 : Math.round(s + d.duration * 1000), video: !!i.video, link: i.kind === 'file' ? '' : i.link || '' } }); quiet = 0; } catch (e) { if (!quiet++) toast(e.message); } }, 1500);
  for (const e of ['now', 'state', 'seek', 'named']) hear(e, discord); hear('settings', k => { if (k === 'discordOn' && !Settings.v.discordOn && Host.on) Host.call('discord', {}).catch(() => {}); else if (/^discord/.test(k)) discord(); });
  const who = i => i && Player.title(i) && Player.artist(i) && !(i.kind === 'radio' && !i.songTitle) ? { track: Player.title(i), artist: Player.artist(i), ...(i.album && !i.songTitle ? { album: i.album } : {}) } : null;
  const fm = (method, more) => { const k = Settings.v.lastfm; return k?.sk ? Host.call('lastfm', { form: { method, api_key: k.key, secret: k.secret, sk: k.sk, ...more } }).catch(e => console.warn(e)) : null; }, lb = (type, i, t) => Settings.v.lbToken && fetch('https://api.listenbrainz.org/1/submit-listens', { method: 'POST', headers: { Authorization: 'Token ' + Settings.v.lbToken, 'Content-Type': 'application/json' }, body: JSON.stringify({ listen_type: type, payload: [{ ...(t ? { listened_at: t } : {}), track_metadata: { artist_name: i.artist, track_name: i.track, ...(i.album ? { release_name: i.album } : {}), additional_info: { media_player: 'EDX Player', submission_client: 'EDX Player' } } }] }) }).catch(e => console.warn(e));
  hear('now', () => setTimeout(() => { const i = who(Player.now); if (!Settings.v.scrobble || !i) return; fm('track.updateNowPlaying', i); lb('playing_now', i); }, 3000)); hear('heard', it => { const i = who(it); if (!Settings.v.scrobble || !i) return; const t = Math.round(Date.now() / 1000 - Player.deck.time); fm('track.scrobble', { ...i, timestamp: String(t) }); lb('single', i, t); });
  return { async lastfm(key, secret) { const t = await Host.call('lastfm', { form: { method: 'auth.getToken', api_key: key, secret } }); await Host.call('open', { url: `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(key)}&token=${encodeURIComponent(t.token)}` }); if (!await ask('Last.fm', 'Allow EDX Player on the page that just opened, then come back here.', 'I\'ve allowed it')) return; const s = await Host.call('lastfm', { form: { method: 'auth.getSession', api_key: key, secret, token: t.token } }); Settings.set('lastfm', { key, secret, sk: s.session.key, name: s.session.name }); Settings.set('scrobble', true); toast('Last.fm is connected as ' + s.session.name); } };
})();
