<p align="center"><img src="docs/icon.png" alt="EDX Player icon" width="96"></p>

<h1 align="center">EDX Player</h1>

<p align="center"><b>Your music, videos, radio, YouTube, SoundCloud, Spotify and torrents in one player.</b><br>
Themed with <a href="https://github.com/Edx-X11/E_DX-Rose">E_DX Rose</a>, scripted in <a href="https://script.etworks.xyz/">RBIScript</a>.</p>

<p align="center"><img src="docs/listen.png" alt="EDX Player with a library, MilkDrop, a queue and a waveform" width="860"></p>

## What it plays

| | How |
|---|---|
| **Your files** | MP3, FLAC, M4A, Ogg, Opus, WAV, MP4, WebM and more. AVI, MKV, WMV, WMA and the rest are converted as they play if [ffmpeg](https://ffmpeg.org/) is installed |
| **Radio** | Search thousands of stations, or paste an address. Song names appear where the station sends them |
| **YouTube and SoundCloud** | Paste a link. They play in their own players, driven by EDX Player's controls |
| **Spotify** | With Premium and a free client ID of your own. [How](wiki/Spotify.md) |
| **The whole internet** | One search for Audius, Mixcloud, live concerts, radio, free music and a taster of nearly everything ever released. Add YouTube and Spotify and it looks there too. [How](wiki/Searching.md) |
| **Podcasts** | Search for a show and follow it. New episodes appear by themselves, and each carries on where you stopped. Download them for when there's no internet. [How](wiki/Podcasts.md) |
| **Your other devices** | Send settings, playlists and songs to your phone with a short code. [How](wiki/Your-Other-Devices.md) |
| **Saving** | Keep the sound or the video from YouTube and SoundCloud, through yt-dlp. [How](wiki/Saving.md) |
| **Free music** | Search for songs whose makers let everyone have them, hear them, and download them. [How](wiki/Free-Music.md) |
| **Torrents** | Paste a magnet link and it plays while it arrives. Every square in the Swarm panel is a piece |
| **Other sites** | Through [yt-dlp](https://github.com/yt-dlp/yt-dlp), if you install it and turn it on |

## What's in it

- **Three songs in the box**, written for it: *Clyde at Midnight* (synthwave), *Kettle On* (lo-fi) and *Ceilidh in the Stairwell* (a jig). They're CC0, so use them in anything.
- **Two decks.** Songs blend with their beats lined up and the bass swapped half way. Filters, tempo, crossfader and A-B loops.
- **Panels that snap together**, and leave as windows of their own. Five layouts, or yours.
- **A waveform for a seek bar**, with lows, middle and highs in different colours, so you can see the drop coming.
- **Sound.** 10, 15 or 31 bands, tube warmth, stereo width, and steady loudness between quiet and loud things.
- **MilkDrop**, shaders, spectrum, oscilloscope, and visualisers you write.
- **Classic Winamp skins.** Drop a `.wsz` in. An original one, Rose 97, comes with it.
- **Colours from the cover**, or from the film as it plays.
- **Lyrics in time**: scrolling, karaoke or one line. **Subtitles** in SRT, WebVTT and ASS.
- **Smart lists** that mix by percentage: 70% upbeat, 30% things you haven't heard for months.
- **Together.** The same thing at the same moment as your friends, kept in step the way [VideoRBI](https://github.com/Edx-X11/VideoRBI) does it.
- **VRChat.** A chat bubble with the song and a moving bar, and the beat for your avatar. [How](wiki/VRChat.md)
- **Discord, [Thistledown](https://github.com/Edx-X11/Thistledown), Last.fm and ListenBrainz**, all off until you turn them on.
- **A little player** that stays on top, a sleep timer, media keys, and [keys for everything](wiki/Keys.md).

| | |
|---|---|
| <img src="docs/search.png" alt="Searching everywhere at once"> | <img src="docs/torrent.png" alt="A torrent arriving"> |
| **Search** | **Swarm** |
| <img src="docs/free-music.png" alt="Searching for free music, with downloads under it"> | <img src="docs/box.png" alt="The three songs that come with it"> |
| **Free music** (the songs here are made up) | **The three in the box** |
| <img src="docs/mix.png" alt="The mixer, blending two songs"> | <img src="docs/classic.png" alt="The Rose 97 Winamp skin"> |
| **Mix** | **Classic**, wearing Rose 97 |
| <img src="docs/separates.png" alt="The Separates theme"> | <img src="docs/walkman.png" alt="The Pocket cassette theme"> |
| **Separates** | **Pocket cassette** |
| <img src="docs/dashboard.png" alt="The Night bus theme, with rain"> | <img src="docs/tenement.png" alt="Tower block windows lighting up with the music"> |
| **Night bus** | **Tenement lights**, a visualiser |

## RBIScript

Themes, plug-ins and visualisers are all RBIScript, and there's an editor inside. A whole visualiser:

```rust
vis.frame { |t|
    vis.clear(0.2)
    vis.circle(vis.width / 2, vis.height / 2, 60 + vis.bass * 260, line: 6)
}
```

[Write a theme](wiki/Themes.md) · [Write a plug-in](wiki/Plug-ins.md) · [Write a visualiser](wiki/Visualisers.md)

## Good to know

- **Spotify can't be mixed, equalised or visualised.** Its rules for other apps don't allow it, so EDX Player doesn't.
- **The equaliser doesn't reach YouTube's and SoundCloud's own players.** You can let the visualisers listen to the window.
- **Torrents show your internet address** to the others in them, and you share pieces back. Keep to what you're allowed to share.
- **It uses a browser you already have** (Chrome, Edge, Brave or Chromium) for its window, which is why the download is small.

## Where it runs

| System | How |
|---|---|
| Windows 10 and 11, macOS 13+, Linux, FreeBSD | The program |
| Android 8+ | An app. Plays with the screen off, with controls on the lock screen. [More](wiki/Phones.md) |
| iPhone and iPad, iOS 17+ | An app to sign yourself. [More](wiki/Phones.md) |
| Everything else | The web version: files, searching, YouTube, SoundCloud and some radio. No library folders, torrents, Spotify or converting |

[What has been tried where](wiki/Getting-Started.md#what-has-been-tried)

## Build it

You need [Go](https://go.dev/) 1.24 or newer, and nothing else.

```sh
go build ./cmd/edx-player && ./edx-player
```

`tools/build.sh` makes every download and `tools/site.sh` the website. Tests: `go test ./...` and `python3 tests/ui.py`.

```mermaid
flowchart LR
  subgraph You["Your computer"]
    W["Window: decks, mixer, visuals, RBIScript"] <--> E["Program, in Go"]
    E --> F[("Music folders")]
    E --> X["ffmpeg, yt-dlp, if installed"]
    E --> V["VRChat, Discord"]
  end
  E <--> T["Torrents"]
  E <-- carries the sound --> R["Radio and web"]
  W <--> O["YouTube, SoundCloud and Spotify players"]
  W <-->|"Together"| P["Friends"]
```

MIT. MilkDrop comes by way of [Butterchurn](https://github.com/jberg/butterchurn) (MIT, Jordan Berg). Winamp is its owner's trademark, and EDX Player isn't connected with it.
