// Stand-ins for the tests: a radio station that names its songs the old way, a web page, a torrent with its tracker, a
// WebRTC tracker for rooms, and something listening where Discord would be.   fake PORT FOLDER
package main

import (
	"bytes"
	"crypto/sha1"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Edx-X11/EDX-Player/internal/torrent"
	"github.com/Edx-X11/EDX-Player/internal/ws"
)

var mu sync.Mutex
var heard, osc = []string{}, []string{}

func main() {
	port, dir := os.Args[1], os.Args[2]
	song, err := os.ReadFile(filepath.Join(dir, "01 a.mp3"))
	if err != nil {
		panic(err)
	}
	film, _ := os.ReadFile(filepath.Join(dir, "clip.webm"))
	magnet := seed(film, "http://127.0.0.1:"+port+"/announce")
	go discord(filepath.Join(os.Getenv("XDG_RUNTIME_DIR"), "discord-ipc-0"))

	// VRChat's ears
	if u, err := net.ListenPacket("udp", "127.0.0.1:47813"); err == nil {
		go func() {
			b := make([]byte, 2048)
			for {
				n, _, err := u.ReadFrom(b)
				if err != nil {
					return
				}
				mu.Lock()
				osc = append(osc, string(b[:n]))
				mu.Unlock()
			}
		}()
	}
	http.HandleFunc("/osc", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		json.NewEncoder(w).Encode(osc)
	})

	// the station speaks straight to the socket, because "ICY 200 OK" isn't HTTP
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go station(c, song)
		}
	}()
	http.HandleFunc("/where", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"station": "http://" + l.Addr().String() + "/live", "list": "http://127.0.0.1:" + port + "/list.pls", "magnet": magnet, "song": "http://127.0.0.1:" + port + "/song.mp3"})
	})
	http.HandleFunc("/list.pls", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "audio/x-scpls")
		fmt.Fprintf(w, "[playlist]\nFile1=http://%s/live\nTitle1=Radio Stand-in\n", l.Addr())
	})
	http.HandleFunc("/song.mp3", func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "song.mp3", time.Now(), bytes.NewReader(song))
	})
	http.HandleFunc("/discord", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		json.NewEncoder(w).Encode(heard)
	})
	http.HandleFunc("/announce", func(w http.ResponseWriter, r *http.Request) { // BitTorrent
		p := seeder.Port()
		fmt.Fprintf(w, "d8:intervali60e5:peers6:%se", []byte{127, 0, 0, 1, byte(p >> 8), byte(p)})
	})
	http.HandleFunc("/ws", meet)
	panic(http.ListenAndServe("127.0.0.1:"+port, free(song)))
}

func station(c net.Conn, song []byte) {
	defer c.Close()
	b := make([]byte, 2048)
	c.Read(b)
	const every = 8192
	fmt.Fprintf(c, "ICY 200 OK\r\nicy-name:Radio Stand-in\r\nicy-metaint:%d\r\ncontent-type:audio/mpeg\r\n\r\n", every)
	meta := append([]byte{3}, make([]byte, 48)...)
	copy(meta[1:], "StreamTitle='Test Signal - On The Air';")
	s := song[bytes.Index(song, []byte{0xff, 0xfb}):]
	for i := 0; ; i++ {
		o := i * every % (len(s) - every)
		if _, err := c.Write(s[o : o+every]); err != nil {
			return
		}
		if i == 0 {
			c.Write(meta)
		} else {
			c.Write([]byte{0})
		}
		if i > 12 {
			time.Sleep(300 * time.Millisecond)
		}
	}
}

