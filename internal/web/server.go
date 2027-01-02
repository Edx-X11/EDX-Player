// Package web serves the player's page to this device only, and lends it what a page can't do by itself: reading music
// folders, carrying radio, streaming torrents, converting odd formats and talking to Discord.
package web

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Edx-X11/EDX-Player/internal/store"
	"github.com/Edx-X11/EDX-Player/internal/torrent"
	"github.com/Edx-X11/EDX-Player/internal/ws"
	pages "github.com/Edx-X11/EDX-Player/web"
)

type Info struct {
	Version  string `json:"version"`
	Platform string `json:"platform"`
	Arch     string `json:"arch"`
	Key      string `json:"key"`    // where the storage key is kept
	FFmpeg   bool   `json:"ffmpeg"` // helpers found on this computer
	YtDlp    bool   `json:"ytdlp"`
}

type note struct {
	Op   string `json:"op"`
	Data any    `json:"data,omitempty"`
}

type Server struct {
	S     *store.Store
	Info  Info
	Token string
	Dir   string
	Open  func(string) error
	Show  func()

	host    string
	mu      sync.Mutex
	pages   map[*ws.Conn]bool
	seen    bool
	left    time.Time
	links   []string
	roots   []string // folders in the library
	single  map[string]bool
	swarm   *torrent.Client
	discord *discord
	vrchat  vrchat
	bins    map[string]string
	running chan bool
	putMu   sync.Mutex
	puts    map[string]*coming
}

func New(st *store.Store, dir string, info Info) *Server {
	b := make([]byte, 24)
	rand.Read(b)
	info.Platform, info.Arch = runtime.GOOS, runtime.GOARCH
	s := &Server{S: st, Info: info, Dir: dir, Token: hex.EncodeToString(b), pages: map[*ws.Conn]bool{}, single: map[string]bool{}, left: time.Now(), discord: &discord{}, running: make(chan bool, 3), puts: map[string]*coming{}}
	s.bins = map[string]string{"ffmpeg": find("ffmpeg"), "ffprobe": find("ffprobe"), "yt-dlp": find("yt-dlp"), "deno": find("deno")}
	s.Info.FFmpeg, s.Info.YtDlp = s.bins["ffmpeg"] != "" && s.bins["ffprobe"] != "", s.bins["yt-dlp"] != ""
	if b, err := st.Read("roots"); err == nil {
		json.Unmarshal(b, &s.roots)
	}
	return s
}

// Start listens on this device only. Keeping the same port keeps what the browser remembers.
func (s *Server) Start(addr string) error {
	l, err := net.Listen("tcp4", addr)
	if err != nil {
		return err
	}
	s.host = l.Addr().String()
	go (&http.Server{Handler: s, ReadHeaderTimeout: 10 * time.Second}).Serve(l)
	return nil
}

// Wake listens again if the system closed our port, as phones do to apps that sleep.
func (s *Server) Wake() {
	if c, err := net.DialTimeout("tcp4", s.host, time.Second); err == nil {
		c.Close()
		return
	}
	s.Start(s.host)
}

// Always puts folders in the library that the person didn't have to choose.
func (s *Server) Always(l []string) {
	if len(l) > 0 { // iPhones move an app's folder when it's updated
		s.mu.Lock()
		s.roots = slices.DeleteFunc(s.roots, func(p string) bool { _, err := os.Stat(p); return err != nil })
		s.mu.Unlock()
	}
	for _, p := range l {
		os.MkdirAll(p, 0o755)
		s.root(p, true)
	}
}

func (s *Server) Address() string { return s.host }
func (s *Server) URL() string     { return "http://" + s.host + "/?k=" + s.Token }

func (s *Server) Close() {
	s.putMu.Lock()
	for k := range s.puts {
		s.putOff(k)
	}
	s.putMu.Unlock()
	s.discord.close()
	s.mu.Lock()
	c := s.swarm
	s.mu.Unlock()
	if c != nil {
		c.Close()
	}
}

// Alone tells how long no window has been open.
func (s *Server) Alone() time.Duration {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.pages) > 0 {
		return 0
	}
	return time.Since(s.left)
}

// Seen tells if a window has ever been open.
func (s *Server) Seen() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.seen
}

