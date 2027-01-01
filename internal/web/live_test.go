package web

import (
	"context"
	"encoding/json"
	"io"
	"net/url"
	"os"
	"strings"
	"testing"
)

// TestLive asks the real free music libraries, to see that they still answer the way web/free.js expects. It only runs
// when it's told to: EDX_PLAYER_LIVE=1 go test -run Live -v ./internal/web
func TestLive(t *testing.T) {
	if os.Getenv("EDX_PLAYER_LIVE") == "" {
		t.Skip("needs the internet")
	}
	s := &Server{Info: Info{Version: "test"}}
	hear := func(u string) {
		x, _ := url.Parse(u)
		a, err := s.fetch(context.Background(), u, keepers, 0)
		if err != nil {
			t.Errorf("%s: %v", x.Hostname(), err)
			return
		}
		defer a.Body.Close()
		b, _ := io.ReadAll(io.LimitReader(a.Body, 64<<10))
		t.Log(x.Hostname(), "->", a.Request.URL.Hostname(), a.Header.Get("Content-Type"), a.ContentLength, len(b), "pages may ask:", a.Header.Get("Access-Control-Allow-Origin"))
		if ct := a.Header.Get("Content-Type"); len(b) < 60<<10 || strings.HasPrefix(ct, "text/") {
			t.Errorf("%s sent something that isn't a song", x.Hostname())
		}
	}
	ask := func(u string, v any) bool {
		a, err := s.fetch(context.Background(), u, libraries, 0)
		if err != nil {
			t.Error(err)
			return false
		}
		defer a.Body.Close()
		if err := json.NewDecoder(a.Body).Decode(v); err != nil {
			t.Errorf("%s: %v", u, err)
			return false
		}
		t.Log(a.Request.URL.Hostname(), "answers; pages may ask:", a.Header.Get("Access-Control-Allow-Origin"))
		return true
	}
	var m struct {
		Response struct {
			N    int `json:"numFound"`
			Docs []struct{ Identifier, LicenseURL string }
		}
	}
	if ask("https://archive.org/advancedsearch.php?output=json&rows=5&fl%5B%5D=identifier&fl%5B%5D=licenseurl&q="+url.QueryEscape("collection:freemusicarchive AND licenseurl:*creativecommons* AND mediatype:audio"), &m) {
		if m.Response.N < 5000 || len(m.Response.Docs) == 0 || m.Response.Docs[0].LicenseURL == "" {
			t.Errorf("Free Music Archive: %+v", m)
		}
		t.Log(m.Response.N, "albums")
	}
	var k []struct{ Title, URL, License, Length string }
	if ask("https://incompetech.com/music/royalty-free/pieces.json", &k) {
		if len(k) < 500 || k[0].URL == "" || k[0].License == "" {
			t.Errorf("Incompetech: %d", len(k))
		} else {
			t.Log(len(k), "pieces")
			hear(k[0].URL)
		}
	}
	for _, w := range []string{"search?query=house&limit=50", "trending?limit=50&time=month&genre=House"} {
		var a struct {
			Data []struct {
				ID, Title, License string
				Get                bool `json:"is_downloadable"`
				Gated              bool `json:"is_download_gated"`
			}
		}
		if !ask("https://api.audius.co/v1/tracks/"+w+"&app_name=EDX-Player", &a) {
			continue
		}
		n := 0
		for _, x := range a.Data {
			if x.Get && !x.Gated {
				if n++; n == 1 {
					hear("https://api.audius.co/v1/tracks/" + x.ID + "/download?app_name=EDX-Player")
				}
			}
		}
		t.Log(len(a.Data), "on Audius,", n, "to keep")
	}
}