// free stands in for the free music libraries. The player says which one it meant.
func free(song []byte) http.Handler {
	by := "http://creativecommons.org/licenses/by-nc/4.0/"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		say := func(v any) { w.Header().Set("Content-Type", "application/json"); json.NewEncoder(w).Encode(v) }
		p := r.URL.Path
		switch h := r.Header.Get("X-For"); {
		case h == "":
			http.DefaultServeMux.ServeHTTP(w, r)
		case h == "archive.org" && p == "/advancedsearch.php":
			if strings.Contains(r.URL.Query().Get("q"), "etree") {
				say(map[string]any{"response": map[string]any{"numFound": 1, "docs": []any{map[string]any{"identifier": "loch001", "title": "The Free Folk Live at The Barrowlands on 1999-12-31", "creator": "The Free Folk", "date": "1999-12-31T00:00:00Z"}}}})
				return
			}
			if strings.Contains(r.URL.Query().Get("q"), "nowhere") {
				http.Error(w, "busy", 503)
				return
			}
			say(map[string]any{"response": map[string]any{"numFound": 3, "docs": []any{
				map[string]any{"identifier": "loch001", "title": "Loch Songs", "creator": "The Free Folk", "licenseurl": by, "year": "2009"},
				map[string]any{"identifier": "shut001", "title": "All rights kept", "creator": "Nobody"}}}})
		case h == "archive.org" && p == "/metadata/loch001":
			f := func(n, t, form, src string) map[string]any {
				return map[string]any{"name": n, "title": t, "format": form, "source": src, "size": strconv.Itoa(len(song)), "length": "40.1", "artist": "The Free Folk", "album": "Loch Songs"}
			}
			small := f("01 Bonnie_64kb.mp3", "Bonnie Loch", "64Kbps MP3", "derivative")
			small["original"] = "01 Bonnie.mp3"
			say(map[string]any{"files": []any{f("01 Bonnie.mp3", "01 Bonnie Loch", "VBR MP3", "original"), small, f("02 Astray.mp3", "Loch Astray", "VBR MP3", "original"), f("03 Page.mp3", "Loch Page", "VBR MP3", "original"), f("04 Slow.mp3", "Loch Slow", "VBR MP3", "original"), map[string]any{"name": "cover.jpg", "format": "JPEG"}}})
		case h == "api.audius.co" && strings.HasSuffix(p, "/download"):
			http.Redirect(w, r, "https://node7.example/x/song.mp3", http.StatusFound)
		case h == "ccmixter.org" && p == "/api/query":
			u := func(n, l, tags string) map[string]any {
				return map[string]any{"upload_name": n, "user_real_name": "Remixer", "license_url": l, "upload_tags": tags, "file_page_url": "https://ccmixter.org/files/r/1", "files": []any{map[string]any{"download_url": "https://ccmixter.org/content/r/song.mp3", "file_rawsize": len(song), "file_format_info": map[string]any{"ps": "0:40"}}}}
			}
			say([]any{u("Loch Remix", "http://creativecommons.org/licenses/by/3.0/", ",remix,"), u("Old Licence", "http://creativecommons.org/licenses/sampling+/1.0/", ",remix,"), u("Just a Voice", "http://creativecommons.org/licenses/by/3.0/", ",acappella,")})
		case h == "incompetech.com" && strings.HasSuffix(p, "pieces.json"):
			say([]any{map[string]any{"title": "Loch Piece", "length": "00:00:40", "feel": "Calming", "url": "https://incompetech.com/music/royalty-free/mp3-royaltyfree/Loch%20Piece.mp3", "license": "https://creativecommons.org/licenses/by/4.0/"}, map[string]any{"title": "Elsewhere", "length": "00:00:40", "url": "https://incompetech.com/e.mp3", "license": "https://creativecommons.org/licenses/by/4.0/"}})
		case h == "api.jamendo.com":
			if r.URL.Query().Get("client_id") != "abcd1234" {
				say(map[string]any{"headers": map[string]any{"status": "failed", "error_message": "Your credential is not authorized."}})
				return
			}
			t := func(n string, ok bool) map[string]any {
				return map[string]any{"name": n, "artist_name": "Jam", "duration": 40, "license_ccurl": "http://creativecommons.org/licenses/by-sa/3.0/", "audiodownload": "https://prod-1.storage.jamendo.com/download/track/1/mp32/song.mp3", "audiodownload_allowed": ok, "shareurl": "https://www.jamendo.com/track/1"}
			}
			say(map[string]any{"headers": map[string]any{"status": "success"}, "results": []any{t("Loch Jam", true), t("Only to Hear", false)}})
		case h == "api.audius.co" && p == "/v1/tracks/search" && r.URL.Query().Get("query") == "loch":
			t := func(id, n string, get, paid bool) map[string]any {
				return map[string]any{"id": id, "title": n, "duration": 40, "permalink": "/a/" + id, "user": map[string]any{"name": "Independent"}, "is_downloadable": get, "is_download_gated": paid, "license": "All rights reserved"}
			}
			say(map[string]any{"data": []any{t("Ab3", "Loch Gift", true, false), t("Ab4", "Loch for Sale", true, true), t("Ab5", "Loch to Hear", false, false)}})
		case h == "api.audius.co" && p == "/v1/tracks/search":
			say(map[string]any{"data": []any{map[string]any{"id": "Ab1", "title": "Whole Song", "duration": 40, "bpm": 120, "permalink": "/a/b", "user": map[string]any{"name": "Independent"}}, map[string]any{"id": "Ab2", "title": "Locked", "is_stream_gated": true}}})
		case h == "itunes.apple.com" && p == "/lookup":
			say(map[string]any{"results": []any{map[string]any{"kind": "podcast"}, map[string]any{"kind": "podcast-episode", "trackName": "From Apple's list", "episodeUrl": "http://127.0.0.1:" + os.Args[1] + "/song.mp3?ep=9", "trackTimeMillis": 1500000, "releaseDate": "2026-12-01T06:00:00Z"}}})
		case h == "itunes.apple.com" && strings.Contains(r.URL.RawQuery, "podcast"):
			say(map[string]any{"results": []any{map[string]any{"collectionId": 77, "collectionName": "The Loch Podcast", "artistName": "Morag", "trackCount": 2, "feedUrl": "https://pod.example/feed"}, map[string]any{"collectionId": 78, "collectionName": "No Feed Here", "artistName": "Calum", "trackCount": 1, "feedUrl": "https://gone.example/feed"}}})
		case h == "pod.example":
			w.Header().Set("Content-Type", "application/rss+xml")
			io.WriteString(w, `<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>The Loch Podcast</title><itunes:author>Morag</itunes:author><item><title>Two &amp;amp; a half</title><enclosure url="http://127.0.0.1:`+os.Args[1]+`/song.mp3?ep=2"/><pubDate>Thu, 31 Dec 2026 06:00:00 +0000</pubDate><itunes:duration>40</itunes:duration></item><item><title>One</title><enclosure url="http://127.0.0.1:`+os.Args[1]+`/song.mp3?ep=1"/><pubDate>Thu, 24 Dec 2026 06:00:00 +0000</pubDate><itunes:duration>40</itunes:duration></item></channel></rss>`)
		case h == "itunes.apple.com":
			say(map[string]any{"results": []any{map[string]any{"trackName": "Famous Song", "artistName": "Famous Band", "trackTimeMillis": 238000, "previewUrl": "https://audio-ssl.itunes.apple.com/x.m4a", "artworkUrl100": ""}}})
		case h == "api.mixcloud.com":
			if strings.Contains(r.URL.RawQuery, "loch") {
				http.Error(w, "busy", 503)
				return
			}
			say(map[string]any{"data": []any{map[string]any{"key": "/someone/a-long-mix/", "name": "A Long Mix", "audio_length": 3600, "user": map[string]any{"name": "Someone"}}}})
		case h == "commons.wikimedia.org":
			v := func(n string, d float64) map[string]any {
				return map[string]any{"title": "File:" + n, "index": 1, "videoinfo": []any{map[string]any{"url": "https://upload.wikimedia.org/a/b/song.mp3?utm_source=x", "duration": d, "size": len(song), "descriptionurl": "https://commons.wikimedia.org/x",
					"extmetadata": map[string]any{"Artist": map[string]any{"value": "<a href='x'>Somebody &amp; Kind</a>"}, "LicenseUrl": map[string]any{"value": "http://creativecommons.org/publicdomain/zero/1.0/deed.en"}}}}}
			}
			say(map[string]any{"query": map[string]any{"pages": []any{v("Somebody & Kind - 02 - Loch Commons.mp3", 40), v("Loch, said aloud.mp3", 2)}}})
		case strings.Contains(p, "Slow") && r.Header.Get("Range") == "": // breaks half way, and can be picked up again
			w.Header().Set("Content-Type", "audio/mpeg")
			w.Header().Set("Content-Length", strconv.Itoa(len(song)))
			for o := 0; o < len(song)*2/3; o += 16 << 10 {
				w.Write(song[o:min(len(song), o+16<<10)])
				w.(http.Flusher).Flush()
				time.Sleep(150 * time.Millisecond)
			}
			if !strings.Contains(p, "Slow2") {
				panic(http.ErrAbortHandler)
			}
			<-r.Context().Done()
		case strings.Contains(p, "Slow"):
			w.Header().Set("Content-Type", "audio/mpeg")
			http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(song))
		case strings.Contains(p, "Astray"):
			http.Redirect(w, r, "https://example.com/song.mp3", 302)
		case strings.Contains(p, "Page"):
			w.Header().Set("Content-Type", "audio/mpeg")
			fmt.Fprint(w, "<!doctype html><p>This has moved")
		case strings.Contains(p, "Bonnie") && h == "archive.org":
			http.Redirect(w, r, "https://ia800.us.archive.org/1/items/loch001/01%20Bonnie.mp3", 302)
		default:
			w.Header().Set("Content-Type", "audio/mpeg")
			w.Header().Set("Content-Length", strconv.Itoa(len(song)))
			for o := 0; o < len(song); o += 16 << 10 {
				if _, err := w.Write(song[o:min(len(song), o+16<<10)]); err != nil {
					return
				}
				w.(http.Flusher).Flush()
				if strings.Contains(p, "Slow") {
					time.Sleep(150 * time.Millisecond)
				}
			}
		}
	})
}

