package torrent

import (
	"context"
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"sort"
	"strings"
	"time"
)

// compact reads the 6-byte (or 18-byte) addresses trackers and the DHT hand out.
func compact(s string, size int) (out []netip.AddrPort) {
	for ; len(s) >= size; s = s[size:] {
		a, ok := netip.AddrFromSlice([]byte(s[:size-2]))
		if p := binary.BigEndian.Uint16([]byte(s[size-2 : size])); ok && p != 0 {
			out = append(out, netip.AddrPortFrom(a.Unmap(), p))
		}
	}
	return out
}

func escape(b []byte) string {
	var s strings.Builder
	for _, c := range b {
		fmt.Fprintf(&s, "%%%02x", c)
	}
	return s.String()
}

var client = &http.Client{Timeout: 20 * time.Second}

// announce asks one tracker who else is here, and says how long to wait before asking again.
func (t *Torrent) announce(ctx context.Context, tr string) ([]netip.AddrPort, time.Duration, error) {
	u, err := url.Parse(tr)
	if err != nil {
		return nil, 0, err
	}
	left := t.Left()
	switch u.Scheme {
	case "http", "https":
		q := fmt.Sprintf("info_hash=%s&peer_id=%s&port=%d&uploaded=%d&downloaded=%d&left=%d&compact=1&numwant=80", escape(t.Hash[:]), escape(t.c.id[:]), t.c.port, t.up.Load(), t.down.Load(), left)
		if u.RawQuery != "" {
			q = u.RawQuery + "&" + q
		}
		u.RawQuery = q
		r, err := http.NewRequestWithContext(ctx, "GET", u.String(), nil)
		if err != nil {
			return nil, 0, err
		}
		a, err := client.Do(r)
		if err != nil {
			return nil, 0, err
		}
		defer a.Body.Close()
		b, err := io.ReadAll(io.LimitReader(a.Body, 1<<20))
		if err != nil {
			return nil, 0, err
		}
		v, _, err := decode(b)
		if err != nil {
			return nil, 0, err
		}
		d := dict(v)
		if f := text(d["failure reason"]); f != "" {
			return nil, 0, errors.New(f)
		}
		ps := compact(text(d["peers"]), 6)
		ps = append(ps, compact(text(d["peers6"]), 18)...)
		for _, x := range list(d["peers"]) {
			if a, err := netip.ParseAddr(text(dict(x)["ip"])); err == nil {
				ps = append(ps, netip.AddrPortFrom(a, uint16(num(dict(x)["port"]))))
			}
		}
		return ps, time.Duration(num(d["interval"])) * time.Second, nil
	case "udp":
		return t.udp(ctx, u.Host, left)
	}
	return nil, 0, errors.New("unknown kind of tracker")
}

func (t *Torrent) udp(ctx context.Context, host string, left int64) ([]netip.AddrPort, time.Duration, error) {
	c, err := (&net.Dialer{Timeout: 10 * time.Second}).DialContext(ctx, "udp", host)
	if err != nil {
		return nil, 0, err
	}
	defer c.Close()
	ask := func(q []byte, min int) ([]byte, error) {
		b := make([]byte, 4096)
		for try := 0; try < 3; try++ {
			c.Write(q)
			c.SetReadDeadline(time.Now().Add(time.Duration(4+4*try) * time.Second))
			for {
				n, err := c.Read(b)
				if err != nil {
					break
				}
				if n >= 8 && string(b[4:8]) == string(q[12:16]) {
					if n < min || b[3] == 3 {
						return nil, errors.New("the tracker refused")
					}
					return b[:n], nil
				}
			}
		}
		return nil, errors.New("the tracker didn't answer")
	}
	q := make([]byte, 16)
	binary.BigEndian.PutUint64(q, 0x41727101980)
	rand.Read(q[12:])
	a, err := ask(q, 16)
	if err != nil {
		return nil, 0, err
	}
	q = make([]byte, 98)
	copy(q, a[8:16])
	q[11] = 1
	rand.Read(q[12:16])
	copy(q[16:], t.Hash[:])
	copy(q[36:], t.c.id[:])
	binary.BigEndian.PutUint64(q[56:], uint64(t.down.Load()))
	binary.BigEndian.PutUint64(q[64:], uint64(left))
	binary.BigEndian.PutUint64(q[72:], uint64(t.up.Load()))
	rand.Read(q[88:92])
	binary.BigEndian.PutUint32(q[92:], 80)
	binary.BigEndian.PutUint16(q[96:], uint16(t.c.port))
	if a, err = ask(q, 20); err != nil {
		return nil, 0, err
	}
	size := 6
	if r, ok := c.RemoteAddr().(*net.UDPAddr); ok && r.IP.To4() == nil {
		size = 18
	}
	return compact(string(a[20:]), size), time.Duration(binary.BigEndian.Uint32(a[8:])) * time.Second, nil
}

