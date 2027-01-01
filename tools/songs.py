"""Writes the three songs that come with EDX Player. Every note and every sound is made here from arithmetic: no samples,
no loops, nobody else's music. CC0: do what you like with them.   python3 tools/songs.py   (NumPy, SciPy, Pillow, ffmpeg)"""
import os, subprocess, sys, tempfile, wave
import numpy as np
from scipy.signal import butter, fftconvolve, lfilter, sosfilt
SR = 44100; here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'songs'); rng = np.random.default_rng(97)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
# a saw for every octave, each with only the harmonics that fit, so high notes don't whistle
TAB = []
for o in range(11): n = max(1, int(SR / 2 / (20 * 2 ** (o + 1)))); x = np.arange(2049) / 2048; k = np.arange(1, min(n, 700) + 1)[:, None]; TAB.append((np.sin(2 * np.pi * k * x) / k).sum(0) * .6)
def saw(f, n, ph=0): f = np.broadcast_to(f, n); p = (ph + np.cumsum(f) / SR) % 1 * 2048; t = TAB[int(np.clip(np.log2(f.max() / 20), 0, 10))]; i = p.astype(int); return t[i] + (t[i + 1] - t[i]) * (p - i)
def env(n, a, d, s, r): # seconds; n counts the held part
    a, d, r = (max(1, int(v * SR)) for v in (a, d, r)); t = np.arange(n + r); e = np.where(t < a, t / a, s + (1 - s) * np.exp(-(t - a) / d)); e[n:] = e[n - 1 if n else 0] * np.exp(-np.arange(r) / (r / 5)) * np.linspace(1, 0, r); return e
def low(x, f, o=2): return sosfilt(butter(o, min(f, SR * .45), fs=SR, output='sos'), x, axis=0)
def high(x, f, o=2): return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x, axis=0)
def room(x, secs, damp, wet, seed=1): r = np.random.default_rng(seed); n = int(secs * SR); i = r.standard_normal((n, 2)) * np.exp(-np.arange(n) / (n / 6.5))[:, None]; i = low(i, damp, 1); i[:int(.012 * SR)] *= .2; i /= np.sqrt((i ** 2).sum(0)); return x + wet * np.stack([fftconvolve(x[:, c], i[:, c])[:len(x)] for c in (0, 1)], 1)
def echo(x, secs, back, wet): # each repeat is duller and crosses to the other side
    d = int(secs * SR); y = x.copy(); s = x
    for k in range(1, 7): s = low(s[:, ::-1], 4200, 1) * back; y[d * k:] += s[:-d * k] * wet / back
    return y
class Mix:
    def __init__(s, secs): s.n = int(secs * SR); s.b = {}
    def put(s, bus, t, x, g=1, pan=0):
        b = s.b.setdefault(bus, np.zeros((s.n, 2))); i = int(t * SR)
        if x.ndim == 1: a = (pan + 1) * np.pi / 4; x = np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.2
        if i < s.n and i >= 0: x = x[:s.n - i]; b[i:i + len(x)] += x * g
def pad(ms, secs, cut=1800, a=.4, r=1.2): # a wide, slow chord
    n = int(secs * SR); e = env(n, a, 3, .8, r); o = np.zeros((len(e), 2))
    for m in ms:
        for k, d in enumerate((-.09, -.04, .05, .1)): o[:, k % 2] += saw(hz(m + d), len(e), rng.random())
    return low(o, cut) * e[:, None] / len(ms) / 1.6
def ep(m, secs, v=.8): # an electric piano: a bell on top of a warm body
    n = int(secs * SR); e = env(n, .003, .9 + (72 - m) * .02, .12, .25); t = np.arange(len(e)) / SR; f = hz(m); bell = np.exp(-t * 7) * 1.6 * v; return (np.sin(2 * np.pi * f * t + bell * np.sin(2 * np.pi * f * t) + .35 * v * np.exp(-t * 18) * np.sin(2 * np.pi * f * 14 * t)) + .25 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3)) * e * v
