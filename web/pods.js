/* Podcasts, and remembering your place in anything long. Shows are found in Apple's public directory; what's new comes
   from each show's own feed where the program can fetch it. (MIT) */
'use strict';
/** Where you stopped in things longer than 20 minutes: podcasts, mixes, audiobooks, films. */
const Places = (() => {
  let all = {}; const key = i => Sources.key(i), long = i => i && !i.live && i.kind !== 'radio' && (i.pod || (i.dur || 0) > 1200), save = saving(() => { const l = Object.entries(all); if (l.length > 1500) all = Object.fromEntries(l.sort((a, b) => b[1].at - a[1].at).slice(0, 1200)); Store.save('places', all); }, 2000);
  setInterval(() => { const i = Player.now, d = Player.deck; if (!long(i) || d.paused || d.live) return; const t = d.time, n = d.duration; if (!(t > 15)) return; const end = Number.isFinite(n) && n > 30 && t > n - clamp(n * .03, 8, 60), was = all[key(i)]; all[key(i)] = { t: end ? 0 : Math.floor(t), at: Date.now(), ...(end || was?.done ? { done: true } : {}) }; save(); if (end && !was?.done) { tellAll('library'); tellAll('played', i); } }, 1000);
  return { async load() { all = await Store.load('places', {}); }, get all() { return all; }, merge(o) { for (const [k, v] of Object.entries(o)) if (v && v.t >= 0 && v.at > (all[k]?.at || 0)) all[k] = { t: Math.floor(v.t), at: v.at, ...(v.done === true ? { done: true } : {}) }; save(); }, of: i => all[key(i)] || null, at: i => Settings.v.places && long(i) && all[key(i)]?.t > 20 ? all[key(i)].t : 0, done(i, v) { const k = key(i); if (v) all[k] = { t: 0, at: Date.now(), done: true }; else delete all[k]; save(); tellAll('library'); } };
})();

