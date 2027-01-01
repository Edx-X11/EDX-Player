"""Opens the real program in Chromium and uses it. Services on the web are stand-ins.
   python3 tests/ui.py [folder for pictures]      Needs Go, ffmpeg, Playwright and NumPy"""
import asyncio, json, os, re, shutil, subprocess, sys, tempfile, urllib.request
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T = tempfile.mkdtemp(); SHOTS = sys.argv[1] if len(sys.argv) > 1 else ''; bad = []; done = 0
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def ok(n, v, more=''):
    global done; done += 1; print('ok  ' if v else 'BAD ', n, '' if v else more)
    if not v: bad.append(n)
MUSIC, PORT = T + '/music', '47811'
subprocess.run([sys.executable, ROOT + '/tests/media.py', MUSIC], check=True); subprocess.run(['go', 'build', '-o', T + '/player', './cmd/edx-player'], cwd=ROOT, check=True); subprocess.run(['go', 'build', '-o', T + '/fake', './tests/fake'], cwd=ROOT, check=True)
env = {**os.environ, 'EDX_PLAYER_TEST': '1', 'XDG_RUNTIME_DIR': T, 'NO_PROXY': '*', 'no_proxy': '*'}; fake = subprocess.Popen([T + '/fake', PORT, MUSIC], env=env); procs = [fake]; stub = T + '/yt-dlp'; open(stub, 'w').write('#!/bin/sh\ncase "$*" in *"-- https://youtu.be/abcdefghijk") echo \'{"url":"http://127.0.0.1:' + PORT + '/song.mp3","title":"From yt-dlp","uploader":"Somebody","vcodec":"none","http_headers":{"User-Agent":"x"}}\';; *) echo ERROR: no >&2; exit 1;; esac\n'); os.chmod(stub, 0o755); env['EDX_PLAYER_YT_DLP'] = stub
def player(name, *a): p = subprocess.Popen([T + '/player', '--serve', '--folder', f'{T}/{name}', *a], stdout=subprocess.PIPE, text=True, env=env); procs.append(p); return p, p.stdout.readline().strip()
YT = '''<body style="margin:0;background:#123;color:#fff"><p>stand-in player</p><script>let t=0,s=-1,on=0;const say=(event,info)=>parent.postMessage(JSON.stringify({event,info,id:1,channel:"widget"}),"*");addEventListener("message",e=>{const m=JSON.parse(e.data);if(m.event==="listening"&&!on){on=1;say("initialDelivery",{duration:50,videoData:{title:"A film from elsewhere",author:"Somebody"}});say("onReady")}if(m.func==="playVideo"){s=1;say("onStateChange",1)}if(m.func==="pauseVideo"){s=2;say("onStateChange",2)}if(m.func==="seekTo"){t=m.args[0];say("infoDelivery",{currentTime:t})}});setInterval(()=>{if(s===1){t+=.25;say("infoDelivery",{currentTime:t,playerState:1});if(t>50){s=0;say("onStateChange",0)}}},250)</script>'''
SC = '''<body style="margin:0;background:#f50">stand-in<script>const say=(method,value)=>parent.postMessage(JSON.stringify({method,value,widgetId:"w"}),"*");let t=0,p=0,on=0;addEventListener("message",e=>{const m=JSON.parse(e.data);if(m.method==="addEventListener"&&m.value==="ready"&&!on){on=1;say("ready")}if(m.method==="getDuration")say("getDuration",90000);if(m.method==="getCurrentSound")say("getCurrentSound",{title:"Cloud song",user:{username:"Someone"},genre:"Ambient"});if(m.method==="play"){p=1;say("play")}if(m.method==="pause"){p=0;say("pause")}if(m.method==="seekTo")t=m.value});setInterval(()=>{if(p){t+=250;say("playProgress",{currentPosition:t})}},250)</script>'''
SDK = '''window.Spotify={Player:class{constructor(o){this.o=o;this.h={};window.__sp=this}addListener(n,f){this.h[n]=f}async connect(){setTimeout(()=>this.h.ready({device_id:"dev1"}),50);return true}async activateElement(){}state(p,pos){this.h.player_state_changed({paused:p,position:pos,duration:200000,track_window:{previous_tracks:[]}})}async resume(){this.state(false,5000)}async pause(){this.state(true,5000)}async seek(x){this.state(false,x)}async setVolume(){}disconnect(){}}};setTimeout(()=>onSpotifyWebPlaybackSDKReady(),20)'''
calls = []
async def web(r):
    u = r.request.url
    if u.startswith(('http://127.0.0.1', 'ws://127', 'blob:', 'data:')): return await r.continue_()
    calls.append((r.request.method, u, r.request.post_data)); js = lambda v: r.fulfill(body=json.dumps(v), content_type='application/json', headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
    if 'youtube-nocookie.com/embed' in u: return await r.fulfill(body=YT, content_type='text/html')
    if 'w.soundcloud.com' in u: return await r.fulfill(body=SC, content_type='text/html')
    if 'sdk.scdn.co' in u: return await r.fulfill(body=SDK, content_type='text/javascript')
    if 'accounts.spotify.com/api/token' in u: return await js({'access_token': 'tok', 'refresh_token': 'ref', 'expires_in': 3600})
    if 'api.spotify.com' in u:
        tr = {'uri': 'spotify:track:1234567890123456789012', 'name': 'A Premium song', 'artists': [{'name': 'An artist'}], 'album': {'name': 'An album', 'images': []}, 'duration_ms': 200000, 'external_urls': {'spotify': 'https://open.spotify.com/track/1'}}
        if '/me/player/play' in u: await js({}); await asyncio.sleep(.05); return
        return await js({'items': [{'track': tr}], 'tracks': {'items': [tr]}} if 'me/tracks' in u or 'search' in u else tr)
    if 'lrclib.net' in u: return await js([{'duration': 40, 'syncedLyrics': '[00:01.00]From the library\n[00:04.00]Of words'}])
    if 'radio-browser' in u: return await js([{'name': 'Radio Stand-in', 'url_resolved': STATION, 'country': 'Scotland', 'tags': 'folk', 'favicon': '', 'bitrate': 128, 'stationuuid': 'x1'}])
    await r.abort()

async def main():
    global STATION
    for _ in range(50):
        try: W = json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{PORT}/where')); break
        except OSError: await asyncio.sleep(.1)
    STATION = W['station']; get = lambda p: json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{PORT}{p}'))
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']); errs = []
        async def window(name, size=(1440, 900), far=True, **kw):
            _, url = player(name); c = await b.new_context(viewport={'width': size[0], 'height': size[1]}, **kw); far and await c.route(re.compile(r'^https://'), web); p = await c.new_page(); p.on('pageerror', lambda e: errs.append(f'{name}: {e} {(e.stack or "")[:300]}')); await p.goto(url)
            for _ in range(200):
                if await p.evaluate('typeof Main!=="undefined"&&!!(Main.ready||document.querySelector(".crash"))'): break
                await p.wait_for_timeout(50)
            return p, url
        p, url = await window('one'); ev = p.evaluate
        async def until(js, secs=12):
            for _ in range(int(secs * 10)):
                try:
                    if await ev(js): return True
                except Exception as e: last = e
                await p.wait_for_timeout(100)
            return False
        async def shot(n): SHOTS and await p.screenshot(path=f'{SHOTS}/{n}.png')
        ok('opens', await ev('!!Main.ready')); await shot('empty')

        # library
        await ev(f'Library.root({json.dumps(MUSIC)},true)'); L = {i['src'].split('/')[-1]: i for i in await ev('Library.items')}
        ok('library finds every song and film', len(L) == 6, list(L)); m = L['01 a.mp3']; ok('reads MP3 tags', (m['title'], m['artist'], m['genre'], m['year']) == ('Ferry to Arran', 'Test Signal', 'Techno', 2026) and abs(m['dur'] - 40) < .2 and m.get('cover'), m); ok('reads FLAC tags', L['b.flac']['title'] == 'Last Bus to Balloch' and L['b.flac']['dur'] == 40); ok('reads Opus tags', L['c.opus']['title'] == 'Opus thing'); ok('names a file without tags', L['Odd One - Old format.wma']['artist'] == 'Odd One')
        S = await ev("(async()=>{const o={};for(const i of Library.items.filter(i=>/mp3|flac|opus/.test(i.src))){const s=await Sources.study(i);o[i.title]=[s.bpm,s.first,s.gain]}return o})()"); ok('finds the tempo', S['Ferry to Arran'][0] == 120 and S['Last Bus to Balloch'][0] == 124 and S['Opus thing'][0] == 124, S)

        # playing
        await ev("Player.replace(Library.items.filter(i=>/mp3|flac/.test(i.src)).sort((a,b)=>a.src<b.src?-1:1))"); ok('plays', await until('Player.deck.time>1.5&&!Player.paused')); ok('sound reaches the ears', await until('Sound.look().level>.05')); ok('takes its colour from the cover', await until('/^#[0-9a-f]{6}$/.test(Look.cover)')); ok('MilkDrop draws', await until('Vis.mode==="milk"&&Vis.on'), await ev('Vis.caught')); ok('finds the .lrc beside it', await until('Lyrics.now?.lines.length>=5')); ok('carries on a saved shape', await ev("!!document.querySelector('.wave')")); await p.wait_for_timeout(2500); await shot('listen')
        await p.keyboard.press('ArrowRight'); await p.wait_for_timeout(200); ok('arrow keys skip', await ev('Player.deck.time') > 7); await p.keyboard.press(' '); ok('space pauses', await ev('Player.paused')); await p.keyboard.press(' '); await until('!Player.paused')
        await p.keyboard.press('a'); await p.wait_for_timeout(700); await p.keyboard.press('a'); L1 = await ev('Player.loop'); await p.wait_for_timeout(1600); ok('loops A to B', L1['b'] > L1['a'] and await ev(f"Player.deck.time<{L1['b'] + .25}&&Player.deck.time>={L1['a'] - .2}"), (L1, await ev('Player.deck.time'))); await p.keyboard.press('a')
        for _ in range(3): await p.keyboard.press(']')
        ok('speed keys', abs(await ev('Player.deck.el.playbackRate') - 1.15) < .001); await p.keyboard.press('\\')
        await ev("Sound.preset('Rock');Sound.bands(31)"); await p.wait_for_timeout(150); ok('31 bands keep the curve', await ev("Settings.v.eq.g.length===31&&Math.max(...Settings.v.eq.g)>4")); await ev("Sound.bands(10);Settings.set('width',0);Settings.set('warmth',.6);Settings.set('bass',6)"); await p.wait_for_timeout(500); ok('mono really is mono', await until('Sound.look().width<.02', 4), await ev('Sound.now.width')); await ev("Settings.set('width',1);Settings.set('warmth',0);Settings.set('bass',0)")
        await ev("Dock.use('Mix');Player.seek(8);Player.mix(8)"); ok('starts a blend', await until('Player.blend?.p>.45', 15)); r = await ev('[Player.other.rate,Player.blend.off]'); ok('matches the tempo', abs(r[0] - 120 / 124) < .001, r); ok('locks on to the beat', abs(r[1]) < .03, r); await shot('mix'); ok('ends on the next song', await until("!Player.blend&&Player.now.title==='Last Bus to Balloch'&&!Player.paused")); ok('the speed comes back', await until('Math.abs(Player.deck.rate-1)<.002', 14))

        # films
        await ev("Dock.use('Watch');Player.replace(Library.items.filter(i=>/webm/.test(i.src)))"); ok('plays a film', await until('Player.deck.el.videoWidth===640&&Player.deck.time>1.6')); ok('subtitles beside it', await until("document.querySelector('.subs').textContent==='A line of subtitles'")); await p.wait_for_timeout(1500); await shot('watch')
        await ev("Player.replace(Library.items.filter(i=>/avi/.test(i.src)))"); ok('converts an AVI as it plays', await until('Player.deck.remake&&Player.deck.el.videoWidth>0&&Player.deck.time>1', 25)); await ev('Player.seek(9)'); ok('jumps in a converted film', await until('Player.deck.time>9.3&&Player.deck.time<13&&!Player.paused', 15), await ev('Player.deck.time')); ok('knows how long it is', abs(await ev('Player.deck.duration') - 15) < .3)
        await ev("Player.replace(Library.items.filter(i=>/wma/.test(i.src)))"); ok('converts WMA', await until('Player.deck.time>1&&Sound.look().level>.05', 20))

        # from the web
        await ev(f"Dock.use('Listen');Main.take([{json.dumps(W['list'])}])"); ok('radio through a .pls and an old server', await until("Player.now?.kind==='radio'&&Player.deck.time>1&&Sound.look().level>.05", 15)); ok('the station names its song', await until("Player.title(Player.now)==='On The Air'&&Player.artist(Player.now)==='Test Signal'")); ok('live has no end', not await ev('Player.deck.seekable'))
        await p.locator('.lib nav button', has_text='Radio').click(); await p.locator('.p-library input[type=search]').fill('stand'); ok('searches stations', await until("[...document.querySelectorAll('.p-library .row b')].some(e=>e.textContent==='Radio Stand-in')")); await shot('radio')
        await p.fill('#omni', W['song']); await p.press('#omni', 'Enter'); ok('plays a web address', await until("Player.now?.kind==='web'&&Player.deck.time>.5&&Player.deck.seekable"))
        await p.fill('#omni', 'https://www.youtube.com/watch?v=abcdefghijk'); await p.press('#omni', 'Enter'); ok('YouTube plays in its own player', await until("Player.now?.kind==='youtube'&&!Player.paused&&Player.deck.time>1&&Player.now.title==='A film from elsewhere'")); await ev('Player.seek(30)'); ok('YouTube follows the controls', await until('Player.deck.time>30')); await p.keyboard.press(' '); ok('YouTube pauses', await until('Player.paused')); ok('the other deck is quiet', await ev('Player.other.paused'))
        await p.fill('#omni', 'https://soundcloud.com/someone/cloud-song'); await p.press('#omni', 'Enter'); ok('SoundCloud plays', await until("Player.now?.kind==='soundcloud'&&Player.now.title==='Cloud song'&&Player.deck.time>1"))

        await ev("Settings.set('ytdlp',true)"); await ev("Player.add([Sources.item('page','https://youtu.be/abcdefghijk')],'now')"); ok('yt-dlp, when it\'s there and wanted', await until("Player.now?.title==='From yt-dlp'&&Player.deck.time>.5&&Sound.look().level>.05"), await ev('[Player.now?.title,Player.now?.failed]')); await ev("Settings.set('ytdlp',false)")

        # torrents
        await ev(f"(async()=>{{globalThis.tt=Main.take([{json.dumps(W['magnet'])}])}})()"); await p.locator('dialog button', has_text='I understand').click(); ok('a torrent plays while it arrives', await until("Player.now?.kind==='torrent'&&Player.deck.el.videoWidth===640&&Player.deck.time>1", 30)); ok('the swarm shows its pieces', await until("/%/.test(document.querySelector('.swarms small')?.textContent||'')")); await ev('Player.seek(15)'); ok('jumps in a torrent', await until('Player.deck.time>15.2')); await shot('torrent'); await ev("Dock.hide('swarm');Dock.use('Listen')")

        # Spotify
        await ev("(()=>{Settings.v.spotifyId='0123456789abcdef0123456789abcdef';Settings.v.spotify={access:'old',refresh:'r',until:0}})()"); await ev("Main.take(['https://open.spotify.com/track/1234567890123456789012'])"); await until("Player.now?.kind==='spotify'&&Player.deck.ext", 10); await p.wait_for_timeout(500); await ev('__sp.state(false,1000)'); ok('Spotify plays by its own player', await until("Player.now.title==='A Premium song'&&!Player.paused&&Player.deck.time>1")); ok('Spotify is asked for that song', any('/me/player/play?device_id=dev1' in u and 'spotify:track' in (d or '') for _, u, d in calls)); ok('Spotify is never visualised', await ev("document.querySelector('.visbox').hidden&&!document.querySelector('.card0').hidden")); await ev("Player.add(Library.items.filter(i=>/mp3/.test(i.src)),'next')"); await ev('Player.mix(5)'); ok('Spotify is never mixed', await until("Player.now.kind==='file'&&!Player.blend&&!Player.other.item")); await shot('after-spotify')

        # looks
        for n in await ev('Look.THEMES.map(t=>t[0])'):
            e = await ev('async n=>{Settings.set("look",n);await new Promise(r=>setTimeout(r,250));return (await Look.wear())?.message||""}', n); low = await ev('''()=>{const c=e=>{const m=getComputedStyle(e),f=v=>v.match(/[\\d.]+/g).map(Number),L=([r,g,b])=>{const q=[r,g,b].map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});return .2126*q[0]+.7152*q[1]+.0722*q[2]};const C=document.createElement('canvas').getContext('2d',{willReadFrequently:true});const px=v=>{C.clearRect(0,0,1,1);C.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--bg');C.fillRect(0,0,1,1);C.fillStyle=v;C.fillRect(0,0,1,1);return [...C.getImageData(0,0,1,1).data]};let b=e,bg='';while(b){const s=getComputedStyle(b).backgroundColor;if(!/, 0\\)|\\/ 0\\)|transparent/.test(s)){bg=s;break}b=b.parentElement}const x=L(px(m.color)),y=L(px(bg||'#000'));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};return [...document.querySelectorAll('.p-library .row b,.p-library .row small,.lib nav button:not(.ib),.title,.artist,.panel>header h2,.p-queue .row b')].map(e=>[e.className||e.tagName,+c(e).toFixed(2)]).filter(x=>x[1]<3.9).slice(0,4)}'''); ok(f'theme {n or "rose"}', not e and not low, (e, low)); await p.wait_for_timeout(250); await shot('theme-' + (n or 'rose'))
        await ev("Settings.set('look','');Settings.set('base','dawn')"); await p.wait_for_timeout(500); await shot('dawn'); await ev("Settings.set('base','rose')")
        s = await ev('''Look.safe('@import "https://x.example/a.css"; .a{background:url(https://x.example/p.png);color:red} .b{--q:url(//x.example)} @font-face{font-family:x;src:url(https://x.example/f)}')'''); ok('a theme can\'t load from the web', 'example' not in s and 'red' in s, s)
        for n in await ev("Vis.MODES().map(m=>m[0]).filter(m=>!['off','cover'].includes(m))"): e = await ev('async n=>{Settings.v.vis=n;const r=await Vis.use(n);Screen.show();await new Promise(r=>setTimeout(r,700));return [r,Vis.mode,Vis.on]}', n); ok(f'visualiser {n}', e[1] == n and e[2] and not e[0], e); await shot('vis-' + n.replace(':', '-'))
        ok('a broken shader says where', 'Line 2' in await ev("Vis.use('my:new','void mainImage(out vec4 o, vec2 f){\\n o = nope; }')"), await ev('Vis.caught')); await ev("Vis.use('glsl:bloom')")

        # skins
        await ev("Dock.use('Classic')"); ok('reads a Winamp skin', await until('Skin.now?.img.main?.width===275&&Skin.now.vis?.length===24')); await p.wait_for_timeout(400); await shot('classic'); box = await p.locator('canvas.wsz').bounding_box(); k = box['width'] / 275; click = lambda x, y: p.mouse.click(box['x'] + x * k, box['y'] + y * k); await ev('Player.paused&&Player.toggle()'); await until('!Player.paused'); await click(70, 96); ok('its pause button works', await until('Player.paused')); await click(50, 96); await until('!Player.paused'); await click(133, 63); ok('its volume slider works', abs(await ev('Settings.v.volume') - .37) < .06, await ev('Settings.v.volume')); await click(78 + 7, 116 + 40); ok('its equaliser works', await ev("Settings.v.eq.on&&Sound.curve(Sound.BANDS[10].map((f,i)=>[f,Settings.v.eq.g[i]]),60)>8"), await ev('Settings.v.eq'))
        await ev("Settings.set('volume',.8);Settings.set('eq',{on:false,n:10,pre:0,g:[]})")

        # docking
        await ev("Dock.use('Listen');Dock.show('sound')"); await p.wait_for_timeout(150); h = await p.locator('.p-sound > header').bounding_box(); q = await ev("(()=>{const b=Dock.box('sound');return [b.x,b.y]})()"); await p.mouse.move(h['x'] + 60, h['y'] + 12); await p.mouse.down(); await p.mouse.move(h['x'] + 60 - q[0] + 7, h['y'] + 12 - q[1] + 6, steps=8); await p.mouse.up(); q = await ev("(()=>{const b=Dock.box('sound');return [b.x,b.y]})()"); ok('panels snap to the corner', q == [0, 0], q); ok('attached panels are known', await ev("Dock.attached('library').has('screen')"))
        await ev("Dock.hide('sound')"); w0 = await ev("[Dock.box('library').w,Dock.box('screen').x]"); g = await p.locator('.p-library .grip.e').bounding_box(); await p.mouse.move(g['x'] + 2, g['y'] + 200); await p.mouse.down(); await p.mouse.move(g['x'] + 82, g['y'] + 200, steps=5); await p.mouse.up(); w1 = await ev("[Dock.box('library').w,Dock.box('screen').x]"); ok('a shared edge moves both', w1[0] - w0[0] > 60 and w1[0] == w1[1], (w0, w1))
        async with p.context.expect_page() as np: await p.locator('.p-screen button.out').click()
        w = await np.value; await w.wait_for_timeout(700); ok('the screen leaves as a window', await w.evaluate("!!document.querySelector('.p-screen canvas')") and not await ev("!!document.querySelector('.p-screen')")); SHOTS and await w.screenshot(path=SHOTS + '/torn.png'); await w.close(); ok('and comes home', await until("!!document.querySelector('#desk .p-screen')"))
        v, _ = await window('films', far=False); await v.evaluate(f'Library.root({json.dumps(MUSIC)},true)'); await v.evaluate("Player.replace(Library.items.filter(i=>/webm/.test(i.src)))"); await v.wait_for_timeout(1200); await v.evaluate('Player.seek(6)'); await v.wait_for_timeout(600) # without stand-ins: a browser that's having its requests watched never starts films in pop-ups
        async with v.context.expect_page() as np: await v.locator('.p-screen button.out').click()
        w = await np.value; await w.wait_for_timeout(1500); ok('a film carries on in its own window', await w.evaluate("[...document.querySelectorAll('video')].some(v=>!v.paused&&v.videoWidth===640)") and await v.evaluate('Player.deck.time>6.3')); ok('with its sound', await v.evaluate('Sound.look().level>.05')); await v.context.close()

        # RBIScript
        await ev('''Scripts.begin({id:'t',code:'player.on(:track) { |t| store.set("seen", t.title) }\\nplayer.key("x") { player.set_volume(0.25) }\\nplayer.button("Mine") { player.eq("Jazz") }\\nlet quick = player.library.filter(t => t.bpm > 122)\\nprint(quick.len())'})'''); ok('a plug-in sees the library', await ev("Scripts.logs.get('t')[0].text") in ('2', '3'), await ev("Scripts.logs.get('t')")); await ev("Player.replace(Library.items.filter(i=>/mp3/.test(i.src)))"); await until("!Player.paused&&Player.deck.time>.3"); await p.keyboard.press('x'); ok('and adds keys', await ev('Settings.v.volume') == .25); await p.wait_for_timeout(500); ok('and remembers', (await ev("Store.load('plug.t',{})")).get('seen') == '"Ferry to Arran"', await ev("Store.load('plug.t',{})")); ok('and buttons', await ev("Scripts.acts.some(a=>a[0]==='Mine')")); e = await ev('''(async()=>{await Scripts.begin({id:'u',code:'net.get("https://x.example")'});return Scripts.logs.get('u')[0]})()'''); ok('and can\'t use the network', e['bad'], e)
        for n in ['friday', 'quiet-hours', 'fade-everything', 'morning', 'counter']: e = await ev('''async n=>{const c=await(await fetch('plugins/'+n+'.rbis')).text();await Scripts.begin({id:n,code:c});for(const r of [Scripts.running.get(n)])for(const[,f]of r.acts)await r.I.fire(f);const l=(Scripts.logs.get(n)||[]).filter(x=>x.bad).map(x=>x.text);Scripts.end(n);return l}''', n); ok(f'plug-in {n}', not e, e)
        await ev("Scripts.studio('visuals')"); await p.wait_for_timeout(400); await shot('studio'); await p.keyboard.press('Escape'); await ev("Settings.set('volume',.8)")

        # lists
        x = await ev('''(()=>{Library.lists.push({id:'l1',name:'Mine',items:[Sources.item('youtube','abcdefghijk',{title:'A',artist:'B',link:'https://youtu.be/abcdefghijk'}),...Library.items.slice(0,2)]});const l=Library.lists[0].items;return [Lists.videorbi(l,'Mine'),Lists.read(Lists.m3u(l),'').length,Lists.read(Lists.videorbi(l,'x'),'')[0].kind]})()'''); ok('VideoRBI and M3U go out and come back', json.loads(x[0])['entries'][0]['url'] == 'https://youtu.be/abcdefghijk' and x[1] == 3 and x[2] == 'youtube', x); x = await ev('''(()=>{const all=Library.items;all.forEach((i,n)=>{i.bpm=n%2?130:90;i.added=Date.now()});return Library.mixOf({size:4,sort:'random',parts:[{pct:50,where:[{f:'bpm',op:'more',v:115}]},{pct:50,where:[{f:'bpm',op:'less',v:115}]}]}).map(i=>i.bpm)})()'''); ok('smart lists spread their parts', sorted(x) == [90, 90, 130, 130] and x[0] != x[1], x)
        await ev("Player.replace(Library.items.filter(i=>/mp3/.test(i.src)))"); await until("!Player.paused&&Player.now.title==='Ferry to Arran'&&Player.deck.time>.3"); await ev("Settings.set('discord','123456789012345678');Settings.set('discordOn',true)"); ok('Discord is told', await until('1', .1) is not None and any('SET_ACTIVITY' in s and 'Ferry to Arran' in s for s in await wait_for(get, p)), get('/discord')); await ev("Settings.set('discordOn',false)"); await p.wait_for_timeout(500); ok('and untold', get('/discord')[-1] == 'closed')
        await ev("Settings.set('vrcTo','127.0.0.1:47813');Settings.set('vrc',true)"); await p.wait_for_timeout(4500); o = [x for x in get('/osc') if x.startswith('/chatbox/input')]; ok('VRChat gets a bubble', o and 'Ferry to Arran\nTest Signal' in o[0] and '/0:40' in o[0] and ',sTF' in o[0], o); ok('not too often', len(o) <= 3, len(o)); await ev('Player.toggle()'); await p.wait_for_timeout(2500); o = [x for x in get('/osc') if x.startswith('/chatbox/input')]; ok('pausing takes it away', 'Ferry' not in o[-1], o[-1]); await ev("Player.toggle();Settings.set('vrc',false);Settings.set('vrcAvatar',true)"); await p.wait_for_timeout(900); ok('the avatar feels the beat', any('EDXBass' in x for x in get('/osc')) and any('EDXPlaying' in x and ',T' in x for x in get('/osc'))); await ev("Settings.set('vrcAvatar',false)"); x = await ev("VRChat.words({title:'A'.repeat(200),artist:'B'.repeat(90),kind:'file'},{time:5,duration:60,rate:1})"); ok('a long name still leaves room for the bar', len(x) <= 144 and '⬤' in x and '/1:00' in x, x)
        await ev('Lyrics.look(true)'); ok('lyrics panel', await until("(Dock.show('lyrics'),document.querySelectorAll('.words p').length>=5)")); await ev("Player.seek(6.5)"); await p.wait_for_timeout(500); ok('words follow the song', await ev("document.querySelector('.words p.on')?.textContent") == 'The third line comes round'); await ev("Settings.set('lyricsStyle','karaoke');Dock.use('Words')"); await p.wait_for_timeout(500); await shot('words')
        await ev('Main.settings()'); await p.wait_for_timeout(300); await shot('settings'); await p.keyboard.press('Escape')

        # together
        f, _ = await window('two', (1000, 760)); await f.evaluate(f'Library.root({json.dumps(MUSIC)},true)'); local = f"Patch.TRACKERS.splice(0,9,'ws://127.0.0.1:{PORT}/ws');PatchRelay.RELAYS.splice(0,99);"
        await ev("Player.seek(1)"); [await q.evaluate("Settings.set('vis','bars')") for q in (p, f)]; code = await ev("(async()=>{" + local + "Settings.v.nick='Morag';await Together.host();return Together.code})()"); await f.evaluate("async c=>{" + local + "Settings.v.nick='Calum';await Together.join(c)}", code)
        async def funtil(js, secs=25):
            for _ in range(int(secs * 10)):
                if await f.evaluate(js): return True
                await f.wait_for_timeout(100)
            return False
        ok('a friend joins', await until('Together.room.members.size===1', 30)); ok('and hears the same song from their own files', await funtil("Player.now?.title==='Ferry to Arran'&&!Player.paused")); await ev('Player.seek(15)'); await funtil('Player.deck.time>15', 10); await f.wait_for_timeout(6500); a, z = await asyncio.gather(ev('Player.deck.time'), f.evaluate('Player.deck.time')); ok('in step', abs(a - z) < .35, (a, z, await f.evaluate('Together.drift'))); await ev('Player.toggle()'); ok('pausing pauses both', await funtil('Player.paused', 8)); await ev("Main.take(['https://youtu.be/abcdefghijk'])"); ok('YouTube is shared by link', await funtil("Player.now?.kind==='youtube'")); await ev("Dock.show('together')"); await p.wait_for_timeout(200); await shot('together'); ok('rooms don\'t point at your own network', not await ev("['http://192.168.1.1/x','http://localhost/','http://router.local/','http://127.0.0.1/','file:///etc'].some(Together.far)")); await ev('Together.leave()'); ok('leaving ends it', await funtil('!Together.now'))

        # a phone
        g, _ = await window('three', (390, 780), has_touch=True, is_mobile=True, device_scale_factor=2); await g.evaluate(f'Library.root({json.dumps(MUSIC)},true)'); await g.evaluate("Player.replace(Library.items.filter(i=>/mp3/.test(i.src)))"); await g.wait_for_timeout(1500); SHOTS and await g.screenshot(path=SHOTS + '/phone.png'); ok('fits a phone', await g.evaluate("document.documentElement.scrollWidth<=390&&document.querySelector('.p-deck').getBoundingClientRect().bottom<=730")); await g.locator('.toggles [aria-label=Screen]').tap(); await g.wait_for_timeout(600); SHOTS and await g.screenshot(path=SHOTS + '/phone-screen.png'); ok('one panel at a time', await g.evaluate("[...document.querySelectorAll('.panel')].filter(e=>e.offsetHeight).length") == 2)

        # coming back
        await ev("Player.replace(Library.items.filter(i=>/mp3|flac/.test(i.src)));"); await until('Player.deck.time>1'); await ev('Player.seek(12)'); await p.wait_for_timeout(2500); await p.goto(url); await p.wait_for_timeout(2500); r = await ev('[Player.list.length,Player.resumeAt,Library.items.length]'); ok('remembers the queue and the place', r[0] == 2 and r[1] >= 11 and r[2] == 6, r); await p.keyboard.press(' '); ok('and carries on from there', await until('Player.deck.time>11.5&&!Player.paused'), await ev('Player.deck.time'))
        ok('no errors on the way', not errs, '\n'.join(dict.fromkeys(errs))[:3000]); await b.close()
async def wait_for(get, p):
    for _ in range(60):
        h = get('/discord')
        if any('SET_ACTIVITY' in s for s in h): return h
        await p.wait_for_timeout(100)
    return []
try: asyncio.run(main())
finally:
    for q in procs: q.terminate()
    shutil.rmtree(T, ignore_errors=True)
print(f'{done - len(bad)} of {done} passed'); sys.exit(bool(bad))
