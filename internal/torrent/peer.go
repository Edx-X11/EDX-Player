package torrent

import (
	"bufio"
	"crypto/sha1"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"io"
	"net"
	"net/netip"
	"sync"
	"time"
)

type peer struct {
	t      *Torrent
	c      net.Conn
	out    chan []byte
	nudge  chan bool
	has    []bool
	early  []byte // a bitfield that came before we knew how many pieces there are
	all    bool
	seed   bool
	choked bool
	shut   bool // we're choking them
	keen   bool // they want something from us
	told   bool
	asked  map[[2]int]time.Time
	metaID int
	pexID  int
	wmu    sync.Mutex
	bad    int
}

var zero time.Time

func hello(h, id [20]byte) []byte {
	b := append([]byte("\x13BitTorrent protocol\x00\x00\x00\x00\x00\x10\x00\x00"), h[:]...)
	return append(b, id[:]...)
}

func readHello(c net.Conn) (h, id [20]byte, more bool, err error) {
	b := make([]byte, 68)
	if _, err = io.ReadFull(c, b); err != nil {
		return
	}
	if string(b[:20]) != "\x13BitTorrent protocol" {
		err = errors.New("not BitTorrent")
		return
	}
	copy(h[:], b[28:])
	copy(id[:], b[48:])
	return h, id, b[25]&0x10 != 0, nil
}

// welcome takes somebody who connected to us.
func (c *Client) welcome(x net.Conn) {
	x.SetDeadline(time.Now().Add(10 * time.Second))
	h, id, more, err := readHello(x)
	c.mu.Lock()
	t := c.all[h]
	c.mu.Unlock()
	if err != nil || t == nil || id == c.id {
		x.Close()
		return
	}
	x.Write(hello(h, c.id))
	t.talk(x, more)
}

// greet says hello first.
func (t *Torrent) greet(x net.Conn) error {
	x.SetDeadline(time.Now().Add(10 * time.Second))
	x.Write(hello(t.Hash, t.c.id))
	h, id, more, err := readHello(x)
	if err != nil || h != t.Hash || id == t.c.id {
		x.Close()
		return errors.New("wrong number")
	}
	go t.talk(x, more)
	return nil
}

func msg(id byte, parts ...uint32) []byte {
	b := make([]byte, 5+4*len(parts))
	binary.BigEndian.PutUint32(b, uint32(1+4*len(parts)))
	b[4] = id
	for i, p := range parts {
		binary.BigEndian.PutUint32(b[5+4*i:], p)
	}
	return b
}

func extended(id int, v any, tail []byte) []byte {
	e := append(encode(v), tail...)
	b := make([]byte, 6, 6+len(e))
	binary.BigEndian.PutUint32(b, uint32(2+len(e)))
	b[4], b[5] = 20, byte(id)
	return append(b, e...)
}

func (p *peer) send(b []byte) {
	select {
	case p.out <- b:
	default:
		p.c.Close() // it stopped listening
	}
}

func (p *peer) wake() {
	select {
	case p.nudge <- true:
	default:
	}
}

func (t *Torrent) talk(x net.Conn, more bool) {
	p := &peer{t: t, c: x, out: make(chan []byte, 600), nudge: make(chan bool, 1), choked: true, shut: true, asked: map[[2]int]time.Time{}}
	t.mu.Lock()
	if len(t.peers) >= 60 || t.ctx.Err() != nil {
		t.mu.Unlock()
		x.Close()
		return
	}
	t.peers[p] = true
	if more {
		m := map[string]any{"m": map[string]any{"ut_metadata": 1, "ut_pex": 2}, "v": "EDX Player", "p": t.c.port, "reqq": 250}
		if t.ready {
			m["metadata_size"] = len(t.info)
		}
		p.send(extended(0, m, nil))
	}
	if t.ready {
		p.field()
	}
	t.mu.Unlock()
	done := make(chan bool)
	go func() { // writes
		idle := time.NewTicker(90 * time.Second)
		defer idle.Stop()
		for {
			var b []byte
			select {
			case <-done:
				return
			case b = <-p.out:
			case <-idle.C:
				b = []byte{0, 0, 0, 0}
			case <-p.nudge:
				p.ask()
				continue
			}
			x.SetWriteDeadline(time.Now().Add(30 * time.Second))
			if _, err := x.Write(b); err != nil {
				x.Close()
				return
			}
		}
	}()
	p.listen()
	close(done)
	x.Close()
	t.mu.Lock()
	delete(t.peers, p)
	for k := range p.asked {
		if t.ready && k[1] < len(t.pieces[k[0]].ask) {
			t.pieces[k[0]].ask[k[1]] = zero
		}
	}
	for q := range t.peers {
		q.wake()
	}
	t.mu.Unlock()
}

