package torrent

import (
	"context"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base32"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"net/netip"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"
)

const block = 16 << 10

// Trackers are asked as well when a magnet link names none of its own.
var Trackers = []string{"udp://tracker.opentrackr.org:1337/announce", "udp://open.demonii.com:1337/announce", "udp://tracker.torrent.eu.org:451/announce", "udp://exodus.desync.com:6969/announce"}

type File struct {
	Path   string `json:"path"`
	Length int64  `json:"length"`
	off    int64
	f      *os.File
}

type piece struct {
	done bool
	got  []bool      // blocks that have arrived
	ask  []time.Time // when each was last asked for
	buf  []byte
	n    int
	from map[*peer]bool
}

type Client struct {
	dir   string
	id    [20]byte
	port  int
	l     net.Listener
	mu    sync.Mutex
	all   map[[20]byte]*Torrent
	Local bool // lets peers be on this computer, which only the tests want
	Share bool // keep giving pieces to others after a file is complete
}

type Torrent struct {
	Hash       [20]byte
	Name       string
	Files      []*File
	c          *Client
	size, plen int64
	hashes     string
	info       []byte
	trackers   []string
	private    bool
	up, down   atomic.Int64
	ctx        context.Context
	stop       context.CancelFunc

	mu      sync.Mutex
	cond    *sync.Cond
	ready   bool
	err     error
	pieces  []piece
	peers   map[*peer]bool
	known   map[netip.AddrPort]time.Time
	queue   []netip.AddrPort
	readers map[*Reader]bool
	want    int // the file being watched
	meta    [][]byte
	metaLen int
	rate    [2]float64
	was     [2]int64
	used    time.Time
}

func New(dir string) (*Client, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	c := &Client{dir: dir, all: map[[20]byte]*Torrent{}, Share: true}
	copy(c.id[:], "-EP0100-")
	rand.Read(c.id[8:])
	l, err := net.Listen("tcp", ":0")
	if err != nil {
		return nil, err
	}
	c.l, c.port = l, l.Addr().(*net.TCPAddr).Port
	go func() {
		for {
			x, err := l.Accept()
			if err != nil {
				return
			}
			go c.welcome(x)
		}
	}()
	return c, nil
}

func (c *Client) Port() int { return c.port }

