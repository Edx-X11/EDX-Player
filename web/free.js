/* Free music: finds songs whose makers let everyone have them, and downloads them. It looks in two places, and either
   can be away without spoiling the other. Only things with a Creative Commons or public domain licence are shown. (MIT) */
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
  async function find(q, kind, page = 1) {
    const w = words(q), r = await Promise.allSettled([archive(w, kind, page), commons(w, kind, page)]), good = r.filter(x => x.status === 'fulfilled').map(x => x.value); if (!good.length) throw r[0].reason; const seen = new Set(), rank = i => { const t = i.title.toLowerCase(), a = i.artist.toLowerCase(); return w.reduce((s, x) => s + (starts(t, x) ? 2 : 0) + (starts(a, x) ? 2 : 0), 0) + (w.length && t === w.join(' ') ? 3 : 0); };
    return { list: good.flatMap(g => g.list).filter(i => { const k = (i.artist + '|' + i.title).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).map((i, n) => [rank(i), n, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(x => x[2]), more: good.some(g => g.more), away: r.map((x, i) => x.status === 'rejected' ? ['The Internet Archive', 'Wikimedia Commons'][i] : '').filter(Boolean) };
  }

  // ---- downloads
  const jobs = []; const job = k => jobs.find(j => j.id === k);
  async function get(i) {
    if (jobs.some(j => j.item.src === i.src && !['failed', 'stopped'].includes(j.state))) return; if (!Host.on) { const a = h('a', { href: i.src, download: '', target: '_blank', rel: 'noopener' }); document.body.append(a); a.click(); a.remove(); return toast('Your browser is fetching it. Remember to name the artist if you share it.'); }
    const old = jobs.findIndex(j => j.item.src === i.src); if (old >= 0) jobs.splice(old, 1); const j = { id: uid(), item: i, n: 0, of: i.size || 0, state: 'waiting', speed: 0 }; jobs.unshift(j); tellAll('free');
    try { await Host.call('free-get', { key: j.id, url: i.src, form: { title: i.title || 'Untitled', artist: i.artist || '', licence: i.licence.name, terms: i.licence.url, page: i.link || '' } }); } catch (e) { j.state = 'failed'; j.error = e.message; tellAll('free'); }
  }
  hear('host.free', async m => {
    const j = job(m.key); if (!j) return; const t = performance.now(); if (j.at && m.n > j.n) { const s = (m.n - j.n) / (t - j.at) * 1000; j.speed = j.speed ? j.speed * .7 + s * .3 : s; } j.at = t; j.n = m.n || j.n; if (m.of) j.of = m.of;
    if (m.gone) j.state = 'stopped'; else if (m.error) { j.state = 'failed'; j.error = m.error; } else if (m.path) { j.state = 'done'; j.n = j.of = m.n; j.path = m.path; Host.roots = m.roots; tellAll('free'); await Library.got(m.path, j.item).catch(oops); } else j.state = 'going'; tellAll('free');
  }); hear('host.down', () => { for (const j of jobs) if (['waiting', 'going'].includes(j.state)) { j.state = 'failed'; j.error = 'The program closed.'; } tellAll('free'); });
  const stop = j => Host.call('free-stop', { key: j.id }).catch(oops), clear = () => { for (let n = jobs.length; n--;) if (!['waiting', 'going'].includes(jobs[n].state)) jobs.splice(n, 1); tellAll('free'); };
  const has = i => jobs.find(j => j.item.src === i.src)?.state || (Library.items.some(x => x.free === i.src) ? 'done' : '');
  return { tools: { ask_, text, plain, words, songs }, KINDS, find, get, stop, clear, licence, has, jobs };
})();
