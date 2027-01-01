package web

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os/exec"
	"path"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Edx-X11/EDX-Player/internal/torrent"
)

// oldConn turns the "ICY 200 OK" that older radio servers answer with into ordinary HTTP.
type oldConn struct {
	net.Conn
	r     *bufio.Reader
	first bool
}

func (c *oldConn) Read(b []byte) (int, error) {
	if c.first {
		c.first = false
		if p, _ := c.r.Peek(4); string(p) == "ICY " {
			c.r.Discard(4)
			c.r = bufio.NewReader(io.MultiReader(strings.NewReader("HTTP/1.0 "), c.r))
		}
	}
	return c.r.Read(b)
}

var far = &http.Client{Transport: &http.Transport{
	Proxy: http.ProxyFromEnvironment, ResponseHeaderTimeout: 25 * time.Second, TLSHandshakeTimeout: 15 * time.Second, IdleConnTimeout: 30 * time.Second, DisableCompression: true,
	DialContext: func(ctx context.Context, n, a string) (net.Conn, error) {
		c, err := (&net.Dialer{Timeout: 15 * time.Second}).DialContext(ctx, n, a)
		if err != nil || strings.HasSuffix(a, ":443") {
			return c, err
		}
		return &oldConn{c, bufio.NewReader(c), true}, nil
	}}}

var headers sync.Map // for addresses yt-dlp gave: what to send with them

func web(u string) bool {
	x, err := url.Parse(u)
	return err == nil && (x.Scheme == "http" || x.Scheme == "https") && x.Host != ""
}

var uri = regexp.MustCompile(`URI="([^"]+)"`)

// stream carries a sound or video from the web. Coming from here, the equaliser and the visualisers can hear it; the
// browser doesn't allow that for other sites. On the way it takes out the song names that radio stations mix in.
func (s *Server) stream(w http.ResponseWriter, r *http.Request) {
	u := r.URL.Query().Get("u")
	for hop := 0; ; hop++ {
		if !web(u) || hop > 3 {
			http.Error(w, "That address can't be played.", http.StatusBadRequest)
			return
		}
		q, err := http.NewRequestWithContext(r.Context(), "GET", u, nil)
		if err != nil {
			http.Error(w, "That address can't be played.", http.StatusBadRequest)
			return
		}
		q.Header.Set("User-Agent", "EDX-Player/"+s.Info.Version)
		q.Header.Set("Icy-MetaData", "1")
		if h, ok := headers.Load(u); ok {
			for k, v := range h.(map[string]string) {
				q.Header.Set(k, v)
			}
		}
		if g := r.Header.Get("Range"); g != "" {
			q.Header.Set("Range", g)
		}
		c := far
		if StandIn != "" && (among(q.URL, keepers) || among(q.URL, libraries) || strings.HasSuffix(q.URL.Host, ".apple.com")) {
			c = &http.Client{Transport: instead{}}
		}
		a, err := c.Do(q)
		if err != nil {
			http.Error(w, "That address didn't answer.", http.StatusBadGateway)
			return
		}
		ct := strings.ToLower(strings.TrimSpace(strings.Split(a.Header.Get("Content-Type"), ";")[0]))
		ext := strings.ToLower(path.Ext(a.Request.URL.Path))
		if strings.Contains(ct, "mpegurl") || strings.Contains(ct, "scpls") || ext == ".m3u8" || ext == ".m3u" || ext == ".pls" {
			b, _ := io.ReadAll(io.LimitReader(a.Body, 2<<20))
			a.Body.Close()
			if bytes.Contains(b, []byte("#EXT-X-")) { // HLS: everything it names comes through here too
				full := func(x string) string {
					v, err := a.Request.URL.Parse(x)
					if err != nil {
						return x
					}
					return "/stream?u=" + url.QueryEscape(v.String())
				}
				ls := strings.Split(string(b), "\n")
				for i, l := range ls {
					l = strings.TrimSpace(l)
					if l != "" && l[0] != '#' {
						l = full(l)
					} else {
						l = uri.ReplaceAllStringFunc(l, func(m string) string { return `URI="` + full(uri.FindStringSubmatch(m)[1]) + `"` })
					}
					ls[i] = l
				}
				w.Header().Set("Content-Type", "application/vnd.apple.mpegurl")
				io.WriteString(w, strings.Join(ls, "\n"))
				return
			}
			next := ""
			for _, l := range strings.Split(string(b), "\n") { // a radio station's list: take the first address
				l = strings.TrimSpace(l)
				if k, v, ok := strings.Cut(l, "="); ok && strings.HasPrefix(strings.ToLower(k), "file") {
					l = v
				}
				if web(l) {
					next = l
					break
				}
			}
			u = next
			continue
		}
		defer a.Body.Close()
		h := w.Header()
		if !strings.HasPrefix(ct, "audio/") && !strings.HasPrefix(ct, "video/") && ct != "application/ogg" {
			if k := kinds[ext]; k != "" {
				ct = k
			} else if strings.HasPrefix(ct, "text/") || ct == "application/json" {
				http.Error(w, "That's a web page, not something to play.", http.StatusUnsupportedMediaType)
				return
			} else {
				ct = "application/octet-stream"
			}
		}
		if ct == "audio/aacp" {
			ct = "audio/aac"
		}
		h.Set("Content-Type", ct)
		h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
		for _, k := range []string{"Content-Range", "Accept-Ranges"} {
			if v := a.Header.Get(k); v != "" {
				h.Set(k, v)
			}
		}
		every, _ := strconv.Atoi(a.Header.Get("Icy-Metaint"))
		if every <= 0 {
			if a.ContentLength >= 0 {
				h.Set("Content-Length", strconv.FormatInt(a.ContentLength, 10))
			}
			w.WriteHeader(a.StatusCode)
			pour(w, a.Body)
			return
		}
		w.WriteHeader(http.StatusOK)
		pour(w, &icy{r: bufio.NewReaderSize(a.Body, 32<<10), every: every, left: every, heard: func(t string) { s.tell("icy", map[string]string{"url": r.URL.Query().Get("u"), "title": t}) }})
		return
	}
}

