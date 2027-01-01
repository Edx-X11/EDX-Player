// The player's engine as a library for the phone apps. iOS links it (c-archive); Android loads it (c-shared).
package main

/*
#include <stdlib.h>
*/
import "C"

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"unsafe"

	"github.com/Edx-X11/EDX-Player/internal/store"
	"github.com/Edx-X11/EDX-Player/internal/web"
)

var (
	version = "dev"
	mu      sync.Mutex
	s       *web.Server
)

// want is what the app knows about the phone it's on.
type want struct {
	Dir       string   `json:"dir"`
	Key       string   `json:"key"`
	Platform  string   `json:"platform"`
	Downloads string   `json:"downloads"` // where free music goes
	Credits   string   `json:"credits"`   // the list of who made it, if that can't sit beside it
	Temp      string   `json:"temp"`
	Roots     []string `json:"roots"` // folders that are always in the library
}

func answer(v any) string { b, _ := json.Marshal(v); return string(b) }

// start opens everything once, and gives {"url":...} or {"error":...}.
func start(text string) string {
	mu.Lock()
	defer mu.Unlock()
	if s != nil {
		return answer(map[string]string{"url": s.URL()})
	}
	n, err := open(text)
	if err != nil {
		return answer(map[string]string{"error": err.Error()})
	}
	s = n
	return answer(map[string]string{"url": s.URL()})
}

func open(text string) (*web.Server, error) {
	var w want
	if err := json.Unmarshal([]byte(text), &w); err != nil {
		return nil, err
	}
	k, err := base64.StdEncoding.DecodeString(w.Key)
	if err != nil {
		return nil, err
	}
	st, err := store.Open(w.Dir, k)
	if err != nil {
		return nil, err
	}
	web.DownloadsTo, web.CreditsIn, web.Temp = w.Downloads, w.Credits, w.Temp
	n := web.New(st, w.Dir, web.Info{Version: version, Key: map[string]string{"android": "Android Keystore", "ios": "Keychain"}[w.Platform]})
	n.Open = func(string) error { return errors.New("the page opens links itself on a phone") }
	n.Always(w.Roots)
	at, last := filepath.Join(w.Dir, "address"), "127.0.0.1:0" // the same port each time keeps what the page remembers
	if b, err := os.ReadFile(at); err == nil && strings.HasPrefix(string(b), "127.0.0.1:") {
		last = string(b)
	}
	if n.Start(last) != nil {
		if err := n.Start("127.0.0.1:0"); err != nil {
			return nil, err
		}
	}
	return n, os.WriteFile(at, []byte(n.Address()), 0o600)
}

// wake looks whether the phone closed our port while the app slept, and opens it again.
func wake() string {
	mu.Lock()
	defer mu.Unlock()
	if s == nil {
		return "{}"
	}
	s.Wake()
	return answer(map[string]string{"url": s.URL()})
}

func link(u string) {
	mu.Lock()
	defer mu.Unlock()
	if s != nil {
		s.Link(u)
	}
}

//export EPStart
func EPStart(text *C.char) *C.char { return C.CString(start(C.GoString(text))) }

//export EPWake
func EPWake() *C.char { return C.CString(wake()) }

//export EPLink
func EPLink(u *C.char) { link(C.GoString(u)) }

//export EPFree
func EPFree(p *C.char) { C.free(unsafe.Pointer(p)) }

func main() {}
