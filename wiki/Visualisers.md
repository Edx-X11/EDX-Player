# Visualisers

Pick one with the **Visualiser** button at the top of the **Screen** panel.

## With YouTube and other players

YouTube, SoundCloud and Mixcloud play inside their own players, which keep their sound to themselves. EDX Player can listen to its own window instead:

1. Play the video and pick a visualiser. It appears around the video.
2. Press **Let it listen**. Your browser asks, and the sound is already switched on: press **Allow**.

The effects now follow what you hear. Your browser asks again each time you open EDX Player. To stop, choose **Stop listening to this player** in the same menu.

- The effects go around the video because YouTube doesn't allow anything to be drawn over its player.
- It works in Chrome, Edge, Brave and Chromium on computers. Phones, Firefox and Safari can't do it, so there the effects move by themselves.
- The sound is only looked at while it plays. Nothing is recorded or sent anywhere.
- Spotify is left out, because its rules don't allow visuals in time with its music.

**Around the video** works with your own videos too.

## Making your own

Press the gear, then **Visualisers**.

```rust
vis.frame { |t|
    vis.clear(0.16)
    vis.glow(true)
    let bands = vis.bands(24)
    for i in 0..<24 {
        vis.rect(i * vis.width / 24, vis.height, vis.width / 26, -bands[i] * 400, alpha: 0.6)
    }
}
```

The picture is always 720 high, and as wide as its panel: `vis.width`, `vis.height`.

- **Sound:** `vis.bass`, `vis.mid`, `vis.treble`, `vis.level`, `vis.beat`, `vis.spread`, all 0 to 1. `vis.bands(n)` and `vis.wave(n)` give lists.
- **Drawing:** `circle(x, y, r)`, `rect(x, y, w, h)`, `line(x1, y1, x2, y2)`, `shape(points, closed:)`, `text(words, x, y, size:)`. Each takes `color:`, `alpha:` and, for an outline, `line:`.
- **Colour:** `vis.tint` comes from the cover. `vis.hsl(hue, sat, light)`.
- `vis.clear(1)` wipes the picture. A smaller number leaves trails.

## Shaders

Paste a shader with `mainImage(out vec4, in vec2)`, as on Shadertoy. Beside `iTime` and `iResolution` there's `iBass`, `iMid`, `iTreble`, `iLevel`, `iBeat`, `iWidth`, `iTint`, `iDeep`, `iSpectrum(x)` and `iWave(x)`. `iChannel0` is the sound, laid out like Shadertoy's. Other channels and buffers aren't there.
