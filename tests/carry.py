"""Sends settings, playlists and songs between real copies of the player, and puts a backup back. Nothing leaves this computer.
   python3 tests/carry.py [folder for pictures]      Needs Go, ffmpeg, Playwright and NumPy"""
import asyncio, filecmp, json, os, subprocess, sys, tempfile, time
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = tempfile.mkdtemp(); SHOTS = sys.argv[1] if len(sys.argv) > 1 else ''; bad = []; PORT = '47831'; MUSIC = T + '/music'; procs = []
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def ok(n, v, more=''):
    print('ok  ' if v else 'BAD ', n, '' if v else more)
    if not v: bad.append(n)
subprocess.run([sys.executable, ROOT + '/tests/media.py', MUSIC], check=True)
for a, b in (('/player', './cmd/edx-player'), ('/fake', './tests/fake')): subprocess.run(['go', 'build', '-o', T + a, b], cwd=ROOT, check=True)
with open(MUSIC + '/Long one.wav', 'wb') as f: # 120 MB
    n = 120_000_000; f.write(b'RIFF' + (n + 36).to_bytes(4, 'little') + b'WAVEfmt ' + bytes([16, 0, 0, 0, 1, 0, 2, 0]) + (44100).to_bytes(4, 'little') + (176400).to_bytes(4, 'little') + bytes([4, 0, 16, 0]) + b'data' + n.to_bytes(4, 'little')); f.write(os.urandom(1 << 20) * (n >> 20)); f.write(bytes(n % (1 << 20)))
