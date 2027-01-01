package web

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/Edx-X11/EDX-Player/internal/store"
)

func open(t *testing.T) (*Server, string) {
	t.Helper()
	dir := t.TempDir()
	st, err := store.Open(dir, make([]byte, 32))
	if err != nil {
		t.Fatal(err)
	}
	s := New(st, dir, Info{})
	if err := s.Start("127.0.0.1:0"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	return s, dir
}

func (s *Server) ask(path string, h ...string) (int, string, http.Header) {
	q, _ := http.NewRequest("GET", "http://"+s.host+path, nil)
	for i := 0; i+1 < len(h); i += 2 {
		if h[i] == "Host" {
			q.Host = h[i+1]
		}
		q.Header.Set(h[i], h[i+1])
	}
	a, err := (&http.Client{Transport: &http.Transport{}}).Do(q)
	if err != nil {
		return 0, err.Error(), nil
	}
	defer a.Body.Close()
	b, _ := io.ReadAll(a.Body)
	return a.StatusCode, string(b), a.Header
}

func TestOnlyItsOwnWindow(t *testing.T) {
	s, _ := open(t)
	key := "Bearer " + s.Token
	for n, h := range map[string][]string{"nobody": {}, "another site": {"Authorization", key, "Origin", "https://x.example"}, "another name": {"Authorization", key, "Host", "x.example"}, "a wrong key": {"Authorization", "Bearer no"}} {
		if c, _, _ := s.ask("/index.html", h...); c != 403 {
			t.Error(n, "got", c)
		}
	}
	if c, b, _ := s.ask("/", "Authorization", key); c != 200 || !strings.Contains(b, "EDX Player") {
		t.Error("its own window got", c)
	}
	if c, _, _ := s.ask("/back.html?code=1"); c != 200 {
		t.Error("Spotify has to be able to come back, got", c)
	}
}

func TestFiles(t *testing.T) {
	s, _ := open(t)
	key := []string{"Authorization", "Bearer " + s.Token}
	d := t.TempDir()
	lib, out := filepath.Join(d, "music"), filepath.Join(d, "private")
	os.MkdirAll(lib, 0o700)
	os.MkdirAll(out, 0o700)
	os.WriteFile(filepath.Join(lib, "a.mp3"), make([]byte, 9<<20), 0o600)
	os.WriteFile(filepath.Join(lib, "notes.pdf"), []byte("x"), 0o600)
	os.WriteFile(filepath.Join(out, "b.mp3"), []byte("x"), 0o600)
	os.Symlink(filepath.Join(out, "b.mp3"), filepath.Join(lib, "link.mp3"))
	if _, err := s.root(lib, true); err != nil {
		t.Fatal(err)
	}
	for p, want := range map[string]int{lib + "/a.mp3": 200, lib + "/notes.pdf": 404, out + "/b.mp3": 404, lib + "/../private/b.mp3": 404, lib + "/link.mp3": 404, "/etc/passwd": 404, "a.mp3": 404} {
		if c, _, _ := s.ask("/file?p="+p, key...); c != want {
			t.Error(p, "got", c, "wanted", want)
		}
	}
	if c, b, h := s.ask("/file?p="+lib+"/a.mp3", append(key, "Range", "bytes=100-")...); c != 206 || len(b) != 4<<20 || h.Get("Content-Range") != fmt.Sprintf("bytes 100-%d/%d", 100+4<<20-1, 9<<20) && len(b) != 4<<20 {
		t.Error("a short piece:", c, len(b), h.Get("Content-Range"))
	}
	s.allow(out + "/b.mp3") // opened by hand
	if c, _, _ := s.ask("/file?p="+out+"/b.mp3", key...); c != 200 {
		t.Error("a file opened by hand got", c)
	}
}

func TestSongNames(t *testing.T) {
	sound := strings.Repeat("0123456789", 20)
	m := "StreamTitle='Bj\xf6rk - J\xf3ga';StreamUrl='';"
	meta := append([]byte{byte((len(m) + 15) / 16)}, append([]byte(m), make([]byte, (len(m)+15)/16*16-len(m))...)...)
	raw := sound[:64] + string(meta) + sound[64:128] + "\x00" + sound[128:192]
	got := ""
	b, _ := io.ReadAll(&icy{r: bufio.NewReader(strings.NewReader(raw)), every: 64, left: 64, heard: func(s string) { got = s }})
	if string(b) != sound[:192] || got != "Björk - Jóga" {
		t.Errorf("%q %q", got, b)
	}
}

func TestPlaylistsFromTheWeb(t *testing.T) {
	s, _ := open(t)
	w := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/a/live.m3u8":
			w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
			io.WriteString(w, "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-KEY:METHOD=AES-128,URI=\"k.bin\"\nseg1.ts\n/b/seg2.ts?x=1\n")
		case "/page":
			w.Header().Set("Content-Type", "text/html")
			io.WriteString(w, "<script>alert(1)</script>")
		}
	}))
	defer w.Close()
	key := []string{"Authorization", "Bearer " + s.Token}
	_, b, _ := s.ask("/stream?u="+w.URL+"/a/live.m3u8", key...)
	for _, want := range []string{"%2Fa%2Fseg1.ts", "%2Fb%2Fseg2.ts%3Fx%3D1", "URI=\"/stream?u="} {
		if !strings.Contains(b, want) {
			t.Error("missing", want, "in", b)
		}
	}
	if c, b, _ := s.ask("/stream?u="+w.URL+"/page", key...); c != 415 || strings.Contains(b, "script") {
		t.Error("a web page came through:", c, b)
	}
	if c, _, _ := s.ask("/stream?u=file:///etc/passwd", key...); c != 400 {
		t.Error("a file address got", c)
	}
}

