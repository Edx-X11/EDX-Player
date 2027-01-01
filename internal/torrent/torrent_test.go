package torrent

import (
	"bytes"
	"context"
	"crypto/sha1"
	"fmt"
	"io"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"testing"
	"time"
)

// share makes a torrent of two files and a client that already has all of it.
func share(t *testing.T, tracker string) (data []byte, file []byte, c *Client) {
	const plen = 64 << 10
	data = make([]byte, 5<<20+12345)
	rand.New(rand.NewSource(4)).Read(data)
	var hs []byte
	for o := 0; o < len(data); o += plen {
		h := sha1.Sum(data[o:min(o+plen, len(data))])
		hs = append(hs, h[:]...)
	}
	cut := 1<<20 + 77
	info := map[string]any{"name": "A tune", "piece length": plen, "pieces": hs, "files": []any{map[string]any{"length": cut, "path": []any{"one.mp3"}}, map[string]any{"length": len(data) - cut, "path": []any{"..", "two.mp4"}}}}
	file = encode(map[string]any{"announce": tracker, "info": info})
	dir := t.TempDir()
	sum := sha1.Sum(encode(info))
	h := fmt.Sprintf("%x", sum)
	os.MkdirAll(filepath.Join(dir, h, "A tune", "_"), 0o700)
	os.WriteFile(filepath.Join(dir, h, "A tune", "one.mp3"), data[:cut], 0o600)
	os.WriteFile(filepath.Join(dir, h, "A tune", "_", "two.mp4"), data[cut:], 0o600)
	os.WriteFile(filepath.Join(dir, h+".have"), bytes.Repeat([]byte{1}, len(hs)/20), 0o600)
	c, err := New(dir)
	if err != nil {
		t.Fatal(err)
	}
	c.Local = true
	s, err := c.Torrent(file)
	if err != nil {
		t.Fatal(err)
	}
	if s.Left() != 0 {
		t.Fatal("the seed should have everything, but is missing", s.Left())
	}
	return data, file, c
}

func init() { Bootstrap = nil }

func TestMagnetStream(t *testing.T) {

	var seed *Client
	tr := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write(encode(map[string]any{"interval": 60, "peers": []byte{127, 0, 0, 1, byte(seed.port >> 8), byte(seed.port)}}))
	}))
	defer tr.Close()
	data, file, s := share(t, "http://127.0.0.1:1/none")
	seed = s
	defer seed.Close()
	info, _ := raw(file, "info")
	dir := t.TempDir()
	c, _ := New(dir)
	c.Local = true
	m, err := c.Magnet(fmt.Sprintf("magnet:?xt=urn:btih:%x&dn=Tune&tr=%s", sha1.Sum(info), url.QueryEscape(tr.URL)))
	if err != nil {
		t.Fatal(err)
	}
	if err := m.Wait(20 * time.Second); err != nil {
		t.Fatal(err)
	}
	if len(m.Files) != 2 || m.Files[1].Path != "A tune/_/two.mp4" {
		t.Fatal("files:", m.Files[0].Path, m.Files[1].Path)
	}
	ctx, stop := context.WithTimeout(context.Background(), 30*time.Second)
	defer stop()
	r, _ := m.Open(ctx, 1)
	r.Seek(3<<20, io.SeekStart) // jump ahead before anything has arrived
	b := make([]byte, 200000)
	if _, err := io.ReadFull(r, b); err != nil || !bytes.Equal(b, data[1<<20+77+3<<20:][:200000]) {
		t.Fatal("jumping ahead gave the wrong bytes", err)
	}
	if m.State().Done > .9 {
		t.Log("the swarm is so quick here that it had nearly everything already")
	}
	r.Seek(0, io.SeekStart)
	all, err := io.ReadAll(r)
	if err != nil || !bytes.Equal(all, data[1<<20+77:]) {
		t.Fatal("the whole file came out wrong", err)
	}
	st := m.State()
	if st.Seeds != 1 || st.Blocks == "" {
		t.Fatal("state", st)
	}
	r.Close()
	c.Close()
	// what was fetched is still there next time, without anybody online
	c2, _ := New(dir)
	defer c2.Close()
	again, _ := c2.Magnet(fmt.Sprintf("magnet:?xt=urn:btih:%x&tr=http://127.0.0.1:1/", sha1.Sum(info)))
	if again.Wait(time.Second) != nil || again.Left() > 1<<20+200000 {
		t.Fatal("it forgot what it had", again.Left())
	}
}

func TestRubbish(t *testing.T) {
	for _, s := range []string{"", "d", "i9", "99999999999:x", "d4:infod4:name1:xee", "l" + string(bytes.Repeat([]byte("l"), 100)), "d4:infod6:lengthi5e4:name1:a12:piece lengthi65536e6:pieces20:aaaaaaaaaaaaaaaaaaaaeee"} {
		c, _ := New(t.TempDir())
		c.Torrent([]byte(s)) // must not panic
		c.Close()
	}
	if got := tidy("../../etc/passwd"); got != "_.._etc_passwd" {
		t.Fatal(got)
	}
}
