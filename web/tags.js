/* Reads names, covers, words and loudness out of music files: ID3, MP4, FLAC and Ogg. Only the parts that hold them are
   fetched, so a large library reads quickly. (MIT) */
'use strict';
const Tags = (() => {
  const u32 = (b, i) => (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0, le32 = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0, sync = (b, i) => b[i] << 21 | b[i + 1] << 14 | b[i + 2] << 7 | b[i + 3], asc = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n)), utf = b => new TextDecoder().decode(b);
  const GENRES = 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native US,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock'.split(',');
  const genre = s => { const m = /^\(?(\d{1,3})\)?$/.exec(s); return m ? GENRES[+m[1]] || '' : s.replace(/^\(\d+\)/, ''); };
  /** Something to read from: a File, or an address that answers ranges. */
  const reader = src => src instanceof Blob ? { size: src.size, at: async (a, b) => new Uint8Array(await src.slice(a, b).arrayBuffer()) } : { size: src.size || Infinity, at: async (a, b) => { const r = await fetch(src.url, { headers: { Range: `bytes=${a}-${b - 1}` } }); if (r.status === 416) return new Uint8Array(0); if (!r.ok) throw new Error('unreadable'); return new Uint8Array(await r.arrayBuffer()); } };
  const str = b => { if (!b.length) return ''; const e = b[0], t = b.subarray(1); let s; if (e === 1 || e === 2) s = new TextDecoder(e === 2 || (t[0] === 254 && t[1] === 255) ? 'utf-16be' : 'utf-16le').decode(t); else s = e === 3 ? utf(t) : new TextDecoder('windows-1252').decode(t); return s.replace(/^\ufeff/, '').replace(/\0+$/, ''); };
  const split = b => { const wide = b[0] === 1 || b[0] === 2; for (let i = 1; i < b.length; i += wide ? 2 : 1) if (!b[i] && (!wide || !b[i + 1])) return [str(b.subarray(0, i)), str(Uint8Array.from([b[0], ...b.subarray(i + (wide ? 2 : 1))]))]; return ['', str(b)]; };
  const gain = (o, k, v) => { k = k.toLowerCase(); const n = parseFloat(v); if (!Number.isFinite(n)) return; if (k === 'replaygain_track_gain') o.gain = n; else if (k === 'replaygain_track_peak') o.peak = n; else if (k === 'r128_track_gain') o.gain = n / 256 + 5; };

  function id3(b, o) {
    const v = b[3], end = Math.min(b.length, 10 + sync(b, 6)); let i = 10; if (b[5] & 128 && v < 4) { const c = []; for (let k = 10; k < end; k++) { c.push(b[k]); if (b[k] === 255 && b[k + 1] === 0) k++; } const n = new Uint8Array(10 + c.length); n.set(b.subarray(0, 10)); n.set(c, 10); b = n; } if (b[5] & 64) i += v === 4 ? sync(b, 10) : u32(b, 10) + 4;
    const H = v === 2 ? 6 : 10, stop = Math.min(end, b.length);
    while (i + H < stop && b[i]) {
      const id = asc(b, i, v === 2 ? 3 : 4), n = v === 2 ? b[i + 3] << 16 | b[i + 4] << 8 | b[i + 5] : v === 4 ? sync(b, i + 4) : u32(b, i + 4); if (!/^[A-Z0-9]+$/.test(id) || n < 0) break; const d = b.subarray(i + H, i + H + n); i += H + n; if (d.length < n) break; const put = k => { const t = str(d).split('\0').filter(Boolean).join('; ').trim(); if (t) o[k] ||= t; };
      switch (id) {
        case 'TIT2': case 'TT2': put('title'); break; case 'TPE1': case 'TP1': put('artist'); break; case 'TALB': case 'TAL': put('album'); break; case 'TPE2': case 'TP2': put('albumArtist'); break; case 'TCON': case 'TCO': put('genre'); if (o.genre) o.genre = genre(o.genre); break; case 'TDRC': case 'TYER': case 'TYE': put('year'); break; case 'TRCK': case 'TRK': o.track ||= parseInt(str(d)) || 0; break; case 'TBPM': case 'TBP': o.bpm ||= parseFloat(str(d)) || 0; break;
        case 'TXXX': case 'TXX': { const [k, t] = split(d); gain(o, k, t); break; } case 'USLT': case 'ULT': { const [, t] = split(Uint8Array.from([d[0], ...d.subarray(4)])); if (t.trim()) o.words ||= t; break; }
        case 'APIC': { let k = 1; while (d[k]) k++; const mime = asc(d, 1, k - 1); k += 2; const wide = d[0] === 1 || d[0] === 2; while (k < d.length && (d[k] || (wide && d[k + 1]))) k += wide ? 2 : 1; o.art ||= new Blob([d.subarray(k + (wide ? 2 : 1))], { type: /^image\//.test(mime) ? mime : 'image/jpeg' }); break; } case 'PIC': { let k = 5; while (d[k]) k++; o.art ||= new Blob([d.subarray(k + 1)], { type: 'image/jpeg' }); }
      }
    }
  }
  /** How long an MP3 is: from its Xing header, or from its bitrate when it has none. */
  function mp3(b, from, size, o) {
    let i = from; while (i < b.length - 200 && !(b[i] === 255 && (b[i + 1] & 224) === 224 && (b[i + 1] >> 1 & 3) === 1 && (b[i + 2] >> 4) % 15 && (b[i + 2] >> 2 & 3) !== 3)) i++; if (i >= b.length - 200) return; const v1 = (b[i + 1] >> 3 & 3) === 3, rate = [44100, 48000, 32000][b[i + 2] >> 2 & 3] / (v1 ? 1 : (b[i + 1] >> 3 & 3) === 2 ? 2 : 4), kb = (v1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[b[i + 2] >> 4], mono = b[i + 3] >> 6 === 3, x = i + 4 + (v1 ? mono ? 17 : 32 : mono ? 9 : 17), id = asc(b, x, 4);
    if ((id === 'Xing' || id === 'Info') && b[x + 7] & 1) o.dur ||= u32(b, x + 8) * (v1 ? 1152 : 576) / rate; else if (Number.isFinite(size) && kb) o.dur ||= (size - from) / kb / 125;
  }
  function vorbis(b, o) {
    let i = 4 + le32(b, 0); const n = Math.min(le32(b, i), 2000); i += 4;
    for (let k = 0; k < n && i + 4 <= b.length; k++) {
      const l = le32(b, i), s = b.subarray(i + 4, i + 4 + l); i += 4 + l; if (s.length < l) break; const t = utf(s), q = t.indexOf('='), key = t.slice(0, q).toLowerCase(), v = t.slice(q + 1).trim(); if (!v) continue;
      const to = { title: 'title', artist: 'artist', album: 'album', albumartist: 'albumArtist', genre: 'genre', date: 'year', year: 'year', lyrics: 'words', syncedlyrics: 'words', unsyncedlyrics: 'words' }[key]; if (to) o[to] ||= v; else if (key === 'tracknumber') o.track ||= parseInt(v) || 0; else if (key === 'bpm') o.bpm ||= parseFloat(v) || 0; else if (key === 'metadata_block_picture') { try { flacArt(Uint8Array.from(atob(v), c => c.charCodeAt(0)), o); } catch {} } else gain(o, key, v);
    }
  }
  function flacArt(b, o) { let i = 4; const m = u32(b, i), mime = asc(b, i + 4, m); i += 4 + m; i += 4 + u32(b, i) + 16; const n = u32(b, i); if (n && i + 4 + n <= b.length) o.art ||= new Blob([b.subarray(i + 4, i + 4 + n)], { type: mime || 'image/jpeg' }); }

  async function mp4(r, o) {
    let at = 0, moov = null; for (let k = 0; k < 60 && at < r.size; k++) { const b = await r.at(at, at + 16); if (b.length < 8) break; let n = u32(b, 0); const id = asc(b, 4, 4); if (n === 1) n = u32(b, 8) * 2 ** 32 + u32(b, 12); if (n < 8) break; if (id === 'moov') { if (n < 40e6) moov = await r.at(at, at + n); break; } at += n; } if (!moov) return;
    const walk = (b, from, end, f) => { for (let i = from; i + 8 <= end;) { const n = u32(b, i), id = asc(b, i + 4, 4); if (n < 8) break; f(id, i + 8, Math.min(end, i + n)); i += n; } };
    const KEY = { '\xa9nam': 'title', '\xa9ART': 'artist', '\xa9alb': 'album', aART: 'albumArtist', '\xa9gen': 'genre', '\xa9day': 'year', '\xa9lyr': 'words' };
    const go = (id, a, z) => {
      if (['moov', 'udta', 'ilst', 'trak', 'mdia'].includes(id)) walk(moov, a, z, id === 'ilst' ? item : go); else if (id === 'meta') walk(moov, asc(moov, a + 4, 4) === 'hdlr' ? a : a + 4, z, go); else if (id === 'hdlr' && asc(moov, a + 8, 4) === 'vide') o.video = true;
      else if (id === 'mvhd') { const v = moov[a], s = u32(moov, a + (v ? 20 : 12)), d = v ? u32(moov, a + 24) * 2 ** 32 + u32(moov, a + 28) : u32(moov, a + 16); if (s) o.dur = d / s; }
    }, item = (id, a, z) => { let name = ''; walk(moov, a, z, (k, x, y) => { if (k === 'name') name = utf(moov.subarray(x + 4, y)); if (k !== 'data') return; const d = moov.subarray(x + 8, y); if (KEY[id]) o[KEY[id]] ||= utf(d).trim(); else if (id === 'covr') o.art ||= new Blob([d], { type: moov[x + 3] === 14 ? 'image/png' : 'image/jpeg' }); else if (id === 'trkn') o.track ||= d[3]; else if (id === 'tmpo') o.bpm ||= d[0] << 8 | d[1]; else if (id === '----') gain(o, name, utf(d)); }); };
    walk(moov, 0, moov.length, go);
  }

  /** Everything known about a file. Never throws: a file without names still plays. */
  async function read(src) {
    const o = {}, r = reader(src); try {
      let b = await r.at(0, 65536); if (b.length < 16) return o; const need = async n => { n = Math.min(n, r.size); if (b.length < n && n < 60e6) b = await r.at(0, n); };
      if (asc(b, 0, 3) === 'ID3') { const n = 10 + sync(b, 6); await need(n + 4096); id3(b, o); const f = b.subarray(n); if (asc(f, 0, 4) === 'fLaC') b = f; else mp3(b, n, r.size, o); } else if (b[0] === 255 && (b[1] & 230) === 226) mp3(b, 0, r.size, o);
      if (asc(b, 0, 4) === 'fLaC') { let i = 4; for (let last = false; !last;) { await need(i + 4); if (i + 4 > b.length) break; last = !!(b[i] & 128); const t = b[i] & 127, n = b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]; i += 4; if (!n && t !== 1 && t !== 0) break; if (t === 0 || t === 4 || t === 6) await need(i + n); const d = b.subarray(i, i + n); if (t === 0) { const sr = d[10] << 12 | d[11] << 4 | d[12] >> 4, c = (d[13] & 15) * 2 ** 32 + u32(d, 14); if (sr) o.dur = c / sr; } else if (t === 4) vorbis(d, o); else if (t === 6) flacArt(d, o); i += n; if (i > 60e6) break; } }
      else if (asc(b, 0, 4) === 'OggS') { await need(600000); const pk = []; let i = 0; while (i + 27 < b.length && asc(b, i, 4) === 'OggS' && pk.length < 2e6) { const n = b[i + 26]; let k = i + 27 + n; for (let s = 0; s < n; s++) { const l = b[i + 27 + s]; for (let q = 0; q < l; q++) pk.push(b[k + q]); k += l; } i = k; } const all = Uint8Array.from(pk); for (let q = 0; q < Math.min(all.length - 8, 8000); q++) { if (all[q] === 3 && asc(all, q + 1, 6) === 'vorbis') { vorbis(all.subarray(q + 7), o); break; } if (all[q] === 79 && asc(all, q, 8) === 'OpusTags') { vorbis(all.subarray(q + 8), o); break; } } }
      else if (asc(b, 4, 4) === 'ftyp') await mp4(r, o);
      else if (!o.title && Number.isFinite(r.size) && r.size > 128) { const t = await r.at(r.size - 128, r.size); if (asc(t, 0, 3) === 'TAG') { const s = (a, n) => new TextDecoder('windows-1252').decode(t.subarray(a, a + n)).replace(/\0.*$/s, '').trim(); o.title = s(3, 30); o.artist = s(33, 30); o.album = s(63, 30); o.year = s(93, 4); o.genre = GENRES[t[127]] || ''; } }
    } catch (e) { console.warn('tags', e); } if (o.year) o.year = parseInt(String(o.year).slice(0, 4)) || 0; for (const k of ['title', 'artist', 'album', 'albumArtist', 'genre']) if (o[k]) o[k] = o[k].slice(0, 300); return o;
  }
  /** A name for a file that has none: "Artist - Title", with leading track numbers taken off. */
  const guess = n => { n = n.replace(/\.[^.]+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+(?=\S)/, ''); const m = /^(.{2,80}?)\s+[-–]\s+(.+)$/.exec(n); return m ? { artist: m[1].trim(), title: m[2].trim() } : { title: n.trim() }; };
  return { read, guess };
})();
