/* Taking your things with you: to your phone or another computer straight from this one, or in a backup file. (MIT)
   Sending needs no account. The two find each other the way rooms do, then talk directly. Everything between them is
   locked with the code on the screen, so the ones who pass on the introduction can't read it. */
'use strict';

/** Your settings, playlists, stations and podcasts as one thing that can be sent or saved. */
const Pack = (() => {
  // what belongs to one device, or was agreed to on it
  const STAYS = ['volume', 'muted', 'spotify', 'layout', 'layoutName', 'seen', 'boxed', 'skin', 'saveOk', 'torrentOk'], ONLY_HERE = ['size', 'effects', 'around', 'vrc', 'vrcTo', 'discordOn', 'ytdlp', 'torrentShare', 'keylock'], SECRET = ['youtubeKey', 'jamendoId', 'lastfm', 'lbToken', 'spotifyId', 'discord'];
  const str = (v, n = 2000) => typeof v === 'string' ? v.slice(0, n) : '', num = v => Number.isFinite(v) ? v : undefined, web = v => /^https?:\/\//i.test(v) ? v : '', drop = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== false)), list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  /** One song as it came from elsewhere, with only what a song should have. */
  function clean(i) {
    if (!i || !Sources.NAMES[i.kind] || i.kind === 'torrent' || !str(i.src, 4000)) return null; const src = str(i.src, 4000); if (['web', 'radio', 'soundcloud', 'page'].includes(i.kind) && !web(src) || i.kind === 'song' && !/^songs\/\w+\.mp3$/.test(src) || i.kind === 'youtube' && !/^[\w-]{4,20}$/.test(src) || i.kind === 'mixcloud' && !/^\/[^/]+\/[^/]+\/$/.test(src)) return null;
    const o = { ...Sources.item(i.kind, src), ...drop({ artist: str(i.artist, 500), album: str(i.album, 500), albumArtist: str(i.albumArtist, 500), genre: str(i.genre, 200), name: str(i.name, 500), by: str(i.by, 100), pod: str(i.pod, 2000), list: str(i.list, 100), link: web(str(i.link)), art: /^songs\/\w+\.jpg$/.test(i.art) ? i.art : web(str(i.art)), year: num(i.year), track: num(i.track), dur: num(i.dur), bpm: num(i.bpm), gain: num(i.gain), day: num(i.day), added: num(i.added), video: i.video === true, live: i.live === true, odd: i.odd === true }) }; o.title = str(i.title, 500); if (i.cover && Art.has.has(i.cover)) o.cover = i.cover; return o;
  }
  const bare = ({ id, peaks, ...i }) => i, local = i => i.kind === 'file' || i.kind === 'blob', low = s => (s || '').toLowerCase().trim();

  /** what: any of setup, lists, plays; secrets; whole for a backup of this same device. */
  function make({ setup, lists, secrets, whole }) {
    const p = { edx: 'player', v: 1, at: Date.now(), from: Host.info.version || '' };
    if (setup) p.setup = Object.fromEntries(Object.entries(Settings.v).filter(([k, v]) => v != null && !STAYS.includes(k) && (whole || !ONLY_HERE.includes(k)) && (secrets || !SECRET.includes(k))));
    if (lists) Object.assign(p, { lists: Library.lists.map(l => ({ id: l.id, name: l.name, items: l.items.filter(i => i.kind !== 'torrent').map(bare) })), smart: Library.smart, stations: Library.stations.map(bare), pods: Pods.shows.map(({ latest, looked, ...s }) => s), places: Places.all, links: Library.items.filter(i => i.hand && !local(i) && i.kind !== 'song' && i.kind !== 'torrent').map(({ hand, plays, last, ...i }) => bare(i)) });
    if (whole) p.plays = Object.fromEntries(Library.items.filter(i => i.plays).map(i => [Sources.key(i), [i.plays, i.last || 0]]));
    return p;
  }
  const count = p => ({ setup: !!p.setup, lists: list(p.lists).length, stations: list(p.stations).length, pods: list(p.pods).length });
  const says = c => { const n = (x, a, b) => x ? `${x} ${x === 1 ? a : b}` : ''; return [c.setup && 'settings', n(c.lists, 'playlist', 'playlists'), n(c.stations, 'station', 'stations'), n(c.pods, 'podcast', 'podcasts'), n(c.songs, 'song', 'songs') + (c.size ? ` (${bytes(c.size)})` : '')].filter(Boolean); };

  /** Adds what's in a pack to what's here. Nothing of yours is taken away. Tells how many songs in playlists aren't here. */
  function take(p, same) {
    if (p?.edx !== 'player' || !(p.v >= 1)) throw new Error('That isn\'t a backup from EDX Player.'); if (p.v > 1) throw new Error('That was made by a newer EDX Player. Update this one first.');
    let missing = 0; const byName = new Map(); for (const i of Library.items) if (local(i)) { const k = low(i.title) + '|' + low(i.artist); byName.has(k) ? byName.get(k).push(i) : byName.set(k, [i]); }
    const here = i => { if (!local(i)) return i; const k = Library.get(Sources.key(i)); if (k) return { ...k }; const o = (byName.get(low(i.title) + '|' + low(i.artist)) || []).find(x => !x.dur || !i.dur || Math.abs(x.dur - i.dur) < 4); if (o) return { ...o }; missing++; return same && Host.on && i.kind === 'file' ? i : null; }, songs = l => list(l).map(clean).filter(Boolean).map(here).filter(Boolean);
    if (p.setup && typeof p.setup === 'object') for (const [k, v] of Object.entries(p.setup)) {
      if (!Object.hasOwn(Settings.v, k) || STAYS.includes(k) || v == null || (!same && ONLY_HERE.includes(k))) continue; const was = Settings.v[k]; if (was != null && (typeof was !== typeof v || Array.isArray(was) !== Array.isArray(v)) || typeof v === 'number' && !Number.isFinite(v)) continue;
      if (k === 'lastfm') { if (typeof v === 'object') Settings.set(k, v); } else if (Array.isArray(v)) { const l = list(v); Settings.set(k, [...was.filter(x => !l.some(y => y.id === x.id)), ...l]); } else if (k === 'eq') { if (Array.isArray(v.g) && v.g.every(Number.isFinite)) Settings.set(k, { ...was, ...v }); } else Settings.set(k, v);
    }
    const near = (a, l) => { const s = new Set(l.map(Sources.key)); return [...l, ...a.filter(i => !s.has(Sources.key(i)))]; };
    for (const l of list(p.lists)) { const items = songs(l.items), name = str(l.name, 80) || 'Playlist', o = Library.lists.find(x => x.id === l.id) || Library.lists.find(x => x.name === name); if (o) o.items = near(o.items, items); else Library.lists.push({ id: str(l.id, 40) || uid(), name, items }); } if (p.lists) Library.saveLists();
    for (const s of list(p.smart)) if (str(s.id, 40) && str(s.name) && s.size > 0 && list(s.parts).length && s.parts.every(x => x.pct >= 0 && list(x.where).length === x.where?.length && x.where.every(r => Object.hasOwn(Library.FIELDS, r.f)))) { const n = Library.smart.findIndex(x => x.id === s.id); n < 0 ? Library.smart.push(s) : Library.smart.splice(n, 1, s); } if (p.smart) Library.saveSmart();
    for (const s of list(p.stations).map(clean)) if (s && !Library.stations.some(x => x.src === s.src)) Library.star(s);
    if (p.links) Library.add(list(p.links).map(clean).filter(i => i && !local(i)));
    for (const s of list(p.pods)) if (str(s.src) && str(s.title) && !Pods.has(s)) Pods.keep({ id: uid(), kind: 'pod', src: str(s.src), title: str(s.title, 500), artist: str(s.artist, 500), genre: str(s.genre, 200), art: web(str(s.art)), feed: web(str(s.feed)), link: web(str(s.link)), count: num(s.count) || 0, since: num(s.since) || Date.now() });
    if (p.places && typeof p.places === 'object') Places.merge(p.places);
    if (p.plays && typeof p.plays === 'object') { for (const [k, v] of Object.entries(p.plays)) { const i = Library.get(k); if (i && Array.isArray(v) && v[0] > (i.plays || 0)) { i.plays = Math.floor(v[0]); i.last = Math.max(i.last || 0, num(v[1]) || 0); } } Library.save(); }
    return missing;
  }

  const day = () => new Date().toLocaleDateString('sv'), restart = async () => { for (const g of saving.all) g.flush(); await Store.settled(); location.reload(); }, again = async text => { if (await toast(text, 'Start again', 15000)) restart(); };
  /** A backup to keep. Keys and sign-ins only go in when asked, as anyone with the file could use them. */
  function backup() {
    let secrets = false; const d = dialog('Back up', 'small', h('p', {}, 'Saves your settings, playlists, stations, podcasts and how often you\'ve played things in one file. The songs themselves aren\'t in it.'), check('Put my keys and sign-ins in too', false, v => { secrets = v; }, 'YouTube, Jamendo, Last.fm and ListenBrainz. Anyone who gets the file could use them.'),
      h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => pickFile('.json,application/json', async f => { d.close(); await restore(await f.text()); }) }, 'Restore…'), h('button', { type: 'button', class: 'main', onclick: () => { Lists.give(`EDX Player backup ${day()}.json`, JSON.stringify(make({ setup: true, lists: true, secrets, whole: true })), 'application/json'); d.close(); } }, 'Save the backup')));
  }
  async function restore(text) { let p; try { p = JSON.parse(text); } catch { throw new Error('That isn\'t a backup from EDX Player.'); } if (p?.edx !== 'player') throw new Error('That isn\'t a backup from EDX Player.'); if (!await ask('Restore this backup?', `From ${new Date(p.at).toLocaleDateString()}: ${and(says(count(p))) || 'nothing much'}. It's added to what you have, and its settings replace yours.`, 'Restore')) return; const m = take(p, true); again(`Restored.${m ? ` ${m} song${m > 1 ? 's' : ''} in your playlists ${m > 1 ? 'aren\'t' : 'isn\'t'} on this device.` : ''} Start again to see all of it.`); }
  return { make, take, count, says, clean, backup, restore, restart };
})();

