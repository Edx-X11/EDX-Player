"""Uses the Android app on an emulator, through the web viewer's own debugging.   python3 tests/android.py app-debug.apk song.mp3
   Needs adb and the websockets package. The app has to be the debug build."""
import asyncio, json, os, re, subprocess, sys, time, urllib.request
import websockets
APK, SONG = sys.argv[1:3]; ID = 'xyz.etworks.edxplayer'; os.makedirs('shots', exist_ok=True); bad = []
def adb(*a, t=120): return subprocess.run(['adb', *a], capture_output=True, timeout=t).stdout.decode(errors='replace')
def shot(n): open(f'shots/{n}.png', 'wb').write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)
def ok(n, v, more=''): print('ok  ' if v else 'BAD ', n, '' if v else more, flush=True); v or (bad.append(n), shot('bad-' + re.sub(r'\W+', '-', n)[:50]))
class Page:
    n = 0
    async def open(s):
        for _ in range(60):
            pid = adb('shell', 'pidof', ID).strip().split(' ')[0]
            if pid:
                adb('forward', 'tcp:9333', f'localabstract:webview_devtools_remote_{pid}')
                try:
                    l = [p for p in json.load(urllib.request.urlopen('http://127.0.0.1:9333/json', timeout=5)) if p['url'].startswith('http://127.0.0.1')]
                    if l: s.w = await websockets.connect(l[0]['webSocketDebuggerUrl'], max_size=None, ping_interval=None); return True
                except Exception: pass
            await asyncio.sleep(2)
    async def ev(s, js):
        s.n += 1; await s.w.send(json.dumps({'id': s.n, 'method': 'Runtime.evaluate', 'params': {'expression': js, 'awaitPromise': True, 'returnByValue': True, 'userGesture': True}}))
        while True:
            m = json.loads(await asyncio.wait_for(s.w.recv(), 60))
            if m.get('id') == s.n: r = m['result']; return r['result'].get('value') if 'exceptionDetails' not in r else 'ERROR ' + str(r['exceptionDetails'].get('exception', {}).get('description'))[:300]
    async def until(s, js, secs=20):
        for _ in range(secs * 2):
            if await s.ev(f'!!({js})') is True: return True
            await asyncio.sleep(.5)
        return False