func (c *Client) Get(h string) *Torrent {
	b, err := hex.DecodeString(h)
	if err != nil || len(b) != 20 {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.all[[20]byte(b)]
}

func (c *Client) All() (out []*Torrent) {
	c.mu.Lock()
	defer c.mu.Unlock()
	for _, t := range c.all {
		out = append(out, t)
	}
	return out
}

func (c *Client) Close() {
	c.l.Close()
	for _, t := range c.All() {
		t.stop()
		t.shut()
	}
}

func (c *Client) add(h [20]byte, trackers []string, info []byte) (*Torrent, error) {
	c.mu.Lock()
	if t := c.all[h]; t != nil {
		c.mu.Unlock()
		return t, nil
	}
	ctx, stop := context.WithCancel(context.Background())
	t := &Torrent{Hash: h, c: c, trackers: trackers, ctx: ctx, stop: stop, peers: map[*peer]bool{}, known: map[netip.AddrPort]time.Time{}, readers: map[*Reader]bool{}, want: -1, used: time.Now()}
	t.cond = sync.NewCond(&t.mu)
	c.all[h] = t
	c.mu.Unlock()
	if info == nil {
		info, _ = os.ReadFile(filepath.Join(c.dir, hex.EncodeToString(h[:])+".info")) // seen before
		if info != nil && sha1.Sum(info) != h {
			info = nil
		}
	}
	if info != nil {
		if err := t.learn(info); err != nil {
			c.Forget(t, false)
			return nil, err
		}
	}
	go t.look()
	go t.dial()
	go t.watch()
	return t, nil
}

// Magnet starts a torrent from a magnet link.
func (c *Client) Magnet(link string) (*Torrent, error) {
	u, err := url.Parse(link)
	if err != nil || !strings.EqualFold(u.Scheme, "magnet") {
		return nil, errors.New("that isn't a magnet link")
	}
	q := u.Query()
	for _, x := range q["xt"] {
		s, ok := strings.CutPrefix(strings.ToLower(x), "urn:btih:")
		if !ok {
			continue
		}
		var b []byte
		if len(s) == 32 {
			b, err = base32.StdEncoding.DecodeString(strings.ToUpper(s))
		} else {
			b, err = hex.DecodeString(s)
		}
		if err != nil || len(b) != 20 {
			break
		}
		tr := q["tr"]
		if len(tr) == 0 {
			tr = Trackers
		}
		t, err := c.add([20]byte(b), tr[:min(len(tr), 30)], nil)
		if err == nil {
			t.mu.Lock()
			if t.Name == "" {
				t.Name = q.Get("dn")
			}
			t.mu.Unlock()
			for _, p := range q["x.pe"] {
				if a, err := netip.ParseAddrPort(p); err == nil {
					t.meet([]netip.AddrPort{a})
				}
			}
		}
		return t, err
	}
	return nil, errors.New("that magnet link has no BitTorrent v1 hash, so it can't be opened here")
}

// Torrent starts one from the contents of a .torrent file.
func (c *Client) Torrent(b []byte) (*Torrent, error) {
	v, _, err := decode(b)
	if err != nil {
		return nil, err
	}
	info, err := raw(b, "info")
	if err != nil {
		return nil, err
	}
	var tr []string
	for _, tier := range list(dict(v)["announce-list"]) {
		for _, x := range list(tier) {
			tr = append(tr, text(x))
		}
	}
	if a := text(dict(v)["announce"]); a != "" && len(tr) == 0 {
		tr = append(tr, a)
	}
	return c.add(sha1.Sum(info), tr[:min(len(tr), 30)], append([]byte{}, info...))
}

// tidy makes a name from somebody else safe to create on this computer.
func tidy(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, strings.ToValidUTF8(s, "_"))
	s = strings.Trim(s, " .")
	for len(s) > 180 {
		r := []rune(s)
		s = string(r[1:])
	}
	if s == "" {
		return "_"
	}
	return s
}

// learn takes in what the torrent holds. The caller has checked it against the hash.
func (t *Torrent) learn(info []byte) error {
	v, _, err := decode(info)
	if err != nil {
		return err
	}
	d := dict(v)
	name, plen, hs := tidy(text(d["name"])), num(d["piece length"]), text(d["pieces"])
	if plen < block/16 || plen > 128<<20 || len(hs) == 0 || len(hs)%20 != 0 {
		return errBen
	}
	var fs []*File
	var size int64
	put := func(p string, n int64) bool {
		if n < 0 || n > 1<<44 {
			return false
		}
		fs = append(fs, &File{Path: p, Length: n, off: size})
		size += n
		return true
	}
	if l := list(d["files"]); len(l) > 0 {
		if len(l) > 20000 {
			return errBen
		}
		for _, x := range l {
			p := name
			for _, s := range list(dict(x)["path"]) {
				p = path.Join(p, tidy(text(s)))
			}
			if p == name || !put(p, num(dict(x)["length"])) {
				return errBen
			}
		}
	} else if !put(name, num(d["length"])) {
		return errBen
	}
	if (size+plen-1)/plen != int64(len(hs)/20) {
		return errBen
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.ready {
		return nil
	}
	t.Name, t.Files, t.size, t.plen, t.hashes, t.info, t.private = name, fs, size, plen, hs, info, num(d["private"]) == 1
	t.pieces = make([]piece, len(hs)/20)
	h := hex.EncodeToString(t.Hash[:])
	os.WriteFile(filepath.Join(t.c.dir, h+".info"), info, 0o600)
	if b, err := os.ReadFile(filepath.Join(t.c.dir, h+".have")); err == nil && len(b) == len(t.pieces) { // pieces checked last time
		buf := make([]byte, plen)
		for i := range t.pieces {
			if b[i] == 1 {
				n := t.pieceLen(i)
				if t.disk(buf[:n], int64(i)*plen, false) == nil && sha1.Sum(buf[:n]) == [20]byte([]byte(hs[i*20:i*20+20])) {
					t.pieces[i].done = true
				}
			}
		}
	}
	t.ready = true
	for p := range t.peers {
		p.wake()
	}
	t.cond.Broadcast()
	return nil
}

func (t *Torrent) pieceLen(i int) int64 { return min(t.plen, t.size-int64(i)*t.plen) }

// disk reads or writes across file borders.
func (t *Torrent) disk(b []byte, off int64, write bool) error {
	for _, f := range t.Files {
		if len(b) == 0 {
			break
		}
		if off >= f.off+f.Length || f.Length == 0 {
			continue
		}
		n := min(int64(len(b)), f.off+f.Length-off)
		if f.f == nil {
			p := filepath.Join(t.c.dir, hex.EncodeToString(t.Hash[:]), filepath.FromSlash(f.Path))
			if !write {
				if _, err := os.Stat(p); err != nil {
					return err
				}
			} else if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
				return err
			}
			h, err := os.OpenFile(p, os.O_CREATE|os.O_RDWR, 0o600)
			if err != nil {
				return err
			}
			f.f = h
		}
		var err error
		if write {
			_, err = f.f.WriteAt(b[:n], off-f.off)
		} else {
			_, err = f.f.ReadAt(b[:n], off-f.off)
		}
		if err != nil {
			return err
		}
		b, off = b[n:], off+n
	}
	return nil
}

