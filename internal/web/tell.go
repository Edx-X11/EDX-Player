package web

import (
	"context"
	"crypto/md5"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

// presence is what friends see: a song with its moving bar, or nothing.
type presence struct {
	Title  string `json:"title"`
	Artist string `json:"artist"`
	Album  string `json:"album"`
	Art    string `json:"art"`
	Start  int64  `json:"start"`
	End    int64  `json:"end"`
	Video  bool   `json:"video"`
	Link   string `json:"link"`
}

// discord talks to the Discord program on this computer, or to Thistledown, which listens in the same place when Discord
// is closed.
type discord struct {
	mu sync.Mutex
	c  io.ReadWriteCloser
	id string
}

var snowflake = regexp.MustCompile(`^[0-9]{15,22}$`)

func frame(op uint32, v any) []byte {
	j, _ := json.Marshal(v)
	b := make([]byte, 8, 8+len(j))
	binary.LittleEndian.PutUint32(b, op)
	binary.LittleEndian.PutUint32(b[4:], uint32(len(j)))
	return append(b, j...)
}

func hearFrame(r io.Reader) ([]byte, error) {
	h := make([]byte, 8)
	if _, err := io.ReadFull(r, h); err != nil {
		return nil, err
	}
	n := binary.LittleEndian.Uint32(h[4:])
	if n > 1<<20 {
		return nil, errors.New("too long")
	}
	b := make([]byte, n)
	_, err := io.ReadFull(r, b)
	return b, err
}

func cut(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > n {
		r = append(r[:n-1], '…')
	}
	if len(r) == 1 { // Discord wants two or more
		r = append(r, ' ')
	}
	return string(r)
}

func (d *discord) close() {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.c != nil {
		d.c.Close()
		d.c = nil
	}
}

func (d *discord) set(id string, p *presence) error {
	if p == nil {
		d.mu.Lock()
		open := d.c != nil
		d.mu.Unlock()
		if open {
			d.close() // it clears what was showing
		}
		return nil
	}
	if !snowflake.MatchString(id) {
		return errors.New("that Discord application ID should be a long number. Make one at discord.com/developers")
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.c != nil && d.id != id {
		d.c.Close()
		d.c = nil
	}
	if d.c == nil {
		c, err := discordPipe()
		if err != nil {
			return errors.New("discord isn't open on this computer")
		}
		c.Write(frame(0, map[string]any{"v": 1, "client_id": id}))
		ready := make(chan error, 1)
		go func() {
			b, err := hearFrame(c)
			if err == nil && !strings.Contains(string(b), "READY") {
				err = errors.New("discord didn't accept that application ID")
			}
			ready <- err
			for err == nil { // keeps the pipe from filling up
				_, err = hearFrame(c)
			}
			d.mu.Lock()
			if d.c == c {
				d.c = nil
			}
			d.mu.Unlock()
			c.Close()
		}()
		d.mu.Unlock()
		select {
		case err = <-ready:
		case <-time.After(5 * time.Second):
			err = errors.New("discord didn't answer")
		}
		d.mu.Lock()
		if err != nil {
			c.Close()
			return err
		}
		d.c, d.id = c, id
	}
	a := map[string]any{"type": 2, "details": cut(p.Title, 128)}
	if p.Video {
		a["type"] = 3
	}
	if p.Artist != "" {
		a["state"] = cut(p.Artist, 128)
	}
	if p.Start > 0 {
		t := map[string]any{"start": p.Start}
		if p.End > p.Start {
			t["end"] = p.End
		}
		a["timestamps"] = t
	}
	if web(p.Art) && len(p.Art) < 300 {
		a["assets"] = map[string]any{"large_image": p.Art, "large_text": cut(p.Album+"  ", 128)}
	}
	if web(p.Link) && len(p.Link) < 500 {
		a["buttons"] = []any{map[string]any{"label": "Open it", "url": p.Link}}
	}
	if _, err := d.c.Write(frame(1, map[string]any{"cmd": "SET_ACTIVITY", "nonce": time.Now().String(), "args": map[string]any{"pid": os.Getpid(), "activity": a}})); err != nil {
		d.c.Close()
		d.c = nil
		return errors.New("discord stopped listening")
	}
	return nil
}

// Lastfm is where scrobbles go.
var Lastfm = "https://ws.audioscrobbler.com/2.0/"

var lastMethods = map[string]bool{"auth.getToken": true, "auth.getSession": true, "track.updateNowPlaying": true, "track.scrobble": true}

// lastfm signs a request the way Last.fm asks and sends it.
func lastfm(ctx context.Context, f map[string]string) (any, error) {
	secret := f["secret"]
	delete(f, "secret")
	if !lastMethods[f["method"]] || f["api_key"] == "" || secret == "" {
		return nil, errors.New("last.fm needs an API key and its secret. Make them at last.fm/api")
	}
	ks := []string{}
	for k := range f {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	var sb strings.Builder
	v := url.Values{}
	for _, k := range ks {
		sb.WriteString(k + f[k])
		v.Set(k, f[k])
	}
	sum := md5.Sum([]byte(sb.String() + secret))
	v.Set("api_sig", hex.EncodeToString(sum[:]))
	v.Set("format", "json")
	ctx, stop := context.WithTimeout(ctx, 20*time.Second)
	defer stop()
	q, _ := http.NewRequestWithContext(ctx, "POST", Lastfm, strings.NewReader(v.Encode()))
	q.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	a, err := far.Do(q)
	if err != nil {
		return nil, errors.New("last.fm didn't answer")
	}
	defer a.Body.Close()
	var out map[string]any
	if json.NewDecoder(io.LimitReader(a.Body, 1<<20)).Decode(&out) != nil {
		return nil, errors.New("last.fm's answer didn't make sense")
	}
	if m, ok := out["message"].(string); ok {
		return nil, errors.New("last.fm said: " + m)
	}
	return out, nil
}