const Pods = (() => {
  let shows = []; const save = () => { Store.save('pods', shows); tellAll('library'); }, text = s => Free.tools.plain(Free.tools.text(s)), https = u => /^https?:\/\//.test(u || '') ? u.replace(/^http:/, 'https:') : '';
  const show = p => ({ id: uid(), kind: 'pod', src: String(p.collectionId), title: p.collectionName || p.trackName || '', artist: p.artistName || '', genre: p.primaryGenreName || '', art: https(p.artworkUrl600 || p.artworkUrl100), feed: https(p.feedUrl), link: https(p.collectionViewUrl), count: p.trackCount || 0 });
  const episode = (s, url, e) => Sources.item('web', url, { title: text(e.title), artist: s.title, pod: s.src, art: https(e.art) || s.art, dur: e.dur || 0, day: e.day, link: https(e.link) || s.link, video: MOVIE.test(url.split('?')[0]), by: 'Podcast' });
  const find = async q => ((await Free.tools.ask_('https://itunes.apple.com/search?' + new URLSearchParams({ term: q, media: 'podcast', entity: 'podcast', limit: '40' })).catch(e => { throw /reached/.test(e.message) ? new Error(OFFLINE) : e; })).results || []).filter(p => p.collectionId).map(show);
  /** A show's episodes, newest first. */
  async function episodes(s) {
    if (Host.on && s.feed) try { const f = await Host.call('feed', { url: s.feed }); if (f.episodes.length) return f.episodes.map(e => episode(s, e.url, { ...e, day: Date.parse(e.date) || 0 })).sort((a, b) => b.day - a.day); } catch (e) { if (!/^\d+$/.test(s.src)) throw e; } // Apple's list will do
    const r = (await Free.tools.ask_('https://itunes.apple.com/lookup?' + new URLSearchParams({ id: s.src, entity: 'podcastEpisode', limit: '200' }))).results || []; return r.filter(e => e.kind === 'podcast-episode' && /^https?:/.test(e.episodeUrl || '')).map(e => episode(s, e.episodeUrl, { title: e.trackName, dur: e.trackTimeMillis / 1000, day: Date.parse(e.releaseDate) || 0, art: e.artworkUrl600, link: e.trackViewUrl })).sort((a, b) => b.day - a.day);
  }
  /** A show from the address of its feed, for the ones Apple doesn't have. */
  async function feed(url) { if (!Host.on) throw new Error('Feeds by address need the EDX Player app. Search by name works here.'); const f = await Host.call('feed', { url }); return { id: uid(), kind: 'pod', src: url, title: text(f.title) || new URL(url).hostname, artist: text(f.artist), art: https(f.art), feed: url, link: https(f.link), count: f.episodes.length }; }
  const has = s => shows.some(x => x.src === s.src), star = async s => { if (has(s)) { shows = shows.filter(x => x.src !== s.src); return save(); } const k = { ...s, since: Date.now(), latest: [] }; shows.push(k); save(); await freshen(k); };
  async function freshen(k) { try { k.latest = (await episodes(k)).slice(0, 12).map(({ id, ...e }) => e); k.looked = Date.now(); save(); } catch (e) { console.warn(k.title, e.message); } }
  let looking = null; /** Asks each show you follow what's new, at most once an hour. */
  const refresh = force => looking ||= (async () => { for (const k of shows.filter(s => force || !(Date.now() - s.looked < 36e5))) await freshen(k); })().finally(() => { looking = null; });
  /** What came out since you followed each show, or its newest if nothing has, leaving out what you've heard. */
  const fresh = () => shows.flatMap(s => { const l = (s.latest || []).filter(e => !Places.of(e)?.done), n = l.filter(e => e.day > s.since); return (n.length ? n : l.slice(0, 1)).map(e => ({ ...e, id: uid() })); }).sort((a, b) => b.day - a.day).slice(0, 60);
  // ---- episodes kept on this device, for the train
  let kept = {}, notes = []; const jobs = new Map(), finished = new Set(), path = i => i.pod && kept[i.src]?.path || '', read = async () => { if (Host.on) kept = await Host.call('pod-kept').catch(() => ({})) || {}; };
  async function get(l) { for (const i of l) { if (path(i) || ['waiting', 'going'].includes(jobs.get(i.src)?.state)) continue; const j = { key: 'pod' + uid(), n: 0, of: 0, state: 'waiting', i }; jobs.set(i.src, j); Host.call('pod-get', { key: j.key, url: i.src }).catch(e => { jobs.delete(i.src); oops(e); tellAll('library'); }); } tellAll('library'); }
  const stop = i => { const j = jobs.get(i.src); if (j) Host.call('free-stop', { key: j.key }).catch(oops); };
  async function drop(l) { for (const i of l) if (path(i)) try { await Host.call('pod-drop', { url: i.src }); } catch (e) { oops(e); } await read(); notes = notes.filter(x => kept[x.src]); Store.save('podkept', notes); tellAll('library'); }
  hear('host.free', async m => { const j = [...jobs.values()].find(x => x.key === m.key); if (!j) return; if (m.gone || m.error) { jobs.delete(j.i.src); if (m.error) toast(`${j.i.title}: ${m.error}`, null, 9000); } else if (m.path) { await read(); jobs.delete(j.i.src); const { id, ...e } = j.i; notes = [{ ...e, got: Date.now() }, ...notes.filter(x => x.src !== e.src)]; Store.save('podkept', notes); } else { j.state = 'going'; j.n = m.n; j.of = m.of; } tellAll(m.path || m.gone || m.error ? 'library' : 'podget', j.i.src); });
  hear('host.down', () => { jobs.clear(); tellAll('library'); });
  // one that's been heard to the end goes when the next thing starts, so it isn't taken from under the player
  hear('played', i => { if (Settings.v.podTidy && path(i)) finished.add(i.src); }); hear('now', async i => { for (const u of [...finished]) if (u !== i?.src) { finished.delete(u); if (kept[u]) await drop([{ pod: 1, src: u }]); } });
  hear('ready', () => { const l = Settings.v.podTidy ? notes.filter(x => { const p = Places.of(x); return p?.done && p.at > x.got; }) : []; if (l.length) drop(l); });
  return { path, get, stop, drop, job: i => jobs.get(i.src), size: () => Object.values(kept).reduce((n, k) => n + k.size, 0), here: () => notes.filter(x => kept[x.src]).map(x => ({ ...x, id: uid() })), async load() { shows = await Store.load('pods', []); notes = await Store.load('podkept', []); await read(); }, keep(s) { shows.push({ ...s, latest: [] }); save(); }, find, episodes, feed, has, star, refresh, fresh, get shows() { return shows; } };
})();