env = {**os.environ, 'EDX_PLAYER_TEST': '1', 'XDG_RUNTIME_DIR': T, 'NO_PROXY': '*', 'no_proxy': '*'}; procs.append(subprocess.Popen([T + '/fake', PORT, MUSIC], env=env)); procs.append(subprocess.Popen([sys.executable, '-m', 'http.server', '47832', '--bind', '127.0.0.1', '-d', ROOT + '/web'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
def player(name): p = subprocess.Popen([T + '/player', '--serve', '--folder', f'{T}/{name}'], stdout=subprocess.PIPE, text=True, env={**env, 'EDX_PLAYER_DOWNLOADS': f'{T}/{name}-songs', 'XDG_RUNTIME_DIR': f'{T}/{name}'}); procs.append(p); return p.stdout.readline().strip()

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(channel='chromium', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required']); errors = []
        async def window(url, size=(1200, 800), **kw):
            c = await b.new_context(viewport={'width': size[0], 'height': size[1]}, service_workers='block', **kw)
            await c.route(lambda u: not u.startswith(('http://127.0.0.1', 'blob:', 'data:')), lambda r: r.abort())
            await c.add_init_script(f"addEventListener('DOMContentLoaded',()=>{{Patch.TRACKERS.splice(0,9,'ws://127.0.0.1:{PORT}/ws');PatchRelay.RELAYS.splice(0,99)}})"); p = await c.new_page(); p.on('pageerror', lambda e: errors.append(str(e))); await p.goto(url); await until(p, 'Main.ready===true'); return p
        async def until(p, js, s=30):
            for _ in range(s * 10):
                try:
                    if await p.evaluate(js): return True
                except Exception: pass
                await p.wait_for_timeout(100)
            return False
        text = lambda p, t, s=30: until(p, f"[...document.querySelectorAll('dialog[open] [role=status]')].some(e=>e.textContent.includes({json.dumps(t)}))", s)
        async def code(p): await p.wait_for_selector('.code-big'); return await p.inner_text('.code-big')
        async def shot(p, n):
            if SHOTS: await p.screenshot(path=f'{SHOTS}/{n}.png')
        for n in ('a', 'b'): os.makedirs(f'{T}/{n}')
        A = await window(player('a')); B = await window(player('b'), (390, 780)); W = await window('http://127.0.0.1:47832/', (900, 700))
        await A.evaluate(f"(async()=>{{await Library.root({json.dumps(MUSIC)},true);Settings.set('youtubeKey','AIza-pretend');Settings.set('bass',5);Settings.set('volume',.3);Settings.set('spotify',{{r:'secret'}});Settings.set('themes',[{{id:'t1',name:'Mine',code:''}}]);Library.star(Sources.item('radio','https://radio.example/live',{{title:'Radio Ex',live:true}}));Library.lists.push({{id:'l1',name:'Road',items:[...Library.items.filter(i=>i.title==='Ferry to Arran'||i.title==='Long one').map(i=>({{...i}})),Sources.item('youtube','abcdefghijk',{{title:'A video',video:true}})]}});Library.saveLists();Pods.keep({{id:'p1',kind:'pod',src:'123',title:'A show',since:1}})}})()")
        ok('the long song is in the library', await until(A, "Library.items.some(i=>i.title==='Long one')"), await A.evaluate('Library.items.map(i=>i.title)'))

        # what it says before anything is sent
        await A.evaluate('Carry.send()'); await A.wait_for_selector('dialog select'); await shot(A, 'carry-send'); await A.select_option('dialog select', 'l:l1'); await A.click('text=Show the code'); c = await code(A); ok('a code of ten letters', len(c) == 11 and c[5] == '-', c); await A.wait_for_timeout(300); await shot(A, 'carry-code')
        try:
            import cv2; await A.locator('.qr').screenshot(path=T + '/qr.png'); im = cv2.imread(T + '/qr.png'); ok('a camera can read the square', cv2.QRCodeDetector().detectAndDecode(cv2.resize(im, None, fx=3, fy=3))[0].endswith('#get=' + c.replace('-', '')))
        except ImportError: print('     no OpenCV, so the square isn\'t read')
        await B.evaluate('Carry.receive()'); await B.fill('.code-in', 'nonsense'); await B.click('text=Find it'); ok('a wrong code is turned down', await until(B, "document.querySelector('#toasts').textContent.includes('isn\\'t a code')")); await B.fill('.code-in', c.upper().replace('-', ' ')); await B.click('text=Find it')
        ok('the phone hears what\'s offered', await text(B, 'wants to send you'), await B.evaluate("document.querySelector('dialog')?.textContent")); print('    ', await B.evaluate("document.querySelector('dialog [role=status]').textContent")); await shot(B, 'carry-offer'); ok('nothing has come yet', await B.evaluate("Settings.v.youtubeKey===''&&!Library.lists.length"))
        t = time.time(); await B.click('text=Yes, take it'); ok('it all arrives', await text(B, 'Done.', 90), await B.evaluate("document.querySelector('dialog')?.textContent")); print('    ', f'{time.time() - t:.1f} s for 120 MB', await B.evaluate("document.querySelector('dialog [role=status]').textContent")); await shot(B, 'carry-done'); ok('and the sender knows', await text(A, 'Done.')); await shot(A, 'carry-sent')
        got = f'{T}/b-songs/Long one.wav'; ok('the song is the same, byte for byte', os.path.exists(got) and filecmp.cmp(got, MUSIC + '/Long one.wav', False), os.listdir(T + '/b-songs') if os.path.isdir(T + '/b-songs') else 'no folder'); ok('nothing half-done is left', not [x for x in os.listdir(T + '/b-songs') if x.startswith('.coming')])
        await B.click('dialog button:text-is("Done")'); await B.wait_for_timeout(1500); await until(B, 'Main.ready===true'); ok('settings came, but not what belongs to the other device', await B.evaluate("Settings.v.youtubeKey==='AIza-pretend'&&Settings.v.bass===5&&Settings.v.volume===.8&&!Settings.v.spotify&&Settings.v.themes[0].name==='Mine'"), await B.evaluate('JSON.stringify([Settings.v.youtubeKey,Settings.v.bass,Settings.v.volume,Settings.v.spotify,Settings.v.themes])'))
        ok('the playlist points at the songs here', await B.evaluate("(()=>{const l=Library.lists.find(l=>l.name==='Road');return l.items.length===3&&l.items.filter(i=>i.kind==='file').every(i=>i.src.includes('b-songs')&&Library.has(i))})()"), await B.evaluate('JSON.stringify(Library.lists)')); ok('stations and podcasts too', await B.evaluate("Library.stations.some(s=>s.title==='Radio Ex')&&Pods.shows[0]?.title==='A show'"))
        await B.evaluate("Player.add([{...Library.items.find(i=>i.title==='Ferry to Arran')}],'now')"); ok('and a song that came plays', await until(B, 'Player.deck.time>.5', 15))

        # again: nothing twice
        await A.keyboard.press('Escape'); await A.evaluate("Carry.send(Library.items.filter(i=>i.title==='Long one'))"); c = await code(A); await B.evaluate('c=>{Carry.receive(c)}', c.replace('-', '')); await B.click('text=Find it'); await text(B, 'wants to send you'); t = time.time(); await B.click('text=Yes, take it'); ok('a song that\'s here is skipped', await text(B, 'Done.', 10) and time.time() - t < 8); ok('so there\'s still one', len([x for x in os.listdir(T + '/b-songs') if x.startswith('Long')]) == 1); await B.keyboard.press('Escape'); await A.keyboard.press('Escape')

        # no thank you
        await A.evaluate("Carry.send(Library.items.filter(i=>i.title==='Long one'))"); c = await code(A); await B.evaluate('c=>{Carry.receive(c)}', c.replace('-', '')); await B.click('text=Find it'); await text(B, 'wants to send you'); await B.click('dialog >> text="No"'); ok('no means no', await text(A, 'said no')); await A.keyboard.press('Escape')

        # to the web version, and stopping half-way
        os.rename(got, T + '/away.wav'); await A.evaluate("Carry.send(Library.items.filter(i=>i.title==='Long one'))"); c = await code(A); await W.evaluate('c=>{location.hash="#get="+c}', c.replace('-', '')); await W.click('text=In this browser'); await W.click('text=Find it'); await text(W, 'wants to send you'); await W.click('text=Yes, take it'); await until(W, "document.querySelector('dialog progress')?.value>.2"); await W.evaluate("document.querySelector('dialog').close()"); ok('the sender hears when the other one leaves', await text(A, 'closed before')); await A.keyboard.press('Escape')
        await A.evaluate("Carry.send(Library.items.filter(i=>i.title==='Ferry to Arran'))"); c = await code(A); await W.evaluate('c=>{Carry.receive(c)}', c.replace('-', '')); await W.click('text=Find it'); await text(W, 'wants to send you'); await W.click('text=Yes, take it'); ok('the web version can take songs', await text(W, 'Done.') and await W.evaluate("Library.items.some(i=>i.kind==='blob'&&i.title==='Ferry to Arran')")); await W.keyboard.press('Escape'); await A.keyboard.press('Escape')
        # and give them
        await W.evaluate("Carry.send(Library.items.filter(i=>i.title==='Ferry to Arran'))"); c = await code(W); await A.evaluate('c=>{Carry.receive(c)}', c.replace('-', '')); await A.click('text=Find it'); ok('the web version can send', await text(A, 'wants to send you')); await A.click('text=Yes, take it'); ok('and the song is known already', await text(A, 'Done.')); await A.keyboard.press('Escape'); await W.keyboard.press('Escape')

        # a backup, on a player that has nothing
        pack = await A.evaluate("JSON.stringify(Pack.make({setup:true,lists:true,secrets:false,whole:true}))"); ok('a backup leaves out keys unless asked', 'AIza' not in pack and 'secret' not in pack); os.makedirs(T + '/c'); C = await window(player('c')); await C.evaluate(f'Library.root({json.dumps(MUSIC)},true)'); await until(C, "Library.items.some(i=>i.title==='Long one')&&!Library.progress"); await C.evaluate('t=>{Pack.restore(t)}', pack); await C.click('dialog >> text="Restore"'); ok('a backup puts things back', await until(C, "Settings.v.bass===5&&Library.lists.find(l=>l.name==='Road')?.items.length===3&&Library.stations.length===1"))
        for t in ('{}', 'x', '{"edx":"player","v":9,"setup":{}}'): ok('not a backup: ' + t, await C.evaluate("async t=>{const p=Pack.restore(t).then(()=>false,()=>true);await wait(50);[...document.querySelectorAll('dialog .main')].at(-1)?.click();return p}", t))
        ok('a nasty pack does nothing', await C.evaluate("""(()=>{const n=Library.items.length;Pack.take({edx:'player',v:1,setup:{__proto__:{x:1},volume:0,bass:'loud',eq:{g:['a']},themes:'x',nothing:1,size:NaN},lists:[{name:'<img src=x>',items:[{kind:'file'},{kind:'torrent',src:'/torrent/1'},{kind:'web',src:'javascript:alert(1)'},{kind:'song',src:'../x'},null,7]}],smart:[{id:'z',name:'z',size:5,parts:[{pct:100,where:[{f:'__proto__'}]}]}],stations:[{kind:'radio',src:'file:///etc/passwd'}],pods:[7],links:[{kind:'file',src:'/etc/passwd'}],places:{a:7},plays:{b:1}},true);return n===Library.items.length&&Settings.v.bass===5&&Settings.v.volume===.8&&Library.lists.at(-1).items.length===0&&!Library.smart.some(s=>s.id==='z')&&Library.stations.length===1})()"""))
        ok('no errors on any page', not errors, errors[:5]); await b.close()
try: asyncio.run(main())
finally: [p.kill() for p in procs]
print(f'{len(bad)} wrong' if bad else 'All fine'); sys.exit(bool(bad))
