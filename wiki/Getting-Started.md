# Getting started

1. Open EDX Player and press **Add a folder**. Everything in it appears in your library. Nothing in it is ever changed.
2. Paste a link, a magnet or a radio address in the box at the top, or drop files anywhere.
3. Pick a layout from the layout button: **Listen**, **Watch**, **Words**, **Mix** or **Classic**.

## Opening it the first time

- **Mac:** unzip it and open **EDX Player**. If macOS stops it, go to **System Settings, Privacy & Security** and press **Open Anyway**. It isn't signed with a paid Apple certificate.
- **Windows:** unzip it and open **EDX Player.exe**. If you see "Windows protected your PC", press **More info**, then **Run anyway**.
- **Linux and FreeBSD:** unpack it and run `./install.sh`, or just run `./edx-player`.
- **Phones:** open the web version and choose **Add to Home Screen** in the browser's menu.

It opens a window in Chrome, Edge, Brave or Chromium if you have one, and a tab in your usual browser if not.

## Optional helpers

- **ffmpeg** lets it play AVI, MKV, WMV, WMA and other formats browsers can't. Mac: `brew install ffmpeg`. Arch: `sudo pacman -S ffmpeg`. Windows: `winget install ffmpeg`.
- **yt-dlp** opens many more sites. Install it, then turn it on in **Settings**. Some sites' terms don't allow it, YouTube's included.

Open EDX Player again after installing one.

## Panels

Drag a panel by its name and it snaps to the others. Hold **Shift** to bring everything attached, or **Alt** to stop it snapping. Dragging a shared edge resizes both sides. Double press a name to fold the panel away. The arrow button moves it to a window of its own.

## What has been tried

| What | Tried |
|---|---|
| Linux, Chromium | Everything in the automated tests |
| The web version, Chromium | Playing files, the visualiser, coming back later |
| Windows, Mac, FreeBSD | Built, not yet run |
| Firefox and Safari | Not yet |
| YouTube, SoundCloud, Spotify, Discord, VRChat, Radio Browser, LRCLIB | With stand-ins only, not the real services |
| Free music | The real Internet Archive and Wikimedia Commons, in the web version: searching and playing. Downloading into the library with stand-ins |
| Torrents | Between two programs on one computer, not with a public swarm |
| Winamp skins | With Rose 97 only |
