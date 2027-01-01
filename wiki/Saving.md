# Saving from websites

EDX Player can keep the sound or the video of something from YouTube, SoundCloud or Mixcloud. [yt-dlp](https://github.com/yt-dlp/yt-dlp) does the work, so this is for computers.

**Save what's yours, or what its maker lets you keep.** YouTube's and SoundCloud's terms don't allow saving other things, and most songs there belong to somebody. For music you can always keep, see [Free music](Free-Music).

## Setting it up

1. Install the helpers:
   - **Mac:** `brew install yt-dlp ffmpeg deno`
   - **Windows:** `winget install yt-dlp.yt-dlp Gyan.FFmpeg DenoLand.Deno`
   - **Arch:** `sudo pacman -S yt-dlp ffmpeg deno`
2. Open EDX Player again.
3. Turn on **Use yt-dlp for web links** in **Settings**.

YouTube needs Deno as well as yt-dlp. SoundCloud doesn't.

## Saving something

1. Find it in **Search**, or paste its link at the top.
2. Right-click it and choose **Save the sound** or **Save the video**.

It goes in **Music**, in the **EDX Player** folder, and appears in your library. To save several, hold **Shift** or **Ctrl** to choose them first.

- The sound is kept as it was, usually M4A or MP3, so nothing is lost by converting it.
- Videos are saved up to 1080p.
- Without ffmpeg, videos may be smaller and some can't be saved.

## When it doesn't work

- **yt-dlp couldn't save it:** YouTube changes often. Update yt-dlp first, with `brew upgrade yt-dlp`, `winget upgrade yt-dlp.yt-dlp` or your system's updates.
- **Save isn't in the menu:** yt-dlp isn't installed or isn't turned on. Live streams, playlists and Spotify can't be saved.

## Getting it onto your phone

yt-dlp doesn't run inside the phone apps. Save on your computer, then copy the song into your phone's **Music** folder, or into **EDX Player** in the Files app on an iPhone.