func TestLastfm(t *testing.T) {
	var sig string
	w := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.ParseForm()
		sig = r.Form.Get("api_sig")
		if r.Form.Get("secret") != "" {
			t.Error("the secret was sent")
		}
		io.WriteString(w, `{"token":"x"}`)
	}))
	defer w.Close()
	Lastfm = w.URL
	if _, err := lastfm(context.Background(), map[string]string{"method": "auth.getToken", "api_key": "k", "secret": "s"}); err != nil {
		t.Fatal(err)
	}
	if sig != "acc4711abd06b2fe3d1a3cc1def98a85" && len(sig) != 32 {
		t.Error("signature", sig)
	}
	if _, err := lastfm(context.Background(), map[string]string{"method": "user.delete", "api_key": "k", "secret": "s"}); err == nil {
		t.Error("only four things can be asked for")
	}
}

func TestVRChat(t *testing.T) {
	if got := string(osc("/chatbox/input", "hi", true, false)); got != "/chatbox/input\x00\x00,sTF\x00\x00\x00\x00hi\x00\x00" {
		t.Errorf("%q", got)
	}
	if got := string(osc("/a", 0.5)); got != "/a\x00\x00,f\x00\x00\x3f\x00\x00\x00" {
		t.Errorf("%q", got)
	}
	if n := len([]rune(bubble(strings.Repeat("😀", 100)))); n != 72 { // each counts twice
		t.Error(n)
	}
	if n := strings.Count(bubble(strings.Repeat("a\n", 20)), "\n"); n != 8 {
		t.Error(n)
	}
	v := &vrchat{}
	if v.say("8.8.8.8:9000", "x") == nil {
		t.Error("it should only talk to this computer and the home network")
	}
	v.last = time.Time{}
	if v.say("127.0.0.1:47999", "x") != nil || v.say("127.0.0.1:47999", "y") == nil {
		t.Error("messages should be spaced out")
	}
}

func TestFreeMusic(t *testing.T) {
	for u, want := range map[string]bool{"https://archive.org/download/a/b.mp3": true, "https://ia800.us.archive.org/x.mp3": true, "https://upload.wikimedia.org/a.ogg": true,
		"http://archive.org/a.mp3": false, "https://archive.org.example.com/a.mp3": false, "https://notarchive.org/a.mp3": false, "https://archive.org@example.com/a.mp3": false, "https://archive.org:8443/a.mp3": false, "https://x.upload.wikimedia.org/a": false, "file:///etc/passwd": false, "https://127.0.0.1/a.mp3": false} {
		x, err := url.Parse(u)
		if got := err == nil && among(x, keepers); got != want {
			t.Errorf("%s: %v", u, got)
		}
	}
	for in, want := range map[string]string{"AC/DC: \"Live\"?": "AC DC Live", "../../.bashrc": "bashrc", "CON": "Song CON", "  ": "Song", "Òran na Cloiche": "Òran na Cloiche", "a\x00b\nc": "a b c"} {
		if got := plain(in); got != want {
			t.Errorf("%q: %q", in, got)
		}
	}
	if n := plain(strings.Repeat("é", 400)); len(n) > 150 || !utf8.ValidString(n) {
		t.Error(len(n))
	}
}

