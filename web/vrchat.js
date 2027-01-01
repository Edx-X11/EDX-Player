/* A chat bubble over your head in VRChat with what's playing, and the beat for avatars that want it. It goes by OSC,
   which VRChat listens to once you turn it on in its own menu. Off until you turn it on here. (MIT) */
'use strict';
const VRChat = (() => {
  let last = '', at = 0, shown = false, feeling = false; const S = () => Settings.v, EVERY = 4000, AGAIN = 20000; // a bubble fades after about half a minute, so it's said again before that
  const size = s => s.length, cut = (s, n) => size(s) <= n ? s : n < 2 ? '' : s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '').trimEnd() + '…';
  /** Fills in the wording. When it's too long, the title and artist give way, so the bar always fits. */
  function words(i = Player.now, d = Player.deck) {
    if (!i) return ''; const live = d.live || !Number.isFinite(d.duration), p = live ? 0 : clamp(d.time / d.duration, 0, 1), n = 10, k = Math.round(p * (n - 1)), bar = live ? '● live' : '━'.repeat(k) + '⬤' + '─'.repeat(n - 1 - k);
    const V = { bar, time: time(d.time), length: live ? '' : time(d.duration), source: Sources.NAMES[i.kind], album: i.album || '', bpm: i.bpm ? Math.round(i.bpm * d.rate) + ' BPM' : '', state: d.paused ? 'Paused' : 'Playing', lyric: Lyrics.now?.timed ? Lyrics.now.lines[Lyrics.at(d.time)]?.text || '' : '' }, T = { title: Player.title(i), artist: Player.artist(i) };
    const make = (a, b) => S().vrcText.replace(/\\n/g, '\n').replace(/\{(\w+)\}/g, (m, q) => q === 'title' ? a : q === 'artist' ? b : V[q] ?? m).split('\n').map(l => live ? l.replace(/\s*\/\s*$/, '') : l).map(l => l.trim()).filter(Boolean).slice(0, 9).join('\n'); let a = T.title, b = T.artist, out = make(a, b);
    for (let n_ = 0; size(out) > 144 && n_ < 200 && (a || b); n_++) { if (a.length >= b.length) a = cut(a, a.length - 3); else b = cut(b, b.length - 3); out = make(a, b); } return cut(out, 144);
  }
  const say = async t => { at = Date.now(); last = t; shown = !!t; try { await Host.call('vrchat', { key: S().vrcTo, text: t }); } catch (e) { if (!/too soon/.test(e.message)) { Settings.set('vrc', false); oops(e); } } };
  setInterval(() => { if (!Host.on || !S().vrc) return; const on = Player.now && (!Player.paused || S().vrcPaused); if (!on) { if (shown) say(''); return; } const gone = Date.now() - at; if (gone < EVERY) return; const t = words(); if (t && (t !== last || gone > AGAIN)) say(t); }, 500);
  hear('settings', k => { if (k === 'vrc' && !S().vrc && shown && Host.on) setTimeout(() => say(''), 1600); });
  // the avatar: ten times a second while it plays
  setInterval(() => { if (!Host.on || !S().vrcAvatar) return; const on = !!Player.now && !Player.paused; if (!on && !feeling) return; feeling = on; const s = Sound.look(), d = Player.deck, quiet = Player.now?.kind === 'spotify' || !on; Host.call('vrchat-feel', { key: S().vrcTo, flag: on, feel: { Progress: d.live ? 0 : clamp(d.time / d.duration, 0, 1) || 0, ...(quiet ? { Beat: 0, Bass: 0, Mid: 0, Treble: 0 } : { Beat: s.beat, Bass: s.bass, Mid: s.mid, Treble: s.treble }) } }).catch(() => {}); }, 100);
  const LOOKS = [['♪ {title}\n{artist}\n{bar} {time}/{length}', 'Song, artist and a bar'], ['♪ {artist} - {title}', 'One line'], ['♪ {title} · {artist}\n{lyric}', 'With the words as they\'re sung'], ['{state}: {title}\n{artist}\n{bpm}  {bar}', 'With the tempo']];
  function panel() {
    const text = h('textarea', { rows: '3', value: S().vrcText, 'aria-label': 'What the bubble says', maxlength: '300', oninput: () => { Settings.set('vrcText', text.value); draw(); } }), see = h('div', { class: 'vrcbubble' }), draw = () => { const i = Player.now || { title: 'Ferry to Arran', artist: 'Test Signal', kind: 'file', bpm: 120 }, d = Player.now ? Player.deck : { time: 62, duration: 214, rate: 1, paused: false, live: false }; see.textContent = words(i, d); }, t = setInterval(() => see.isConnected ? draw() : clearInterval(t), 1000); draw();
    return h('section', {}, h('h3', {}, 'VRChat'), check('Show what\'s playing in a chat bubble', S().vrc, v => Settings.set('vrc', v), 'In VRChat, turn OSC on first: Action Menu, Options, OSC, Enabled'), see, choose('Wording', LOOKS.find(l => l[0] === S().vrcText)?.[0] || '', [...LOOKS, ['', 'Your own']], v => { if (v) { text.value = v; Settings.set('vrcText', v); draw(); } }), text, h('small', { class: 'quiet' }, 'You can use {title} {artist} {album} {bar} {time} {length} {bpm} {source} {state} and {lyric}. VRChat shows up to 144 characters.'), check('Keep it up while paused', S().vrcPaused, v => Settings.set('vrcPaused', v)), check('Send the beat to my avatar', S().vrcAvatar, v => Settings.set('vrcAvatar', v), 'For avatars with EDXPlaying (bool) or EDXBeat, EDXBass, EDXMid, EDXTreble and EDXProgress (floats)'), h('label', {}, 'VRChat\'s address', h('input', { value: S().vrcTo, placeholder: '127.0.0.1:9000, or your headset\'s address', onchange: e => Settings.set('vrcTo', e.target.value.trim()) })));
  }
  return { words, panel };
})();