func (s *Server) tell(op string, data any) bool {
	b, _ := json.Marshal(note{op, data})
	s.mu.Lock()
	var to []*ws.Conn
	for p := range s.pages {
		to = append(to, p)
	}
	s.mu.Unlock()
	for _, p := range to {
		p.Write(b)
	}
	return len(to) > 0
}

// Link hands a file or a link to the window, now or when it opens.
func (s *Server) Link(u string) {
	if filepath.IsAbs(u) {
		s.allow(u)
	}
	if !s.tell("link", u) {
		s.mu.Lock()
		s.links = append(s.links, u)
		s.mu.Unlock()
	}
}

// What the page may reach. Spotify's own script is the only one from elsewhere, and it's only loaded once Spotify is connected.
const policy = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval' https://sdk.scdn.co; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; media-src 'self' data: blob: https: http:; connect-src 'self' ws: wss: blob: https:; frame-src https://www.youtube-nocookie.com https://www.youtube.com https://w.soundcloud.com https://player-widget.mixcloud.com https://sdk.scdn.co; manifest-src 'self'; worker-src 'self' blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"

func (s *Server) cookie() string {
	_, port, _ := strings.Cut(s.host, ":")
	return "edx_player_" + port
}

func same(a, b string) bool { return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1 }

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin") // YouTube's player won't start without knowing who's asking
	h.Set("Content-Security-Policy", policy)
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("Cache-Control", "no-store")
	if r.Host != s.host { // a website whose name was pointed at this computer
		http.Error(w, "This is EDX Player, and it only answers to itself.", http.StatusForbidden)
		return
	}
	static := http.FileServer(http.FS(fs.FS(pages.Files)))
	if r.Method == "GET" && (r.URL.Path == "/back.html" || r.URL.Path == "/back.js") { // where Spotify's sign-in comes back to. It holds nothing, and hands the code to the window that asked
		static.ServeHTTP(w, r)
		return
	}
	if k := r.URL.Query().Get("k"); r.URL.Path == "/" && k != "" {
		if !same(k, s.Token) {
			http.Error(w, "That link has expired. Open EDX Player again.", http.StatusForbidden)
			return
		}
		http.SetCookie(w, &http.Cookie{Name: s.cookie(), Value: s.Token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode})
		http.Redirect(w, r, "/", http.StatusSeeOther)
		return
	}
	if k := r.URL.Query().Get("pass"); k != "" && (r.Method == "GET" || r.Method == "HEAD") { // ffmpeg, reading the one file it was given
		if p, ok := passes.Load(k); ok && p == r.URL.Path {
			s.piece(w, r)
			return
		}
	}
	c, err := r.Cookie(s.cookie())
	if !(err == nil && same(c.Value, s.Token)) && !same(r.Header.Get("Authorization"), "Bearer "+s.Token) {
		http.Error(w, "Open this from EDX Player itself.", http.StatusForbidden)
		return
	}
	if o := r.Header.Get("Origin"); o != "" && o != "http://"+s.host {
		http.Error(w, "No.", http.StatusForbidden)
		return
	}
	get := r.Method == "GET" || r.Method == "HEAD"
	switch p := r.URL.Path; {
	case p == "/ws":
		s.window(w, r)
	case p == "/file" && get:
		s.file(w, r)
	case p == "/stream" && get:
		s.stream(w, r)
	case p == "/convert" && get:
		s.convert(w, r)
	case strings.HasPrefix(p, "/torrent/") && get:
		s.piece(w, r)
	case p == "/put" && r.Method == "POST":
		s.put(w, r)
	case strings.HasPrefix(p, "/api/"):
		if r.Method != "POST" || r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "No.", http.StatusMethodNotAllowed)
			return
		}
		v, err := s.do(r.Context(), strings.TrimPrefix(p, "/api/"), http.MaxBytesReader(w, r.Body, 64<<20))
		h.Set("Content-Type", "application/json")
		if err != nil {
			w.WriteHeader(http.StatusUnprocessableEntity)
			v = map[string]string{"error": sentence(err.Error())}
		}
		json.NewEncoder(w).Encode(v)
	case get:
		static.ServeHTTP(w, r)
	default:
		http.Error(w, "No.", http.StatusMethodNotAllowed)
	}
}

