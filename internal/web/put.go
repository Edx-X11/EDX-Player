package web

import (
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// Songs sent here from another of your devices. They arrive a piece at a time and go where downloads go.
type coming struct {
	f   *os.File
	n   int64
	at  time.Time
	dir string
}

var putKey = regexp.MustCompile(`^[a-z0-9]{8,40}$`)

const (
	mostPut   = 8 << 30 // one film
	mostPiece = 8 << 20
)

// put takes the next piece of a song. Pieces have to come in order.
func (s *Server) put(w http.ResponseWriter, r *http.Request) {
	key := r.URL.Query().Get("k")
	at, err := strconv.ParseInt(r.URL.Query().Get("at"), 10, 64)
	if r.Header.Get("Content-Type") != "application/octet-stream" || !putKey.MatchString(key) || err != nil {
		http.Error(w, "No.", http.StatusBadRequest)
		return
	}
	s.putMu.Lock()
	defer s.putMu.Unlock()
	for k, c := range s.puts { // whatever stopped arriving half-way
		if time.Since(c.at) > 15*time.Minute {
			s.putOff(k)
		}
	}
	c := s.puts[key]
	if c == nil && at == 0 && len(s.puts) < 4 {
		dir, err := Downloads()
		if err == nil {
			err = os.MkdirAll(dir, 0o755)
		}
		if err == nil {
			tmp := dir
			if Temp != "" { // Android's Music folder only takes finished songs
				tmp = Temp
			}
			var f *os.File
			if f, err = os.CreateTemp(tmp, ".coming-*"); err == nil {
				c = &coming{f: f, dir: dir}
				s.puts[key] = c
			}
		}
		if err != nil {
			http.Error(w, "There's no writing to the folder for downloads.", http.StatusInsufficientStorage)
			return
		}
	}
	if c == nil || c.n != at {
		http.Error(w, "That piece is out of order.", http.StatusConflict)
		return
	}
	n, err := io.Copy(c.f, http.MaxBytesReader(w, r.Body, mostPiece))
	c.n += n
	c.at = time.Now()
	if err != nil || c.n > mostPut {
		s.putOff(key)
		http.Error(w, "It couldn't be written down. Is there room left?", http.StatusInsufficientStorage)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// putOff forgets a song that isn't coming after all. putMu is held.
func (s *Server) putOff(key string) {
	if c := s.puts[key]; c != nil {
		c.f.Close()
		os.Remove(c.f.Name())
		delete(s.puts, key)
	}
}

// putEnd names a song that's all here and says where it is. Without a name it's thrown away.
func (s *Server) putEnd(key string, f map[string]string) (any, error) {
	s.putMu.Lock()
	defer s.putMu.Unlock()
	c := s.puts[key]
	if c == nil {
		return nil, errors.New("that song isn't on its way")
	}
	ext := strings.ToLower(filepath.Ext(f["name"]))
	if f["name"] == "" {
		s.putOff(key)
		return map[string]bool{"ok": true}, nil
	}
	if _, ok := kinds[ext]; !ok || strconv.FormatInt(c.n, 10) != f["size"] {
		s.putOff(key)
		if !ok {
			return nil, errors.New("that isn't a song or a video")
		}
		return nil, errors.New("part of that song is missing")
	}
	at := c.f.Name()
	err := c.f.Close()
	delete(s.puts, key)
	defer os.Remove(at)
	if err != nil {
		return nil, errors.New("it couldn't be written down. Is there room left?")
	}
	os.Chmod(at, 0o644)
	writing.Lock()
	defer writing.Unlock()
	to, err := s.keep(at, c.dir, ext, map[string]string{"title": strings.TrimSuffix(f["name"], filepath.Ext(f["name"]))})
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return map[string]any{"path": to, "roots": s.roots}, nil
}

// near gives this device's addresses on its own network. Browsers hide them behind made-up names, which not every
// phone and router can look up, so two devices in one room could fail to find each other.
func near() []string {
	out := []string{}
	add := func(ip net.IP) {
		if v := ip.To4(); v != nil && v.IsPrivate() && len(out) < 4 && !slices.Contains(out, v.String()) {
			out = append(out, v.String())
		}
	}
	// the one that leads out. Nothing is sent: this only asks the system which way it would go
	if c, err := net.Dial("udp4", "192.0.2.1:9"); err == nil {
		if a, ok := c.LocalAddr().(*net.UDPAddr); ok {
			add(a.IP)
		}
		c.Close()
	}
	l, _ := net.InterfaceAddrs() // phones may not say
	for _, a := range l {
		if n, ok := a.(*net.IPNet); ok {
			add(n.IP)
		}
	}
	return out
}
