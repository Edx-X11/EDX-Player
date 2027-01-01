"""Turns the covers' drawings into the pictures inside the songs.   python3 tools/covers/draw.py   (Playwright, Pillow)"""
import asyncio, io, math, os
from PIL import Image
from playwright.async_api import async_playwright
D = os.path.dirname(os.path.abspath(__file__)); cols = ['#0f5a59', '#126b66', '#c98a4b', '#126b66', '#0f5a59', '#d9a35c', '#8e3b32']
def steps(): # wedges going round, each ring lower and darker, as you see looking up a close
    o = ''; rails = ''
    for r, (a, z) in enumerate(((330, 440), (232, 330), (154, 232), (88, 154))):
        n = 26
        for k in range(n): t, u = ((k + r * .5) / n * math.tau, (k + 1 + r * .5) / n * math.tau); P = lambda q, w: f'{300 + q * math.cos(w):.1f} {300 + q * math.sin(w):.1f}'; z2, a2 = z + k * .9, a + k * .9; o += f'<path fill="{cols[(k + r * 2) % 7]}" opacity="{1 - r * .11:.2f}" d="M{P(a2, t)}L{P(z2, t)}L{P(z2, u)}L{P(a2, u)}z"/>'
        rails += f'<circle cx="300" cy="300" r="{a}"/>'
    return o, rails
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(); p = await b.new_page(viewport={'width': 600, 'height': 600}); s, r = steps()
        for n in ('clyde', 'kettle', 'stairwell'): await p.set_content('<style>*{margin:0}svg{display:block}</style>' + open(f'{D}/{n}.svg').read().replace('STEPS', s).replace('RAILS', r)); Image.open(io.BytesIO(await p.screenshot())).convert('RGB').save(f'{D}/../../web/songs/{n}.jpg', quality=88)
asyncio.run(main())
