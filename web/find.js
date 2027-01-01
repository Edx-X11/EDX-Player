/* One search for everything: your library, and the places on the internet that let an app look through them. Each
   answers in its own time, and any of them can be away. (MIT) */
'use strict';
const Find = (() => {
  const { ask_, text, plain, words, songs } = Free.tools, get = (u, p) => ask_(u + '?' + new URLSearchParams(p)), web = (src, o) => Sources.item('web', src, o);
  const https = u => /^https:\/\//.test(u || '') ? u : '';

  /** Audius: whole songs, put up by the people who made them. */
  async function audius(q) { const r = await get('https://api.audius.co/v1/tracks/search', { query: q, limit: '25', app_name: 'EDX-Player' }); return (r.data || []).filter(t => /^\w+$/.test(t.id) && t.is_streamable !== false && !t.is_stream_gated && !t.is_delete).map(t => web(`https://api.audius.co/v1/tracks/${t.id}/stream?app_name=EDX-Player`, { title: t.title, artist: t.user?.name || '', genre: t.genre || '', dur: t.duration, bpm: t.bpm ? Math.round(t.bpm) : 0, art: https(t.artwork?.['480x480']), link: https('https://audius.co' + t.permalink), by: 'Audius', ...Free.audius(t) })); }
  /** Mixcloud: DJ sets and radio shows, in Mixcloud's own player. */
  async function mixcloud(q) { const r = await get('https://api.mixcloud.com/search/', { q, type: 'cloudcast', limit: '20' }); return (r.data || []).filter(m => /^\/[^/]+\/[^/]+\/$/.test(m.key)).map(m => Sources.item('mixcloud', m.key, { title: m.name, artist: m.user?.name || '', genre: m.tags?.[0]?.name || '', dur: m.audio_length, art: https(m.pictures?.large), link: 'https://www.mixcloud.com' + m.key })); }
  /** Concerts by bands who let people record them and pass the tapes on. Each is a whole show, opened when it's played. */
  async function shows(q) {
    const w = words(q).join(' AND '); if (!w) return []; const p = new URLSearchParams({ q: `collection:etree AND (creator:(${w}) OR title:(${w}))`, rows: '20', page: '1', output: 'json' }); for (const f of ['identifier', 'title', 'creator', 'date', 'coverage']) p.append('fl[]', f); p.append('sort[]', 'downloads desc'); const r = await ask_('https://archive.org/advancedsearch.php?' + p);
    return (r.response?.docs || []).filter(d => d.date && /^[\w.-]+$/.test(d.identifier)).map(d => ({ id: uid(), kind: 'show', src: d.identifier, title: plain(text(d.title)).replace(/ on \d{4}-\d\d-\d\d$/, ''), artist: [new Date(d.date).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }), text(d.coverage)].filter(Boolean).join(' · '), art: 'https://archive.org/services/img/' + d.identifier, link: 'https://archive.org/details/' + d.identifier, by: 'Live Music Archive', open: async () => songs({ identifier: d.identifier, title: text(d.title), creator: d.creator }, await ask_('https://archive.org/metadata/' + d.identifier), [], 200).sort((a, b) => a.src < b.src ? -1 : 1).map(i => ({ ...i, free: undefined, by: 'Live Music Archive' })) }));
  }
  /** Nearly everything ever released, as Apple's 30-second tasters. The whole song is a search away. */
  async function catalogue(q) { const r = await get('https://itunes.apple.com/search', { term: q, media: 'music', entity: 'song', limit: '25' }); return (r.results || []).filter(t => https(t.previewUrl)).map(t => web(t.previewUrl, { title: t.trackName, artist: t.artistName, album: t.collectionName || '', genre: t.primaryGenreName || '', year: +(t.releaseDate || '').slice(0, 4) || 0, dur: 30, whole: t.trackTimeMillis / 1000, art: https(t.artworkUrl100?.replace('100x100', '600x600')), link: https(t.trackViewUrl), taster: true, by: 'Apple Music taster' })); }
  const iso = s => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; }, tube = (id, title, artist, dur) => Sources.item('youtube', id, { title, artist, dur, video: true, art: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, link: 'https://youtu.be/' + id });
  /** YouTube, with the person's own key or with yt-dlp. Either way it plays in YouTube's own player. */
  async function youtube(q) {
    const key = Settings.v.youtubeKey; if (!key) return (await Host.call('search', { key: 'youtube', text: q })).filter(v => /^[\w-]{11}$/.test(v.id)).map(v => tube(v.id, v.title, v.artist, v.dur));
    const call = async (what, p) => { const r = await fetch(`https://www.googleapis.com/youtube/v3/${what}?` + new URLSearchParams({ ...p, key })), v = await r.json(); if (!r.ok) throw new Error(r.status === 403 && /quota/i.test(v.error?.message) ? 'YouTube\'s 100 searches for today are used up.' : 'YouTube said: ' + plain(text(v.error?.message || r.status))); return v; };
    const l = (await call('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '20', q })).items.filter(v => /^[\w-]{11}$/.test(v.id?.videoId)), long = new Map(); try { for (const v of (await call('videos', { part: 'contentDetails', id: l.map(v => v.id.videoId).join() })).items) long.set(v.id, iso(v.contentDetails?.duration)); } catch {} return l.map(v => tube(v.id.videoId, plain(v.snippet.title), plain(v.snippet.channelTitle), long.get(v.id.videoId)));
  }
  const soundcloud = async q => (await Host.call('search', { key: 'soundcloud', text: q })).filter(v => /^https:\/\/(api\.|www\.)?soundcloud\.com\//.test(v.url)).map(v => Sources.item('soundcloud', v.url, { title: v.title, artist: v.artist, dur: v.dur, link: v.url }));
  const dl = () => Host.on && Host.info.ytdlp && Settings.v.ytdlp;

  const PLACES = [ // id, name, when it can be asked, how
    ['mine', 'Your library', () => true, async q => Library.find(q).slice(0, 60)],
    ['spotify', 'Spotify', () => Host.on && Spotify.on, q => Spotify.search(q)],
    ['youtube', 'YouTube', () => !!Settings.v.youtubeKey || dl(), youtube],
    ['audius', 'Audius', () => true, audius],
    ['soundcloud', 'SoundCloud', dl, soundcloud],
    ['free', 'Free to keep', () => true, async q => (await Free.find(q, '', 1)).list.slice(0, 40)],
    ['catalogue', 'Tasters', () => true, catalogue],
    ['shows', 'Concerts', () => true, shows],
    ['mixes', 'DJ mixes', () => true, mixcloud],
    ['pods', 'Podcasts', () => true, q => Pods.find(q)],
    ['radio', 'Radio', () => true, async q => (await Radio.find(q)).slice(0, 40)],
  ];
  let run = 0;
  /** Asks everywhere at once. `tell` hears each place as it answers. */
  function go(q, tell) { const mine = ++run, out = new Map(); for (const [id, name, can, f] of PLACES) { if (!can()) continue; out.set(id, { id, name, state: 'asking', list: [] }); f(q).then(l => ({ state: 'here', list: l }), e => ({ state: 'away', list: [], why: e.message })).then(r => { if (mine !== run) return; Object.assign(out.get(id), r); tell(out); }); } tell(out); return out; }
  /** Everything a result stands for: itself, or all of a concert. */
  const songsOf = async i => i.open ? i.open() : [{ ...i }];
  return { go, songsOf, get youtube() { return !!Settings.v.youtubeKey || dl(); } };
})();
