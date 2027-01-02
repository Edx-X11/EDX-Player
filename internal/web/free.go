package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

// Free music: songs their makers let everyone have. Searches and downloads only go to the places below, and a
// redirect to anywhere else is refused.
var (
	libraries = []string{"archive.org", "commons.wikimedia.org", "api.audius.co", "api.mixcloud.com", "itunes.apple.com", "incompetech.com", "api.jamendo.com"}
	keepers   = []string{".archive.org", "upload.wikimedia.org", "incompetech.com", ".jamendo.com", "api.audius.co"}
	slots     = make(chan bool, 3) // three at a time
	gets      sync.Map             // downloads under way: key -> cancel
	writing   sync.Mutex
	songTypes = map[string]string{"audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/ogg": ".ogg", "application/ogg": ".ogg", "audio/flac": ".flac", "audio/x-flac": ".flac", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/opus": ".opus"}
)

// Phones say where things go themselves.
var DownloadsTo, CreditsIn, Temp string

const most = 600 << 20 // one song

func among(u *url.URL, l []string) bool {
	if u.Scheme != "https" || u.User != nil || (u.Port() != "" && u.Port() != "443") {
		return false
	}
	h := strings.ToLower(u.Hostname())
	for _, x := range l {
		if h == strings.TrimPrefix(x, ".") || (x[0] == '.' && strings.HasSuffix(h, x)) {
			return true
		}
	}
	return false
}

// handed is what Audius passes on to whichever of its many machines has the song.
var handed = regexp.MustCompile(`^https://api\.audius\.co/v1/tracks/\w+/download(\?|$)`)

// StandIn answers for those places in the tests.
var StandIn string

type instead struct{}

func (instead) RoundTrip(r *http.Request) (*http.Response, error) {
	if StandIn == "" {
		return far.Transport.RoundTrip(r)
	}
	q := r.Clone(r.Context())
	q.Header.Set("X-For", r.URL.Host)
	q.URL.Scheme, q.URL.Host, q.Host = "http", StandIn, StandIn
	return far.Transport.RoundTrip(q)
}

func (s *Server) fetch(ctx context.Context, u string, l []string, from int64) (*http.Response, error) {
	x, err := url.Parse(u)
	if err != nil || !among(x, l) {
		return nil, errors.New("that isn't a place EDX Player searches")
	}
	q, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return nil, err
	}
	q.Header.Set("User-Agent", "EDX-Player/"+s.Info.Version+" (+https://github.com/Edx-X11/EDX-Player)")
	if from > 0 {
		q.Header.Set("Range", fmt.Sprintf("bytes=%d-", from))
	}
	c := &http.Client{Transport: instead{}, CheckRedirect: func(r *http.Request, was []*http.Request) error {
		if len(was) > 6 || !(among(r.URL, l) || handed.MatchString(u) && among(r.URL, []string{"." + r.URL.Hostname()}) && strings.Contains(r.URL.Hostname(), ".") && net.ParseIP(r.URL.Hostname()) == nil) {
			return errors.New("it was sent somewhere else")
		}
		return nil
	}}
	a, err := c.Do(q)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New(x.Hostname() + " couldn't be reached")
	}
	if a.StatusCode == http.StatusTooManyRequests {
		a.Body.Close()
		return nil, errors.New(x.Hostname() + " says that's enough for now. Try again in a while")
	}
	if a.StatusCode != http.StatusOK && !(from > 0 && a.StatusCode == http.StatusPartialContent && strings.HasPrefix(a.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", from))) {
		a.Body.Close()
		return nil, fmt.Errorf("%s answered %d", x.Hostname(), a.StatusCode)
	}
	return a, nil
}

func (s *Server) freeLook(ctx context.Context, u string) (any, error) {
	ctx, off := context.WithTimeout(ctx, 30*time.Second)
	defer off()
	a, err := s.fetch(ctx, u, libraries, 0)
	if err != nil {
		return nil, err
	}
	defer a.Body.Close()
	b, err := io.ReadAll(io.LimitReader(a.Body, 12<<20))
	if err != nil || !json.Valid(b) {
		return nil, errors.New(a.Request.URL.Hostname() + " sent something that didn't make sense")
	}
	return json.RawMessage(b), nil
}

var reserved = regexp.MustCompile(`(?i)^(con|prn|aux|nul|com\d|lpt\d)(\.|$)`)

