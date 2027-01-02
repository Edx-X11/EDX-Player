/* Turns anything you can give it into something a deck can play. (MIT)
   Files, radio, web addresses and torrents play through the decks themselves. YouTube, SoundCloud and Spotify only
   allow their own players, so those sit on the screen and are driven from here. */
'use strict';
const ODD = /\.(avi|wmv|flv|mpe?g|m?2?ts|vob|3gp|divx|rmv?b?|asf|wma|aiff?|ape|wv|mka|ac3|dts|amr|mpc|tta)$/i, MOVIE = /\.(mp4|m4v|webm|mov|ogv|mkv|avi|wmv|flv|mpe?g|m?2?ts|vob|3gp|divx|rmv?b|asf)$/i, SOUND = /\.(mp3|m4[ab]|aac|flac|og[ag]|opus|wav|weba|wma|aiff?|ape|wv|mka|ac3|dts|amr|mpc|tta)$/i;
const Sources = (() => {
  const YT = /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i, base = p => p.split(/[\\/]/).pop();
  const NAMES = { file: 'This computer', blob: 'Dropped in', web: 'Web', radio: 'Radio', youtube: 'YouTube', soundcloud: 'SoundCloud', mixcloud: 'Mixcloud', spotify: 'Spotify', torrent: 'Torrent', page: 'yt-dlp', song: 'Came with the player' };
  const item = (kind, src, more = {}) => ({ id: uid(), kind, src, title: '', artist: '', ...more });
  const key = i => i.kind + ':' + i.src;

  /** One box for everything: a link, an address, a magnet, a path. Gives a list of things to play. */
  async function open(text) {
    text = String(text).trim(); if (!text) return []; let m;
    if (/^magnet:/i.test(text)) return torrent(text);
    if (/^(?:\/|[a-z]:\\|\\\\)/i.test(text) && Host.on) { if (/\.torrent$/i.test(text)) return torrent('base64:' + b64(await (await fetch(Host.file(text))).arrayBuffer())); if (/\.(m3u8?|pls|xspf)$/i.test(text)) return Lists.read(await (await fetch(Host.file(text))).text(), text); return [await fromPath(text)]; }
    if ((m = YT.exec(text))) { const l = /[?&]list=([\w-]+)/.exec(text), t = /[?&]t=(\d+)/.exec(text); return [item('youtube', m[1], { title: 'YouTube video', video: true, art: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg`, link: 'https://youtu.be/' + m[1], ...(l && !/^RD/.test(l[1]) ? { list: l[1] } : {}), ...(t ? { from: +t[1] } : {}) })]; }
    if ((m = /youtube\.com\/playlist\?(?:.*&)?list=([\w-]+)/i.exec(text))) return [item('youtube', 'list', { title: 'YouTube playlist', video: true, list: m[1], link: text })];
    if (/^(?:https?:\/\/)?(?:www\.|m\.|on\.)?soundcloud\.com\/./i.test(text)) { const u = /^http/i.test(text) ? text : 'https://' + text, p = new URL(u).pathname.split('/').filter(Boolean); return [item('soundcloud', u.split('?')[0], { title: (p[1] || p[0] || 'SoundCloud').replace(/-/g, ' '), artist: p[1] ? p[0] : '', link: u })]; }
    if ((m = /^(?:https?:\/\/)?(?:www\.|m\.)?mixcloud\.com(\/[^/?#]+\/[^/?#]+)/i.exec(text))) return [item('mixcloud', m[1] + '/', { title: plainly(m[1].split('/')[2]).replace(/-/g, ' '), artist: m[1].split('/')[1], link: 'https://www.mixcloud.com' + m[1] + '/' })];
    if ((m = /(?:open\.spotify\.com\/(?:intl-\w+\/)?|spotify:)(track|album|playlist|episode)[/:](\w{22})/i.exec(text))) return Spotify.open(m[1].toLowerCase(), m[2]);
    if (/^[\w-]+(\.[\w-]+)+([/:?]|$)/.test(text)) text = 'https://' + text; if (!/^https?:\/\//i.test(text)) throw new Error('That isn\'t an address, a magnet link or a file.');
    if (!URL.canParse(text)) throw new Error('That address isn\'t right. Check it and try again.'); const u = new URL(text), name = plainly(base(u.pathname)) || u.hostname; if (MOVIE.test(u.pathname) || SOUND.test(u.pathname)) return [item('web', text, { ...Tags.guess(name), video: MOVIE.test(u.pathname), link: text })];
    if (Settings.v.ytdlp && Host.info.ytdlp && !/\.(m3u8?|pls|aspx?)$|:\d+\/?|\/(stream|listen|live|radio)/i.test(u.host + u.pathname)) return [item('page', text, { title: name, link: text })];
    return [item('radio', text, { title: u.hostname, live: true, link: text })];
  }
  const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
  async function fromPath(p) { const i = item('file', p, { ...Tags.guess(base(p)), video: MOVIE.test(p), added: Date.now() }); Object.assign(i, await name(i)); return i; }
  /** Reads a file's own tags and keeps its cover. */
  async function name(i, src) { const t = await Tags.read(src || { url: Host.file(i.src) }), o = {}; for (const k of ['title', 'artist', 'album', 'albumArtist', 'genre', 'year', 'track', 'bpm', 'dur', 'gain', 'words', 'video']) if (t[k]) o[k] = t[k]; if (t.art && t.art.size > 200 && t.art.size < 12e6) { const k = 'c:' + (t.album ? (t.albumArtist || t.artist || '') + '|' + t.album : key(i)); if (!Art.has.has(k)) { Art.has.add(k); await Shelf.put('art', k, t.art); } o.cover = k; } else if (t.album) { const k = 'c:' + (t.albumArtist || t.artist || '') + '|' + t.album; if (Art.has.has(k)) o.cover = k; } return o; }
  async function fromFiles(files) {
    const out = []; for (const f of files) {
      if (/\.wsz$/i.test(f.name) || /\.zip$/i.test(f.name)) { Skin.add(f).catch(oops); continue; } if (/\.torrent$/i.test(f.name)) { out.push(...await torrent('base64:' + b64(await f.arrayBuffer()))); continue; } if (/\.(m3u8?|pls|xspf|json)$/i.test(f.name)) { out.push(...Lists.read(await f.text(), '')); continue; } if (/\.(lrc)$/i.test(f.name)) { Lyrics.give(await f.text()); continue; } if (/\.(srt|vtt|ass|ssa)$/i.test(f.name)) { Subs.give(await f.text(), f.name); continue; } if (/\.rbis$/i.test(f.name)) { Scripts.offer(await f.text()); continue; }
      if (!/^(audio|video)\//.test(f.type) && !MOVIE.test(f.name) && !SOUND.test(f.name)) continue; const i = item('blob', uid(), { ...Tags.guess(f.name), name: f.name, video: /^video/.test(f.type) || MOVIE.test(f.name), added: Date.now() }); held.set(i.src, f); Object.assign(i, await name(i, f)); if (f.size < 400e6) Shelf.put('files', i.src, f); out.push(i);
    } return out;
  }
  const held = new Map();
  async function torrent(x) {
    if (!Host.on) throw new Error('Torrents need EDX Player for computers.'); if (!Settings.v.torrentOk) { if (!await ask('Before the first torrent', 'While a torrent is open, everyone else in it can see your internet address, and you send pieces of it to them, as they do to you. In most countries sharing something without its owner\'s permission is against the law, so keep to what you\'re allowed to share.', 'I understand')) return []; Settings.set('torrentOk', true); }
    toast('Looking for people sharing that…', null, 9000); Host.call('torrent-share', { flag: Settings.v.torrentShare }); const t = await Host.call('torrent', { text: x }); Dock.show('swarm'); return t.files.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })).map(f => item('torrent', f.url, { ...Tags.guess(base(f.path)), album: t.name, video: MOVIE.test(f.path), odd: ODD.test(f.path), name: f.path }));
  }

  /** Puts something on a deck, ready to play from a moment in it. */
  async function mount(d, i, at = 0) {
    d.clear(); d.form(i.video); d.item = i; const stay = () => { if (d.item !== i) throw Object.assign(new Error('replaced'), { gone: true }); }; d.live = !!i.live;
    if (i.kind === 'youtube') { d.ext = YouTube(d, i, at || i.from || 0); return; } if (i.kind === 'soundcloud') { d.ext = SoundCloud(d, i, at); return; } if (i.kind === 'mixcloud') { d.ext = Mixcloud(d, i, at); return; } if (i.kind === 'spotify') { d.ext = await Spotify.deck(d, i, at); stay(); return; }
    if (Sound.plain() && Phone.can(i)) { d.ext = Phone.deck(d, i, at); if (!i.live) study(i); return; }
    let url, odd = i.odd || ODD.test(i.name || i.src), q = '';
    const disk = i.kind === 'file' ? i.src : Pods.path(i); if (i.kind === 'song') url = i.src; else if (disk) { url = Host.file(disk); q = 'p=' + encodeURIComponent(disk); } else if (i.kind === 'blob') { const f = held.get(i.src) || await Shelf.get('files', i.src); stay(); if (!f) throw new Error(`"${i.title}" was only here for that visit. Drop it in again.`); held.set(i.src, f); url = d.blob = URL.createObjectURL(f); } else if (i.kind === 'torrent') { url = i.src.replace(/^\//, ''); q = 'u=' + encodeURIComponent(i.src); }
    else if (i.kind === 'page') { const r = await Host.call('resolve', { url: i.src }); stay(); if (r.title) i.title = r.title; i.artist ||= r.artist || ''; i.art ||= r.art; i.video = r.video; i.live = d.live = r.live; url = Host.via(r.url); q = 'u=' + encodeURIComponent(r.url); tellAll('named', i); } else { url = Host.via(i.src); q = 'u=' + encodeURIComponent(i.src); if (!Host.on) { d.ext = Plain(d, i, at); return; } }
    const turn = async why => { if (!Host.on || i.kind === 'blob' || d.remake) throw new Error(why || 'This browser can\'t play that kind of file.'); const p = await Host.call('probe', disk ? { path: disk } : { url: decodeURIComponent(q.slice(2)) }); stay(); d.long = p.duration || 0; if (!p.duration) d.live = true; i.dur ||= p.duration; i.inner = p.subs; i.video = p.video; const mp4 = d.el.canPlayType('video/mp4; codecs="avc1.64001f,mp4a.40.2"'); d.remake = t => { const go = !d.el.paused || d.starting; d.base = d.live ? 0 : t; d.el.src = `convert?${q}&t=${d.base}${mp4 ? '' : '&f=webm'}`; d.apply(); if (go) d.el.play().catch(() => {}); }; d.remake(at); tellAll('named', i); };
    if (odd) await turn(); else {
      if (i.kind !== 'radio' || !await feed(d, url)) { stay(); d.el.src = url; } d.apply(); if (at && !d.live) d.el.currentTime = at;
      await new Promise((ok, no) => { const el = d.el, off = () => { clearTimeout(t); el.removeEventListener('loadedmetadata', good); el.removeEventListener('error', bad); }, good = () => { off(); ok(); }, bad = async () => { off(); if (d.item !== i) return ok(); try { const why = disk || ['torrent', 'song'].includes(i.kind) ? null : await reason(url); await turn(why); ok(); } catch (e) { no(e); } }, t = setTimeout(good, 30000); el.addEventListener('loadedmetadata', good); el.addEventListener('error', bad); }); stay();
      if (!Number.isFinite(d.el.duration) && !d.long) { if (!['file', 'blob', 'song'].includes(i.kind)) d.live = true; } else if (d.el.duration) { i.dur = d.el.duration; i.live = d.live = false; } if (d.el.videoWidth) i.video = true;
    }
    d.gain(i.gain || 0); d.measured = i.gain != null; if (!i.live) study(i, odd && i.kind === 'file' ? `convert?${q}${d.el.canPlayType('video/mp4; codecs="mp4a.40.2"') ? '' : '&f=webm'}` : url).then(s => { if (s) { i.bpm ||= s.bpm; i.dur ||= s.dur; } if (s && d.item === i) { tellAll('named', i); d.gain(s.gain); d.measured = true; } });
  }
  /** Live MP3 and AAC, handed to the player as they arrive. Left to fetch it itself, Chromium waits for 256 KB before the first
      sound, which is 16 seconds of an ordinary station. Says false when it isn't that kind of stream. */
  async function feed(d, url) {
    if (!globalThis.MediaSource) return false; const stop = d.feed = new AbortController(); let r; try { r = await fetch(url, { signal: stop.signal }); } catch { return false; }
    const type = { 'audio/mpeg': 'audio/mpeg', 'audio/mp3': 'audio/mpeg', 'audio/aac': 'audio/aac' }[(r.headers.get('content-type') || '').split(';')[0]]; if (d.feed !== stop || !r.ok || !type || r.headers.get('content-length') || !MediaSource.isTypeSupported(type)) { stop.abort(); return false; }
    const m = new MediaSource(), el = d.el; m.addEventListener('sourceopen', async () => {
      try {
        const b = m.addSourceBuffer(type), rd = r.body.getReader(), did = () => new Promise(k => b.addEventListener('updateend', k, { once: true }));
        for (;;) { const x = await rd.read(); if (x.done || stop.signal.aborted) break; for (;;) try { const w = did(); b.appendBuffer(x.value); await w; break; } catch (e) { if (e.name !== 'QuotaExceededError' || stop.signal.aborted) throw e; await wait(1000); } if (b.buffered.length && el.currentTime - b.buffered.start(0) > 120) { const w = did(); b.remove(0, el.currentTime - 30); await w; } }
      } catch {} if (!stop.signal.aborted && m.readyState === 'open') try { m.endOfStream('network'); } catch {} /* a station never ends, so the deck tries it again */
    }, { once: true }); el.src = d.blob = URL.createObjectURL(m); return true;
  }
  const reason = async u => { try { const c = new AbortController(), r = await fetch(u, { signal: c.signal }), t = r.ok ? '' : (await r.text()).slice(0, 200).trim(); c.abort(); return t || null; } catch { return null; } };

  // ---- a song's shape, kept so it's only worked out once
  const studied = new Map(); let line = Promise.resolve();
  function study(i, url) {
    const k = key(i); if (studied.has(k)) return studied.get(k); if (i.kind === 'torrent' || i.kind === 'page' || i.kind === 'radio' || (i.dur || 0) > 1500) return Promise.resolve(null);
    const p = (async () => { const kept = await Shelf.get('waves', k); if (kept) return kept; if (i.kind === 'file' && ODD.test(i.src) && !url) return null; if (i.video && (i.size || 0) > 220e6) return null; url ||= i.kind === 'song' ? i.src : i.kind === 'file' ? Host.file(i.src) : i.kind === 'web' && Host.on ? Host.via(i.src) : null; let r = null; await (line = line.then(async () => { try { const b = i.kind === 'blob' ? await held.get(i.src)?.arrayBuffer() : url && await (await fetch(url)).arrayBuffer(); if (b && b.byteLength < 220e6) { r = await Sound.study(b); Shelf.put('waves', k, r); } } catch (e) { console.warn('no waveform', e.message); } })); return r; })().then(r => { if (r) { if (r.bpm && !i.bpm) i.bpm = r.bpm; i.dur ||= r.dur; } else studied.delete(k); tellAll('studied', { item: i, wave: r }); return r; }); studied.set(k, p); return p;
  }

  // ---- players that belong to somebody else
  const frame = (d, src, allow, title) => { const f = h('iframe', { src, allow, title, referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true }); Screen.put(d, f); return f; };
  const shell = d => { const x = { time: 0, duration: NaN, paused: true, at: 0, rate: 1, move(t) { this.t0 = t; this.at = performance.now(); }, t0: 0 }; Object.defineProperty(x, 'time', { get() { return this.paused || !this.at ? this.t0 : Math.min(this.t0 + (performance.now() - this.at) / 1000 * this.rate, this.duration || 1e9); } }); x.say = e => tellAll('deck', { deck: d, e }); return x; };
  function YouTube(d, i, at) {
    const O = 'https://www.youtube-nocookie.com', x = shell(d), q = new URLSearchParams({ enablejsapi: '1', playsinline: '1', rel: '0', start: String(Math.floor(at)), origin: location.origin, ...(i.list ? { listType: 'playlist', list: i.list } : {}) }), f = frame(d, `${O}/embed/${i.src === 'list' ? 'videoseries' : i.src}?${q}`, 'autoplay; encrypted-media; picture-in-picture; fullscreen', 'YouTube'); let ready = false, want = false, v = 1;
    const post = m => f.contentWindow?.postMessage(JSON.stringify({ ...m, id: 1, channel: 'widget' }), O), cmd = (func, ...args) => post({ event: 'command', func, args });
    const t = setInterval(() => ready ? clearInterval(t) : post({ event: 'listening' }), 300), on = e => {
      if (e.source !== f.contentWindow || e.origin !== O || typeof e.data !== 'string') return; let m; try { m = JSON.parse(e.data); } catch { return; }
      if (!ready && ['initialDelivery', 'onReady', 'infoDelivery'].includes(m.event)) { ready = true; for (const n of ['onStateChange', 'onError']) cmd('addEventListener', n); cmd('setVolume', Math.round(v * 100)); if (want) cmd('playVideo'); }
      if (m.event === 'onError') { const c = m.info; i.failed = true; x.error = c === 101 || c === 150 ? 'YouTube won\'t play this one here. Its owner may not allow it in other players, or YouTube may want you to sign in on its own site first.' : c === 153 ? 'YouTube wouldn\'t accept this player.' : 'YouTube couldn\'t play that video.'; return x.say('error'); }
      const s = m.event === 'onStateChange' ? { playerState: m.info } : m.info && typeof m.info === 'object' ? m.info : {}; if (s.videoData?.title && (i.title !== s.videoData.title)) { i.title = s.videoData.title; i.artist = s.videoData.author || ''; if (i.list && s.videoData.video_id) i.art = `https://i.ytimg.com/vi/${s.videoData.video_id}/hqdefault.jpg`; tellAll('named', i); } if (s.duration) { const n = x.duration; x.duration = s.duration; i.dur = s.duration; if (n !== s.duration) x.say('durationchange'); } if (s.videoData?.isLive) { i.live = d.live = true; } if (s.playbackRate) x.rate = s.playbackRate; if (s.currentTime != null) x.move(s.currentTime); if (s.playlist) x.last = (s.playlistIndex ?? 0) >= s.playlist.length - 1;
      if (s.playerState != null && s.playerState !== x.state) { x.state = s.playerState; if (x.state === 1) { x.move(x.t0); x.paused = false; x.say('play'); } else if (x.state === 2) { x.t0 = x.time; x.paused = true; x.say('pause'); } else if (x.state === 0 && (!i.list || x.last !== false)) { x.paused = true; x.say('ended'); } }
    }; addEventListener('message', on);
    return Object.assign(x, { frame: f, play() { want = true; if (ready) cmd('playVideo'); }, pause() { want = false; cmd('pauseVideo'); }, seek(s) { x.move(s); cmd('seekTo', s, true); }, volume(n) { v = n; cmd('setVolume', Math.round(n * 100)); }, speed(r) { cmd('setPlaybackRate', r); }, end() { clearInterval(t); removeEventListener('message', on); Screen.take(d); } });
  }
  function SoundCloud(d, i, at) {
    const O = 'https://w.soundcloud.com', x = shell(d), f = frame(d, `${O}/player/?${new URLSearchParams({ url: i.src, visual: 'true', show_comments: 'false', hide_related: 'true', show_teaser: 'false' })}`, 'autoplay; encrypted-media', 'SoundCloud'); let ready = false, want = false, v = 1; const post = (method, value) => f.contentWindow?.postMessage(JSON.stringify({ method, value }), O), names = ['play', 'pause', 'finish', 'playProgress', 'error'];
    const t = setInterval(() => ready ? clearInterval(t) : post('addEventListener', 'ready'), 400), on = e => {
      if (e.source !== f.contentWindow || e.origin !== O || typeof e.data !== 'string') return; let m; try { m = JSON.parse(e.data); } catch { return; }
      switch (m.method) { case 'ready': if (ready) return; ready = true; for (const n of names) post('addEventListener', n); post('setVolume', v * 100); post('getDuration'); post('getCurrentSound'); if (at) post('seekTo', at * 1000); if (want) post('play'); break; case 'getDuration': if (m.value) { x.duration = i.dur = m.value / 1000; x.say('durationchange'); } break; case 'getCurrentSound': if (m.value?.title) { i.title = m.value.title; i.artist = m.value.user?.username || i.artist; i.art = m.value.artwork_url?.replace('-large', '-t500x500') || i.art; i.genre ||= m.value.genre || ''; tellAll('named', i); } break; case 'playProgress': x.move((m.value?.currentPosition || 0) / 1000); break; case 'play': x.paused = false; x.move(x.t0); post('getDuration'); post('getCurrentSound'); x.say('play'); break; case 'pause': x.t0 = x.time; x.paused = true; x.say('pause'); break; case 'finish': x.paused = true; x.say('ended'); break; case 'error': x.error = 'SoundCloud couldn\'t play that.'; x.say('error'); }
    }; addEventListener('message', on);
    return Object.assign(x, { frame: f, play() { want = true; if (ready) post('play'); }, pause() { want = false; post('pause'); }, seek(s) { x.move(s); post('seekTo', s * 1000); }, volume(n) { v = n; post('setVolume', n * 100); }, end() { clearInterval(t); removeEventListener('message', on); Screen.take(d); } });
  }
  function Mixcloud(d, i, at) {
    const O = 'https://player-widget.mixcloud.com', x = shell(d), f = frame(d, `${O}/widget/iframe/?${new URLSearchParams({ feed: i.src, autoplay: '1', hide_artwork: '0' })}`, 'autoplay; encrypted-media', 'Mixcloud'); let ready = false, want = false, v = 1, n = 0, len = null, went = !at; const post = m => f.contentWindow?.postMessage(JSON.stringify(m), O), call = (methodName, ...args) => post({ type: 'method', data: { methodId: ++n, methodName, args } });
    const t = setInterval(() => ready ? clearInterval(t) : post({ type: 'getApi' }), 500), on = e => {
      if (e.source !== f.contentWindow || e.origin !== O || typeof e.data !== 'string') return; let m; try { m = JSON.parse(e.data); } catch { return; } if (m.mixcloud !== 'playerWidget') return;
      if (m.type === 'ready') post({ type: 'getApi' }); if (m.type === 'api' && !ready) { ready = true; call('setVolume', v); call('getDuration'); len = n; if (want) call('play'); } if (m.type === 'methodResponse' && m.data?.methodId === len && m.data.value > 0) { x.duration = i.dur = m.data.value; x.say('durationchange'); }
      if (m.type === 'event') { const a = m.data?.args || []; switch (m.data?.eventName) { case 'progress': if (!went && a[0] >= 0) { went = true; call('seek', at); } x.move(+a[0] || 0); if (a[1] > 0 && x.duration !== a[1]) { x.duration = i.dur = a[1]; x.say('durationchange'); } break; case 'play': x.paused = false; x.move(x.t0); x.say('play'); break; case 'pause': x.t0 = x.time; x.paused = true; x.say('pause'); break; case 'ended': x.paused = true; x.say('ended'); break; case 'error': x.error = 'Mixcloud couldn\'t play that.'; x.say('error'); } }
    }; addEventListener('message', on);
    return Object.assign(x, { frame: f, play() { want = true; if (ready) call('play'); }, pause() { want = false; call('pause'); }, seek(s) { x.move(s); call('seek', s); }, volume(k) { v = k; call('setVolume', k); }, end() { clearInterval(t); removeEventListener('message', on); Screen.take(d); } });
  }
  /** The web version can't carry other sites' sound, so it plays without the equaliser. */
  function Plain(d, i, at) { const el = h(i.video ? 'video' : 'audio', { src: i.src, playsinline: true }), x = { get time() { return el.currentTime; }, get duration() { return el.duration; }, get paused() { return el.paused; }, play: () => el.play(), pause: () => el.pause(), seek: t => { el.currentTime = t; }, volume: v => { el.volume = clamp(v, 0, 1); }, speed: r => { el.playbackRate = r; }, end() { el.pause(); el.removeAttribute('src'); Screen.take(d); } }; if (at) el.currentTime = at; for (const e of ['play', 'pause', 'ended', 'error', 'durationchange']) el.addEventListener(e, () => { if (e === 'error') x.error = 'That couldn\'t be played here.'; tellAll('deck', { deck: d, e }); }); if (i.video) Screen.put(d, el); return x; }
  return { NAMES, open, fromPath, fromFiles, name, mount, study, key, item, held, torrent, base, shell };
})();

/* Spotify, through its own player for websites. It needs Premium and your own client ID, and its rules are kept: no
   mixing with anything else, no changing its sound, and the cover always shows. */
const Spotify = (() => {
  const SCOPE = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state user-library-read playlist-read-private'; let sdk = null, device = '', player = null, cur = null, poll = 0; const u8 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), back = () => location.origin + '/back.html';
  const grant = async form => { const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', body: new URLSearchParams({ client_id: Settings.v.spotifyId, ...form }) }), v = await r.json(); if (!r.ok) throw new Error('Spotify said no: ' + (v.error_description || v.error || r.status)); Settings.set('spotify', { access: v.access_token, refresh: v.refresh_token || Settings.v.spotify?.refresh, until: Date.now() + (v.expires_in - 60) * 1000 }); return v.access_token; };
  async function connect() {
    if (!Host.on) throw new Error('Spotify needs EDX Player for computers.'); const id = Settings.v.spotifyId.trim(); if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error('Paste your Spotify client ID first. It\'s 32 letters and numbers.'); const ver = u8(crypto.getRandomValues(new Uint8Array(48))), state = uid(), q = new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: back(), scope: SCOPE, state, code_challenge_method: 'S256', code_challenge: u8(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver))) }), ch = new BroadcastChannel('edx-player-back');
    const w = open('https://accounts.spotify.com/authorize?' + q, 'spotify', 'width=520,height=760'); if (!w) throw new Error('The browser blocked Spotify\'s sign-in window. Allow it and try again.');
    try { const m = await new Promise((ok, no) => { const t = setTimeout(() => no(new Error('The sign-in took too long.')), 3e5); ch.onmessage = e => { if (e.data.state === state) { clearTimeout(t); ok(e.data); } }; }); if (!m.code) throw new Error('Spotify\'s sign-in was cancelled.'); await grant({ grant_type: 'authorization_code', code: m.code, redirect_uri: back(), code_verifier: ver }); toast('Spotify is connected'); tellAll('spotify'); } finally { ch.close(); }
  }
  let renewing = null; const token = async () => { const s = Settings.v.spotify; if (!s) throw new Error('Connect Spotify first, in the library.'); if (s.until > Date.now()) return s.access; return renewing ||= grant({ grant_type: 'refresh_token', refresh_token: s.refresh }).finally(() => { renewing = null; }); };
  async function api(path, opt = {}) { const r = await fetch('https://api.spotify.com/v1' + path, { ...opt, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' } }); if (r.status === 204 || r.status === 202) return null; const t = await r.text(); let v = null; try { v = JSON.parse(t); } catch {} if (!r.ok) throw new Error('Spotify: ' + (v?.error?.message || r.status)); return v; }
  const track = (t, al) => ({ id: uid(), kind: 'spotify', src: t.uri, title: t.name, artist: (t.artists || []).map(a => a.name).join(', ') || t.show?.publisher || '', album: (t.album || al)?.name || t.show?.name || '', art: (t.album || al || t)?.images?.[0]?.url || '', dur: t.duration_ms / 1000, link: t.external_urls?.spotify || '' });
  async function open_(kind, id) {
    if (kind === 'track') return [track(await api('/tracks/' + id))]; if (kind === 'episode') return [track(await api('/episodes/' + id))]; if (kind === 'album') { const a = await api('/albums/' + id); return a.tracks.items.map(t => track(t, a)); } let out = [], at = `/playlists/${id}/items?limit=50`; while (at && out.length < 500) { const p = await api(at); out.push(...p.items.map(x => x.item || x.track).filter(t => t?.uri && !t.is_local).map(t => track(t))); at = p.next?.replace('https://api.spotify.com/v1', ''); } return out;
  }
  const load = () => sdk ||= (async () => {
    await token(); await new Promise((ok, no) => { globalThis.onSpotifyWebPlaybackSDKReady = ok; const s = h('script', { src: 'https://sdk.scdn.co/spotify-player.js' }); s.onerror = () => no(new Error('Spotify\'s player didn\'t load.')); document.head.append(s); setTimeout(() => no(new Error('Spotify\'s player didn\'t load.')), 20000); });
    player = new window.Spotify.Player({ name: 'EDX Player', getOAuthToken: f => token().then(f).catch(oops), volume: Sound.vol() }); const fail = (e, t) => player.addListener(e, x => { toast(t || 'Spotify: ' + x.message, null, 9000); if (cur) { cur.error = t || x.message; cur.say('error'); } }); fail('account_error', 'Spotify only plays here with Premium.'); fail('authentication_error'); fail('initialization_error', 'Spotify\'s player can\'t run in this browser. Chrome, Edge, Safari and Firefox can.'); fail('playback_error');
    player.addListener('player_state_changed', s => { const x = cur; if (!x || !s) return; const done = s.paused && s.position === 0 && x.going && s.track_window.previous_tracks.some(t => t.uri === x.uri || t.linked_from?.uri === x.uri); x.duration = s.duration / 1000; x.move(s.position / 1000); if (done) { x.paused = true; x.going = false; return x.say('ended'); } if (s.position > 0) x.going = true; if (x.paused !== s.paused) { x.paused = s.paused; x.say(s.paused ? 'pause' : 'play'); } });
    await new Promise((ok, no) => { player.addListener('ready', e => { device = e.device_id; ok(); }); player.connect().then(y => { if (!y) no(new Error('Spotify wouldn\'t connect.')); }); setTimeout(() => no(new Error('Spotify took too long to connect.')), 20000); });
  })().catch(e => { sdk = null; throw e; });
  async function deck(d, i, at) {
    await load(); const x = cur = Sources.shell(d); x.uri = i.src; x.duration = i.dur || NaN; let begun = false; x.move(at);
    return Object.assign(x, { async play() { await player.activateElement?.(); if (begun) return player.resume(); begun = true; await api('/me/player/play?device_id=' + device, { method: 'PUT', body: JSON.stringify({ uris: [i.src], position_ms: Math.round(at * 1000) }) }); }, pause() { x.paused = true; player.pause(); }, seek(s) { x.move(s); player.seek(s * 1000); }, volume(v) { player.setVolume(clamp(v, 0, 1)); }, end() { player.pause(); if (cur === x) cur = null; } });
  }
  return { connect, open: open_, api, track, deck, get on() { return !!Settings.v.spotify; }, off() { player?.disconnect(); sdk = null; Settings.set('spotify', null); tellAll('spotify'); }, search: async q => (await api('/search?' + new URLSearchParams({ q, type: 'track', limit: '10' }))).tracks.items.map(t => track(t)), saved: async o => (await api('/me/tracks?limit=50&offset=' + (o || 0))).items.map(x => track(x.track)), lists: async () => (await api('/me/playlists?limit=50')).items.filter(Boolean) };
})();

/** Covers, wherever they come from. */
const Art = {
  has: new Set(), urls: new Map(),
  async url(i) { if (!i) return ''; if (i.cover) { if (!this.urls.has(i.cover)) this.urls.set(i.cover, Shelf.get('art', i.cover).then(b => b ? URL.createObjectURL(b) : '')); const u = await this.urls.get(i.cover); if (u) return u; } if (i.art) return i.art; if (i.kind === 'file' && Host.on && !i.looked) { i.looked = true; try { const b = await Host.call('beside', { path: i.src }); if (b.cover[0]) return i.art = Host.file(b.cover[0]); } catch {} } return ''; },
  /** The same picture somewhere its colours can be read. */
  async pixels(i, n = 48) { let u = await this.url(i); if (!u) return null; if (/^https?:/.test(u)) { if (!Host.on || i.kind === 'spotify') { const m = new Image(); m.crossOrigin = 'anonymous'; m.src = u; await m.decode(); return this.draw(m, n); } const r = await fetch(Host.via(u)); if (!r.ok) return null; return this.draw(await createImageBitmap(await r.blob()), n); } const m = new Image(); m.src = u; await m.decode(); return this.draw(m, n); },
  draw(m, n) { const c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, n, n); return g.getImageData(0, 0, n, n).data; },
  /** An empty picture that fills itself in, drawn from the name when there's no cover. */
  img(i, cls = '') { const b = h('span', { class: 'art ' + cls, style: `--h:${[...(i?.album || i?.artist || i?.title || 'E')].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) % 360}` }, icon(i?.kind === 'radio' ? 'radio' : i?.video ? 'film' : 'note')); this.url(i).then(u => { if (!u) return; const m = h('img', { src: u, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }); m.onerror = () => m.remove(); b.append(m); }).catch(() => {}); return b; },
};