var seeder *torrent.Client

func seed(film []byte, tracker string) string {
	const plen = 32 << 10
	var hs bytes.Buffer
	for o := 0; o < len(film); o += plen {
		h := sha1.Sum(film[o:min(o+plen, len(film))])
		hs.Write(h[:])
	}
	info := fmt.Sprintf("d6:lengthi%de4:name9:film.webm12:piece lengthi%de6:pieces%d:%se", len(film), plen, hs.Len(), hs.String())
	h := fmt.Sprintf("%x", sha1.Sum([]byte(info)))
	dir, _ := os.MkdirTemp("", "seed")
	os.MkdirAll(filepath.Join(dir, h), 0o700)
	os.WriteFile(filepath.Join(dir, h, "film.webm"), film, 0o600)
	os.WriteFile(filepath.Join(dir, h+".have"), bytes.Repeat([]byte{1}, hs.Len()/20), 0o600)
	torrent.Bootstrap = nil
	seeder, _ = torrent.New(dir)
	seeder.Local = true
	if _, err := seeder.Torrent([]byte("d4:info" + info + "e")); err != nil {
		panic(err)
	}
	return "magnet:?xt=urn:btih:" + h + "&dn=Film&tr=" + url.QueryEscape(tracker)
}

func discord(path string) {
	os.Remove(path)
	l, err := net.Listen("unix", path)
	if err != nil {
		return
	}
	for {
		c, err := l.Accept()
		if err != nil {
			return
		}
		go func() {
			defer c.Close()
			h := make([]byte, 8)
			for {
				if _, err := io.ReadFull(c, h); err != nil {
					mu.Lock()
					heard = append(heard, "closed")
					mu.Unlock()
					return
				}
				b := make([]byte, binary.LittleEndian.Uint32(h[4:]))
				io.ReadFull(c, b)
				mu.Lock()
				heard = append(heard, string(b))
				mu.Unlock()
				a := []byte(`{"cmd":"DISPATCH","evt":"READY"}`)
				binary.LittleEndian.PutUint32(h, 1)
				binary.LittleEndian.PutUint32(h[4:], uint32(len(a)))
				c.Write(append(append([]byte{}, h...), a...))
			}
		}()
	}
}