// Bootstrap is where the DHT is entered.
var Bootstrap = []string{"router.bittorrent.com:6881", "dht.transmissionbt.com:6881", "router.utorrent.com:6881", "dht.libtorrent.org:25401"}

func closer(a, b, to string) bool {
	for i := 0; i < 20; i++ {
		if x, y := a[i]^to[i], b[i]^to[i]; x != y {
			return x < y
		}
	}
	return false
}

// dht walks towards the nodes nearest this torrent and collects the peers they know. It only asks: it says it's
// read-only, so nobody sends it questions.
func (t *Torrent) dht(ctx context.Context) (out []netip.AddrPort) {
	c, err := net.ListenPacket("udp4", ":0")
	if err != nil {
		return nil
	}
	defer c.Close()
	id := make([]byte, 20)
	rand.Read(id)
	type node struct {
		id string
		at netip.AddrPort
	}
	var near []node
	asked, known, got := map[netip.AddrPort]bool{}, map[netip.AddrPort]bool{}, map[netip.AddrPort]bool{}
	ask := func(a netip.AddrPort) {
		asked[a] = true
		m := encode(map[string]any{"t": "ep", "y": "q", "q": "get_peers", "ro": 1, "a": map[string]any{"id": id, "info_hash": t.Hash[:]}})
		c.WriteTo(m, net.UDPAddrFromAddrPort(a))
	}
	for _, h := range Bootstrap {
		if a, err := net.ResolveUDPAddr("udp4", h); err == nil {
			ask(a.AddrPort())
		}
	}
	b := make([]byte, 4096)
	for end := time.Now().Add(20 * time.Second); time.Now().Before(end) && ctx.Err() == nil && len(out) < 300; {
		c.SetReadDeadline(time.Now().Add(1200 * time.Millisecond))
		n, _, err := c.ReadFrom(b)
		if err != nil { // quiet: ask a few more, or finish
			more := 0
			for _, x := range near {
				if !asked[x.at] && more < 8 {
					ask(x.at)
					more++
				}
			}
			if more == 0 {
				break
			}
			continue
		}
		v, _, err := decode(b[:n])
		if err != nil {
			continue
		}
		r := dict(dict(v)["r"])
		for _, x := range list(r["values"]) {
			for _, a := range compact(text(x), 6) {
				if !got[a] {
					got[a] = true
					out = append(out, a)
				}
			}
		}
		for s := text(r["nodes"]); len(s) >= 26; s = s[26:] {
			for _, a := range compact(s[20:26], 6) {
				if !known[a] && len(known) < 5000 {
					known[a] = true
					near = append(near, node{s[:20], a})
				}
			}
		}
		sort.Slice(near, func(i, j int) bool { return closer(near[i].id, near[j].id, string(t.Hash[:])) })
		if len(near) > 64 {
			near = near[:64]
		}
		k := 0
		for _, x := range near[:min(12, len(near))] {
			if !asked[x.at] && k < 4 {
				ask(x.at)
				k++
			}
		}
	}
	return out
}
