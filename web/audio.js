/* The sound: two decks into one chain.
   deck: media -> levelling -> low cut / high cut knob -> bass kill -> fader
   both: -> preamp -> equaliser -> bass -> warmth -> width -> limiter -> volume -> speakers, with ears for the visualisers
   (MIT) */
'use strict';
const Sound = (() => {
  const BANDS = { 10: [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000], 15: [25, 40, 63, 100, 160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300, 10000, 16000], 31: [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000, 6300, 8000, 10000, 12500, 16000, 20000] };
  // as curves over frequency, so each works with any number of bands
  const PRESETS = { Flat: [[20, 0]], 'Bass lift': [[30, 7], [100, 5], [250, 1.5], [500, 0]], 'Bass cut': [[30, -9], [100, -6], [250, -1.5], [500, 0]], 'Treble lift': [[1500, 0], [4000, 3], [10000, 6]], Vocal: [[60, -4], [200, -1], [800, 3], [3000, 4.5], [7000, 1], [14000, -1]], Loudness: [[30, 6.5], [90, 4], [400, 0], [2000, 0], [8000, 3], [15000, 5.5]], Rock: [[40, 5], [150, 2.5], [500, -2.5], [1500, -.5], [4000, 3], [12000, 5]], Dance: [[45, 7], [120, 4], [400, -.5], [1500, -1.5], [6000, 2], [14000, 2.5]], Electronic: [[40, 5.5], [150, 1], [600, -2], [2500, 1.5], [9000, 4.5]], Jazz: [[50, 3], [250, 1.5], [800, -1.5], [3000, 1], [10000, 3]], Classical: [[40, 2], [300, 0], [3000, -1], [9000, -3]], 'Small speakers': [[40, -10], [90, 2], [180, 5], [700, 0], [3000, 2], [12000, 3]], 'Late night': [[40, -6], [120, -2], [800, 1.5], [3000, 2], [9000, -1]], Headphones: [[40, 3.5], [200, 1], [1000, -1], [3500, -2], [8000, 1.5], [14000, 3]] };
  const curve = (pts, f) => { const x = Math.log2(f); if (f <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (f <= pts[i][0]) { const a = Math.log2(pts[i - 1][0]), b = Math.log2(pts[i][0]); return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (x - a) / (b - a); } return pts.at(-1)[1]; };
  let ctx = null, N = {}, eq = [], captured = null; const decks = [];
  const V = () => Settings.v, to = (p, v, t = .03) => p.setTargetAtTime(v, ctx.currentTime, t);

  class Deck {
    constructor(n) { this.n = n; this.rate = 1; this.nudge = 1; this.base = 0; this.item = null; this.ext = null; this.auto = 1; this.fadeTo = 1; this.knob = 0; this.make(); }
    /** iPhones let an audio element play on in the background, and not a video one. */
    form(video) { const t = video ? 'video' : 'audio'; if (!plain() || this.el.localName === t) return; const was = this.el; this.make(t); was.replaceWith(this.el); this.apply(); }
    make(tag = 'video') {
      const v = this.el = h(tag, { playsinline: true, preload: 'auto' }); if (!Phone.ios) v.crossOrigin = 'anonymous'; v.preservesPitch = V().keylock;
      for (const e of ['play', 'pause', 'ended', 'error', 'durationchange', 'loadedmetadata', 'waiting', 'playing', 'seeked', 'ratechange']) v.addEventListener(e, () => this.el === v && tellAll('deck', { deck: this, e }));
    }
    wire() {
      if (this.src || !ctx) return; const c = ctx, k = t => c.createBiquadFilter(); this.src = c.createMediaElementSource(this.el); this.level = c.createGain(); this.lo = k(); this.lo.type = 'lowpass'; this.lo.frequency.value = 22000; this.hi = k(); this.hi.type = 'highpass'; this.hi.frequency.value = 10; this.kill = k(); this.kill.type = 'lowshelf'; this.kill.frequency.value = 180; this.kill.gain.value = 0; this.fader = c.createGain(); this.ear = c.createAnalyser(); this.ear.fftSize = 2048;
      this.src.connect(this.ear); this.src.connect(this.level).connect(this.lo).connect(this.hi).connect(this.kill).connect(this.fader).connect(N.mix); this.fader.gain.value = this.fadeTo; this.turn(this.knob);
    }
    /** -1 takes away the highs, 1 takes away the lows, 0 leaves it alone. */
    turn(x) { this.knob = x; if (!this.src) return; const q = .7 + Math.abs(x) * 5; to(this.lo.frequency, x < -.02 ? 22000 * (120 / 22000) ** -x : 22000); to(this.hi.frequency, x > .02 ? 10 * 600 ** x : 10); this.lo.Q.value = x < -.02 ? q : .7; this.hi.Q.value = x > .02 ? q : .7; }
    fade(v, t = .02) { this.fadeTo = v; if (this.fader) to(this.fader.gain, v, t); this.ext?.volume(v * vol()); }
    bass(db, t = .1) { if (this.kill) to(this.kill.gain, db, t); }
    get time() { return this.ext ? this.ext.time : this.base + (this.el.currentTime || 0); }
    get duration() { return this.ext ? this.ext.duration : this.live ? Infinity : this.long || this.el.duration || NaN; }
    get paused() { return this.ext ? this.ext.paused : this.el.paused; }
    get seekable() { return this.ext ? this.ext.seekable !== false : !this.live && Number.isFinite(this.duration); }
    async play() { wake(); if (this.ext) return this.ext.play(); this.wire(); await this.el.play(); }
    pause() { this.ext ? this.ext.pause() : this.el.pause(); }
    seek(t) { t = clamp(t, 0, Number.isFinite(this.duration) ? Math.max(0, this.duration - .05) : 1e9); if (this.ext) this.ext.seek(t); else if (this.remake) this.remake(t); else this.el.currentTime = t; }
    speed(r) { this.rate = clamp(r, .25, 4); this.apply(); } apply() { const r = this.rate * this.nudge; this.el.defaultPlaybackRate = r; if (Math.abs(this.el.playbackRate - r) > .0001) this.el.playbackRate = r; this.ext?.speed?.(this.rate); }
    /** Steady loudness: from the file's own figure, from measuring it, or by listening as it plays. */
    gain(db_) { this.auto = clamp(db(db_), .1, 4); if (this.level) to(this.level.gain, V().level ? this.auto : 1, .15); }
    listen() { if (!this.ear || this.el.paused || this.measured || !V().level) return; const b = this.buf ||= new Float32Array(2048); this.ear.getFloatTimeDomainData(b); let s = 0; for (const x of b) s += x * x; s = Math.sqrt(s / b.length); if (s < .003) return; this.avg = this.avg ? this.avg * .985 + s * .015 : s; this.gain(clamp(-17 - 20 * Math.log10(this.avg), -12, 9)); }
    clear() { this.feed?.abort(); this.feed = null; this.ext?.end(); this.ext = null; this.el.pause(); this.el.removeAttribute('src'); this.el.load(); if (this.blob) URL.revokeObjectURL(this.blob); this.blob = null; this.item = null; this.base = 0; this.long = 0; this.live = false; this.remake = null; this.measured = false; this.avg = 0; this.nudge = 1; if (this.src) { this.bass(0, .01); this.gain(0); } }
  }

  function build() {
    const c = ctx = new AudioContext({ latencyHint: 'playback' }), g = v => { const x = c.createGain(); x.gain.value = v; return x; }; N.mix = g(1); N.pre = g(1); N.bass = c.createBiquadFilter(); N.bass.type = 'lowshelf'; N.bass.frequency.value = 95; N.warm = c.createWaveShaper(); N.warm.oversample = '4x'; N.warmIn = g(1); N.warmOut = g(1);
    // width: the sides are what left and right don't share
    N.split = c.createChannelSplitter(2); N.join = c.createChannelMerger(2); N.ll = g(1); N.lr = g(0); N.rl = g(0); N.rr = g(1); N.limit = c.createDynamicsCompressor(); Object.assign(N.limit, {}); N.limit.threshold.value = -1.5; N.limit.knee.value = 0; N.limit.ratio.value = 20; N.limit.attack.value = .002; N.limit.release.value = .12; N.out = g(vol());
    N.ear = c.createAnalyser(); N.ear.fftSize = 2048; N.ear.smoothingTimeConstant = .8; N.sides = c.createChannelSplitter(2); N.earL = c.createAnalyser(); N.earR = c.createAnalyser(); N.earL.fftSize = N.earR.fftSize = 1024; N.heard = g(1);
    N.bass.connect(N.warmIn).connect(N.warm).connect(N.warmOut).connect(N.split); N.split.connect(N.ll, 0); N.split.connect(N.lr, 0); N.split.connect(N.rl, 1); N.split.connect(N.rr, 1); N.ll.connect(N.join, 0, 0); N.rl.connect(N.join, 0, 0); N.lr.connect(N.join, 0, 1); N.rr.connect(N.join, 0, 1); N.join.connect(N.limit).connect(N.out).connect(c.destination); N.mix.connect(N.pre);
    N.join.connect(N.heard); N.heard.connect(N.ear); N.heard.connect(N.sides); N.sides.connect(N.earL, 0); N.sides.connect(N.earR, 1); rewire(); tune(); for (const d of decks) d.wire(); tellAll('sound');
  }
  function rewire() { if (!ctx) return; N.pre.disconnect(); for (const f of eq) f.disconnect(); const fs = BANDS[V().eq.n] || BANDS[10], q = { 10: 1.41, 15: 2.15, 31: 4.32 }[fs.length]; eq = fs.map((f, i) => { const b = ctx.createBiquadFilter(); b.type = i === 0 ? 'lowshelf' : i === fs.length - 1 ? 'highshelf' : 'peaking'; b.frequency.value = Math.min(f, ctx.sampleRate / 2 - 100); b.Q.value = q; return b; }); let at = N.pre; for (const b of eq) { at.connect(b); at = b; } at.connect(N.bass); }
  const vol = () => V().muted ? 0 : V().volume ** 2; // feels even to the ear
  function tune() {
    const v = V(); for (const d of decks) { d.el.preservesPitch = v.keylock; d.ext?.volume(d.fadeTo * vol()); } if (!ctx) return; const e = v.eq; if (eq.length !== (BANDS[e.n] || []).length) rewire(); to(N.pre.gain, e.on ? db(e.pre) : 1); eq.forEach((b, i) => to(b.gain, e.on ? e.g[i] || 0 : 0)); to(N.bass.gain, v.bass);
    const w = v.warmth; if (N.warmth !== w) { N.warmth = w; if (!w) N.warm.curve = null; else { const k = 1 + w * 5, c = new Float32Array(2049), mid = Math.tanh(.12 * w); for (let i = 0; i < c.length; i++) { const x = i / 1024 - 1; c[i] = (Math.tanh(k * x + .12 * w) - mid) / Math.tanh(k); } N.warm.curve = c; } to(N.warmOut.gain, w ? 1 / (1 + w * .9) : 1); }
    const s = v.width; to(N.ll.gain, (1 + s) / 2); to(N.rr.gain, (1 + s) / 2); to(N.lr.gain, (1 - s) / 2); to(N.rl.gain, (1 - s) / 2); N.limit.ratio.value = v.limiter ? 20 : 1; N.limit.threshold.value = v.limiter ? -1.5 : 0; to(N.out.gain, vol()); for (const d of decks) if (d.level) to(d.level.gain, v.level ? d.auto : 1, .15);
  }
  /** On an iPhone, sound that goes through the equaliser stops when the screen does. So it only goes there if asked. */
  const plain = () => Phone.ios && !V().effects; function wake() { if (plain()) return; if (!ctx) build(); if (ctx.state === 'suspended') ctx.resume(); }
  decks.push(new Deck(0), new Deck(1)); setInterval(() => decks.forEach(d => d.listen()), 200);
  hear('settings', k => ['volume', 'muted', 'eq', 'bass', 'warmth', 'width', 'keylock', 'limiter', 'level'].includes(k) && tune());

  /** What the visualisers see, measured once for each picture. */
  const F = new Uint8Array(1024), W = new Uint8Array(2048), L = new Float32Array(1024), Rr = new Float32Array(1024), now = { bass: 0, mid: 0, treble: 0, level: 0, width: 0, beat: 0, freq: F, wave: W, quiet: true }; let was = 0, flow = [], lastBeat = 0;
  function look() {
    const t = performance.now(); if (t - was < 7) return now; const dt = Math.min(.1, (t - was) / 1000); was = t; if (!ctx) return now; N.ear.getByteFrequencyData(F); N.ear.getByteTimeDomainData(W); const hz = ctx.sampleRate / 2048, avg = (a, b) => { let s = 0; const i0 = Math.max(1, a / hz | 0), i1 = Math.min(1023, Math.ceil(b / hz)); for (let i = i0; i <= i1; i++) s += F[i]; return s / (i1 - i0 + 1) / 255; };
    const b = avg(25, 150), m = avg(300, 2500), h_ = avg(4000, 14000), ease = (o, n) => o + (n - o) * (n > o ? .55 : .14); now.bass = ease(now.bass, b); now.mid = ease(now.mid, m); now.treble = ease(now.treble, h_); let s = 0; for (const x of W) s += ((x - 128) / 128) ** 2; now.level = ease(now.level, Math.min(1, Math.sqrt(s / W.length) * 2.2)); now.quiet = s < .02;
    N.earL.getFloatTimeDomainData(L); N.earR.getFloatTimeDomainData(Rr); let side = 0, all = 1e-6; for (let i = 0; i < 1024; i += 4) { side += (L[i] - Rr[i]) ** 2; all += L[i] ** 2 + Rr[i] ** 2; } now.width += (Math.min(1, side / all) - now.width) * .1;
    flow.push(b); if (flow.length > 50) flow.shift(); const mean = flow.reduce((x, y) => x + y, 0) / flow.length; now.beat = Math.max(0, now.beat - dt * 3.5); if (b > mean * 1.22 && b > .25 && t - lastBeat > 260) { lastBeat = t; now.beat = 1; tellAll('beat', { bass: b }); } return now;
  }

  // ---- looking at a whole song: its shape in three bands, loudness, tempo and where the beat falls
  async function study(bytes_) {
    const rate = 22050, a = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes_), x = a.getChannelData(0), other = a.numberOfChannels > 1 ? a.getChannelData(1) : null, n = x.length, COL = 1600, cols = { lo: new Uint8Array(COL), mid: new Uint8Array(COL), hi: new Uint8Array(COL), peak: new Uint8Array(COL) }, hop = 128, env = new Float32Array(Math.ceil(n / hop)), A = [new Float64Array(COL), new Float64Array(COL), new Float64Array(COL), new Float64Array(COL)];
    const k1 = 1 - Math.exp(-2 * Math.PI * 160 / rate), k2 = 1 - Math.exp(-2 * Math.PI * 2200 / rate); let l1 = 0, l2 = 0, total = 0, loud = 0, block = 0, bn = 0; const per = n / COL, blocks = [];
    for (let i = 0; i < n; i++) {
      const v = other ? (x[i] + other[i]) / 2 : x[i]; l1 += (v - l1) * k1; l2 += (v - l2) * k2; const lo = l1, mi = l2 - l1, hi = v - l2, c = Math.min(COL - 1, i / per | 0); A[0][c] += lo * lo; A[1][c] += mi * mi; A[2][c] += hi * hi; const p = Math.abs(v); if (p > A[3][c]) A[3][c] = p; env[i / hop | 0] += lo * lo * 2 + hi * hi * 3 + mi * mi; block += v * v; if (++bn === 8820) { blocks.push(block / bn); block = bn = 0; } if ((i & 0x3ffff) === 0x3ffff) await wait(0);
    }
    const scale = Math.max(...A[3], 1e-4); for (let c = 0; c < COL; c++) { cols.lo[c] = Math.min(255, Math.sqrt(A[0][c] / per) / scale * 420); cols.mid[c] = Math.min(255, Math.sqrt(A[1][c] / per) / scale * 520); cols.hi[c] = Math.min(255, Math.sqrt(A[2][c] / per) / scale * 800); cols.peak[c] = A[3][c] / scale * 255; }
    const sorted = Array.from({ length: COL }, (_, c) => Math.max(cols.lo[c], cols.mid[c] * .8, cols.hi[c] * .55)).sort((x, y) => x - y), full = sorted[COL * .985 | 0] || 1, up = Math.min(4, 245 / full); for (const k of ['lo', 'mid', 'hi']) for (let c = 0; c < COL; c++) cols[k][c] = Math.min(255, cols[k][c] * up); const top = blocks.filter(b => b > 1e-7), mean = top.reduce((s, b) => s + b, 0) / (top.length || 1), gated = top.filter(b => b > mean / 10), rms = Math.sqrt((gated.reduce((s, b) => s + b, 0) || 1e-6) / (gated.length || 1)); // quiet stretches don't count
    return { cols, dur: a.duration, gain: clamp(-17 - 20 * Math.log10(rms), -14, 9), ...tempo(env, rate / hop) };
  }
  function tempo(env, fps) {
    const n = env.length; if (n < fps * 8) return { bpm: 0, first: 0 }; const on = new Float32Array(n); for (let i = 1; i < n; i++) on[i] = Math.max(0, Math.log1p(env[i] * 50) - Math.log1p(env[i - 1] * 50)); const raw = on.slice(); for (let i = 3; i < n - 3; i++) on[i] = raw[i] * .28 + (raw[i - 1] + raw[i + 1]) * .22 + (raw[i - 2] + raw[i + 2]) * .11 + (raw[i - 3] + raw[i + 3]) * .03; /* so a beat that falls between two samples still counts */ let m = 0; for (const v of on) m += v; m /= n; for (let i = 0; i < n; i++) on[i] = Math.max(0, on[i] - m * 1.3); const a = Math.max(0, (n / 2 | 0) - fps * 45 | 0), z = Math.min(n, a + fps * 90 | 0); // the middle minute and a half
    const ac = lag => { const i0 = Math.floor(lag), f = lag - i0; let s = 0; for (let i = a; i + i0 + 1 < z; i++) if (on[i]) s += on[i] * (on[i + i0] * (1 - f) + on[i + i0 + 1] * f); return s; }; let best = 0, bpm = 0; const score = b => { const L_ = fps * 60 / b; return (ac(L_) + .6 * ac(L_ * 2) + .4 * ac(L_ * 4)) * Math.exp(-.5 * (Math.log2(b / 122) / .55) ** 2); }; for (let b = 70; b <= 190; b += .5) { const s = score(b); if (s > best) { best = s; bpm = b; } } let fine = 0; const long = b => { const L_ = fps * 60 / b; return ac(L_ * 8) + ac(L_ * 16) + ac(L_ * 24); }; for (let b = bpm - .6, c = bpm; b <= c + .6; b += .02) { const s = long(b); if (s > fine) { fine = s; bpm = b; } } // many beats apart, small errors show
    let all = 0; for (let i = a; i < z; i++) all += on[i] * on[i]; if (!best || best / (all || 1) < .12) return { bpm: 0, first: 0 }; const P = fps * 60 / bpm; let hit = 0, first = 0; for (let p = 0; p < P; p += .5) { let s = 0; for (let i = a + p; i < z; i += P) s += on[i | 0] + .5 * (on[(i | 0) + 1] || 0); if (s > hit) { hit = s; first = a + p; } } const r = Math.round(bpm); if (Math.abs(bpm - r) < .12) bpm = r; return { bpm: Math.round(bpm * 100) / 100, first: first / fps % (60 / bpm) };
  }

  /** Lets the visualisers, and only them, hear this window: for players that keep their sound to themselves. */
  /** Other players keep their sound to themselves. Chrome and Edge can lend the sound of this very window instead, if the
      person says yes. It's only looked at, never kept, sent or played again, and Spotify's is left alone as its rules ask. */
  let lent = null, joined = false; const canHear = () => !Phone.on && !!navigator.mediaDevices?.getDisplayMedia && /Chrome\//.test(navigator.userAgent);
  const route = () => { const want = !!lent && !!Player.deck.ext && Player.now?.kind !== 'spotify'; if (want === joined || !lent) return; joined = want; want ? lent.connect(N.heard) : lent.disconnect(); };
  async function capture() {
    if (captured) { captured.getTracks().forEach(t => t.stop()); deafen(); return false; } if (!canHear()) throw new Error(Phone.on ? 'Phones don\'t let an app hear other players.' : 'This browser can\'t do that. Chrome, Edge and Brave can.');
    let s; try { s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1 }, audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, preferCurrentTab: true, selfBrowserSurface: 'include', systemAudio: 'include' }); } catch (e) { if (e.name === 'NotSupportedError') throw new Error('This browser can\'t do that.'); if (e.name === 'NotAllowedError') throw new Error('It can\'t hear it without that. Press "Let it listen" to try again.'); throw e; }
    if (!s.getAudioTracks().length) { s.getTracks().forEach(t => t.stop()); throw new Error('No sound was shared. Leave "Also allow tab audio" on in that box, then press Allow.'); } s.getVideoTracks().forEach(t => { t.enabled = false; }); wake(); captured = s; lent = ctx.createMediaStreamSource(s); joined = false; route(); s.getAudioTracks()[0].onended = deafen; tellAll('sound'); return true;
  }
  function deafen() { if (!captured) return; captured = null; if (joined) lent.disconnect(); lent = null; joined = false; tellAll('sound'); }
  hear('now', route); hear('state', route);
  return { plain, BANDS, PRESETS, curve, decks, wake, tune, look, study, tempo, now, capture, canHear, get captured() { return !!captured; }, get ctx() { return ctx; }, get nodes() { return N; }, vol,
    preset(name) { const e = V().eq, f = BANDS[e.n]; Settings.set('eq', { ...e, on: true, g: f.map(x => Math.round(curve(PRESETS[name], x) * 10) / 10), pre: -Math.max(0, ...f.map(x => curve(PRESETS[name], x))) * .6, name }); },
    bands(n) { const e = V().eq, was_ = BANDS[e.n], pts = was_.map((f, i) => [f, e.g[i] || 0]); Settings.set('eq', { ...e, n, g: BANDS[n].map(f => Math.round(curve(pts, f) * 10) / 10) }); } };
})();