// field tells them which pieces are here.
func (p *peer) field() {
	p.told = true
	n := len(p.t.pieces)
	b := make([]byte, 5+(n+7)/8)
	binary.BigEndian.PutUint32(b, uint32(len(b)-4))
	b[4] = 5
	any := false
	for i := range p.t.pieces {
		if p.t.pieces[i].done {
			b[5+i/8] |= 0x80 >> (i % 8)
			any = true
		}
	}
	if any {
		p.send(b)
	}
	p.send(msg(2)) // interested
}

func (p *peer) listen() {
	r := bufio.NewReaderSize(p.c, 64<<10)
	head := make([]byte, 4)
	for {
		p.c.SetReadDeadline(time.Now().Add(150 * time.Second))
		if _, err := io.ReadFull(r, head); err != nil {
			return
		}
		n := binary.BigEndian.Uint32(head)
		if n == 0 {
			continue
		}
		if n > 2<<20 {
			return
		}
		b := make([]byte, n)
		if _, err := io.ReadFull(r, b); err != nil {
			return
		}
		if !p.hear(b[0], b[1:]) {
			return
		}
	}
}

func (p *peer) hear(id byte, b []byte) bool {
	t := p.t
	at := func(i int) int { return int(binary.BigEndian.Uint32(b[4*i:])) }
	t.mu.Lock()
	defer t.mu.Unlock()
	switch id {
	case 0:
		p.choked = true
		p.drop()
	case 1:
		p.choked = false
		p.wake()
	case 2:
		p.keen = true
		if p.shut && (t.c.Share || t.busy()) {
			n := 0
			for q := range t.peers {
				if !q.shut {
					n++
				}
			}
			if n < 12 {
				p.shut = false
				p.send(msg(1))
			}
		}
	case 3:
		p.keen = false
	case 4:
		if len(b) != 4 {
			return false
		}
		if i := at(0); t.ready && i < len(t.pieces) {
			p.grow()
			p.has[i] = true
			p.wake()
		} else if !t.ready {
			p.all = false
		}
	case 5:
		if t.ready {
			return p.bits(b)
		}
		p.early = b
	case 6: // they'd like a block
		if len(b) != 12 {
			return false
		}
		i, o, n := at(0), at(1), at(2)
		if p.shut || !t.ready || i < 0 || i >= len(t.pieces) || !t.pieces[i].done || n <= 0 || n > 128<<10 || o < 0 || int64(o+n) > t.pieceLen(i) {
			return true
		}
		if len(p.out) > 400 {
			return true
		}
		out := make([]byte, 13+n)
		binary.BigEndian.PutUint32(out, uint32(9+n))
		out[4] = 7
		binary.BigEndian.PutUint32(out[5:], uint32(i))
		binary.BigEndian.PutUint32(out[9:], uint32(o))
		if t.disk(out[13:], int64(i)*t.plen+int64(o), false) == nil {
			p.send(out)
			t.up.Add(int64(n))
		}
	case 7:
		if len(b) < 9 {
			return false
		}
		p.take(at(0), at(1), b[8:])
		return p.bad < 3
	case 20:
		if len(b) < 2 {
			return false
		}
		return p.extra(b[0], b[1:])
	}
	return true
}

func (t *Torrent) busy() bool { return len(t.readers) > 0 || time.Since(t.used) < time.Minute }

func (p *peer) grow() {
	if p.has == nil {
		p.has = make([]bool, len(p.t.pieces))
	}
}

func (p *peer) bits(b []byte) bool {
	p.grow()
	if len(b) != (len(p.has)+7)/8 {
		return false
	}
	p.seed = true
	for i := range p.has {
		p.has[i] = b[i/8]&(0x80>>(i%8)) != 0
		p.seed = p.seed && p.has[i]
	}
	p.wake()
	return true
}

func (p *peer) drop() {
	for k := range p.asked {
		if pc := &p.t.pieces[k[0]]; k[1] < len(pc.ask) {
			pc.ask[k[1]] = zero
		}
	}
	clear(p.asked)
}

