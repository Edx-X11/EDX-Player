package web

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
)

// Podcast episodes kept for when there's no internet. They sit in the player's own folder, apart from the music.
const mostPod = 4 << 30

var shelving sync.Mutex

func (s *Server) shelf() string { return filepath.Join(s.Dir, "podcasts") }

type keptPod struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
}

// podIndex says which file holds which address. Only the file's name is kept: phones move the folder when they update.
func (s *Server) podIndex() map[string]string {
	m := map[string]string{}
	if b, err := s.S.Read("podcasts"); err == nil {
		json.Unmarshal(b, &m)
	}
	return m
}

func (s *Server) podSave(m map[string]string) error {
	b, _ := json.Marshal(m)
	return s.S.Write("podcasts", b)
}

// podKept lists the episodes that are really there.
func (s *Server) podKept() map[string]keptPod {
	shelving.Lock()
	defer shelving.Unlock()
	out := map[string]keptPod{}
	for u, n := range s.podIndex() {
		p := filepath.Join(s.shelf(), filepath.Base(n))
		if i, err := os.Stat(p); err == nil && i.Mode().IsRegular() {
			out[u] = keptPod{p, i.Size()}
		}
	}
	return out
}

func (s *Server) podFetch(ctx context.Context, u string, from int64) (*http.Response, error) {
	q, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return nil, err
	}
	q.Header.Set("User-Agent", "EDX-Player/"+s.Info.Version+" (+https://github.com/Edx-X11/EDX-Player)")
	if from > 0 {
		q.Header.Set("Range", fmt.Sprintf("bytes=%d-", from))
	}
	a, err := (&http.Client{Transport: instead{}}).Do(q)
	if err != nil {
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		return nil, errors.New(q.URL.Hostname() + " couldn't be reached")
	}
	if a.StatusCode != http.StatusOK && !(from > 0 && a.StatusCode == http.StatusPartialContent && strings.HasPrefix(a.Header.Get("Content-Range"), fmt.Sprintf("bytes %d-", from))) {
		a.Body.Close()
		return nil, fmt.Errorf("%s answered %d", q.URL.Hostname(), a.StatusCode)
	}
	return a, nil
}

// podGet starts keeping an episode.
func (s *Server) podGet(key, u string) error {
	if !web(u) {
		return errors.New("that isn't a web address")
	}
	return s.job(key, func(ctx context.Context, g *got) (string, error) { return s.podBring(ctx, u, g) })
}

func (s *Server) podBring(ctx context.Context, u string, g *got) (string, error) {
	if err := os.MkdirAll(s.shelf(), 0o700); err != nil {
		return "", errors.New("the folder for podcasts couldn't be made")
	}
	a, err := s.podFetch(ctx, u, 0)
	if err != nil {
		return "", err
	}
	defer a.Body.Close()
	ct := strings.ToLower(strings.TrimSpace(strings.Split(a.Header.Get("Content-Type"), ";")[0]))
	ext := songTypes[ct]
	for _, p := range []string{a.Request.URL.Path, strings.SplitN(u, "?", 2)[0]} {
		if e := strings.ToLower(path.Ext(p)); ext == "" && kinds[e] != "" {
			ext = e
		}
	}
	if ext == "" && ct == "video/mp4" {
		ext = ".mp4"
	}
	if ext == "" {
		return "", errors.New("what came back wasn't an episode")
	}
	if g.Of = max(a.ContentLength, 0); g.Of > mostPod {
		return "", errors.New("that's too big to be an episode")
	}
	t, err := os.CreateTemp(s.shelf(), ".coming-*")
	if err != nil {
		return "", errors.New("there's no writing to the folder for podcasts")
	}
	defer os.Remove(t.Name())
	defer t.Close()
	if err := s.pull(ctx, a, func(n int64) (*http.Response, error) { return s.podFetch(ctx, u, n) }, t, g, mostPod); err != nil {
		return "", err
	}
	if err := t.Close(); err != nil {
		return "", errors.New("it couldn't be written. Is the disk full?")
	}
	h := sha256.Sum256([]byte(u))
	name := hex.EncodeToString(h[:12]) + ext
	shelving.Lock()
	defer shelving.Unlock()
	to := filepath.Join(s.shelf(), name)
	os.Remove(to)
	if err := os.Rename(t.Name(), to); err != nil {
		return "", errors.New("it couldn't be put in the folder for podcasts")
	}
	m := s.podIndex()
	m[u] = name
	return to, s.podSave(m)
}

// podDrop lets an episode go again.
func (s *Server) podDrop(u string) error {
	shelving.Lock()
	defer shelving.Unlock()
	m := s.podIndex()
	n, ok := m[u]
	if !ok {
		return nil
	}
	if err := os.Remove(filepath.Join(s.shelf(), filepath.Base(n))); err != nil && !errors.Is(err, os.ErrNotExist) {
		return errors.New("that episode is in use. Stop it first")
	}
	delete(m, u)
	return s.podSave(m)
}