// pour copies as it arrives, so live sound isn't held back.
func pour(w http.ResponseWriter, r io.Reader) {
	f, _ := w.(http.Flusher)
	b := make([]byte, 32<<10)
	for {
		n, err := r.Read(b)
		if n > 0 {
			if _, e := w.Write(b[:n]); e != nil {
				return
			}
			if f != nil {
				f.Flush()
			}
		}
		if err != nil {
			return
		}
	}
}

// icy splits a radio stream into its sound and the song names tucked between.
type icy struct {
	r           *bufio.Reader
	every, left int
	last        string
	heard       func(string)
}

func (c *icy) Read(b []byte) (int, error) {
	if c.left == 0 {
		n, err := c.r.ReadByte()
		if err != nil {
			return 0, err
		}
		m := make([]byte, int(n)*16)
		if _, err := io.ReadFull(c.r, m); err != nil {
			return 0, err
		}
		t := string(bytes.TrimRight(m, "\x00"))
		if _, x, ok := strings.Cut(t, "StreamTitle='"); ok {
			if i := strings.Index(x, "';"); i >= 0 {
				x = x[:i]
			} else {
				x = strings.TrimSuffix(x, "'")
			}
			if x = latin(x); x != c.last {
				c.last = x
				c.heard(x)
			}
		}
		c.left = c.every
	}
	n, err := c.r.Read(b[:min(len(b), c.left)])
	c.left -= n
	return n, err
}

// latin reads names from stations that don't use UTF-8.
func latin(s string) string {
	if strings.ToValidUTF8(s, "") == s {
		return s
	}
	r := make([]rune, len(s))
	for i := range len(s) {
		r[i] = rune(s[i])
	}
	return string(r)
}

// input works out what ffmpeg should read: a library file, a web address or a file in a torrent.
func (s *Server) input(p, u string) (args []string, err error) {
	switch {
	case strings.HasPrefix(u, "/torrent/"):
		b := make([]byte, 16)
		rand.Read(b)
		k := hex.EncodeToString(b)
		passes.Store(k, u)
		time.AfterFunc(6*time.Hour, func() { passes.Delete(k) })
		return []string{"-protocol_whitelist", "http,tcp", "-i", "http://" + s.host + u + "?pass=" + k}, nil
	case u != "":
		if !web(u) {
			return nil, errors.New("that address can't be played")
		}
		if h, ok := headers.Load(u); ok {
			var x strings.Builder
			for k, v := range h.(map[string]string) {
				x.WriteString(k + ": " + strings.NewReplacer("\r", "", "\n", "").Replace(v) + "\r\n")
			}
			args = append(args, "-headers", x.String())
		}
		return append(args, "-protocol_whitelist", "http,https,tcp,tls,crypto,hls,httpproxy", "-i", u), nil
	}
	f, err := s.real(p)
	return []string{"-protocol_whitelist", "file", "-i", "file:" + f}, err
}

