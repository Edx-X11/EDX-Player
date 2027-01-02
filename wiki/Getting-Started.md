# Getting started

1. Open EDX Player and press **Add a folder**. Everything in it appears in your library. Nothing in it is ever changed.
2. Paste a link, a magnet or a radio address in the box at the top, or drop files anywhere.
3. Pick a layout from the layout button: **Listen**, **Watch**, **Words**, **Mix** or **Classic**.

## Opening it the first time

- **Mac:** unzip it and open **EDX Player**. If macOS stops it, go to **System Settings, Privacy & Security** and press **Open Anyway**. It isn't signed with a paid Apple certificate.
- **Windows:** unzip it and open **EDX Player.exe**. If you see "Windows protected your PC", press **More info**, then **Run anyway**.
- **Linux and FreeBSD:** unpack it and run `./install.sh`, or just run `./edx-player`.
- **Phones:** see [Phones](Phones).

It opens a window in Chrome, Edge, Brave or Chromium if you have one, and a tab in your usual browser if not.

## Optional helpers

- **ffmpeg** lets it play AVI, MKV, WMV, WMA and other formats browsers can't. Mac: `brew install ffmpeg`. Arch: `sudo pacman -S ffmpeg`. Windows: `winget install ffmpeg`.
- **yt-dlp** opens many more sites, and [saves from YouTube and SoundCloud](Saving). Install it, then turn it on in **Settings**. Some sites' terms don't allow it, YouTube's included.

Open EDX Player again after installing one.

## Panels

Drag a panel by its name and it snaps to the others. Hold **Shift** to bring everything attached, or **Alt** to stop it snapping. Dragging a shared edge resizes both sides. Double press a name to fold the panel away. The arrow button moves it to a window of its own.

## What has been tried

| What | Tried |
|---|---|
| Linux, Chromium | Everything in the automated tests |
| The web version, Chromium | Playing files, the visualiser, coming back later |
| Android 14 and 16 | On emulators: playing with the screen off, lock screen buttons, the phone's own music, shared links, downloading |
| iPhone, iOS | On a simulator: playing behind other apps, and going on to the next song there |
| Searching | The real Audius, Mixcloud, Apple, Internet Archive, Wikimedia Commons and Radio Browser, in the web version |
| Windows 11 and Windows Server, macOS 15 (Apple and Intel) | The real downloads on GitHub's own machines: opening, its window, playing with sound, skipping, Edge, Chrome and, on the Mac, Safari's engine. Not yet by a person at home |
| FreeBSD | Built, not yet run |
| Firefox | Not yet |
| Saving with yt-dlp | The real yt-dlp, on files of our own. Not yet on YouTube or SoundCloud themselves |
| Free music | The Internet Archive, Free Music Archive, Audius, Incompetech and Wikimedia Commons, for real. Jamendo with a stand-in |
| Sending to another device | Between copies on one computer, and the web version. A pretend Android phone and a computer didn't find each other in our test. Not yet tried on a real phone |
| Podcasts | Real ones in the web version: finding, opening and playing. Following and feeds with stand-ins |
| YouTube, SoundCloud, Spotify, Discord, VRChat, LRCLIB | With stand-ins only, not the real services |
| Free music | The real Internet Archive and Wikimedia Commons, in the web version: searching and playing. Downloading into the library with stand-ins |
| Torrents | Between two programs on one computer, not with a public swarm |
| Winamp skins | With Rose 97 only |
