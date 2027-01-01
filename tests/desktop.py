"""Opens the packaged app the way a person does, on the system it's for, and uses the window it opens.
   python3 tests/desktop.py path/to/the/program       Needs Playwright (the package alone), and Chrome or Edge"""
import asyncio, json, os, pathlib, platform, subprocess, sys, tempfile, time, urllib.request
from playwright.async_api import async_playwright
APP = os.path.abspath(sys.argv[1]); ROOT = pathlib.Path(__file__).resolve().parent.parent; bad = []; os.makedirs('shots', exist_ok=True)
T = pathlib.Path(tempfile.mkdtemp()); S = platform.system(); MUSIC = T / 'Music and more'; MUSIC.mkdir(); (MUSIC / 'Tést – song.mp3').write_bytes((ROOT / 'web/songs/kettle.mp3').read_bytes())
def ok(n, v, more=''): print('ok  ' if v else 'BAD ', n, '' if v else more, flush=True); v or bad.append(n)
env = {**os.environ, 'EDX_PLAYER_FOLDER': str(T / 'settings')}; opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def ask(name, **body):
    r = json.loads((T / 'settings/running.json').read_text()); q = urllib.request.Request(f"http://{r['address']}/api/{name}", json.dumps(body).encode(), {'Content-Type': 'application/json', 'Authorization': 'Bearer ' + r['token']}); return json.load(opener.open(q, timeout=20))
if S == 'Darwin': # Chrome's own welcome comes before anything else on a new Mac
    c = pathlib.Path.home() / 'Library/Application Support/Google/Chrome'; c.mkdir(parents=True, exist_ok=True); (c / 'First Run').touch()
# 1. as a person opens it: its own window, in the browser that's here
p = subprocess.Popen([APP], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
for _ in range(60):
    if (T / 'settings/running.json').exists(): break
    time.sleep(.5)
ok('it starts', p.poll() is None and (T / 'settings/running.json').exists(), p.stdout.read().decode(errors='replace') if p.poll() is not None else '')
if bad: sys.exit(1)
time.sleep(15); i = ask('start'); print('     ', i['info'])
try: subprocess.run({'Darwin': ['screencapture', '-x', 'shots/window.png'], 'Windows': ['powershell', '-c', "Add-Type -A System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);$i.Save('shots/window.png')"]}[S], timeout=60)
except Exception as e: print('     no picture', e)
s = ask('load', key='settings'); ok('its window opened and saved its settings', isinstance(s, dict) and s.get('boxed') is True, s); ok('its key is in the system\'s keyring', i['info']['key'] != 'file' or S == 'Linux', i['info'])
time.sleep(33); ok('it stays open while its window is', p.poll() is None)
q = subprocess.run([APP, str(MUSIC / 'Tést – song.mp3')], env=env, timeout=30); ok('a second one hands over its song and goes', q.returncode == 0)
p.terminate(); p.wait(20)
# 2. the same program, with a browser we can look into
async def main():
    e = subprocess.Popen([APP, '--serve'], env={**env, 'EDX_PLAYER_FOLDER': str(T / 'two')}, stdout=subprocess.PIPE, text=True, encoding='utf-8'); url = e.stdout.readline().strip(); ok('gives its address', url.startswith('http://127.0.0.1:'), url)
    async with async_playwright() as pw:
        for ch in {'Windows': ['msedge', 'chrome'], 'Darwin': ['chrome', 'webkit'], 'Linux': ['chrome']}[S]:
            try: b = await (pw.webkit.launch() if ch == 'webkit' else pw.chromium.launch(channel=ch, args=['--autoplay-policy=no-user-gesture-required']))
            except Exception as x: print('     no', ch, str(x)[:120]); continue
            g = await b.new_page(viewport={'width': 1280, 'height': 800}); errs = []; g.on('pageerror', lambda x: errs.append(str(x)[:300])); await g.goto(url); ev = g.evaluate
            async def until(js, secs=20):
                for _ in range(secs * 5):
                    try:
                        if await ev(f'!!({js})'): return True
                    except Exception: pass
                    await g.wait_for_timeout(200)
                return False
            ok(f'{ch}: opens', await until("typeof Main==='object'&&Main.ready")); await ev(f'Library.root({json.dumps(str(MUSIC))},true)'); ok(f'{ch}: finds a song with accents in its name', await until("Library.items.some(i=>i.kind==='file'&&i.title==='Kettle On'&&i.dur>100)"), await ev('Library.items.map(i=>[i.kind,i.src,i.title])'))
            await ev("Player.replace(Library.items.filter(i=>i.kind==='file'))"); ok(f'{ch}: plays it', await until("Player.deck.time>1.5&&!Player.paused"), await ev('[Player.now?.title,Player.deck.time,Player.deck.el.error?.message,document.querySelector("#toasts").textContent]')); ok(f'{ch}: with sound', await until('Sound.look().level>.02')); await ev('Player.seek(60)'); ok(f'{ch}: skips', await until('Player.deck.time>60.5')); await g.wait_for_timeout(1500); await g.screenshot(path=f'shots/{ch}.png'); ok(f'{ch}: no errors', not errs, errs); print('     ', ch, b.version, 'visual:', await ev('[Vis.mode,Vis.on]')); await ev('Player.toggle()'); await b.close()
    e.terminate()
asyncio.run(main()); print(len(bad), 'failed'); sys.exit(bool(bad))
