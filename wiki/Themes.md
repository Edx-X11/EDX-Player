# Themes

Press the palette, then **Write a theme**. It changes as you type.

```rust
// @name         Night bus
// @description  Rain on the top deck.

theme.picture(:city, sky: "#0b1024", land: "#070912", light: "#ffb35c", seed: 23)
theme.effect(:rain, 0.5)
theme.colors(bg: "#0b1024", panel: "#141a33", accent: "#ffb35c")
theme.glass(clear: 0.28, blur: 14)
```

| | |
|---|---|
| `theme.colors(...)` | `bg`, `deep`, `panel`, `raised`, `line`, `ink`, `bright`, `fog`, `accent`, `fill`, `onfill`, `good`, `bad`. Leave any out and it's worked out from the rest |
| `theme.wave(lows:, mids:)` | The waveform |
| `theme.face(...)` | `:brushed`, `:flat`, `:glass`, `:wood` or `:lcd` |
| `theme.base(...)` | `:rose` or `:dawn` |
| `theme.font(..., size:)` | `:source`, `:system`, `:mono`, `:serif` or `:rounded` |
| `theme.corners(n)`, `theme.gradient(...)`, `theme.glass(clear:, blur:)` | Shape and background |
| `theme.picture(...)`, `theme.effect(...)` | Thistle's drawn pictures; `:rain` or `:snow` |
| `theme.tint(false)` | Don't take colours from the cover |
| `theme.rule(where, css)`, `theme.css(text)` | Your own CSS |
| `theme.cover`, `theme.playing`, `theme.video`, `theme.genre`, `theme.bpm`, `theme.night`, `theme.hour`, `theme.weekday` | What to react to |

Thistle's moods work as they are. A theme from someone else can only change how things look: it can't read your library or load anything from the web.

If one goes wrong, **Ctrl** or **⌘** with **Shift** and **0** takes it off.
