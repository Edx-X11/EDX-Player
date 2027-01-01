package web

import (
	"bytes"
	"strings"
	"testing"
	"unicode/utf16"
	"unicode/utf8"
)

func FuzzFeed(f *testing.F) {
	f.Add([]byte(`<?xml version="1.0"?><rss><channel><title>A &nbsp; B</title><item><enclosure url="https://x.example/a.mp3"/><pubDate>Fri, 1 Jan 2027 06:00:00 GMT</pubDate></item></channel></rss>`))
	f.Fuzz(func(t *testing.T, b []byte) {
		v, err := readFeed(bytes.NewReader(b))
		if err == nil {
			for _, e := range v.Episodes {
				if !web(e.URL) || e.Dur < 0 {
					t.Fatalf("%+v", e)
				}
			}
		}
	})
}

func FuzzNames(f *testing.F) {
	for _, s := range []string{"CON", "a/b\\c", "...", "\u202eexe.mp3", strings.Repeat("\U0001f984", 99), "nul.txt"} {
		f.Add(s)
	}
	f.Fuzz(func(t *testing.T, s string) {
		p := plain(s)
		if p == "" || len(p) > 160 || strings.ContainsAny(p, `<>:"/\|?*`) || reserved.MatchString(p) || strings.HasSuffix(p, ".") || strings.HasPrefix(p, ".") || (utf8.ValidString(s) && !utf8.ValidString(p)) {
			t.Fatalf("%q became %q", s, p)
		}
		if b := bubble(s); len(utf16.Encode([]rune(b))) > 144 {
			t.Fatalf("%q is too long for VRChat", b)
		}
		hearFrame(strings.NewReader(s))
		oscText(nil, s)
	})
}
