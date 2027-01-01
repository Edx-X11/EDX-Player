// Stand-ins for the tests: a radio station that names its songs the old way, a web page, a torrent with its tracker, a
// WebRTC tracker for rooms, and something listening where Discord would be.   fake PORT FOLDER
package main

import (
	"bytes"
	"crypto/sha1"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/Edx-X11/EDX-Player/internal/torrent"
	"github.com/Edx-X11/EDX-Player/internal/ws"
)

var mu sync.Mutex
var heard, osc = []string{}, []string{}

func main() {
	port, dir := os.Args[1], os.Args[2]
	song, err := os.ReadFile(filepath.Join(dir, "01 a.mp3"))
	if err != nil {
		panic(err)
	}
	film, _ := os.ReadFile(filepath.Join(dir, "clip.webm"))
	magnet := seed(film, "http://127.0.0.1:"+port+"/announce")
	go discord(filepath.Join(os.Getenv("XDG_RUNTIME_DIR"), "discord-ipc-0"))

	// VRChat's ears
	if u, err := net.ListenPacket("udp", "127.0.0.1:47813"); err == nil {
		go func() {
			b := make([]byte, 2048)
			for {
				n, _, err := u.ReadFrom(b)
				if err != nil {
					return
				}
				mu.Lock()
				osc = append(osc, string(b[:n]))
				mu.Unlock()
			}
		}()
	}
	http.HandleFunc("/osc", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		json.NewEncoder(w).Encode(osc)
	})

	// the station speaks straight to the socket, because "ICY 200 OK" isn't HTTP
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		panic(err)
	}
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go station(c, song)
		}
	}()
	http.HandleFunc("/where", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"station": "http://" + l.Addr().String() + "/live", "list": "http://127.0.0.1:" + port + "/list.pls", "magnet": magnet, "song": "http://127.0.0.1:" + port + "/song.mp3"})
	})
	http.HandleFunc("/list.pls", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "audio/x-scpls")
		fmt.Fprintf(w, "[playlist]\nFile1=http://%s/live\nTitle1=Radio Stand-in\n", l.Addr())
	})
	http.HandleFunc("/song.mp3", func(w http.ResponseWriter, r *http.Request) {
		http.ServeContent(w, r, "song.mp3", time.Now(), bytes.NewReader(song))
	})
	http.HandleFunc("/discord", func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		json.NewEncoder(w).Encode(heard)
	})
	http.HandleFunc("/announce", func(w http.ResponseWriter, r *http.Request) { // BitTorrent
		p := seeder.Port()
		fmt.Fprintf(w, "d8:intervali60e5:peers6:%se", []byte{127, 0, 0, 1, byte(p >> 8), byte(p)})
	})
	http.HandleFunc("/ws", meet)
	panic(http.ListenAndServe("127.0.0.1:"+port, nil))
}

func station(c net.Conn, song []byte) {
	defer c.Close()
	b := make([]byte, 2048)
	c.Read(b)
	const every = 8192
	fmt.Fprintf(c, "ICY 200 OK\r\nicy-name:Radio Stand-in\r\nicy-metaint:%d\r\ncontent-type:audio/mpeg\r\n\r\n", every)
	meta := append([]byte{3}, make([]byte, 48)...)
	copy(meta[1:], "StreamTitle='Test Signal - On The Air';")
	s := song[bytes.Index(song, []byte{0xff, 0xfb}):]
	for i := 0; ; i++ {
		o := i * every % (len(s) - every)
		if _, err := c.Write(s[o : o+every]); err != nil {
			return
		}
		if i == 0 {
			c.Write(meta)
		} else {
			c.Write([]byte{0})
		}
		if i > 12 {
			time.Sleep(300 * time.Millisecond)
		}
	}
}

var seeder *torrent.Client

func seed(film []byte, tracker string) string {
	const plen = 32 << 10
	var hs bytes.Buffer
	for o := 0; o < len(film); o += plen {
		h := sha1.Sum(film[o:min(o+plen, len(film))])
		hs.Write(h[:])
	}
	info := fmt.Sprintf("d6:lengthi%de4:name9:film.webm12:piece lengthi%de6:pieces%d:%se", len(film), plen, hs.Len(), hs.String())
	h := fmt.Sprintf("%x", sha1.Sum([]byte(info)))
	dir, _ := os.MkdirTemp("", "seed")
	os.MkdirAll(filepath.Join(dir, h), 0o700)
	os.WriteFile(filepath.Join(dir, h, "film.webm"), film, 0o600)
	os.WriteFile(filepath.Join(dir, h+".have"), bytes.Repeat([]byte{1}, hs.Len()/20), 0o600)
	torrent.Bootstrap = nil
	seeder, _ = torrent.New(dir)
	seeder.Local = true
	if _, err := seeder.Torrent([]byte("d4:info" + info + "e")); err != nil {
		panic(err)
	}
	return "magnet:?xt=urn:btih:" + h + "&dn=Film&tr=" + url.QueryEscape(tracker)
}

func discord(path string) {
	os.Remove(path)
	l, err := net.Listen("unix", path)
	if err != nil {
		return
	}
	for {
		c, err := l.Accept()
		if err != nil {
			return
		}
		go func() {
			defer c.Close()
			h := make([]byte, 8)
			for {
				if _, err := io.ReadFull(c, h); err != nil {
					mu.Lock()
					heard = append(heard, "closed")
					mu.Unlock()
					return
				}
				b := make([]byte, binary.LittleEndian.Uint32(h[4:]))
				io.ReadFull(c, b)
				mu.Lock()
				heard = append(heard, string(b))
				mu.Unlock()
				a := []byte(`{"cmd":"DISPATCH","evt":"READY"}`)
				binary.LittleEndian.PutUint32(h, 1)
				binary.LittleEndian.PutUint32(h[4:], uint32(len(a)))
				c.Write(append(append([]byte{}, h...), a...))
			}
		}()
	}
}

var rooms = map[string]map[string]*ws.Conn{}

func meet(w http.ResponseWriter, r *http.Request) {
	c, err := ws.Upgrade(w, r)
	if err != nil {
		return
	}
	room, me := "", ""
	for {
		b, err := c.Read()
		if err != nil {
			break
		}
		var m struct {
			Hash   string            `json:"info_hash"`
			Me     string            `json:"peer_id"`
			To     string            `json:"to_peer_id"`
			ID     string            `json:"offer_id"`
			Answer json.RawMessage   `json:"answer"`
			Offers []json.RawMessage `json:"offers"`
		}
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		mu.Lock()
		room, me = m.Hash, m.Me
		if rooms[room] == nil {
			rooms[room] = map[string]*ws.Conn{}
		}
		rooms[room][me] = c
		say := func(to *ws.Conn, v map[string]any) {
			v["action"], v["info_hash"], v["peer_id"] = "announce", room, me
			j, _ := json.Marshal(v)
			to.Write(j)
		}
		if m.Answer != nil {
			if to := rooms[room][m.To]; to != nil {
				say(to, map[string]any{"answer": m.Answer, "offer_id": m.ID})
			}
		}
		k := 0
		for id, to := range rooms[room] {
			if id != me && k < len(m.Offers) {
				var o map[string]any
				json.Unmarshal(m.Offers[k], &o)
				say(to, map[string]any{"offer": o["offer"], "offer_id": o["offer_id"]})
				k++
			}
		}
		mu.Unlock()
	}
	mu.Lock()
	delete(rooms[room], me)
	mu.Unlock()
}