func (t *Torrent) shut() {
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.ready {
		b := make([]byte, len(t.pieces))
		for i := range t.pieces {
			if t.pieces[i].done {
				b[i] = 1
			}
		}
		os.WriteFile(filepath.Join(t.c.dir, hex.EncodeToString(t.Hash[:])+".have"), b, 0o600)
	}
	for _, f := range t.Files {
		if f.f != nil {
			f.f.Close()
			f.f = nil
		}
	}
	for p := range t.peers {
		p.c.Close()
	}
	t.cond.Broadcast()
}

// Forget stops a torrent and, if asked, deletes what it fetched.
func (c *Client) Forget(t *Torrent, files bool) {
	c.mu.Lock()
	delete(c.all, t.Hash)
	c.mu.Unlock()
	t.stop()
	t.shut()
	if files {
		p := filepath.Join(c.dir, hex.EncodeToString(t.Hash[:]))
		os.RemoveAll(p)
		os.Remove(p + ".info")
		os.Remove(p + ".have")
	}
}

// Wait holds until the list of files is known.
func (t *Torrent) Wait(d time.Duration) error {
	stop := time.AfterFunc(d, func() { t.mu.Lock(); t.cond.Broadcast(); t.mu.Unlock() })
	defer stop.Stop()
	end := time.Now().Add(d)
	t.mu.Lock()
	defer t.mu.Unlock()
	for !t.ready && t.ctx.Err() == nil && time.Now().Before(end) {
		t.cond.Wait()
	}
	if !t.ready {
		return errors.New("nobody sharing that torrent answered yet. It may have no one online, or your network may block BitTorrent")
	}
	return nil
}

func (t *Torrent) Left() int64 {
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.ready {
		return 1 << 20
	}
	var n int64
	for i := range t.pieces {
		if !t.pieces[i].done {
			n += t.pieceLen(i)
		}
	}
	return n
}

// State is what the swarm panel draws. Blocks holds one letter for each piece, squeezed to at most 1,200:
// a missing, b wanted soon, c arriving, d here.
type State struct {
	Hash   string  `json:"hash"`
	Name   string  `json:"name"`
	Ready  bool    `json:"ready"`
	Files  []*File `json:"files,omitempty"`
	Down   float64 `json:"down"`
	Up     float64 `json:"up"`
	Peers  int     `json:"peers"`
	Known  int     `json:"known"`
	Seeds  int     `json:"seeds"`
	Done   float64 `json:"done"`
	Total  int64   `json:"total"`
	Given  int64   `json:"given"`
	File   int     `json:"file"`
	Blocks string  `json:"blocks"`
}

