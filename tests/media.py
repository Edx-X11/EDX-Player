"""Makes the sounds and films the tests play: nothing borrowed, everything synthesised.   python3 tests/media.py FOLDER"""
import os, subprocess, sys, wave
import numpy as np
d = sys.argv[1]; os.makedirs(d, exist_ok=True); os.chdir(d)
def tune(f, bpm, root, secs=40):
    sr = 44100; n = sr * secs; t = np.arange(n) / sr; b = 60 / bpm; o = np.zeros(n); rng = np.random.default_rng(3); ph = t % b
    o += .8 * np.sin(2 * np.pi * (50 * ph + 18 * (1 - np.exp(-ph * 30)))) * np.exp(-ph * 9); o += .18 * rng.standard_normal(n) * np.exp(-((t + b / 2) % b) * 60)
    fr = root * np.array([1, 1.2, 1.5, 1.335])[(t // (b * 4)).astype(int) % 4]; swell = np.clip(np.sin(2 * np.pi * t / secs) * .8 + .5, .1, 1)
    for k, a in ((1, .16), (1.5, .1), (2, .08)): o += a * swell * np.sign(np.sin(2 * np.pi * np.cumsum(fr * k) / sr))
    o[int(sr * secs * .45):int(sr * secs * .55)] *= .35; x = (np.stack([o * .5, np.roll(o, 300) * .45], 1) * 28000).clip(-32768, 32767).astype('<i2')
    w = wave.open(f, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(x.tobytes()); w.close()
def ff(*a): subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True)
tune('a.wav', 120, 110); tune('b.wav', 124, 98)
ff('-f', 'lavfi', '-i', 'gradients=s=500x500:c0=0x2b1a5e:c1=0xe8745a:c2=0xf4c76b:n=3:seed=4', '-frames:v', '1', 'cover.png')
ff('-i', 'a.wav', '-i', 'cover.png', '-map', '0', '-map', '1', '-c:a', 'libmp3lame', '-b:a', '192k', '-id3v2_version', '3', '-metadata', 'title=Ferry to Arran', '-metadata', 'artist=Test Signal', '-metadata', 'album=Stand-ins', '-metadata', 'genre=Techno', '-metadata', 'date=2026', '-disposition:v', 'attached_pic', '01 a.mp3')
ff('-i', 'b.wav', '-c:a', 'flac', '-metadata', 'title=Last Bus to Balloch', '-metadata', 'artist=Test Signal', '-metadata', 'album=Stand-ins', '-metadata', 'genre=House', 'b.flac')
ff('-i', 'a.wav', '-t', '12', '-c:a', 'wmav2', 'Odd One - Old format.wma')
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25', '-i', 'a.wav', '-t', '15', '-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'mp3', 'old film.avi')
ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25', '-i', 'a.wav', '-t', '20', '-c:v', 'libvpx', '-b:v', '900k', '-c:a', 'libopus', 'clip.webm')
ff('-i', 'b.wav', '-t', '15', '-c:a', 'libopus', '-metadata', 'title=Opus thing', '-metadata', 'artist=Test Signal', 'c.opus')
open('clip.srt', 'w').write('1\n00:00:01,000 --> 00:00:19,000\nA line of subtitles\n'); open('01 a.lrc', 'w').write('[00:00.50]The first line\n[00:03.00]The second line, which is longer\n[00:06.00]The third line comes round\n[00:09.00]And the fourth goes out to sea\n[00:12.00]\n[00:14.00]Back again\n')
for f in ('a.wav', 'b.wav', 'cover.png'): os.remove(f)
