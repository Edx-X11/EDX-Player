package torrent

import (
	"sync"
	"testing"
)

// Peers and trackers send whatever they like.
func FuzzDecode(f *testing.F) {
	f.Add([]byte("d4:infod6:lengthi5e4:name1:a12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaaee"))
	f.Add([]byte("d5:filesld6:lengthi3e4:pathl1:a2:..eeee"))
	f.Add([]byte("li-9223372036854775808e99999999999:"))
	f.Fuzz(func(t *testing.T, b []byte) {
		v, _, err := decode(b)
		if err == nil {
			encode(v)
			raw(b, "info")
		}
	})
}

func FuzzTorrent(f *testing.F) {
	f.Add([]byte("d6:lengthi5e4:name1:a12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaae"))
	f.Add([]byte("d5:filesld6:lengthi3e4:pathl1:a1:beee4:name1:x12:piece lengthi16384e6:pieces20:aaaaaaaaaaaaaaaaaaaae"))
	f.Fuzz(func(t *testing.T, b []byte) {
		c := &Client{dir: t.TempDir()}
		x := &Torrent{c: c}
		x.cond = sync.NewCond(&x.mu)
		_ = x.learn(b)
		if x.size < 0 {
			t.Fatal("a size below nothing")
		}
	})
}
