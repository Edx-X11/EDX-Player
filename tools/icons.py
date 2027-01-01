"""Makes the phone apps' icons from web/icon.svg.   python3 tools/icons.py   (Playwright, Pillow)"""
import asyncio, io, os, re
from PIL import Image
from playwright.async_api import async_playwright
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); svg = open(R + '/web/icon.svg').read(); body = re.search(r'<svg[^>]*>(.*)</svg>', svg, re.S)[1]; inner = re.sub(r'^<rect[^>]*/>', '', body) # without its rounded back: phones cut their own shape
A = R + '/android/app/src/main/res/mipmap-xxxhdpi/'
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch()
        async def draw(n, box, back, to):
            p = await b.new_page(viewport={'width': n, 'height': n}); await p.set_content(f'<style>*{{margin:0;background:none}}svg{{display:block}}</style><svg xmlns="http://www.w3.org/2000/svg" viewBox="{box}" width="{n}" height="{n}">{back}{inner}</svg>'); i = Image.open(io.BytesIO(await p.screenshot(omit_background=True))); (i.convert('RGB') if 'width="200"' in back else i).save(to); await p.close()
        full = '<rect x="-50" y="-50" width="200" height="200" fill="#24131b"/>'
        await draw(1024, '0 0 96 96', full, R + '/apple/ios/Assets.xcassets/AppIcon.appiconset/icon.png'); await draw(432, '-32 -32 160 160', '', A + 'front.png'); await draw(192, '0 0 96 96', '<rect width="96" height="96" rx="20" fill="#24131b"/>', A + 'ic_launcher.png')
asyncio.run(main())