func (t *Torrent) State() State {
	t.mu.Lock()
	defer t.mu.Unlock()
	s := State{Hash: hex.EncodeToString(t.Hash[:]), Name: t.Name, Ready: t.ready, Files: t.Files, Down: t.rate[0], Up: t.rate[1], Peers: len(t.peers), Known: len(t.known), Total: t.size, Given: t.up.Load(), File: t.want}
	for p := range t.peers {
		if p.seed {
			s.Seeds++
		}
	}
	if !t.ready {
		return s
	}
	soon := t.soon()
	n := len(t.pieces)
	w := min(n, 1200)
	b := make([]byte, w)
	done := 0
	for i := range t.pieces {
		c := byte('a')
		switch p := &t.pieces[i]; {
		case p.done:
			c = 'd'
			done++
		case p.n > 0:
			c = 'c'
		case soon[i]:
			c = 'b'
		}
		k := i * w / n
		if b[k] == 0 || (c != 'd' && (b[k] == 'd' || c > b[k])) { // a square is only full when every piece in it is
			b[k] = c
		}
	}
	s.Blocks, s.Done = string(b), float64(done)/float64(n)
	return s
}

func (t *Torrent) watch() {
	for {
		select {
		case <-t.ctx.Done():
			return
		case <-time.After(time.Second):
		}
		t.mu.Lock()
		for i, n := range []int64{t.down.Load(), t.up.Load()} {
			t.rate[i] = t.rate[i]*.7 + float64(n-t.was[i])*.3
			t.was[i] = n
		}
		for p := range t.peers {
			p.wake() // asks again for anything that never came
		}
		t.mu.Unlock()
	}
}

// look keeps finding people: trackers, and the DHT unless the torrent says it's private.
func (t *Torrent) look() {
	for _, tr := range t.trackers {
		go func() {
			for fails := 0; t.ctx.Err() == nil; {
				ps, again, err := t.announce(t.ctx, tr)
				if err != nil {
					fails++
					again = time.Duration(min(30*fails*fails, 1800)) * time.Second
				} else {
					fails = 0
					t.meet(ps)
				}
				select {
				case <-t.ctx.Done():
				case <-time.After(max(again, 30*time.Second)):
				}
			}
		}()
	}
	for t.ctx.Err() == nil {
		t.mu.Lock()
		p, n := t.private, len(t.peers)
		t.mu.Unlock()
		if !p && n < 30 {
			t.meet(t.dht(t.ctx))
		}
		select {
		case <-t.ctx.Done():
		case <-time.After(time.Minute):
		}
	}
}

// meet remembers addresses to try.
func (t *Torrent) meet(ps []netip.AddrPort) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, a := range ps {
		ip := a.Addr().Unmap()
		if a.Port() == 0 || ip.IsUnspecified() || ip.IsMulticast() || ip.IsLinkLocalUnicast() || (ip.IsLoopback() && !t.c.Local) {
			continue
		}
		if _, ok := t.known[a]; !ok && len(t.known) < 3000 {
			t.known[a] = time.Time{}
			t.queue = append(t.queue, a)
		}
	}
}

func (t *Torrent) dial() {
	var busy atomic.Int32
	for t.ctx.Err() == nil {
		t.mu.Lock()
		var a netip.AddrPort
		idle := t.ready && len(t.readers) == 0 && time.Since(t.used) > 2*time.Minute
		if len(t.queue) > 0 && len(t.peers) < 45 && busy.Load() < 20 && !idle {
			a, t.queue = t.queue[0], t.queue[1:]
			t.known[a] = time.Now()
		} else if len(t.queue) == 0 && len(t.peers) < 20 {
			for k, at := range t.known { // give them another chance after a while
				if time.Since(at) > 2*time.Minute {
					t.queue = append(t.queue, k)
				}
			}
		}
		t.mu.Unlock()
		if !a.IsValid() {
			time.Sleep(200 * time.Millisecond)
			continue
		}
		busy.Add(1)
		go func() {
			c, err := (&net.Dialer{Timeout: 6 * time.Second}).DialContext(t.ctx, "tcp", a.String())
			if err == nil {
				err = t.greet(c)
			}
			busy.Add(-1)
			_ = err
		}()
	}
}