def pluck(m, secs, bright=.5, v=.8): # a string, the Karplus-Strong way
    f = hz(m); p = int(SR / f - .5); n = int(secs * SR); b = low(rng.uniform(-1, 1, p), 1500 + 9000 * bright * v, 1); x = np.zeros(n); x[:p] = b; c = .996 ** (1 + f / 900); a = np.zeros(p + 2); a[0] = 1; a[p] = -.5 * c; a[p + 1] = -.5 * c; y = lfilter([1], a, x); y = np.interp(np.arange(n) * f * (p + .5) / SR, np.arange(n), y); return y * np.minimum(1, np.arange(n)[::-1] / (.03 * SR)) * v
def bass(m, secs, cut=500, v=.9): n = int(secs * SR); e = env(n, .004, .35, .55, .05); t = np.arange(len(e)) / SR; x = saw(hz(m), len(e)) * .7 + np.sin(2 * np.pi * hz(m) * t) * .8; return np.tanh(low(x, cut) * 1.5) * e * v
def lead(m, secs, v=.7, was=None): n = int(secs * SR); e = env(n, .015, .8, .7, .18); t = np.arange(len(e)) / SR; f = hz(m + .13 * np.sin(2 * np.pi * 5.3 * t) * np.clip((t - .25) * 3, 0, 1)) ; f = f * (hz(was) / hz(m)) ** np.exp(-t * 32) if was else f; return low(saw(f, len(e)) + saw(f * 1.005, len(e), .4), 3400) * e * v * .6
def fiddle(m, secs, v=.7, grace=None): # a bowed string with a body to it
    n = int(secs * SR); e = env(n, .028, .5, .82, .07); t = np.arange(len(e)) / SR; f = hz(m + .11 * np.sin(2 * np.pi * 5.8 * t) * np.clip((t - .16) * 4, 0, 1)); f = np.where(t < .034, hz(grace), f) if grace else f; x = saw(f, len(e)) + .05 * rng.standard_normal(len(e)); o = low(x, 5200) * .35
    for c, w, g in ((480, 160, .9), (1100, 380, .8), (2700, 800, .5)): o = o + sosfilt(butter(1, (c - w, c + w), 'band', fs=SR, output='sos'), x) * g
    return o * e * v * .5
def whistle(m, secs, v=.6, grace=None): n = int(secs * SR); e = env(n, .012, 2, .9, .05); t = np.arange(len(e)) / SR; f = hz(m + .09 * np.sin(2 * np.pi * 5 * t) * np.clip((t - .2) * 4, 0, 1)); f = np.where(t < .03, hz(grace), f) if grace else f; p = 2 * np.pi * np.cumsum(f) / SR; return (np.sin(p) + .22 * np.sin(2 * p) + .07 * np.sin(3 * p) + .05 * high(rng.standard_normal(len(e)), 3500) * np.exp(-t * 9)) * e * v * .5
def kick(v=1, f=47, d=.28): t = np.arange(int(.45 * SR)) / SR; return np.tanh(1.7 * np.sin(2 * np.pi * (f * t + 5.5 * (1 - np.exp(-t * 32)))) * np.exp(-t / d * 1.8)) * v + .12 * rng.standard_normal(len(t)) * np.exp(-t * 320)
def snare(v=1, tone=185, d=.15): t = np.arange(int(.4 * SR)) / SR; return (high(rng.standard_normal(len(t)), 1200) * np.exp(-t / d) * .5 + np.sin(2 * np.pi * tone * t) * np.exp(-t * 26) * .6) * v
def hat(v=1, d=.03): n = int((d * 6 + .02) * SR); return high(rng.standard_normal(n), 7500, 4) * np.exp(-np.arange(n) / SR / d) * v * .4
def rim(v=1): t = np.arange(int(.12 * SR)) / SR; return (np.sin(2 * np.pi * 1720 * t) + .6 * np.sin(2 * np.pi * 880 * t)) * np.exp(-t * 75) * v * .5
def bodhran(v=1, deep=True): t = np.arange(int(.4 * SR)) / SR; f = 74 if deep else 128; return (np.sin(2 * np.pi * (f * t + 1.3 * (1 - np.exp(-t * 24)))) * np.exp(-t * (11 if deep else 19)) + low(rng.standard_normal(len(t)), 900) * np.exp(-t * 60) * .7) * v
def duck(n, beats, depth=.6, secs=.24): g = np.ones(n); s = 1 - depth * np.exp(-np.arange(int(secs * 2 * SR)) / (secs * SR / 2.2)); [g.__setitem__(slice(int(b * SR), int(b * SR) + len(s)), np.minimum(g[int(b * SR):int(b * SR) + len(s)], s[:max(0, n - int(b * SR))])) for b in beats if int(b * SR) < n]; return g[:, None]

