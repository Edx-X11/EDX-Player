# Plug-ins

Press the gear, then **Plug-ins**. Five are ready to try.

```rust
// @name  Something I forgot

player.button("Queue 20 I've forgotten") {
    let old = player.library.filter(t => t.days_since_played > 90)
    player.replace(old.shuffle().take(20).sort_by(t => t.bpm))
}
```

| | |
|---|---|
| `player.on(:track) { \|t\| }` | Also `:play`, `:pause`, `:beat`, `:finished` and `:start` |
| `player.key("shift+b") { }`, `player.button("Name") { }` | New keys and menu entries |
| `player.now`, `player.list`, `player.library`, `player.time`, `player.left`, `player.playing`, `player.volume`, `player.speed`, `player.hour`, `player.weekday`, `player.bass`, `player.level` | What's going on |
| `play()`, `pause()`, `next()`, `previous()`, `blend(secs)`, `seek(s)`, `set_volume(0..1)`, `set_speed(x)`, `shuffle(on)`, `sleep(minutes)`, `queue(tracks)`, `replace(tracks)`, `eq(name)`, `look(theme)`, `visual(name)`, `toast(text)`, `after(time) { }` | All on `player` |
| `store.get(name, or)`, `store.set(name, value)` | Remembers between visits |

A track has `title`, `artist`, `album`, `genre`, `year`, `bpm`, `length`, `plays`, `source`, `video`, `live`, `link`, `days_since_added` and `days_since_played`, and can `play()`, `play_next()`, `queue()` and `keep()`.

A plug-in can't read files, see your passwords or use the internet.