async def main():
    pid, since, end = '', time.time(), time.time() + 420 # a new emulator updates Google's services soon after it starts, and Android then closes every app that uses them
    while time.time() < end and time.time() - since < 100:
        n = adb('shell', 'pidof', 'com.google.android.gms.persistent').strip()
        if n != pid: pid, since = n, time.time()
        await asyncio.sleep(5)
    adb('install', '-r', APK, t=300); adb('logcat', '-c'); adb('shell', 'pm', 'grant', ID, 'android.permission.POST_NOTIFICATIONS'); adb('push', SONG, '/sdcard/Music/Pushed.mp3'); adb('shell', 'am', 'start', '-W', '-n', ID + '/.MainActivity'); p = Page(); ev, until = p.ev, p.until
    if len(sys.argv) > 3: # a phone whose web viewer was never updated
        await asyncio.sleep(15); adb('shell', 'uiautomator', 'dump', '/sdcard/u.xml'); ok('an old phone is told what to do', 'web viewer is too old' in adb('exec-out', 'cat', '/sdcard/u.xml')); shot('old'); return
    if not ok_(await p.open(), 'it starts'): return
    ok('the page is ready', await until("typeof Main==='object'&&Main.ready", 60)); ok('knows it is on Android', await ev('[Host.info.platform,Phone.on,Phone.ios]') == ['android', True, False], await ev('[Host.info.platform,Phone.on]')); await asyncio.sleep(2); shot('start')
    await ev("Player.replace(Library.items.filter(i=>i.kind==='song'))"); ok('the songs in the box play', await until('Player.deck.time>2&&!Player.paused'), await ev('[Player.now?.title,Player.deck.time,Player.deck.el.error?.message]')); ok('through the equaliser', await until('Sound.look().level>.02'))
    await asyncio.sleep(2); m = adb('shell', 'dumpsys', 'media_session'); ok('the lock screen knows the song', 'Ceilidh in the Stairwell' in m or 'Clyde at Midnight' in m, m[:1500]); ok('and there is a notice with buttons', ID in adb('shell', 'dumpsys', 'notification', '--noredact') and 'Pause' in adb('shell', 'dumpsys', 'notification', '--noredact'))
    a = await ev('Player.deck.time'); adb('shell', 'input', 'keyevent', '3'); await asyncio.sleep(12); z = await ev('Player.deck.time'); ok('plays on behind other apps', z - a > 9, (a, z)); ok('and stops drawing', await ev('document.hidden') is True)
    adb('shell', 'input', 'keyevent', '223'); a = await ev('Player.deck.time'); await asyncio.sleep(25); z = await ev('Player.deck.time'); ok('plays on with the screen off', z - a > 20 or z < a, (a, z))
    adb('shell', 'cmd', 'media_session', 'dispatch', 'pause'); ok('headphone buttons pause', await until('Player.paused', 8)); adb('shell', 'cmd', 'media_session', 'dispatch', 'play'); ok('and play', await until('!Player.paused', 8)); n = await ev('Player.now.title'); adb('shell', 'cmd', 'media_session', 'dispatch', 'next'); ok('and skip', await until(f'Player.now.title!=={json.dumps(n)}', 8))
    adb('shell', 'input', 'keyevent', '224'); adb('shell', 'wm', 'dismiss-keyguard'); adb('shell', 'am', 'start', '-W', '-n', ID + '/.MainActivity'); ok('comes back', await until('document.hidden===false', 10)); await ev('Player.toggle()')
    for q in ('READ_MEDIA_AUDIO', 'READ_MEDIA_VIDEO', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE'): adb('shell', 'pm', 'grant', ID, 'android.permission.' + q)
    await ev('Library.folder()'); ok("finds the phone's own music", await until("Library.items.some(i=>/Pushed\\.mp3$/.test(i.src))", 30), await ev('[Host.roots,document.querySelector("#toasts").textContent]')); await ev("Player.add([{...Library.items.find(i=>/Pushed/.test(i.src))}],'now')"); ok('and plays it', await until("/Pushed/.test(Player.now?.src)&&Player.deck.time>1")); shot('music')
    await ev("window.YT=[];hear('deck',m=>m.e==='error'&&YT.push(m.deck.ext?.error))"); adb('shell', f"am start -n {ID}/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Look at this https://youtu.be/aqz-KE-bpKQ'"); ok('a shared link plays', await until("Player.now?.kind==='youtube'", 20), await ev('Player.now?.title')); await asyncio.sleep(8); shot('youtube'); print('     YouTube itself says', await ev('[Player.now?.title,Player.now?.artist,Player.deck.time,YT]'))
    adb('shell', 'input', 'keyevent', '4'); await asyncio.sleep(1); ok('Back goes to the library', await ev("Dock.shown('library')"))
    # the real internet, which may be having a bad day, so it's only reported
    await ev("tellAll('lookup','rain')"); await asyncio.sleep(14); print('     search found', await ev("[...document.querySelectorAll('.headrow b')].map(e=>e.textContent)")); shot('search')
    d = await ev("(async()=>{const l=(await Free.find('rain','',1)).list.filter(i=>i.size&&i.size<9e6);if(!l[0])return 'none';await Free.get(l[0]);for(let n=0;n<80;n++){await wait(500);if(!['waiting','going'].includes(Free.jobs[0].state))break}const j=Free.jobs[0];return [j.state,j.error,j.path]})()"); print('     a free download', d); files = adb('shell', 'ls', '-l', '/sdcard/Music/EDX\\ Player/', '/sdcard/Download/'); print(files)
    if isinstance(d, list) and d[0] != 'failed': ok('a download lands in Music', d[0] == 'done' and await until("Library.items.some(i=>typeof i.free==='string')", 10) and str(d[2]).split('/')[-1] in files, d)
    elif isinstance(d, list) and 'reached' not in str(d[1]) and 'answered' not in str(d[1]): ok('a download lands in Music', False, d)
    log = adb('logcat', '-d'); open('shots/log.txt', 'w').write(log); crash = [l for l in log.splitlines() if 'AndroidRuntime' in l and ID in l or 'chromium' in l and 'Uncaught' in l]; ok('no crashes', not crash, crash[:4])
def ok_(v, n): ok(n, v); return v
try: asyncio.run(main())
except Exception as e: ok('finished', False, repr(e))
if bad: print(adb('logcat', '-d', '-s', 'chromium', 'EDXPlayer', 'GoLog', 'AndroidRuntime')[-4000:])
print(len(bad), 'failed'); sys.exit(bool(bad))