def clyde():
    """Clyde at Midnight: 106, A minor, city lights on black water."""
    B = 60 / 106; bar = 4 * B; N = 46; m = Mix(N * bar + 4); A = [(45, (57, 60, 64, 67)), (41, (57, 60, 65, 69)), (48, (55, 60, 64, 71)), (43, (55, 59, 62, 69))]; C = [(45, (57, 60, 64, 71)), (41, (57, 60, 64, 65)), (38, (57, 60, 62, 65)), (40, (56, 59, 62, 64))]; prog = lambda b: (C if 24 <= b < 32 or 36 <= b < 40 else A)[b % 4]; kicks = []
    for b in range(N):
        t = b * bar; r, ch = prog(b); end = b >= 44; m.put('pad', t, pad([c for c in ch] + [ch[0] - 12], bar * (1 if not end else 1.02), 900 + 1500 * min(1, b / 12), .25, .9), .2)
        if b < 44: # the arp, opening up as it goes
            ns = [ch[0], ch[1], ch[2], ch[3], ch[2] , ch[1]]
            for s in range(16): x = ns[s % 6] + (12 if s % 5 == 3 else 0); p = low(saw(hz(x), int(.2 * SR)), 700 + 3200 * min(1, b / 16) * (.6 + .4 * np.sin(b / 3 + s / 16))) * np.exp(-np.arange(int(.2 * SR)) / SR * 17); m.put('arp', t + s * B / 4, p, .2 * (1.25 if s % 4 == 0 else .85), .55 * np.sin(s * 1.9))
        drums = 4 <= b < 32 or 36 <= b < 44
        if drums:
            for q in range(8): m.put('bass', t + q * B / 2, bass(r if q not in (3, 6) else r + 12, B * .42, 420 + 260 * (b >= 16)), .4)
            for q in range(4):
                if b >= 6: kicks.append(t + q * B); m.put('drums', t + q * B, kick(), .62)
                if q % 2 and b >= 8: m.put('snare', t + q * B, snare(1, 180, .17), .42)
                for h in (0, .5): m.put('drums', t + (q + h) * B, hat(1 if h else .5, .07 if h and b >= 16 else .025), .22, .2)
            if b % 8 == 7: [m.put('snare', t + (3 + k / 4) * B, snare(.5 + k * .14, 150 - k * 12, .1), .4, -.5 + k * .33) for k in range(4)]
    V = [(0, 76, 1.5), (1.5, 74, .5), (2, 72, 1), (3, 69, 1), (4, 72, 1.5), (5.5, 69, .5), (6, 65, 2), (8, 67, 1.5), (9.5, 72, .5), (10, 76, 1.5), (11.5, 79, .5), (12, 74, 3), (15, 71, .5), (15.5, 72, .5)]; H = [(0, 81, 2), (2, 79, .5), (2.5, 76, 1.5), (4, 77, 1.5), (5.5, 76, .5), (6, 72, 2), (8, 74, 1), (9, 77, 1), (10, 81, 1.5), (11.5, 79, .5), (12, 80, 1.5), (13.5, 76, 1), (14.5, 71, 1.5)]
    for s, ph, harm in ((16, V, 0), (20, V, 0), (24, H, 1), (28, H, 1), (32, V[:8], 0), (36, H, 1), (40, V, 0)):
        was = None
        for q, n, l in ph: m.put('lead', (s * 4 + q) * B, lead(n, l * B * .96, .8, was), .24, -.1); harm and m.put('lead', (s * 4 + q) * B, lead(n - 12 if n < 79 else n - 5, l * B * .96, .6), .13, .35); was = n
    d = duck(m.n, kicks, .55); b = m.b; x = room(b['pad'] * d, 2.6, 5200, .5) + echo(b['arp'] * (1 - (1 - d) * .6), B * .75, .5, .32) + high(b['bass'], 32) * d + b['drums'] + room(b['snare'], 1.1, 6500, .42, 5) + room(echo(b['lead'], B * .75, .42, .3), 2.2, 6000, .28, 3); return x, N * bar + 4

