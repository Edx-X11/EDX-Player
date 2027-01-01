package web

import (
	"encoding/binary"
	"errors"
	"math"
	"net"
	"strings"
	"sync"
	"time"
)

// vrchat talks to VRChat over OSC: little messages to a port on this computer, or on a headset in the same home.
type vrchat struct {
	mu   sync.Mutex
	c    net.Conn
	to   string
	last time.Time
}

// What VRChat's chat box holds, and how often it takes a message before it mutes the sender for a while.
const (
	chatLong  = 144
	chatLines = 9
	chatEvery = 1500 * time.Millisecond
)

func oscText(b []byte, s string) []byte {
	b = append(b, s...)
	return append(b, make([]byte, 4-len(s)%4)...)
}

// osc writes one message. It knows the three kinds of value VRChat uses here: text, yes or no, and a fraction.
func osc(path string, args ...any) []byte {
	tags, tail := ",", []byte{}
	for _, a := range args {
		switch v := a.(type) {
		case string:
			tags += "s"
			tail = oscText(tail, v)
		case bool:
			if v {
				tags += "T"
			} else {
				tags += "F"
			}
		case float64:
			tags += "f"
			tail = binary.BigEndian.AppendUint32(tail, math.Float32bits(float32(v)))
		}
	}
	return append(oscText(oscText(nil, path), tags), tail...)
}

// bubble fits words into the chat box. Its length is counted the way VRChat counts, in UTF-16.
func bubble(s string) string {
	s = strings.ReplaceAll(strings.ToValidUTF8(s, ""), "\r", "")
	if l := strings.Split(s, "\n"); len(l) > chatLines {
		s = strings.Join(l[:chatLines], "\n")
	}
	n := 0
	for i, r := range s {
		if r > 0xffff {
			n++
		}
		if n++; n > chatLong {
			return s[:i]
		}
	}
	return s
}

func (v *vrchat) send(to string, b ...[]byte) error {
	if to == "" {
		to = "127.0.0.1:9000"
	}
	h, _, err := net.SplitHostPort(to)
	if ip := net.ParseIP(h); err != nil || ip == nil || !(ip.IsLoopback() || ip.IsPrivate()) {
		return errors.New("VRChat's address should be a number on this computer or your home network, such as 127.0.0.1:9000")
	}
	if v.c == nil || v.to != to {
		if v.c != nil {
			v.c.Close()
		}
		if v.c, err = net.Dial("udp", to); err != nil {
			v.c = nil
			return err
		}
		v.to = to
	}
	for _, m := range b {
		v.c.Write(m) // nobody listening isn't an error: VRChat may just be closed
	}
	return nil
}

// say puts words over the player's head. Empty words take the bubble away.
func (v *vrchat) say(to, s string) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	if s != "" && time.Since(v.last) < chatEvery {
		return errors.New("too soon after the last one")
	}
	v.last = time.Now()
	return v.send(to, osc("/chatbox/input", bubble(s), true, false)) // straight into the bubble, without the notification sound
}

// feel sends the music to the avatar, for avatars made to use it.
func (v *vrchat) feel(to string, playing bool, f map[string]float64) error {
	v.mu.Lock()
	defer v.mu.Unlock()
	m := [][]byte{osc("/avatar/parameters/EDXPlaying", playing)}
	for _, k := range []string{"Beat", "Bass", "Mid", "Treble", "Progress"} {
		if x, ok := f[k]; ok && !math.IsNaN(x) {
			m = append(m, osc("/avatar/parameters/EDX"+k, min(1, max(0, x))))
		}
	}
	return v.send(to, m...)
}
