"""The web version: the same page with no program behind it.   python3 tests/webversion.py (after tools/site.sh)"""
import asyncio, functools, http.server, os, subprocess, sys, tempfile, threading
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); M = tempfile.mkdtemp(); subprocess.run([sys.executable, ROOT + '/tests/media.py', M], check=True); bad = []
def ok(n, v, more=''): print('ok  ' if v else 'BAD ', n, '' if v else more); v or bad.append(n)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT + '/build/site/app')); threading.Thread(target=s.serve_forever, daemon=True).start()
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']); p = await b.new_page(viewport={'width': 390, 'height': 780}); errs = []; p.on('pageerror', lambda e: errs.append(str(e))); u = f'http://127.0.0.1:{s.server_port}/'; await p.goto(u); await p.wait_for_timeout(1500); ok('opens by itself', await p.evaluate('!!Main.ready&&!Host.on')); await p.evaluate("Player.add([Library.items.find(i=>i.src.includes('kettle'))],'now')"); await p.wait_for_timeout(2500); ok('its three songs play', await p.evaluate("Library.items.length===3&&Player.now.kind==='song'&&Player.deck.time>1&&Sound.look().level>.01"))
        async with p.expect_file_chooser() as c: await p.locator('.openb').click()
        await (await c.value).set_files([M + '/01 a.mp3', M + '/clip.webm']); await p.wait_for_timeout(3000); ok('plays a file from the phone', await p.evaluate("Player.deck.time>.5&&!Player.paused&&Player.now.title==='Ferry to Arran'&&Sound.look().level>.02"), await p.evaluate('[Player.deck.time,Player.now?.title]')); await p.locator('.toggles [aria-label=Screen]').click(); await p.wait_for_timeout(1500); ok('the visualiser loads', await p.evaluate("Vis.on&&Vis.mode==='milk'"), await p.evaluate('Vis.caught')); await p.wait_for_timeout(1500)
        await p.goto(u); await p.wait_for_timeout(1500); await p.evaluate('Player.toggle()'); await p.wait_for_timeout(1500); ok('still has it next time', await p.evaluate("Player.now?.title==='Ferry to Arran'&&!Player.paused")); ok('no errors', not errs, errs); await b.close()
asyncio.run(main()); sys.exit(bool(bad))