func sentence(s string) string {
	if s == "" {
		return "Something went wrong."
	}
	s = strings.ToUpper(s[:1]) + s[1:]
	if !strings.ContainsAny(s[len(s)-1:], ".!?") {
		s += "."
	}
	return s
}

type ask struct {
	Key   string             `json:"key"`
	Value json.RawMessage    `json:"value"`
	URL   string             `json:"url"`
	Path  string             `json:"path"`
	Text  string             `json:"text"`
	Flag  bool               `json:"flag"`
	Index int                `json:"index"`
	Form  map[string]string  `json:"form"`
	Play  *presence          `json:"play"`
	Feel  map[string]float64 `json:"feel"`
}

func (s *Server) do(ctx context.Context, name string, body io.Reader) (any, error) {
	var q ask
	if err := json.NewDecoder(body).Decode(&q); err != nil {
		return nil, errors.New("that request didn't make sense, or was too big")
	}
	ok := map[string]bool{"ok": true}
	switch name {
	case "start":
		s.mu.Lock()
		defer s.mu.Unlock()
		l := s.links
		s.links = nil
		return map[string]any{"info": s.Info, "links": l, "roots": s.roots}, nil
	case "load":
		b, err := s.S.Read("kv:" + q.Key)
		if errors.Is(err, store.ErrNone) {
			return nil, nil
		}
		return json.RawMessage(b), err
	case "save":
		return ok, s.S.Write("kv:"+q.Key, q.Value)
	case "open":
		return ok, s.Open(q.URL)
	case "link":
		s.Link(q.URL)
		if s.Alone() > 0 && s.Show != nil {
			s.Show()
		}
		return ok, nil
	case "show":
		if s.Show != nil {
			s.Show()
		}
		return ok, nil
	case "pick":
		return s.pick(ctx, q.Flag)
	case "root":
		return s.root(q.Path, q.Flag)
	case "scan":
		return s.scan()
	case "beside":
		return s.beside(q.Path)
	case "probe":
		return s.probe(ctx, q.Path, q.URL)
	case "resolve":
		return s.resolve(ctx, q.URL)
	case "torrent":
		return s.torrentAdd(q.Text)
	case "swarm":
		return s.swarmState(), nil
	case "torrent-stop":
		return ok, s.torrentStop(q.Key, q.Flag)
	case "torrent-share":
		if c, err := s.engine(); err == nil {
			c.Share = q.Flag
		}
		return ok, nil
	case "discord":
		return ok, s.discord.set(q.Key, q.Play)
	case "vrchat":
		return ok, s.vrchat.say(q.Key, q.Text)
	case "vrchat-feel":
		return ok, s.vrchat.feel(q.Key, q.Flag, q.Feel)
	case "search":
		return s.search(ctx, q.Key, q.Text)
	case "feed":
		return s.feed(ctx, q.URL)
	case "pod-get":
		return ok, s.podGet(q.Key, q.URL)
	case "pod-drop":
		return ok, s.podDrop(q.URL)
	case "pod-kept":
		return s.podKept(), nil
	case "free-look":
		return s.freeLook(ctx, q.URL)
	case "free-get":
		return ok, s.freeGet(q.Key, q.URL, q.Form)
	case "keep":
		return ok, s.save(q.Key, q.URL, q.Text, q.Form)
	case "near":
		return near(), nil
	case "put-end":
		return s.putEnd(q.Key, q.Form)
	case "free-stop":
		s.freeStop(q.Key)
		return ok, nil
	case "lastfm":
		return lastfm(ctx, q.Form)
	}
	return nil, errors.New("there's no such command")
}

func (s *Server) window(w http.ResponseWriter, r *http.Request) {
	c, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	s.mu.Lock()
	s.pages[c], s.seen = true, true
	s.mu.Unlock()
	done := make(chan bool)
	go func() {
		t := time.NewTicker(25 * time.Second)
		defer t.Stop()
		for {
			select {
			case <-done:
				return
			case <-t.C:
				if c.Ping() != nil {
					c.Close()
				}
			}
		}
	}()
	for {
		if _, err := c.Read(); err != nil {
			break
		}
	}
	close(done)
	c.Close()
	s.mu.Lock()
	delete(s.pages, c)
	s.left = time.Now()
	s.mu.Unlock()
}
