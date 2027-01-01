"""Draws Rose 97, EDX Player's own skin in the classic Winamp format, and the app icon. Needs Pillow.   python3 tools/skin.py"""
import io, os, zipfile
from PIL import Image, ImageDraw
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web')
NIGHT, DEEP, FACE, HI, LO = '#160c12', '#0b0509', '#4a2b38', '#87566a', '#1d0f16'
ROSE, FILL, INK, FOG, DIM = '#e7a3ad', '#c46b78', '#fff4f6', '#b9a0a7', '#5a3a47'
F = dict(a='0110 1001 1111 1001 1001', b='1110 1001 1110 1001 1110', c='0111 1000 1000 1000 0111', d='1110 1001 1001 1001 1110', e='1111 1000 1110 1000 1111', f='1111 1000 1110 1000 1000', g='0111 1000 1011 1001 0111', h='1001 1001 1111 1001 1001', i='0111 0010 0010 0010 0111', j='0011 0001 0001 1001 0110', k='1001 1010 1100 1010 1001', l='1000 1000 1000 1000 1111', m='1001 1111 1111 1001 1001', n='1001 1101 1011 1001 1001', o='0110 1001 1001 1001 0110', p='1110 1001 1110 1000 1000', q='0110 1001 1001 1011 0111', r='1110 1001 1110 1010 1001', s='0111 1000 0110 0001 1110', t='1111 0010 0010 0010 0010', u='1001 1001 1001 1001 0110', v='1001 1001 1001 0110 0110', w='1001 1001 1111 1111 1001', x='1001 1001 0110 1001 1001', y='1001 1001 0111 0001 0110', z='1111 0001 0110 1000 1111')
F.update({'0': '0110 1001 1001 1001 0110', '1': '0010 0110 0010 0010 0111', '2': '1110 0001 0110 1000 1111', '3': '1110 0001 0110 0001 1110', '4': '1001 1001 1111 0001 0001', '5': '1111 1000 1110 0001 1110', '6': '0110 1000 1110 1001 0110', '7': '1111 0001 0010 0100 0100', '8': '0110 1001 0110 1001 0110', '9': '0110 1001 0111 0001 0110', '"': '1010 1010 0000 0000 0000', '@': '0110 1011 1011 1000 0110', '.': '0000 0000 0000 0000 0100', ':': '0000 0100 0000 0100 0000', '(': '0010 0100 0100 0100 0010', ')': '0100 0010 0010 0010 0100', '-': '0000 0000 1110 0000 0000', "'": '0100 0100 0000 0000 0000', '!': '0100 0100 0100 0000 0100', '_': '0000 0000 0000 0000 1111', '+': '0000 0100 1110 0100 0000', '\\': '1000 1000 0100 0010 0010', '/': '0010 0010 0100 1000 1000', '[': '0110 0100 0100 0100 0110', ']': '0110 0010 0010 0010 0110', '^': '0100 1010 0000 0000 0000', '&': '0100 1010 0100 1010 0111', '%': '1001 0010 0100 1001 0000', ',': '0000 0000 0000 0100 1000', '=': '0000 1110 0000 1110 0000', '$': '0111 1010 0110 0011 1110', '#': '1010 1110 1010 1110 1010', '?': '1110 0001 0110 0000 0100', '*': '1010 0100 1010 0000 0000', '…': '0000 0000 0000 0000 1010', 'å': '0110 0110 1001 1111 1001', 'ä': '1001 0110 1001 1111 1001', 'ö': '1001 0110 1001 1001 0110'})
def word(d, s, x, y, c):
    for ch in s.lower():
        for r, row in enumerate(F.get(ch, '0000 ' * 5).split()):
            for k, b in enumerate(row):
                if b == '1': d.point((x + k, y + r), c)
        x += 5
def sheet(w, h, c=FACE): i = Image.new('RGB', (w, h), c); return i, ImageDraw.Draw(i)
def raised(d, x, y, w, h, on=False, c=FACE):
    d.rectangle((x, y, x + w - 1, y + h - 1), c); a, b = (LO, HI) if on else (HI, LO)
    d.line((x, y, x + w - 1, y), a); d.line((x, y, x, y + h - 1), a); d.line((x, y + h - 1, x + w - 1, y + h - 1), b); d.line((x + w - 1, y, x + w - 1, y + h - 1), b)