// Reader is an open file in a torrent. Reading waits for the pieces it needs, and they jump the queue.
type Reader struct {
	t   *Torrent
	f   *File
	at  int64
	ctx context.Context
}

func (t *Torrent) Open(ctx context.Context, i int) (*Reader, error) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.ready || i < 0 || i >= len(t.Files) {
		return nil, errors.New("there's no such file in that torrent")
	}
	r := &Reader{t: t, f: t.Files[i], ctx: ctx}
	t.readers[r] = true
	t.want = i
	for p := range t.peers {
		p.wake()
	}
	context.AfterFunc(ctx, func() { t.mu.Lock(); t.cond.Broadcast(); t.mu.Unlock() })
	return r, nil
}

func (r *Reader) Close() error {
	r.t.mu.Lock()
	delete(r.t.readers, r)
	r.t.used = time.Now()
	r.t.mu.Unlock()
	return nil
}

func (r *Reader) Seek(o int64, from int) (int64, error) {
	switch from {
	case io.SeekCurrent:
		o += r.at
	case io.SeekEnd:
		o += r.f.Length
	}
	if o < 0 {
		return 0, errors.New("before the start")
	}
	r.t.mu.Lock()
	r.at = o
	r.t.mu.Unlock()
	return o, nil
}

func (r *Reader) Read(b []byte) (int, error) {
	t := r.t
	t.mu.Lock()
	defer t.mu.Unlock()
	if r.at >= r.f.Length {
		return 0, io.EOF
	}
	g := r.f.off + r.at
	i := int(g / t.plen)
	for !t.pieces[i].done {
		if err := r.ctx.Err(); err != nil {
			return 0, err
		}
		if t.ctx.Err() != nil {
			return 0, errors.New("the torrent was stopped")
		}
		t.cond.Wait()
	}
	n := min(int64(len(b)), int64(i+1)*t.plen-g, r.f.Length-r.at)
	if err := t.disk(b[:n], g, false); err != nil {
		return 0, err
	}
	r.at += n
	return int(n), nil
}

// order gives the missing pieces, most urgent first: what's being read, then the file's two ends, where players look
// for its index, then the rest of it in order.
func (t *Torrent) order(each func(i int) bool) {
	seen := map[int]bool{}
	try := func(a, b int64) bool {
		for i := int(a / t.plen); i <= int(b/t.plen) && i < len(t.pieces); i++ {
			if !t.pieces[i].done && !seen[i] {
				seen[i] = true
				if !each(i) {
					return false
				}
			}
		}
		return true
	}
	for r := range t.readers {
		g := r.f.off + min(r.at, max(r.f.Length-1, 0))
		if !try(g, min(g+max(8<<20, 3*t.plen), r.f.off+r.f.Length-1)) {
			return
		}
	}
	if t.want < 0 {
		return
	}
	f := t.Files[t.want]
	if f.Length == 0 {
		return
	}
	end := f.off + f.Length - 1
	if !try(f.off, min(f.off+1<<20, end)) || !try(max(f.off, end-1<<20), end) {
		return
	}
	from := f.off
	for r := range t.readers {
		if r.f == f {
			from = f.off + min(r.at, f.Length-1)
		}
	}
	if try(from, end) {
		try(f.off, end)
	}
}

func (t *Torrent) soon() map[int]bool {
	m := map[int]bool{}
	t.order(func(i int) bool { m[i] = true; return len(m) < 24 })
	return m
}