var passes sync.Map

type stream struct {
	Kind string `json:"codec_type"`
	Name string `json:"codec_name"`
	W    int    `json:"width"`
	H    int    `json:"height"`
	Tags struct {
		Lang  string `json:"language"`
		Title string `json:"title"`
	} `json:"tags"`
	Disp struct {
		Pic int `json:"attached_pic"`
	} `json:"disposition"`
}

type probed struct {
	Streams []stream `json:"streams"`
	Format  struct {
		Duration string            `json:"duration"`
		Tags     map[string]string `json:"tags"`
	} `json:"format"`
}

func (s *Server) look(ctx context.Context, p, u string) (*probed, error) {
	if !s.Info.FFmpeg {
		return nil, errors.New("this format needs ffmpeg, which isn't installed. Get it from ffmpeg.org or your package manager, then open EDX Player again")
	}
	in, err := s.input(p, u)
	if err != nil {
		return nil, err
	}
	ctx, stop := context.WithTimeout(ctx, 60*time.Second)
	defer stop()
	c := exec.CommandContext(ctx, s.bins["ffprobe"], append([]string{"-v", "error", "-of", "json", "-show_format", "-show_streams"}, in...)...)
	quiet(c)
	b, err := c.Output()
	var v probed
	if err != nil || json.Unmarshal(b, &v) != nil || len(v.Streams) == 0 {
		return nil, errors.New("ffmpeg couldn't make sense of that file")
	}
	return &v, nil
}

func (s *Server) probe(ctx context.Context, p, u string) (any, error) {
	v, err := s.look(ctx, p, u)
	if err != nil {
		return nil, err
	}
	d, _ := strconv.ParseFloat(v.Format.Duration, 64)
	video, subs, n := false, []map[string]any{}, 0
	for _, x := range v.Streams {
		if x.Kind == "video" && x.Disp.Pic == 0 {
			video = true
		}
		if x.Kind == "subtitle" {
			if x.Name == "subrip" || x.Name == "ass" || x.Name == "ssa" || x.Name == "webvtt" || x.Name == "mov_text" || x.Name == "text" {
				subs = append(subs, map[string]any{"n": n, "lang": x.Tags.Lang, "title": x.Tags.Title})
			}
			n++
		}
	}
	return map[string]any{"duration": d, "video": video, "subs": subs, "tags": v.Format.Tags}, nil
}