def well(d, x, y, w, h): d.rectangle((x, y, x + w - 1, y + h - 1), DEEP); d.line((x - 1, y - 1, x + w, y - 1), LO); d.line((x - 1, y - 1, x - 1, y + h), LO); d.line((x - 1, y + h, x + w, y + h), HI); d.line((x + w, y - 1, x + w, y + h), HI)
def face(d, w, h):
    for y in range(h):
        t = y / h; d.line((0, y, w, y), tuple(int(a + (b - a) * t) for a, b in zip((88, 52, 67), (54, 30, 41))))
    for x in range(0, w, 3): d.line((x, 1, x, h - 2), None) if False else None
    d.rectangle((0, 0, w - 1, h - 1), outline=LO); d.line((1, 1, w - 2, 1), HI); d.line((1, 1, 1, h - 2), HI)
def rose(d, x, y, c=FILL):
    for dx, dy in ((0, -2), (2, 0), (0, 2), (-2, 0)): d.ellipse((x + dx - 2, y + dy - 2, x + dx + 2, y + dy + 2), c)
    d.ellipse((x - 1, y - 1, x + 1, y + 1), INK)
out = {}
i, d = sheet(275, 116); face(d, 275, 116); well(d, 10, 23, 91, 41); well(d, 110, 24, 156, 12); well(d, 110, 41, 17, 9); well(d, 155, 41, 12, 9); word(d, 'kbps', 129, 43, FOG); word(d, 'khz', 169, 43, FOG); well(d, 16, 72, 248, 10); rose(d, 254, 97); rose(d, 263, 97, ROSE); d.line((12, 62, 99, 62), LO)
for k in range(24, 100, 4): d.point((k, 60), DIM)
out['main'] = i
def bar(d, x, y, on, name):
    raised(d, x, y, 275, 14, c='#3a1f2b' if on else '#2a1720'); c = ROSE if on else DIM
    for q in (4, 6, 8): d.line((x + 18, y + q, x + 96, y + q), c if on else LO); d.line((x + 180, y + q, x + 240, y + q), c if on else LO)
    word(d, name, x + 138 - len(name) * 5 // 2, y + 4, INK if on else FOG)
i, d = sheet(344, 87, NIGHT); bar(d, 27, 0, True, 'edx player'); bar(d, 27, 15, False, 'edx player')
for (x, y), g in {(0, 0): 'm', (9, 0): '_', (0, 18): '^', (9, 18): '^', (18, 0): 'x'}.items(): pass
for x, y, on, g in ((0, 0, 0, 'm'), (0, 9, 1, 'm'), (9, 0, 0, '_'), (9, 9, 1, '_'), (18, 0, 0, 'x'), (18, 9, 1, 'x'), (0, 18, 0, '-'), (9, 18, 1, '-')): raised(d, x, y, 9, 9, on); word(d, g, x + 2, y + 2, INK)
out['titlebar'] = i
i, d = sheet(136, 36)
def sym(d, k, x, y, c):
    if k == 'prev': d.rectangle((x - 5, y - 4, x - 4, y + 4), c); d.polygon([(x + 4, y - 4), (x + 4, y + 4), (x - 2, y)], c)
    if k == 'play': d.polygon([(x - 3, y - 5), (x - 3, y + 5), (x + 4, y)], c)
    if k == 'pause': d.rectangle((x - 4, y - 4, x - 2, y + 4), c); d.rectangle((x + 1, y - 4, x + 3, y + 4), c)
    if k == 'stop': d.rectangle((x - 4, y - 4, x + 4, y + 4), c)
    if k == 'next': d.rectangle((x + 4, y - 4, x + 5, y + 4), c); d.polygon([(x - 4, y - 4), (x - 4, y + 4), (x + 2, y)], c)
    if k == 'eject': d.polygon([(x - 5, y + 1), (x + 5, y + 1), (x, y - 4)], c); d.rectangle((x - 5, y + 3, x + 5, y + 4), c)
for k, x, w in (('prev', 0, 23), ('play', 23, 23), ('pause', 46, 23), ('stop', 69, 23), ('next', 92, 22)):
    for on in (0, 1): raised(d, x, 18 * on, w, 18, on, '#3a1f2b' if on else ('#a85464' if k == 'play' else FACE)); sym(d, k, x + 11 + on, 9 + 18 * on, INK)
for on in (0, 1): raised(d, 114, 16 * on, 22, 16, on, '#3a1f2b' if on else FACE); sym(d, 'eject', 125, 8 + 16 * on, INK)
out['cbuttons'] = i
i, d = sheet(108, 13, DEEP); SEG = {0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', 10: '', 11: 'g'}
BOX = dict(a=(1, 0, 7, 1), b=(7, 1, 8, 5), c=(7, 7, 8, 11), d=(1, 11, 7, 12), e=(0, 7, 1, 11), f=(0, 1, 1, 5), g=(1, 5, 7, 6))
for n, s in SEG.items():
    for k, b in BOX.items(): d.rectangle((n * 9 + b[0], b[1], n * 9 + min(7, b[2]), b[3]), ROSE if k in s else '#22121a')
out['nums_ex'] = i; out['numbers'] = i.crop((0, 0, 99, 13))
i, d = sheet(155, 18, DEEP)
for y, row in enumerate(('abcdefghijklmnopqrstuvwxyz"@  ', "0123456789….:()-'!_+\\/[]^&%,=$#", 'åöä?* ')):
    for x, ch in enumerate(row): word(d, ch, x * 5, y * 6, ROSE)
out['text'] = i
i, d = sheet(307, 10, DEEP); d.line((3, 5, 244, 5), DIM); d.line((3, 4, 244, 4), LO)
for on in (0, 1): raised(d, 248 + 30 * on, 0, 29, 10, on, FILL); [d.line((248 + 30 * on + q, 3, 248 + 30 * on + q, 6), INK) for q in (11, 14, 17)]
out['posbar'] = i
def vols(w, balance=False):
    i, d = sheet(68, 433)
    for n in range(28):
        y = n * 15; x0 = 9 if balance else 0; ww = 38 if balance else 68; d.rectangle((0, y, 67, y + 14), '#48293a'); well(d, x0 + 2, y + 4, ww - 4, 5); t = n / 27; c = tuple(int(a + (b - a) * t) for a, b in zip((122, 62, 78), (243, 193, 201)))
        if balance: m = x0 + ww // 2; k = int(t * 16); d.rectangle((m - k, y + 5, m + k, y + 7), c)
        else: d.rectangle((3, y + 5, 3 + int(t * 61), y + 7), c)
    for on in (0, 1): raised(d, 15 - 15 * on, 422, 14, 11, on, FILL if not on else ROSE); d.line((7 + 15 - 15 * on, 425, 7 + 15 - 15 * on, 429), INK)
    return i
out['volume'] = vols(68); out['balance'] = vols(38, True)
i, d = sheet(56, 24, '#48293a')
for y, c in ((0, ROSE), (12, DIM)): word(d, 'stereo', 0, y + 3, c); word(d, 'mono', 32, y + 3, c)
out['monoster'] = i
i, d = sheet(42, 9, DEEP); d.polygon([(1, 0), (1, 8), (7, 4)], ROSE); d.rectangle((10, 1, 12, 7), ROSE); d.rectangle((14, 1, 16, 7), ROSE); d.rectangle((19, 1, 25, 7), DIM); out['playpaus'] = i
i, d = sheet(92, 85)
for on in (0, 1):
    for dn in (0, 1):
        y = 30 * on + 15 * dn; raised(d, 0, y, 28, 15, dn); word(d, 'rep', 4, y + 5, INK if on else FOG); d.rectangle((21, y + 5, 24, y + 8), ROSE if on else LO); raised(d, 28, y, 47, 15, dn); word(d, 'shuffle', 31, y + 5, INK if on else FOG); d.rectangle((68, y + 5, 71, y + 8), ROSE if on else LO)
        x = 46 * dn; y = 61 + 12 * on
        for q, t in ((0, 'eq'), (23, 'pl')): raised(d, x + q, y, 23, 12, dn); word(d, t, x + q + 4, y + 4, INK if on else FOG); d.rectangle((x + q + 16, y + 4, x + q + 18, y + 7), ROSE if on else LO)
out['shufrep'] = i
i, d = sheet(275, 315); face(d, 275, 116); well(d, 86, 17, 113, 19)
for t, y in (('+12', 39), (' 0', 66), ('-12', 94)): word(d, t, 45, y, FOG)
for n, t in enumerate(('60', '170', '310', '600', '1k', '3k', '6k', '12k', '14k', '16k')): word(d, t, 85 + n * 18 - len(t) * 5 // 2, 104, FOG)
word(d, 'pre', 21, 104, FOG)
for on, x in ((0, 10), (1, 69)):
    for dn in (0, 1): raised(d, x + 118 * dn, 119, 26, 12, dn); word(d, 'on', x + 118 * dn + 4, 123, INK if on else FOG); d.rectangle((x + 118 * dn + 18, 123, x + 118 * dn + 21, 126), ROSE if on else LO); raised(d, x + 26 + 118 * dn, 119, 32, 12, dn); word(d, 'lev', x + 118 * dn + 30, 123, INK if on else FOG); d.rectangle((x + 118 * dn + 50, 123, x + 118 * dn + 53, 126), ROSE if on else LO)
bar(d, 0, 134, True, 'equaliser'); bar(d, 0, 149, False, 'equaliser')
for dn in (0, 1): raised(d, 0, 164 + 12 * dn, 11, 11, dn, ROSE if dn else FILL); d.line((2, 169 + 12 * dn, 8, 169 + 12 * dn), INK); raised(d, 224, 164 + 12 * dn, 44, 12, dn); word(d, 'presets', 228, 168 + 12 * dn, INK)
for n in range(28):
    x, y = 13 + n % 14 * 15, 164 if n < 14 else 229; d.rectangle((x, y, x + 13, y + 62), '#48293a'); well(d, x + 5, y + 2, 4, 58); t = n / 27; h = int(t * 54); d.rectangle((x + 6, y + 57 - h, x + 7, y + 58), tuple(int(a + (b - a) * t) for a, b in zip((122, 62, 78), (243, 193, 201))))
d.rectangle((0, 294, 112, 312), DEEP); d.line((0, 303, 112, 303), DIM); [d.point((q, r), DIM) for q in range(0, 113, 11) for r in range(294, 313, 3)]; out['eqmain'] = i
os.makedirs(here + '/skins', exist_ok=True); z = zipfile.ZipFile(here + '/skins/rose-97.wsz', 'w', zipfile.ZIP_DEFLATED)
def put(n, b): q = zipfile.ZipInfo(n, (2027, 1, 1, 0, 0, 0)); q.compress_type = zipfile.ZIP_DEFLATED; z.writestr(q, b)
for n, im in out.items(): b = io.BytesIO(); im.save(b, 'BMP'); put(n.upper() + '.BMP', b.getvalue())
ramp = ['11,5,9', '34,18,26'] + [','.join(str(int(a + (b - a) * k / 15)) for a, b in zip((255, 244, 246), (122, 62, 78))) for k in range(16)] + ['255,244,246', '243,193,201', '231,163,173', '196,107,120', '122,62,78', '255,244,246']
put('VISCOLOR.TXT', '\r\n'.join(ramp) + '\r\n'); put('PLEDIT.TXT', f'[Text]\r\nNormal={ROSE}\r\nCurrent={INK}\r\nNormalBG={NIGHT}\r\nSelectedBG={FACE}\r\nFont=Arial\r\n'); put('README.TXT', 'Rose 97, an original skin for EDX Player in the classic Winamp format. MIT.\r\n'); z.close(); print('rose-97.wsz', os.path.getsize(here + '/skins/rose-97.wsz') // 1024, 'kB')