// plain makes a file name every system accepts.
func plain(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`<>:"/\|?*`, r) || r == utf8.RuneError || unicode.In(r, unicode.Cf) {
			return ' '
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	for len(s) > 150 {
		_, n := utf8.DecodeLastRuneInString(s)
		s = s[:len(s)-n]
	}
	s = strings.Trim(s, ". ")
	if s == "" || reserved.MatchString(s) {
		s = "Song " + s
	}
	return strings.TrimSpace(s)
}

// Downloads is where free music goes.
func Downloads() (string, error) {
	if p := os.Getenv("EDX_PLAYER_DOWNLOADS"); p != "" {
		return filepath.Abs(p)
	}
	if DownloadsTo != "" {
		return DownloadsTo, nil
	}
	h, err := os.UserHomeDir()
	return filepath.Join(h, "Music", "EDX Player"), err
}

// move puts a file where it belongs, copying it if that's on another disk.
func move(from, to string) error {
	if os.Rename(from, to) == nil {
		return nil
	}
	a, err := os.Open(from)
	if err != nil {
		return err
	}
	defer a.Close()
	b, err := os.OpenFile(to, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	_, err = io.Copy(b, a)
	if e := b.Close(); err == nil {
		err = e
	}
	if err != nil {
		os.Remove(to)
	}
	return err
}

type got struct {
	Key   string   `json:"key"`
	N     int64    `json:"n"`
	Of    int64    `json:"of"`
	Path  string   `json:"path,omitempty"`
	Error string   `json:"error,omitempty"`
	Gone  bool     `json:"gone,omitempty"`
	Roots []string `json:"roots,omitempty"`
}

// freeGet starts a download. How it's going is told to the window as it happens.
func (s *Server) freeGet(key, u string, f map[string]string) error {
	x, err := url.Parse(u)
	if key == "" || err != nil || !among(x, keepers) {
		return errors.New("that isn't one of the free music libraries")
	}
	return s.job(key, func(ctx context.Context, g *got) (string, error) { return s.bring(ctx, u, f, g) })
}

func (s *Server) job(key string, do func(context.Context, *got) (string, error)) error {
	if key == "" {
		return errors.New("it has no name")
	}
	ctx, off := context.WithCancel(context.Background())
	if _, was := gets.LoadOrStore(key, off); was {
		off()
		return errors.New("that's already on its way")
	}
	go func() {
		defer func() { gets.Delete(key); off() }()
		select {
		case slots <- true:
			defer func() { <-slots }()
		case <-ctx.Done():
			s.tell("free", got{Key: key, Gone: true})
			return
		}
		g := got{Key: key}
		p, err := do(ctx, &g)
		if ctx.Err() != nil {
			g.Gone = true
		} else if err != nil {
			g.Error = sentence(err.Error())
		} else {
			g.Path = p
			s.mu.Lock()
			g.Roots = append([]string{}, s.roots...)
			s.mu.Unlock()
		}
		s.tell("free", g)
	}()
	return nil
}

func (s *Server) freeStop(key string) {
	if f, ok := gets.Load(key); ok {
		f.(context.CancelFunc)()
	}
}

func (s *Server) bring(ctx context.Context, u string, f map[string]string, g *got) (string, error) {
	dir, err := Downloads()
	if err == nil {
		err = os.MkdirAll(dir, 0o755)
	}
	if err != nil {
		return "", errors.New("the folder for downloads couldn't be made")
	}
	a, err := s.fetch(ctx, u, keepers, 0)
	if err != nil {
		return "", err
	}
	defer a.Body.Close()
	ct := strings.ToLower(strings.TrimSpace(strings.Split(a.Header.Get("Content-Type"), ";")[0]))
	ext := songTypes[ct]
	if e := strings.ToLower(path.Ext(a.Request.URL.Path)); ext == "" && strings.HasPrefix(kinds[e], "audio/") {
		ext = e
	}
	if ext == "" {
		return "", errors.New("what came back wasn't a song")
	}
	if g.Of = max(a.ContentLength, 0); g.Of > most {
		return "", errors.New("that's too big to be a song")
	}
	tmp := dir
	if Temp != "" {
		tmp = Temp
	}
	t, err := os.CreateTemp(tmp, ".coming-*")
	if err != nil {
		return "", errors.New("there's no writing to " + dir)
	}
	defer os.Remove(t.Name())
	defer t.Close()
	if err := s.pull(ctx, a, func(n int64) (*http.Response, error) { return s.fetch(ctx, u, keepers, n) }, t, g, most); err != nil {
		return "", err
	}
	if err := t.Close(); err != nil {
		return "", errors.New("it couldn't be written. Is the disk full?")
	}
	os.Chmod(t.Name(), 0o644)
	writing.Lock()
	defer writing.Unlock()
	to, err := s.keep(t.Name(), dir, ext, f)
	if err != nil {
		return "", err
	}
	credits := CreditsIn
	if credits == "" {
		credits = filepath.Join(dir, "Credits.txt")
	}
	if c, err := os.OpenFile(credits, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0o644); err == nil { // most of these licences ask for the maker's name to travel with the song
		line := func(s string) string { return strings.Join(strings.Fields(s), " ") }
		fmt.Fprintf(c, "%s\n  %q by %s\n  %s %s\n  %s\n\n", filepath.Base(to), line(f["title"]), line(f["artist"]), line(f["licence"]), line(f["terms"]), line(f["page"]))
		c.Close()
	}
	return to, nil
}

// pull writes what's coming into t. A line that breaks is picked up where it stopped, by asking more for the rest.
func (s *Server) pull(ctx context.Context, a *http.Response, more func(from int64) (*http.Response, error), t *os.File, g *got, most int64) error {
	defer func() { a.Body.Close() }()
	b, told := make([]byte, 64<<10), time.Time{}
	for try := 0; ; { // a line that breaks is picked up where it stopped
		from, body := g.N, a.Body
		idle := time.AfterFunc(time.Minute, func() { body.Close() })
		err := error(nil)
		for err == nil {
			var n int
			n, err = body.Read(b)
			idle.Reset(time.Minute)
			if g.N == 0 && n > 0 && strings.HasPrefix(http.DetectContentType(b[:n]), "text/") {
				idle.Stop()
				return errors.New("what came back wasn't a song")
			}
			if n > 0 {
				if _, e := t.Write(b[:n]); e != nil {
					idle.Stop()
					return errors.New("it couldn't be written. Is the disk full?")
				}
				if g.N += int64(n); g.N > most {
					idle.Stop()
					return errors.New("that's too big to be a song")
				}
			}
			if time.Since(told) > 250*time.Millisecond {
				told = time.Now()
				s.tell("free", *g)
			}
		}
		idle.Stop()
		body.Close()
		if err == io.EOF && (g.Of == 0 || g.N >= g.Of) {
			break
		}
		if g.N > from {
			try = 0
		}
		for {
			if try++; try > 5 || g.Of == 0 || g.N == 0 || ctx.Err() != nil {
				return errors.New("the connection was lost part way")
			}
			select {
			case <-time.After(time.Duration(try) * 2 * time.Second):
			case <-ctx.Done():
				return ctx.Err()
			}
			n, err := more(g.N)
			if err != nil {
				continue
			}
			if n.StatusCode != http.StatusPartialContent { // it only gives the whole thing, so start again
				if _, err := t.Seek(0, io.SeekStart); err != nil || t.Truncate(0) != nil {
					n.Body.Close()
					return errors.New("it couldn't be written. Is the disk full?")
				}
				g.N = 0
			}
			a = n
			break
		}
	}
	if g.N == 0 || (g.Of > 0 && g.N != g.Of) {
		return errors.New("it stopped before the end")
	}
	return nil
}

// keep names a finished download, puts it in its folder and makes sure the library looks there.
func (s *Server) keep(from, dir, ext string, f map[string]string) (string, error) {
	name := plain(f["title"])
	if f["artist"] != "" {
		name = plain(f["artist"] + " - " + f["title"])
	}
	to := filepath.Join(dir, name+ext)
	for i := 2; ; i++ {
		if _, err := os.Lstat(to); errors.Is(err, os.ErrNotExist) {
			break
		}
		to = filepath.Join(dir, fmt.Sprintf("%s (%d)%s", name, i, ext))
	}
	if err := move(from, to); err != nil {
		return "", errors.New("it couldn't be put in " + dir)
	}
	if _, err := s.real(to); err != nil { // not in the library's folders yet
		if _, err := s.root(dir, true); err != nil {
			return "", err
		}
	}
	return to, nil
}