const Carry = (() => {
  const SITE = 'https://edx-x11.github.io/EDX-Player/app/', LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', PIECE = 32768, AHEAD = 6 << 20, te = new TextEncoder(), td = new TextDecoder();
  const fresh = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), x => LETTERS[x % 31]).join(''), show = c => c.slice(0, 5) + '-' + c.slice(5), read = t => { const c = (/(?:#get=|\/\/get\/)([\w-]+)/.exec(t)?.[1] || t).toLowerCase().replace(/[^a-z0-9]/g, ''); return c.length === 10 && [...c].every(x => LETTERS.includes(x)) ? c : ''; };
  const me = () => Phone.on ? Phone.ios ? 'an iPhone or iPad' : 'an Android phone' : Host.on ? { darwin: 'a Mac', windows: 'a Windows computer', freebsd: 'a FreeBSD computer' }[Host.info.platform] || 'a Linux computer' : 'the web version';

  /** A locked pipe over one direct connection. Pieces are numbered, so none can be left out, repeated or swapped; only
      the first hellos can go astray, while one side is still opening its end. */
  function pipe(pc, key, role, heard, shut) {
    const dc = pc.createDataChannel('edx', { negotiated: true, id: 100, ordered: true }); dc.binaryType = 'arraybuffer'; dc.bufferedAmountLowThreshold = 1 << 19; let out = 0, got = -1, q = Promise.resolve(), line = Promise.resolve(), over = false;
    const label = (r, n) => te.encode(`edx-carry:${r}:${n}`), end = why => { if (over) return; over = true; try { dc.close(); } catch {} shut(why); };
    const post = (type, body) => line = line.then(async () => { if (over) throw new Error('The connection closed.'); const n = out++, b = new Uint8Array(1 + body.length), iv = crypto.getRandomValues(new Uint8Array(12)); b[0] = type; b.set(body, 1); const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label(role, n) }, key, b)), w = new Uint8Array(16 + c.length); new DataView(w.buffer).setUint32(0, n); w.set(iv, 4); w.set(c, 16); if (dc.readyState === 'connecting') await new Promise(r => { dc.addEventListener('open', r); dc.addEventListener('close', r); }); if (dc.bufferedAmount > 2e6) await new Promise(r => { const go = () => { dc.removeEventListener('bufferedamountlow', go); dc.removeEventListener('close', go); r(); }; dc.addEventListener('bufferedamountlow', go); dc.addEventListener('close', go); }); if (dc.readyState !== 'open') throw new Error('The connection closed.'); dc.send(w); });
    dc.onmessage = e => { const b = e.data; q = q.then(async () => { if (over || !(b instanceof ArrayBuffer)) return; const n = new DataView(b).getUint32(0); if (got >= 0 && n !== got) throw new Error('Something was left out on the way.'); got = n + 1; const p = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: new Uint8Array(b, 4, 12), additionalData: label(role === 'a' ? 'b' : 'a', n) }, key, new Uint8Array(b, 16))); await heard(me_, p[0] ? p.subarray(1) : JSON.parse(td.decode(p.subarray(1)))); }).catch(x => end(x)); };
    dc.onclose = () => q.then(() => end()); const me_ = { say: m => post(0, te.encode(JSON.stringify(m))), data: b => post(1, b), end, get open() { return !over && dc.readyState === 'open'; }, dc }; return me_;
  }

  /** Adds this device's real address beside each made-up name the browser gave it. */
  const named = (sdp, ips) => sdp.replace(/^(a=candidate:\S+ \d+ udp \d+ )[\w-]+\.local( .*)\r\n/gmi, (l, a, b) => l + ips.map((ip, n) => a.replace(/^a=candidate:(\S+)/, (m, f) => 'a=candidate:' + f + (n + 1)) + ip + b + '\r\n').join(''));
  /** Joins the two by code. hello(pipe) runs for each way through that opens; the first to be used is kept. */
  async function meet(code, role, heard, say) {
    const mem = new Map(), id = await Patch.Identity.load({ get: async k => mem.get(k) ?? null, set: async (k, v) => void mem.set(k, v) }), room = new Patch.Room('#edxp-send', code, id), ips = Host.on ? await Host.call('near').catch(() => []) : [], plain = room.pc.bind(room), pipes = new Map(); let main = null, over = false, met = 0, locked = false, awake = null; try { awake = await navigator.wakeLock?.request('screen'); } catch {}
    room.pc = () => { const pc = plain(), d = Object.getOwnPropertyDescriptor(RTCPeerConnection.prototype, 'localDescription'); if (ips.length) Object.defineProperty(pc, 'localDescription', { get() { const v = d.get.call(pc); return v && { type: v.type, sdp: named(v.sdp, ips) }; } }); return pc; };
    const look = () => { for (const p of room.peers.values()) if (!pipes.has(p.pc)) { const x = pipe(p.pc, room.aes, role, (w, m) => { if (!main || main === w) return heard(w, m); }, why => { if (main !== x) return; main = null; if (locked) { stop(); say.lost(why); } else say.back?.(); }); pipes.set(p.pc, x); } if (role === 'b' && !main) for (const x of pipes.values()) if (x.open) x.say({ t: 'hello', from: me() }).catch(() => {}); };
    room.addEventListener('state', look); room.addEventListener('join', () => { met ||= Date.now(); }); const slow = setInterval(() => { look(); if (!main && met && Date.now() - met > 25000) say.stuck(); }, 1000); await room.join(); if (over) room.leave();
    const stop = () => { if (over) return; over = true; main = null; clearInterval(slow); awake?.release().catch(() => {}); for (const x of pipes.values()) x.end(); room.leave(); }; return { stop, keep(x) { main = x; }, lock() { locked = true; }, get main() { return main; } };
  }
  const STUCK = 'They can see each other but can\'t connect. Put both on the same Wi-Fi, turn off any VPN, and try again.';

  const songsOf = l => { const s = new Set(); return l.filter(i => (i.kind === 'file' || i.kind === 'blob') && !s.has(Sources.key(i)) && s.add(Sources.key(i))); };
  async function opened(i) { if (i.kind === 'blob') { const f = Sources.held.get(i.src) || await Shelf.get('files', i.src); if (!f) throw new Error('gone'); return { size: f.size, body: f.stream() }; } const r = await fetch(Host.file(i.src)); if (!r.ok) throw new Error('gone'); return { size: +r.headers.get('content-length') || i.size, body: r.body }; }

  /** Picks what to send, then shows the code. */
  function send(only) {
    const files = only ? songsOf(only) : []; if (only && !files.length) return toast('Only songs and videos on this device can be sent. Links go along with playlists.'); if (only) return give({ songs: files });
    const V = { setup: true, secrets: true, lists: true, songs: 'none' }, all = songsOf(Library.items), groups = [['none', 'None'], ...(songsOf(Player.list).length ? [['queue', `The queue (${songsOf(Player.list).length})`]] : []), ...Library.lists.filter(l => songsOf(l.items).length).map(l => ['l:' + l.id, `${l.name} (${songsOf(l.items).length})`]), ...(all.length ? [['all', `Everything (${all.length}, ${bytes(all.reduce((n, i) => n + (i.size || 0), 0))})`]] : [])];
    const d = dialog('Send to another device', 'small', h('p', {}, 'Your phone, or another computer with EDX Player on it. It goes straight there.'), check('My settings', true, v => { V.setup = v; }, 'Themes, equaliser, plug-ins and the rest'), check('My keys', true, v => { V.secrets = v; }, 'YouTube, Jamendo, Last.fm and ListenBrainz'), check('Playlists, stations and podcasts', true, v => { V.lists = v; }), choose('Songs', 'none', groups, v => { V.songs = v; }),
      h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => { d.close(); receive(); } }, 'I want to receive'), h('button', { type: 'button', class: 'main', onclick: () => { if (V.secrets) V.setup ||= 'keys'; if (!V.setup && !V.lists && V.songs === 'none') return toast('Choose something to send.'); d.close(); give({ ...V, songs: V.songs === 'none' ? [] : V.songs === 'all' ? all : songsOf(V.songs === 'queue' ? Player.list : Library.lists.find(l => 'l:' + l.id === V.songs)?.items || []) }).catch(oops); } }, 'Show the code')));
  }

  async function give(what) {
    const code = fresh(), pack = what.setup || what.lists ? Pack.make(what) : null; if (pack && what.setup === 'keys') for (const k of Object.keys(pack.setup)) if (!['youtubeKey', 'jamendoId', 'lastfm', 'lbToken', 'spotifyId', 'discord'].includes(k)) delete pack.setup[k];
    const size = what.songs.reduce((n, i) => n + (i.size || 0), 0), offer = { ...(pack ? Pack.count(pack) : {}), songs: what.songs.length, size }; let acked = 0, sent = 0, more = null, reply = null, link = null, done = false, skipped = 0, busy_ = false, gone = false;
    const state = h('p', { role: 'status' }, 'Waiting for the other device…'), meter = h('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Sent' }), url = SITE + '#get=' + code, qrBox = h('div', { class: 'qr' }, qr.svg(url, 'Scan this with the other device\'s camera')), how = h('div', { class: 'carry' }, qrBox, h('div', {}, h('p', {}, 'On the other device, open EDX Player, then More and settings, ', h('b', {}, 'Send or receive'), ', ', h('b', {}, 'I want to receive'), '. Type this:'), h('output', { class: 'code-big' }, show(code)), h('p', { class: 'quiet' }, 'Or point a phone\'s camera at the square. Keep both open until it\'s done.')));
    const d = dialog('Send', '', how, state, meter); d.addEventListener('close', () => { link?.stop(); if (!done && link?.main) toast('Sending stopped.'); link = null; });
    const answer = () => new Promise((ok, no) => { reply = { ok, no }; }), fail = t => { state.textContent = t; meter.hidden = true; };
    const pour = async body => { const r = body.getReader(); for (;;) { const { value, done: end } = await r.read(); if (end) return; for (let n = 0; n < value.length; n += PIECE) { const b = value.subarray(n, n + PIECE); while (sent - acked > AHEAD) await new Promise(z => { more = z; }); await link.main.data(b); sent += b.length; } } };
    async function run() {
      how.hidden = true; meter.hidden = !what.songs.length; if (pack) { state.textContent = 'Sending…'; const b = te.encode(JSON.stringify(pack)); await link.main.say({ t: 'pack', size: b.length }); await pour(new Blob([b]).stream()); }
      let n = 0, past = 0; for (const i of what.songs) { state.textContent = `${++n} of ${what.songs.length}: ${i.title}`; let o; try { o = await opened(i); } catch { skipped++; continue; } const wait_ = answer(); await link.main.say({ t: 'song', name: (i.name || Sources.base(i.src)).slice(0, 200), size: o.size, title: i.title, artist: i.artist || '', dur: i.dur || 0, type: o.type || '' }); if (await wait_) { const from = sent, t = setInterval(() => { meter.value = (past + sent - from) / (size || 1); }, 300); try { await pour(o.body); if (sent - from !== o.size) throw new Error(`"${i.title}" changed while it was being sent.`); } finally { clearInterval(t); } } else o.body.cancel().catch(() => {}); past += i.size || o.size; meter.value = past / (size || 1); }
      const last = answer(); await link.main.say({ t: 'done' }); await last; done = true; meter.hidden = true; state.textContent = `Done. It's all on the other device.${skipped ? ` ${skipped} couldn't be read here.` : ''}`; link.stop();
    }
    link = await meet(code, 'a', async (w, m) => {
      if (m instanceof Uint8Array) return; if (m.t === 'hello' && !link.main) { link.keep(w); state.textContent = `Found ${Patch.cleanText(m.from).slice(0, 40)}. Say yes there.`; how.hidden = true; return w.say({ t: 'offer', from: me(), ...offer }); }
      if (m.t === 'yes' && !busy_) { busy_ = true; link.lock(); run().catch(e => { if (link && !done && !gone) { done = true; fail(e.message); link.stop(); } }); } else if (m.t === 'no') { done = true; fail('The other device said no.'); link.stop(); } else if (m.t === 'ack') { acked = m.n; more?.(); more = null; } else if (m.t === 'go' || m.t === 'have' || m.t === 'thanks') { reply?.ok(m.t === 'go'); reply = null; } else if (m.t === 'bad') { done = true; fail(Patch.cleanText(m.why).slice(0, 300)); link.stop(); }
    }, { lost: () => { gone = true; more?.(); reply?.no(new Error('The connection closed.')); if (!done && d.open) fail('The connection closed before it was done. Send again: what has arrived is skipped.'); }, back: () => { state.textContent = 'Waiting for the other device…'; }, stuck: () => { state.textContent = STUCK; } });
    if (!d.open) link?.stop();
  }

  /** The other side: a code, what's offered, yes or no, then it comes. */
  function receive(given) {
    const box = h('input', { value: given ? show(given) : '', placeholder: 'abcde-fghjk', 'aria-label': 'Code', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', maxlength: '200', class: 'code-in' }), state = h('p', { role: 'status' }), meter = h('progress', { max: '1', value: '0', hidden: true, 'aria-label': 'Received' }), acts = h('div', { class: 'acts' }), form = h('form', { onsubmit: busy(async e => { e.preventDefault(); const c = read(box.value); if (!c) throw new Error('That isn\'t a code from EDX Player. It looks like abcde-fghjk.'); await start(c); }) }, h('label', {}, 'Type the code the other device is showing', box), h('div', { class: 'acts' }, h('button', { class: 'main' }, 'Find it')));
    let link = null, offer = null, now = null, total = 0, done = false, taken = false, count = 0, came = 0, acked = 0; const d = dialog('Receive', 'small', form, state, meter, acts), songs = []; d.addEventListener('close', () => { if (now?.key) Host.call('put-end', { key: now.key, form: {} }).catch(() => {}); now = null; link?.stop(); link = null; if (taken) Pack.restart(); }); if (!given) box.focus();
    const fail = t => { state.textContent = t; meter.hidden = true; fill(acts); form.hidden = false; }, have = m => Library.items.some(i => (i.kind === 'file' || i.kind === 'blob') && (i.size ? i.size === m.size : true) && i.title === m.title && (i.artist || '') === m.artist && (!i.dur || !m.dur || Math.abs(i.dur - m.dur) < 2));
    async function flush(last) { // onto the disk a megabyte at a time
      if (!now.bits.length && !last) return; const b = new Blob(now.bits); now.bits = []; now.held = 0; if (!b.size) return; if (now.pack || !Host.on) { now.parts.push(b); return; } const r = await fetch(`put?k=${now.key}&at=${now.at}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: b }); if (!r.ok) throw new Error((await r.text()).trim()); now.at += b.size;
    }
    async function ended(w) {
      await flush(true); const n = now; now = null; if (n.pack) { const p = JSON.parse(await new Blob(n.parts).text()); if (p?.edx !== 'player') throw new Error('That wasn\'t something EDX Player sent.'); n.p = p; songs.pack = p; return; }
      if (Host.on) { const r = await Host.call('put-end', { key: n.key, form: { name: n.name, size: String(n.size) } }); Host.roots = r.roots || Host.roots; } else Library.add(await Sources.fromFiles([new File(n.parts, n.name, { type: '' })])); count++; void w;
    }
    async function heard(w, m) {
      if (m instanceof Uint8Array) { if (!now || now.left < m.length) throw new Error('That arrived in the wrong order.'); now.bits.push(m); now.held += m.length; now.left -= m.length; total += m.length; came += m.length; if (now.held >= 1 << 20) await flush(); if (!now) return; if (came - acked > 1 << 20 || !now.left) { acked = came; w.say({ t: 'ack', n: came }).catch(() => {}); } if (offer.size) meter.value = Math.min(1, total / offer.size); if (!now.left) await ended(w); return; }
      if (m.t === 'offer' && !offer) { link.keep(w); offer = { setup: m.setup === true, lists: m.lists | 0, stations: m.stations | 0, pods: m.pods | 0, songs: m.songs | 0, size: Number.isFinite(m.size) ? m.size : 0 }; form.hidden = true; state.textContent = `${Patch.cleanText(m.from).slice(0, 40).replace(/^./, c => c.toUpperCase())} wants to send you ${and(Pack.says(offer)) || 'something'}. Say yes only if it's yours, or from someone you trust.`; return void fill(acts, h('button', { type: 'button', onclick: () => { done = true; w.say({ t: 'no' }).finally(() => setTimeout(() => d.close(), 200)); } }, 'No'), h('button', { type: 'button', class: 'main', onclick: () => { fill(acts); state.textContent = 'Starting…'; offer.yes = true; link.lock(); meter.hidden = !offer.songs; w.say({ t: 'yes' }).catch(() => {}); } }, 'Yes, take it')); }
      if (!offer?.yes) return; if (m.t === 'pack') { if (!(m.size > 0 && m.size < 64e6) || now) throw new Error('That\'s too big to be settings.'); now = { pack: true, left: m.size, bits: [], parts: [], held: 0 }; }
      else if (m.t === 'song') { if (now || !Number.isSafeInteger(m.size) || m.size < 1 || m.size > 8 * 2 ** 30) throw new Error('That song couldn\'t be taken.'); const name = Sources.base(String(m.name)).slice(0, 200); m.title = String(m.title).slice(0, 500); m.artist = String(m.artist).slice(0, 500); state.textContent = `${count + 1} of ${offer.songs}: ${m.title}`; if (!SOUND.test(name) && !MOVIE.test(name) || have(m)) { count++; total += m.size; return w.say({ t: 'have' }); } if (!Host.on && m.size > 4e8) { toast(`"${m.title}" is too big for the web version.`); count++; return w.say({ t: 'have' }); } now = { name, size: m.size, left: m.size, bits: [], parts: [], held: 0, at: 0, key: uid() }; w.say({ t: 'go' }).catch(() => {}); }
      else if (m.t === 'done') {
        if (now) throw new Error('Part of it is missing.'); state.textContent = 'Putting everything in its place…'; if (Host.on && offer.songs) await Library.scan().catch(console.warn); while (Library.progress) await wait(200); let missing = 0; if (songs.pack) { missing = Pack.take(songs.pack, false); if (songs.pack.setup) taken = true; } done = true; await w.say({ t: 'thanks' }); meter.hidden = true; state.textContent = `Done. You have ${and(Pack.says({ ...offer, size: 0 }))} from it.${missing ? ` ${missing} song${missing > 1 ? 's' : ''} in those playlists ${missing > 1 ? 'aren\'t' : 'isn\'t'} on this device, so ${missing > 1 ? 'they were' : 'it was'} left out.` : ''}`; fill(acts, h('button', { type: 'button', class: 'main', onclick: () => d.close() }, 'Done')); setTimeout(() => link?.stop(), 1500); for (const g of saving.all) g.flush();
      }
    }
    async function start(c) {
      done = false; offer = null; total = came = acked = count = 0; songs.pack = null; state.textContent = 'Looking for it…'; link?.stop(); link = await meet(c, 'b', async (w, m) => { try { await heard(w, m); } catch (e) { done = true; await w.say({ t: 'bad', why: e.message }).catch(() => {}); fail(e.message); setTimeout(() => link?.stop(), 500); } }, { lost: () => { if (!done) fail('The connection closed before it was done. Ask for it again: what has arrived is skipped.'); }, back: () => { offer = null; fill(acts); state.textContent = 'Looking for it…'; }, stuck: () => { state.textContent = STUCK; } }); if (!d.open) link.stop();
    }
  }
  /** Opened from the square: in the web version, the app may be here too. */
  function linked(text) { const c = read(text); if (!c) return toast('That link isn\'t complete.'); if (Host.on) return receive(c); const d = dialog('Receive', 'small', h('p', {}, 'Where do you want it?'), h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => { d.close(); receive(c); } }, 'In this browser'), h('button', { type: 'button', class: 'main', onclick: () => { location.href = 'edxplayer://get/' + c; setTimeout(() => d.close(), 400); } }, 'In the EDX Player app'))); }
  return { named, send, receive, linked, read, show, give };
})();