def kettle():
    """Kettle On: 76, a slow morning with the window steamed up."""
    B = 60 / 76; bar = 4 * B; N = 34; m = Mix(N * bar + 4); sw = B * .16
    ch = [(38, (53, 57, 60, 64)), (43, (53, 57, 59, 64)), (48, (52, 55, 59, 62)), (45, (52, 55, 60, 64)), (38, (53, 57, 60, 65)), (43, (53, 56, 59, 63)), (48, (52, 55, 59, 62)), (45, (49, 55, 58, 64))]; at = lambda b, q: b * bar + q * B + (sw if round(q * 4) % 2 else 0) + rng.normal(0, .006); kicks = []; of = lambda b: ch[b % 8 if b < 8 else b % 4 + 4 * (12 <= b < 16 or 24 <= b < 28)] # the second tune has darker chords
    for b in range(N):
        r, c = of(b); last = b >= 32
        if last: c = (52, 55, 59, 62, 66); r = 48
        if b == 33: continue
        for q, l in ((0, 1.7), (2.25, 1.5)) if not last else ((0, 7),): [m.put('keys', at(b, q) + k * .014, ep(n, l * B, .55 + .1 * rng.random()), .2, -.35 + k * .22) for k, n in enumerate(c)]
        if 2 <= b < 32:
            for q, n, l in ((0, r, 1.2), (1.75, r, .3), (2.5, r + (7 if b % 2 else 12), .9), (3.5, of(b + 1)[0] - 1, .4)): m.put('bass', at(b, q), low(bass(n - 12 if n > 44 else n, l * B, 260), 420), .5)
        if 4 <= b < 32 and b not in (19,):
            for q in (0, 1.75 if b % 2 else 2.5, 2.25 if b % 4 == 2 else 2.5): m.put('drums', at(b, q), kick(.9, 51, .2), .55); kicks.append(b * bar + q * B)
            for q in (1, 3): m.put('drums', at(b, q) + .012, low(snare(.9, 205, .1), 5200), .42); m.put('drums', at(b, q), rim(.7), .16, .3)
            for q in np.arange(0, 4, .5): m.put('drums', at(b, q + (.0 if rng.random() > .15 else .25)), hat(.6 + .4 * (q % 1 == 0), .022), .17, -.3)
        elif last: pass
    P = [(0, .5, 76), (.75, .25, 74), (1, 1, 72), (2.5, .5, 69), (3, 1.5, 72), (5, .5, 71), (5.5, .5, 74), (6, 1.5, 69), (8, .5, 67), (8.5, .5, 71), (9, .5, 74), (9.75, 1.6, 76), (12, .75, 79), (12.75, .25, 76), (13, .5, 74), (13.5, .5, 72), (14, 2, 69)]; Q = [(0, 1, 81), (1, .5, 79), (1.75, .5, 77), (2.5, 1, 76), (4, .5, 75), (4.5, .5, 77), (5, 1.5, 80), (7, .75, 77), (8, 1.5, 79), (9.75, .25, 76), (10, 1.5, 74), (12, .5, 73), (12.5, .5, 76), (13, .5, 79), (13.75, 2, 76)]
    for s, ph, v in ((8, P, .6), (12, Q, .6), (16, P, .5), (20, P, .7), (24, Q, .7), (28, P, .6)):
        for q, l, n in ph: t = at(s + int(q // 4), q % 4); m.put('tune', t, pluck(n - 12, l * B + .9, .28, v), .5, .2); m.put('tune', t, ep(n, l * B * .9, v * .6), .11, .05)
    b = m.b; n = m.n; t = np.arange(n) / SR; crack = low(high((rng.random(n) > .99993) * rng.uniform(.3, 1, n) * 9., 900), 6500) * .22 + low(high(rng.standard_normal(n), 400), 3800) * .0042; d = duck(n, kicks, .28, .18); x = room(b['keys'] * d, 1.3, 3200, .3) + b['bass'] * d + b['drums'] + room(echo(b['tune'], B * .75, .35, .22), 1.4, 3600, .3, 4); x = low(x, 7200)
    w = (np.sin(2 * np.pi * .55 * t) * .0011 + np.sin(2 * np.pi * 6.1 * t) * .00005) * SR; i = np.clip(np.arange(n) + w, 0, n - 2); k = i.astype(int); x = x[k] + (x[k + 1] - x[k]) * (i - k)[:, None]; x = np.tanh(x * 1.25) / 1.25; fade = np.minimum(1, (np.minimum(t, N * bar + 3.5 - t).clip(0)) / 1.5); return x + (crack * fade)[:, None] * [1, .8], N * bar + 3.5 # a little wow, as a worn tape has

def stairwell():
    """Ceilidh in the Stairwell: a jig in D that starts with one fiddle and fills the close."""
    E = 60 / 116 / 3; bar = 6 * E; D = dict(zip('DEFGABcdefgab', (62, 64, 66, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83)))
    # six quavers to a bar; '-' holds the note before. c is natural, which gives it the pipes' scale
    A = ['dAF', 'DFA', 'dcA', 'GBd', 'cAG', 'EGc', 'AFD', 'E-A', 'dAF', 'DFA', 'dcA', 'GBd', 'efe', 'cAG', 'FED', 'D-A']; B = ['d-f', 'afd', 'g-e', 'ceg', 'fed', 'cAF', 'GBd', 'e-c', 'd-f', 'afd', 'gfe', 'dcA', 'BGB', 'cAG', 'FED', 'D--']
    def lineOf(ps):
        s = ''.join(ps); o = []; 
        for i, c in enumerate(s):
            if c == '-': o[-1][2] += 1
            else: o.append([i, D[c], 1])
        return o
    a, b_ = lineOf(A), lineOf(B); H = {'D': (50, 57, 62, 66), 'C': (48, 55, 60, 64), 'G': (43, 55, 59, 62), 'a': (45, 57, 60, 64)}; CH = {'A': 'DDDGCCDaDDDGaCDD', 'B': 'DDCCDDGCDDCDGCDD'} # a chord for each half bar
    form = 'AABB' * 3; N = 2 + len(form) * 8; m = Mix(N * bar + 5); at = lambda i: 2 * bar + i * E + (.01 if i % 3 == 1 else 0) + rng.normal(0, .004)
    m.put('drone', 0, (lambda n: (low(saw(hz(50), n), 900) + low(saw(hz(57.02), n), 1200) * .7 + low(saw(hz(38), n), 500) * .8) * np.clip(np.arange(n) / SR / 2, 0, 1) * np.clip((n - np.arange(n)) / SR / 2.5, 0, 1))(int((N * bar + 2) * SR)), .055)
    for p, sec in enumerate(form):
        turn = p // 4; o = p * 48
        for i, n, l in (a if sec == 'A' else b_):
            strong = i % 3 == 0; g = n + 2 if strong and i % 6 == 0 and l == 1 and turn else None; v = .82 if strong else .62
            m.put('fiddle', at(o + i), fiddle(n, l * E * (.93 if l == 1 else .97), v, g), .34, -.25)
            if turn >= 1: m.put('whistle', at(o + i), whistle(n + 12, l * E * .9, v, g + 12 if g else None), .17, .35)
            if turn == 2 and i % 3 == 0: m.put('fiddle', at(o + i), fiddle(n - 5 if n - 5 in (57, 59, 62, 64, 66, 67, 69, 71, 74, 76) else n - 12, (l if l > 1 else 2) * E, .55), .2, .1)
        for k in range(8):
            c, c2 = H[CH[sec][k * 2]], H[CH[sec][k * 2 + 1]]; t = o + k * 6
            if p >= 2: [m.put('guitar', at(t + q) + (j if q % 2 == 0 else 3 - j) * .007, pluck(n, E * (2.6 if q in (0, 3) else 1.1) + .15, .62, .8 if q in (0, 3) else .45), .17, -.5 + j * .08) for q in (0, 2, 3, 5) for j, n in enumerate(c if q < 3 else c2)]
            if p >= 4: m.put('bass', at(t), low(pluck(c[0] - 12, 3 * E, .3, 1), 600), .6); m.put('bass', at(t + 3), low(pluck(c2[0] - 12 if c2 != c else c[1] - 12, 3 * E, .3, .8), 600), .5)
            if p >= 2: [m.put('drum', at(t + q), bodhran(v, deep), .5 if p >= 4 else .34, .1) for q, v, deep in ((0, 1, 1), (1, .28, 0), (2, .5, 0), (3, .8, 1), (4, .28, 0), (5, .62, 0))]
            if turn == 2: [m.put('feet', at(t + q), low(snare(.5, 120, .03), 2400) + bodhran(.5, True)[:int(.4 * SR)], .3, pan) for q, pan in ((0, -.4), (3, .4))]
    T = 2 * bar + len(form) * 48 * E
    for j, n in enumerate((38, 50, 57, 62, 66, 74)): m.put('guitar', T + j * .02, pluck(n, 3.5, .5, .8), .3, -.3 + j * .1)
    m.put('fiddle', T, fiddle(74, 1.6, .7), .34, -.25); m.put('fiddle', T, fiddle(66, 1.6, .5), .24, 0); m.put('whistle', T, whistle(86, 1.5, .6), .15, .35); m.put('drum', T, bodhran(1, True), .6)
    b = m.b; return room(b['drone'] + b['fiddle'] + b['whistle'] + b['guitar'] * .95 + b['drum'] * .5, 1.7, 5600, .34) + b['bass'] + b['drum'] * .5 + room(b['feet'], 1.2, 4000, .5, 8), N * bar + 4.5 # a stone stair rings

def save(f, x, secs, **tags):
    n = int(secs * SR); x = high(x[:n], 26); x /= np.percentile(np.abs(x), 99.7); x = np.tanh(x * .95) * .88; k = int(.02 * SR); x[:k] *= np.linspace(0, 1, k)[:, None]; k = int(1.2 * SR); x[-k:] *= np.linspace(1, 0, k)[:, None] ** 1.5
    with tempfile.TemporaryDirectory() as d:
        w = wave.open(d + '/a.wav', 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32000 + rng.uniform(-.5, .5, x.shape)).astype('<i2').tobytes()); w.close(); cover = f'{here}/{f}.jpg'; subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', d + '/a.wav', *(['-i', cover, '-map', '0', '-map', '1', '-disposition:v', 'attached_pic'] if os.path.exists(cover) else []), '-c:a', 'libmp3lame', '-b:a', '160k', '-c:v', 'copy', '-id3v2_version', '3', *sum((['-metadata', f'{k}={v}'] for k, v in tags.items()), []), f'{here}/{f}.mp3'], check=True)
    print(f, round(secs, 1), 's', os.path.getsize(f'{here}/{f}.mp3') >> 10, 'kB')
ALL = {'clyde': (clyde, 'Clyde at Midnight', 'Synthwave'), 'kettle': (kettle, 'Kettle On', 'Lo-fi'), 'stairwell': (stairwell, 'Ceilidh in the Stairwell', 'Folk')}
if __name__ == '__main__':
  for f in sys.argv[1:] or ALL: make, title, genre = ALL[f]; x, s = make(); save(f, x, s, title=title, artist='EDX Player', album='In the Box', genre=genre, date='2027', track=f'{list(ALL).index(f) + 1}/3', copyright='CC0 1.0, no rights reserved')