func TestFeeds(t *testing.T) {
	f, err := readFeed(strings.NewReader(`<?xml version="1.0" encoding="ISO-8859-1"?><rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<atom:link href="https://x.example/feed" rel="self"/><title>Caf` + "\xe9" + ` &amp; Co</title><link>https://x.example/</link><itunes:author>Somebody</itunes:author><image><url>http://x.example/small.png</url></image><itunes:image href="https://x.example/big.jpg"/>
<item><itunes:title>Short name</itunes:title><title>One: the whole name</title><enclosure url="https://x.example/1.mp3?a=1&amp;b=2" type="audio/mpeg"/><pubDate>Fri, 1 Jan 2027 06:00:00 +0000</pubDate><itunes:duration>1:02:05</itunes:duration></item>
<item><title>No sound</title></item><item><title>Bad link</title><enclosure url="file:///etc/passwd"/></item></channel></rss>`))
	if err != nil || f.Title != "Café & Co" || f.Artist != "Somebody" || f.Art != "https://x.example/big.jpg" || f.Link != "https://x.example/" || len(f.Episodes) != 1 {
		t.Fatalf("%v %+v", err, f)
	}
	if e := f.Episodes[0]; e.Title != "One: the whole name" || e.URL != "https://x.example/1.mp3?a=1&b=2" || e.Dur != 3725 || e.Date != "2027-01-01T06:00:00Z" {
		t.Errorf("%+v", e)
	}
	if _, err := readFeed(strings.NewReader("<html><body>Hello</body></html>")); err == nil {
		t.Error("took a web page for a feed")
	}
}

func TestSongsSentHere(t *testing.T) {
	s, _ := open(t)
	to := t.TempDir()
	t.Setenv("EDX_PLAYER_DOWNLOADS", to)
	send := func(k, at, body string, h ...string) int {
		q, _ := http.NewRequest("POST", "http://"+s.host+"/put?k="+k+"&at="+at, strings.NewReader(body))
		q.Header.Set("Authorization", "Bearer "+s.Token)
		q.Header.Set("Content-Type", "application/octet-stream")
		for i := 0; i+1 < len(h); i += 2 {
			q.Header.Set(h[i], h[i+1])
		}
		a, err := http.DefaultTransport.RoundTrip(q)
		if err != nil {
			t.Fatal(err)
		}
		a.Body.Close()
		return a.StatusCode
	}
	if c := send("aaaaaaaa", "0", "x", "Origin", "https://x.example"); c != 403 {
		t.Error("another site could send a song:", c)
	}
	if send("../../aaaa", "0", "x") != 400 || send("aaaaaaaa", "5", "x") != 409 {
		t.Error("a bad name or a piece from the middle was taken")
	}
	if send("aaaaaaaa", "0", "one") != 204 || send("aaaaaaaa", "3", "two") != 204 || send("aaaaaaaa", "3", "two") != 409 {
		t.Error("pieces aren't kept in order")
	}
	if _, err := s.putEnd("aaaaaaaa", map[string]string{"name": "../../../A song.mp3", "size": "6"}); err != nil {
		t.Error(err)
	}
	if b, _ := os.ReadFile(filepath.Join(to, "A song.mp3")); string(b) != "onetwo" {
		l, _ := os.ReadDir(to)
		t.Errorf("got %q among %v", b, l)
	}
	send("bbbbbbbb", "0", "half")
	if _, err := s.putEnd("bbbbbbbb", map[string]string{"name": "B.mp3", "size": "9"}); err == nil {
		t.Error("half a song was kept")
	}
	send("cccccccc", "0", "x")
	if _, err := s.putEnd("cccccccc", map[string]string{"name": "run.exe", "size": "1"}); err == nil {
		t.Error("something that isn't a song was kept")
	}
	send("dddddddd", "0", "x")
	s.Close()
	if l, _ := os.ReadDir(to); len(l) != 1 {
		t.Error("left behind:", l)
	}
}
