// EDX Player for computers. It serves the player to this device only and opens it in a window.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"

	"github.com/Edx-X11/EDX-Player/internal/keyring"
	"github.com/Edx-X11/EDX-Player/internal/store"
	"github.com/Edx-X11/EDX-Player/internal/web"
)

var version = "dev"

const help = `EDX Player %s

  edx-player                 open the player
  edx-player song.mp3 ...    play files, folders' lists, web addresses, magnet links or .torrent files
  edx-player --tab           open it as an ordinary browser tab
  edx-player --serve         don't open anything, just print its address
  edx-player --folder X      keep settings in folder X
  edx-player --version
`

type running struct {
	Address string `json:"address"`
	Token   string `json:"token"`
}

func folder() (string, error) {
	if d := os.Getenv("EDX_PLAYER_FOLDER"); d != "" {
		return filepath.Abs(d)
	}
	d, err := os.UserConfigDir()
	return filepath.Join(d, "EDX Player"), err
}

// tell passes a command to the player that's already open for this folder.
func tell(dir, cmd string, body any) error {
	b, err := os.ReadFile(filepath.Join(dir, "running.json"))
	if err != nil {
		return err
	}
	var r running
	if json.Unmarshal(b, &r) != nil || !strings.HasPrefix(r.Address, "127.0.0.1:") {
		return errors.New("not open")
	}
	j, _ := json.Marshal(body)
	q, err := http.NewRequest("POST", "http://"+r.Address+"/api/"+cmd, strings.NewReader(string(j)))
	if err != nil {
		return err
	}
	q.Header.Set("Content-Type", "application/json")
	q.Header.Set("Authorization", "Bearer "+r.Token)
	a, err := (&http.Client{Timeout: 5 * time.Second, Transport: &http.Transport{Proxy: nil}}).Do(q)
	if err != nil {
		return err
	}
	a.Body.Close()
	if a.StatusCode != 200 {
		return errors.New("it said no")
	}
	return nil
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		complain(err)
		os.Exit(1)
	}
}

func run(args []string) error {
	serve, tab := false, false
	var play []string
	dir, err := folder()
	for i := 0; i < len(args); i++ {
		switch a := args[i]; {
		case a == "--serve":
			serve = true
		case a == "--tab":
			tab = true
		case a == "--version":
			fmt.Println("EDX Player " + version)
			return nil
		case a == "--help" || a == "-h":
			fmt.Printf(help, version)
			return nil
		case a == "--folder" && i+1 < len(args):
			i++
			dir, err = filepath.Abs(args[i])
		case strings.HasPrefix(a, "-psn_"): // Finder adds this on some Macs
		case strings.HasPrefix(a, "--"):
			return fmt.Errorf("%q isn't something EDX Player knows. Try --help", a)
		case strings.Contains(a, "://") || strings.HasPrefix(strings.ToLower(a), "magnet:"):
			play = append(play, a)
		default:
			p, e := filepath.Abs(a)
			if e != nil {
				return e
			}
			if _, e := os.Stat(p); e != nil {
				return fmt.Errorf("there's no file called %q", a)
			}
			play = append(play, p)
		}
	}
	if err != nil {
		return err
	}
	if tell(dir, "show", map[string]string{}) == nil { // one at a time per folder
		for _, p := range play {
			tell(dir, "link", map[string]string{"url": p})
		}
		return nil
	}
	key, where, err := keyring.Key(dir)
	if err != nil {
		return err
	}
	st, err := store.Open(dir, key)
	if err != nil {
		return err
	}
	web.Local = os.Getenv("EDX_PLAYER_TEST") != ""
	web.StandIn = os.Getenv("EDX_PLAYER_TEST_FREE")
	s := web.New(st, dir, web.Info{Version: version, Key: where})
	defer s.Close()
	s.Open = open
	last := "127.0.0.1:0"
	if b, err := os.ReadFile(filepath.Join(dir, "address")); err == nil && strings.HasPrefix(string(b), "127.0.0.1:") {
		last = string(b)
	}
	if s.Start(last) != nil {
		if err := s.Start("127.0.0.1:0"); err != nil {
			return err
		}
	}
	os.WriteFile(filepath.Join(dir, "address"), []byte(s.Address()), 0o600)
	now := filepath.Join(dir, "running.json")
	b, _ := json.Marshal(running{s.Address(), s.Token})
	if err := os.WriteFile(now, b, 0o600); err != nil {
		return err
	}
	defer os.Remove(now)
	for _, p := range play {
		s.Link(p)
	}
	s.Show = func() {
		if !serve && s.Alone() > 0 {
			window(s.URL(), tab)
		}
	}
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	if serve {
		fmt.Println(s.URL())
		<-stop
		return nil
	}
	if window(s.URL(), tab) != nil {
		fmt.Println("Open this in your browser: " + s.URL())
	}
	for { // stop once its window has been shut for a while
		select {
		case <-stop:
			return nil
		case <-time.After(3 * time.Second):
			if n := s.Alone(); n > 10*time.Minute || s.Seen() && n > 45*time.Second { // a browser's own welcome can come first
				return nil
			}
		}
	}
}
