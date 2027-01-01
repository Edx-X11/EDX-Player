/* Free music: finds songs whose makers let everyone have them, and downloads them. Any of the
   places can be away without spoiling the rest. Only songs under an open licence, or that the artist lets people download, are shown. (MIT) */
'use strict';
const Free = (() => {
  const KINDS = ['ambient', 'chiptune', 'downtempo', 'drum and bass', 'dub', 'electronic', 'experimental', 'folk', 'funk', 'hip hop', 'house', 'jazz', 'metal', 'noise', 'pop', 'punk', 'rock', 'synthwave', 'techno', 'trance'];
  const ask_ = async u => { if (Host.on) return Host.call('free-look', { url: u }); const r = await fetch(u); if (!r.ok) throw new Error(new URL(u).hostname + ' answered ' + r.status); return r.json(); };
  /** What a licence lets you do, from its address. Nothing for anything that isn't an open licence. */
  function licence(u) {
    let m = /^https?:\/\/(?:www\.)?creativecommons\.org\/(?:licenses\/([a-z-]+)|publicdomain\/(zero|mark))\/(\d\.\d)/i.exec(u || '') || (/^https?:\/\/(?:www\.)?creativecommons\.org\/licenses\/publicdomain/i.test(u || '') ? [0, '', 'mark', ''] : null); if (!m) return null; const k = (m[1] || '').toLowerCase(); u = u.replace(/^http:/, 'https:');
    if (m[2]) return { short: m[2] === 'zero' ? 'CC0' : 'Public domain', name: m[2] === 'zero' ? 'CC0 ' + m[3] : 'Public domain', url: u, says: 'Free for anything' }; if (!/^(by|by-nc|by-sa|by-nd|by-nc-sa|by-nc-nd|by-nd-nc)$/.test(k)) return null; const L = k.replace('nd-nc', 'nc-nd').toUpperCase();
    return { short: L, name: `CC ${L} ${m[3]}`, url: u, says: 'Free to keep and share if you name the artist' + (/nc/.test(k) ? ', not to make money with' : '') + (/nd/.test(k) ? ', not to change' : '') + (/sa/.test(k) ? '. Anything made from it has to be as free' : '') };
  }
  const one = v => (Array.isArray(v) ? v[0] : v) || '', text = v => String(one(v)).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim(), secs = v => /:/.test(v) ? String(v).split(':').reduce((a, x) => a * 60 + +x, 0) : +v || 0;
  const words = q => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).slice(0, 8);
  const plain = s => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value.trim(); }, esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), starts = (t, x) => new RegExp('(^|[^\\p{L}\\p{N}])' + esc(x), 'iu').test(t);
  /** Names as people write them: without the track number, the artist again, or underscores for spaces. */
  const neat = (t, by) => { let s = plain(t); if (!/ /.test(s)) s = s.replace(/_/g, ' '); s = s.trim(); const was = s, off = by ? new RegExp(`^${esc(by).replace(/[\s-]+/g, '[\\s_-]+')}\\s*[-–_:]+\\s*`, 'i') : null; for (let n = 0; n < 2; n++) { if (off) s = s.replace(off, ''); s = s.replace(/^\d{1,2}\s*[-–._)]+\s*(?=\D)|^0\d\s+(?=\D)/, ''); } return s.trim() || was; };
  const item = (url, more) => Sources.item('web', url, { free: true, ...more });

  /** The Internet Archive's netlabels: small record labels that give their music away. It finds releases, so each is opened for its songs. */
  async function archive(w, kind, page) {
    const q = ['collection:netlabels', 'mediatype:audio', ...(kind ? [`subject:(${words(kind).join(' ')})`] : []), ...w].join(' AND '), p = new URLSearchParams({ q, rows: '24', page: String(page), output: 'json' }); for (const f of ['identifier', 'title', 'creator', 'licenseurl', 'year']) p.append('fl[]', f); if (!w.length) p.append('sort[]', 'downloads desc');
    const r = (await ask_('https://archive.org/advancedsearch.php?' + p)).response, l = (r?.docs || []).map(d => ({ ...d, lic: licence(one(d.licenseurl)) })).filter(d => d.lic && /^[\w.-]+$/.test(d.identifier)).slice(0, 12), out = []; let lost = 0;
    await Promise.all(Array.from({ length: 4 }, async () => { for (let d; (d = l.shift());) try { out.push(...songs(d, await ask_('https://archive.org/metadata/' + d.identifier), w)); } catch { lost++; } })); if (lost && !out.length) throw new Error('The Internet Archive is busy just now.'); return { list: out, more: r.numFound > page * 24 };
  }
  function songs(d, m, w, most = 15) {
    const best = new Map(); for (const f of m.files || []) { if (!/mp3/i.test(f.format || '') || !/\.mp3$/i.test(f.name) || f.private) continue; const k = f.original || f.name, n = /vbr/i.test(f.format) ? 3 : f.source === 'original' ? 2 : 1; if (!best.has(k) || best.get(k).n < n) best.set(k, { f, n }); } for (const k of [...best.keys()]) { const o = best.get(k).f.original; if (o && o !== k && best.has(o)) best.delete(o); } const all = [...best.values()].map(x => x.f).filter((f, i, a) => a.findIndex(g => g.name === f.name) === i);
    const l = all.map(f => { const g = Tags.guess(Sources.base(f.name)), dur = secs(f.length), by = text(f.artist) || text(f.creator) || text(d.creator) || g.artist || ''; return item(`https://archive.org/download/${d.identifier}/${f.name.split('/').map(encodeURIComponent).join('/')}`, { title: neat(text(f.title) || g.title, by), artist: plain(by), album: neat(text(f.album) || text(d.title), by), track: parseInt(one(f.track)) || 0, genre: text(f.genre), year: +one(d.year) || 0, dur, size: +f.size || 0, kbps: dur ? Math.round(f.size * 8 / dur / 1000) : 0, art: 'https://archive.org/services/img/' + d.identifier, link: 'https://archive.org/details/' + d.identifier, licence: d.lic, by: 'Internet Archive' }); });
    const near = l.filter(i => { const t = `${i.title} ${i.artist}`; return w.length && w.every(x => starts(t, x)); }); return near.length ? near : l.slice(0, most);
  }
  /** Wikimedia Commons: recordings anyone may use, from Wikipedia's own store. */
  async function commons(w, kind, page) {
    const q = [...w, ...(kind ? words(kind) : [])].join(' '); if (!q) return { list: [], more: false }; const r = await ask_('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '20', gsroffset: String((page - 1) * 20), gsrsearch: `filetype:audio deepcategory:"Audio files of music" ${q}`, prop: 'videoinfo', viprop: 'url|size|mime|extmetadata' }));
    return { more: !!r.continue, list: (r.query?.pages || []).sort((a, b) => a.index - b.index).map(x => { const v = x.videoinfo?.[0], m = v?.extmetadata || {}, g = k => text(m[k]?.value); if (!v || !(v.duration >= 40) || !/\.(ogg|oga|opus|mp3|flac|wav)(\?|$)/i.test(v.url)) return null; const lic = licence(m.LicenseUrl?.value) || (g('License') === 'pd' ? { short: 'Public domain', name: 'Public domain', url: v.descriptionurl, says: 'Free for anything' } : null), artist = plain(g('Artist')).slice(0, 120); return lic && item(v.url.split('?')[0], { title: neat(x.title.replace(/^File:|\.\w+$/g, ''), artist), artist, dur: v.duration, size: v.size, kbps: Math.round(v.size * 8 / v.duration / 1000), link: v.descriptionurl, licence: lic, by: 'Wikimedia Commons' }); }).filter(Boolean) };
  }
  /** Audius: songs whose artists turned downloading on. Ones that ask for money or a follow are left out. */
  const AGENRE = { 'drum and bass': 'Drum & Bass', 'hip hop': 'Hip-Hop/Rap' }, aname = k => AGENRE[k] || k.replace(/^\w/, c => c.toUpperCase());
  function audius(t) {
    if (!t.is_downloadable || t.is_download_gated || t.is_stream_gated || t.access?.download === false) return {}; const cc = /\bCC (BY(?:-[A-Z]{2})*)\b/i.exec(t.license || ''), link = 'https://audius.co' + t.permalink;
    return { free: true, get: `https://api.audius.co/v1/tracks/${t.id}/download?app_name=EDX-Player`, licence: (cc && licence(`https://creativecommons.org/licenses/${cc[1].toLowerCase()}/4.0/`)) || { short: 'Free copy', name: 'Free copy from the artist', url: link, says: 'The artist lets you keep a copy. Ask them before you share it or use it in something' } };
  }
  async function fromAudius(w, kind, page) {
    const g = kind ? aname(kind) : '', p = new URLSearchParams({ limit: '50', offset: String((page - 1) * 50), app_name: 'EDX-Player' }); if (w.length) p.set('query', w.join(' ')); else { p.set('time', 'month'); if (g) p.set('genre', g); }
    const l = (await ask_(`https://api.audius.co/v1/tracks/${w.length ? 'search' : 'trending'}?${p}`)).data || []; return { more: l.length === 50, list: l.filter(t => /^\w+$/.test(t.id) && !t.is_delete && (!g || t.genre === g)).map(t => { const f = audius(t); return f.free && Sources.item('web', `https://api.audius.co/v1/tracks/${t.id}/stream?app_name=EDX-Player`, { ...f, title: t.title, artist: t.user?.name || '', genre: t.genre || '', dur: t.duration, art: /^https:/.test(t.artwork?.['480x480'] || '') ? t.artwork['480x480'] : '', link: 'https://audius.co' + t.permalink, by: 'Audius' }); }).filter(Boolean) };
  }
  /** ccMixter: people remixing each other, all under Creative Commons. */
  async function mixter(w, kind, page) {
    const p = new URLSearchParams({ f: 'json', limit: '25', offset: String((page - 1) * 25), sort: 'rank' }); if (w.length) { p.set('search', w.join(' ')); p.set('search_type', 'all'); } if (kind) p.set('tags', kind.replace(/ /g, '_')); const l = await ask_('https://ccmixter.org/api/query?' + p); if (!Array.isArray(l)) return { list: [], more: false };
    return { more: l.length === 25, list: l.map(u => { const f = (u.files || []).find(f => /\.mp3$/i.test(f.download_url || '')), lic = licence(u.license_url), tags = u.upload_tags || ''; if (!f || !lic || u.upload_extra?.nsfw || (/,acappella,/.test(tags) && !/,remix,/.test(tags))) return null; const dur = secs(f.file_format_info?.ps), by = plain(u.user_real_name || u.user_name || ''); return item(f.download_url.replace(/^http:/, 'https:'), { title: neat(text(u.upload_name), by), artist: by, dur, size: +f.file_rawsize || 0, kbps: dur ? Math.round(f.file_rawsize * 8 / dur / 1000) : 0, link: u.file_page_url, licence: lic, by: 'ccMixter' }); }).filter(Boolean) };
  }
  /** Incompetech: Kevin MacLeod's own music, which half the videos on the internet have used. It's one list, so it's asked for once. */
  let pieces = null; async function macleod(w, kind, page) {
    pieces ||= ask_('https://incompetech.com/music/royalty-free/pieces.json').catch(e => { pieces = null; throw e; }); const all = await pieces, k = [...w, ...(kind ? words(kind) : [])], l = all.filter(x => { const t = `${x.title} Kevin MacLeod ${x.feel || ''} ${x.instruments || ''} ${kind ? x.description || '' : ''}`; return k.every(y => starts(t, y)); }), n = (page - 1) * 20;
    return { more: l.length > n + 20, list: l.slice(n, n + 20).map(x => { const lic = licence(x.license); return lic && /^https:\/\/incompetech\.com\/.+\.mp3$/i.test(x.url) && item(x.url, { title: text(x.title), artist: 'Kevin MacLeod', dur: secs(x.length), bpm: +x.bpm || 0, genre: '', link: 'https://incompetech.com/music/royalty-free/music.html', licence: lic, by: 'Incompetech' }); }).filter(Boolean) };
  }
  /** Jamendo: the biggest of them. It asks for a client ID, which is free. */
  async function jamendo(w, kind, page) {
    const r = await ask_('https://api.jamendo.com/v3.0/tracks/?' + new URLSearchParams({ client_id: Settings.v.jamendoId, format: 'json', limit: '40', offset: String((page - 1) * 40), audiodlformat: 'mp32', ...(w.length ? { search: w.join(' ') } : { order: 'popularity_month' }), ...(kind ? { fuzzytags: kind.replace(/ /g, '') } : {}) })); if (r.headers?.status !== 'success') throw new Error('Jamendo says: ' + (r.headers?.error_message || 'no')); const l = r.results || [];
    return { more: l.length === 40, list: l.map(t => { const lic = licence(t.license_ccurl); return lic && t.audiodownload_allowed && /^https:/.test(t.audiodownload) && item(t.audiodownload, { title: plain(t.name), artist: plain(t.artist_name), album: plain(t.album_name || ''), dur: +t.duration || 0, art: t.image || '', link: t.shareurl, licence: lic, by: 'Jamendo' }); }).filter(Boolean) };
  }
  // The last two don't let web pages ask them, so they need the program
  const PLACES = [['The Internet Archive', archive], ['Audius', fromAudius], ['Jamendo', jamendo, () => !!Settings.v.jamendoId], ['Wikimedia Commons', commons], ['ccMixter', mixter, () => Host.on], ['Incompetech', macleod, () => Host.on]];
  async function find(q, kind, page = 1) {
    const w = words(q), P = PLACES.filter(p => !p[2] || p[2]()), r = await Promise.allSettled(P.map(p => p[1](w, kind, page))), good = r.filter(x => x.status === 'fulfilled').map(x => x.value); if (!good.length) throw r[0].reason; const seen = new Set(), rank = i => { const t = i.title.toLowerCase(), a = i.artist.toLowerCase(); return w.reduce((s, x) => s + (starts(t, x) ? 2 : 0) + (starts(a, x) ? 2 : 0), 0) + (w.length && t === w.join(' ') ? 3 : 0); };
    return { list: good.flatMap(g => g.list.map((i, n) => [rank(i), n, i])).filter(([, , i]) => { const k = (i.artist + '|' + i.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]), more: good.some(g => g.more), away: r.map((x, i) => x.status === 'rejected' ? P[i][0] : '').filter(Boolean) };
  }

  // ---- downloads
  const jobs = []; const job = k => jobs.find(j => j.id === k);
  async function get(i) {
    if (jobs.some(j => j.item.src === i.src && !['failed', 'stopped'].includes(j.state))) return; if (!Host.on) { const a = h('a', { href: i.get || i.src, download: '', target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); return toast('Your browser is fetching it. Remember to name the artist if you share it.'); }
    const old = jobs.findIndex(j => j.item.src === i.src); if (old >= 0) jobs.splice(old, 1); const j = { id: uid(), item: i, n: 0, of: i.size || 0, state: 'waiting', speed: 0 }; jobs.unshift(j); tellAll('free');
    try { await Host.call('free-get', { key: j.id, url: i.get || i.src, form: { title: i.title || 'Untitled', artist: i.artist || '', licence: i.licence.name, terms: i.licence.url, page: i.link || '' } }); } catch (e) { j.state = 'failed'; j.error = e.message; tellAll('free'); }
  }
  hear('host.free', async m => {
    const j = job(m.key); if (!j) return; const t = performance.now(); if (j.at && m.n > j.n) { const s = (m.n - j.n) / (t - j.at) * 1000; j.speed = j.speed ? j.speed * .7 + s * .3 : s; } j.at = t; j.n = m.n || j.n; if (m.of) j.of = m.of;
    if (m.gone) j.state = 'stopped'; else if (m.error) { j.state = 'failed'; j.error = m.error; } else if (m.path) { j.state = 'done'; j.n = j.of = m.n; j.path = m.path; Host.roots = m.roots; tellAll('free'); await Library.got(m.path, /^(YouTube video|SoundCloud)$/.test(j.item.title) ? { ...j.item, title: '' } : j.item).catch(oops); } else j.state = 'going'; tellAll('free');
  }); hear('host.down', () => { for (const j of jobs) if (['waiting', 'going'].includes(j.state)) { j.state = 'failed'; j.error = 'The program closed.'; } tellAll('free'); });
  /** Keeps a page's sound or video through yt-dlp, for the person's own things and ones they're allowed to keep. */
  const canSave = i => !!(Host.on && Host.info.ytdlp && Settings.v.ytdlp && !i.live && i.src !== 'list' && ['youtube', 'soundcloud', 'mixcloud', 'page'].includes(i.kind) && /^https?:/.test(i.link || ''));
  async function save(i, want) {
    if (!Settings.v.saveOk) { if (!await ask('Saving from websites', 'Save what\'s yours, or what its maker lets you keep. YouTube and SoundCloud don\'t allow saving other things, and most songs there belong to somebody.', 'I understand')) return; Settings.set('saveOk', true); }
    const src = i.link + '#' + want; if (jobs.some(j => j.item.src === src && ['waiting', 'going'].includes(j.state))) return toast('That\'s already on its way.'); const old = jobs.findIndex(j => j.item.src === src); if (old >= 0) jobs.splice(old, 1);
    const j = { id: uid(), item: { ...i, src, id: uid() }, save: want, n: 0, of: 0, state: 'waiting', speed: 0 }; jobs.unshift(j); tellAll('free'); toast('Saving ' + (i.title || 'it'));
    try { await Host.call('keep', { key: j.id, url: i.link, text: want, form: { title: /^(YouTube video|SoundCloud)$/.test(i.title) ? '' : i.title || '', artist: i.artist || '' } }); } catch (e) { j.state = 'failed'; j.error = e.message; tellAll('free'); }
  }
  const again = j => j.save ? save({ ...j.item, src: j.item.link }, j.save) : get(j.item);
  const stop = j => Host.call('free-stop', { key: j.id }).catch(oops), clear = () => { for (let n = jobs.length; n--;) if (!['waiting', 'going'].includes(jobs[n].state)) jobs.splice(n, 1); tellAll('free'); };
  const has = i => jobs.find(j => j.item.src === i.src)?.state || (Library.items.some(x => x.free === i.src) ? 'done' : '');
  return { audius, PLACES, tools: { ask_, text, plain, words, songs }, KINDS, find, get, save, canSave, again, stop, clear, licence, has, jobs };
})();