// ask keeps a pipeline of requests open. Blocks someone else is slow with are asked for twice when they're urgent.
func (p *peer) ask() {
	t := p.t
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.ready {
		if p.metaID > 0 && t.metaLen > 0 {
			p.askMeta()
		}
		return
	}
	if !p.told {
		p.field()
	}
	if p.early != nil {
		b := p.early
		p.early = nil
		if !p.bits(b) {
			p.c.Close()
			return
		}
	}
	if p.choked || p.has == nil {
		return
	}
	now := time.Now()
	for k, at := range p.asked {
		if now.Sub(at) > 20*time.Second {
			delete(p.asked, k)
			p.bad++
		}
	}
	if p.bad > 60 {
		p.c.Close()
		return
	}
	urgent := 0
	t.order(func(i int) bool {
		if !p.has[i] {
			return true
		}
		pc := &t.pieces[i]
		if pc.buf == nil {
			n := t.pieceLen(i)
			pc.buf, pc.got, pc.ask, pc.from = make([]byte, n), make([]bool, (n+block-1)/block), make([]time.Time, (n+block-1)/block), map[*peer]bool{}
		}
		late := 12 * time.Second
		if urgent < 3 && len(t.readers) > 0 {
			late = 2500 * time.Millisecond
		}
		urgent++
		for k := range pc.got {
			if len(p.asked) >= 40 {
				return false
			}
			if _, mine := p.asked[[2]int{i, k}]; mine || pc.got[k] || now.Sub(pc.ask[k]) < late {
				continue
			}
			pc.ask[k] = now
			p.asked[[2]int{i, k}] = now
			p.send(msg(6, uint32(i), uint32(k*block), uint32(min(block, len(pc.buf)-k*block))))
		}
		return urgent < 64
	})
}

func (p *peer) take(i, o int, b []byte) {
	t := p.t
	if !t.ready || i < 0 || i >= len(t.pieces) || o < 0 || o%block != 0 {
		return
	}
	k := o / block
	delete(p.asked, [2]int{i, k})
	t.down.Add(int64(len(b)))
	pc := &t.pieces[i]
	if pc.done || pc.buf == nil || k >= len(pc.got) || pc.got[k] || len(b) != min(block, len(pc.buf)-o) {
		p.wake()
		return
	}
	copy(pc.buf[o:], b)
	pc.got[k] = true
	pc.n++
	pc.from[p] = true
	p.bad = 0
	if pc.n == len(pc.got) {
		buf, from := pc.buf, pc.from
		*pc = piece{}
		if sha1.Sum(buf) == [20]byte([]byte(t.hashes[i*20:i*20+20])) {
			if err := t.disk(buf, int64(i)*t.plen, true); err != nil {
				t.err = err
				return
			}
			pc.done = true
			for q := range t.peers {
				if q.told {
					q.send(msg(4, uint32(i)))
				}
			}
			t.cond.Broadcast()
		} else if len(from) == 1 {
			p.c.Close() // it sent rubbish
			return
		}
	}
	p.wake()
}

// extra handles the newer messages: the torrent's description for magnet links, and who else is here.
func (p *peer) extra(id byte, b []byte) bool {
	t := p.t
	v, tail, err := decode(b)
	if err != nil {
		return true
	}
	d := dict(v)
	switch id {
	case 0:
		p.metaID, p.pexID = int(num(dict(d["m"])["ut_metadata"])), int(num(dict(d["m"])["ut_pex"]))
		if n := int(num(d["metadata_size"])); n > 0 && n < 16<<20 && !t.ready && t.metaLen == 0 {
			t.metaLen = n
			t.meta = make([][]byte, (n+block-1)/block)
		}
		if port := num(d["p"]); port > 0 && port < 65536 {
			if a, ok := p.c.RemoteAddr().(*net.TCPAddr); ok {
				t.known[netip.AddrPortFrom(a.AddrPort().Addr().Unmap(), uint16(port))] = time.Now()
			}
		}
		p.wake()
	case 1:
		k := int(num(d["piece"]))
		switch num(d["msg_type"]) {
		case 0:
			if p.metaID > 0 && t.ready && k >= 0 && k*block < len(t.info) {
				p.send(extended(p.metaID, map[string]any{"msg_type": 1, "piece": k, "total_size": len(t.info)}, t.info[k*block:min((k+1)*block, len(t.info))]))
			}
		case 1:
			if t.ready || k < 0 || k >= len(t.meta) || len(tail) != min(block, t.metaLen-k*block) {
				return true
			}
			t.meta[k] = append([]byte{}, tail...)
			var all []byte
			for _, x := range t.meta {
				if x == nil {
					return true
				}
				all = append(all, x...)
			}
			if sha1.Sum(all) != t.Hash {
				t.metaLen, t.meta = 0, nil
				return false
			}
			t.mu.Unlock()
			err := t.learn(all)
			t.mu.Lock()
			if err != nil {
				t.err = err
			}
		}
	case 2:
		if !t.private {
			ps := append(compact(text(d["added"]), 6), compact(text(d["added6"]), 18)...)
			go t.meet(ps[:min(len(ps), 100)])
		}
	}
	return true
}

func (p *peer) askMeta() {
	for k, x := range p.t.meta {
		if x == nil {
			p.send(extended(p.metaID, map[string]any{"msg_type": 0, "piece": k}, nil))
		}
	}
}

func (t *Torrent) ID() string { return hex.EncodeToString(t.Hash[:]) }
