# VRChat

EDX Player can put a chat bubble over your head with what's playing:

```
♪ Ferry to Arran
Test Signal
━━━━⬤───── 1:02/3:34
```

1. In VRChat, open the **Action Menu**, then **Options**, **OSC**, and turn it on.
2. In EDX Player, press the gear and choose **Show a VRChat bubble**.

Change the wording in **Settings, VRChat**. You can use `{title}`, `{artist}`, `{album}`, `{bar}`, `{time}`, `{length}`, `{bpm}`, `{source}`, `{state}` and `{lyric}`. Long names are shortened so the bar still fits in VRChat's 144 characters.

The bubble changes every four seconds at most, because VRChat mutes chat that comes faster. If you're told you've been timed out, another program is probably using the chat box too.

## Your avatar

Turn on **Send the beat to my avatar** and add any of these to your avatar's parameters:

| Name | Type | What it is |
|---|---|---|
| `EDXPlaying` | Bool | Something is playing |
| `EDXBeat` | Float | Jumps to 1 on each beat and falls away |
| `EDXBass`, `EDXMid`, `EDXTreble` | Float | How loud each part is, 0 to 1 |
| `EDXProgress` | Float | How far through the song |

They're sent ten times a second. VRChat smooths synced floats for others, so a fast beat looks softer to them than to you.

## On a headset without a computer

OSC also works over your home network. Put your headset's address in **VRChat's address**, such as `192.168.1.50:9000`.

## Playlists for VideoRBI

Any playlist can be saved with **Save for VideoRBI**. In Unity, paste it into the Playlist Data component under **Import from JSON**.