// convert turns a format browsers can't play into one they can, as it plays. What's already fine inside is left as it is.
func (s *Server) convert(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	p, u := q.Get("p"), q.Get("u")
	v, err := s.look(r.Context(), p, u)
	if err != nil {
		http.Error(w, sentence(err.Error()), http.StatusUnprocessableEntity)
		return
	}
	in, err := s.input(p, u)
	if err != nil {
		http.Error(w, sentence(err.Error()), http.StatusNotFound)
		return
	}
	args := []string{"-v", "error", "-nostdin"}
	if t, err := strconv.ParseFloat(q.Get("t"), 64); err == nil && t > 0 {
		args = append(args, "-ss", strconv.FormatFloat(t, 'f', 3, 64))
	}
	args = append(args, in...)
	if n := q.Get("sub"); n != "" {
		if _, err := strconv.Atoi(n); err != nil {
			http.Error(w, "No.", http.StatusBadRequest)
			return
		}
		args = append(args, "-map", "0:s:"+n, "-f", "webvtt", "-")
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	} else {
		vc, ac := "", ""
		for _, x := range v.Streams {
			if x.Kind == "video" && x.Disp.Pic == 0 && vc == "" {
				vc = x.Name
			}
			if x.Kind == "audio" && ac == "" {
				ac = x.Name
			}
		}
		has := func(x string, l ...string) bool {
			for _, y := range l {
				if x == y {
					return true
				}
			}
			return false
		}
		if q.Get("f") == "webm" {
			if vc != "" {
				args = append(args, "-map", "0:v:0", "-c:v")
				if has(vc, "vp8", "vp9", "av1") {
					args = append(args, "copy")
				} else {
					args = append(args, "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "3M", "-crf", "14", "-vf", "scale='min(1280,iw)':-2", "-pix_fmt", "yuv420p", "-g", "60")
				}
			}
			args = append(args, "-map", "0:a:0?", "-c:a", "libopus", "-b:a", "160k", "-ac", "2", "-f", "webm", "-")
			w.Header().Set("Content-Type", "video/webm")
		} else {
			if vc != "" {
				args = append(args, "-map", "0:v:0", "-c:v")
				if vc == "h264" {
					args = append(args, "copy")
				} else {
					args = append(args, "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-g", "60")
				}
			}
			args = append(args, "-map", "0:a:0?", "-c:a")
			if ac == "aac" {
				args = append(args, "copy", "-bsf:a", "aac_adtstoasc")
			} else {
				args = append(args, "aac", "-b:a", "256k", "-ac", "2")
			}
			args = append(args, "-movflags", "frag_keyframe+empty_moov+default_base_moof", "-f", "mp4", "-")
			w.Header().Set("Content-Type", "video/mp4")
		}
	}
	select { // no more than three at once
	case s.running <- true:
	case <-r.Context().Done():
		return
	}
	defer func() { <-s.running }()
	c := exec.CommandContext(r.Context(), s.bins["ffmpeg"], args...)
	quiet(c)
	c.WaitDelay = 2 * time.Second
	o, err := c.StdoutPipe()
	if err != nil || c.Start() != nil {
		http.Error(w, "Ffmpeg couldn't be started.", http.StatusInternalServerError)
		return
	}
	pour(w, o)
	c.Process.Kill()
	c.Wait()
}

// resolve asks yt-dlp, if the person installed it and turned it on, what a page's sound or video really is.
func (s *Server) resolve(ctx context.Context, u string) (any, error) {
	if s.bins["yt-dlp"] == "" {
		return nil, errors.New("yt-dlp isn't installed on this computer")
	}
	if !web(u) {
		return nil, errors.New("that isn't a web address")
	}
	ctx, stop := context.WithTimeout(ctx, 90*time.Second)
	defer stop()
	c := exec.CommandContext(ctx, s.bins["yt-dlp"], "--ignore-config", "--no-warnings", "--no-playlist", "-J", "-f", "b[protocol^=http]/ba[protocol^=http]/b/ba", "--", u)
	quiet(c)
	s.helpers(c)
	var bad bytes.Buffer
	c.Stderr = &bad
	b, err := c.Output()
	var v struct {
		URL      string            `json:"url"`
		Title    string            `json:"title"`
		Uploader string            `json:"uploader"`
		Thumb    string            `json:"thumbnail"`
		Duration float64           `json:"duration"`
		Live     bool              `json:"is_live"`
		VCodec   string            `json:"vcodec"`
		Headers  map[string]string `json:"http_headers"`
	}
	if err != nil || json.Unmarshal(b, &v) != nil || !web(v.URL) {
		l := strings.TrimSpace(strings.TrimPrefix(strings.Split(bad.String()+"\n", "\n")[0], "ERROR:"))
		return nil, errors.New("yt-dlp couldn't open that. " + l[:min(len(l), 300)])
	}
	if len(v.Headers) > 0 {
		headers.Store(v.URL, v.Headers)
	}
	return map[string]any{"url": v.URL, "title": v.Title, "artist": v.Uploader, "art": v.Thumb, "duration": v.Duration, "live": v.Live, "video": v.VCodec != "none" && v.VCodec != ""}, nil
}

// search looks through YouTube or SoundCloud with yt-dlp, if the person turned it on. It only brings back names and
// addresses: what's found plays in the site's own player.
func (s *Server) search(ctx context.Context, where, text string) (any, error) {
	p := map[string]string{"youtube": "ytsearch20:", "soundcloud": "scsearch20:"}[where]
	if text = strings.TrimSpace(text); p == "" || text == "" || len(text) > 300 {
		return nil, errors.New("there's nothing to look for")
	}
	if s.bins["yt-dlp"] == "" {
		return nil, errors.New("yt-dlp isn't installed on this computer")
	}
	ctx, stop := context.WithTimeout(ctx, 60*time.Second)
	defer stop()
	c := exec.CommandContext(ctx, s.bins["yt-dlp"], "--ignore-config", "--no-warnings", "--flat-playlist", "-J", "--", p+text)
	quiet(c)
	b, err := c.Output()
	var v struct {
		Entries []struct {
			ID       string  `json:"id"`
			URL      string  `json:"url"`
			Page     string  `json:"webpage_url"`
			Title    string  `json:"title"`
			Uploader string  `json:"uploader"`
			Channel  string  `json:"channel"`
			Duration float64 `json:"duration"`
		} `json:"entries"`
	}
	if err != nil || json.Unmarshal(b, &v) != nil {
		return nil, errors.New("yt-dlp couldn't search there just now")
	}
	out := []map[string]any{}
	for _, e := range v.Entries {
		u, by := e.Page, e.Uploader
		if u == "" {
			u = e.URL
		}
		if by == "" {
			by = e.Channel
		}
		if e.Title != "" {
			out = append(out, map[string]any{"id": e.ID, "url": u, "title": e.Title, "artist": by, "dur": e.Duration})
		}
	}
	return out, nil
}

// engine starts BitTorrent the first time it's wanted, and not before.
func (s *Server) engine() (*torrent.Client, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.swarm == nil {
		c, err := torrent.New(s.Dir + "/torrents")
		if err != nil {
			return nil, err
		}
		c.Local = Local
		s.swarm = c
	}
	return s.swarm, nil
}

// Local lets the tests share torrents with themselves.
var Local bool

func (s *Server) torrentAdd(x string) (any, error) {
	c, err := s.engine()
	if err != nil {
		return nil, err
	}
	var t *torrent.Torrent
	if b, ok := strings.CutPrefix(x, "base64:"); ok {
		raw, err := base64.StdEncoding.DecodeString(b)
		if err != nil {
			return nil, errors.New("that isn't a valid torrent")
		}
		if t, err = c.Torrent(raw); err != nil {
			return nil, err
		}
	} else if t, err = c.Magnet(x); err != nil {
		return nil, err
	}
	if err := t.Wait(75 * time.Second); err != nil {
		return nil, err
	}
	st := t.State()
	fs := []map[string]any{}
	for i, f := range st.Files {
		if k := kinds[strings.ToLower(path.Ext(f.Path))]; k != "" {
			fs = append(fs, map[string]any{"url": fmt.Sprintf("/torrent/%s/%d", st.Hash, i), "path": f.Path, "size": f.Length, "type": k})
		}
	}
	if len(fs) == 0 {
		c.Forget(t, true)
		return nil, errors.New("there's no sound or video in that torrent")
	}
	return map[string]any{"hash": st.Hash, "name": st.Name, "files": fs}, nil
}

func (s *Server) swarmState() any {
	s.mu.Lock()
	c := s.swarm
	s.mu.Unlock()
	out := []torrent.State{}
	if c != nil {
		for _, t := range c.All() {
			x := t.State()
			x.Files = nil
			out = append(out, x)
		}
	}
	return out
}

func (s *Server) torrentStop(h string, files bool) error {
	c, err := s.engine()
	if err != nil {
		return err
	}
	if t := c.Get(h); t != nil {
		c.Forget(t, files)
	}
	return nil
}

// piece serves a file from a torrent while it's still arriving.
func (s *Server) piece(w http.ResponseWriter, r *http.Request) {
	h, i, _ := strings.Cut(strings.TrimPrefix(r.URL.Path, "/torrent/"), "/")
	n, err := strconv.Atoi(i)
	c, e2 := s.engine()
	if err != nil || e2 != nil {
		http.NotFound(w, r)
		return
	}
	t := c.Get(h)
	if t == nil {
		if t, err = c.Magnet("magnet:?xt=urn:btih:" + h); err != nil || t.Wait(60*time.Second) != nil { // from a saved list
			http.Error(w, "Nobody sharing that torrent answered.", http.StatusGatewayTimeout)
			return
		}
	}
	f, err := t.Open(r.Context(), n)
	if err != nil {
		http.Error(w, sentence(err.Error()), http.StatusNotFound)
		return
	}
	defer f.Close()
	k := kinds[strings.ToLower(path.Ext(t.Files[n].Path))]
	if k == "" {
		k = "application/octet-stream"
	}
	w.Header().Set("Content-Type", k)
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	short(r)
	http.ServeContent(w, r, "", time.Time{}, f)
}