var rooms = map[string]map[string]*ws.Conn{}

func meet(w http.ResponseWriter, r *http.Request) {
	c, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	room, me := "", ""
	for {
		b, err := c.Read()
		if err != nil {
			break
		}
		var m struct {
			Hash   string            `json:"info_hash"`
			Me     string            `json:"peer_id"`
			To     string            `json:"to_peer_id"`
			ID     string            `json:"offer_id"`
			Answer json.RawMessage   `json:"answer"`
			Offers []json.RawMessage `json:"offers"`
		}
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		mu.Lock()
		room, me = m.Hash, m.Me
		if rooms[room] == nil {
			rooms[room] = map[string]*ws.Conn{}
		}
		rooms[room][me] = c
		say := func(to *ws.Conn, v map[string]any) {
			v["action"], v["info_hash"], v["peer_id"] = "announce", room, me
			j, _ := json.Marshal(v)
			to.Write(j)
		}
		if m.Answer != nil {
			if to := rooms[room][m.To]; to != nil {
				say(to, map[string]any{"answer": m.Answer, "offer_id": m.ID})
			}
		}
		k := 0
		for id, to := range rooms[room] {
			if id != me && k < len(m.Offers) {
				var o map[string]any
				json.Unmarshal(m.Offers[k], &o)
				say(to, map[string]any{"offer": o["offer"], "offer_id": o["offer_id"]})
				k++
			}
		}
		mu.Unlock()
	}
	mu.Lock()
	delete(rooms[room], me)
	mu.Unlock()
}
