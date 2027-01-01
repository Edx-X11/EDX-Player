// Package torrent streams files from BitTorrent swarms in the order they're watched. It speaks the original protocol
// (BEP 3) with magnet links (9), extensions (10), UDP trackers (15), multiple trackers (12), peer exchange (11) and a
// look-up-only DHT (5, 43). It needs nothing outside the standard library.
package torrent

import (
	"bytes"
	"errors"
	"sort"
	"strconv"
)

var errBen = errors.New("that isn't a valid torrent")

// decode reads one bencoded value: int64, string, []any or map[string]any. It gives back what's left over.
func decode(b []byte) (any, []byte, error) { return dec(b, 0) }

func dec(b []byte, deep int) (any, []byte, error) {
	if len(b) == 0 || deep > 32 {
		return nil, nil, errBen
	}
	switch c := b[0]; {
	case c == 'i':
		e := bytes.IndexByte(b, 'e')
		if e < 2 || e > 22 {
			return nil, nil, errBen
		}
		n, err := strconv.ParseInt(string(b[1:e]), 10, 64)
		return n, b[e+1:], err
	case c == 'l':
		out := []any{}
		for b = b[1:]; len(b) > 0 && b[0] != 'e'; {
			v, r, err := dec(b, deep+1)
			if err != nil {
				return nil, nil, err
			}
			out, b = append(out, v), r
		}
		if len(b) == 0 {
			return nil, nil, errBen
		}
		return out, b[1:], nil
	case c == 'd':
		out := map[string]any{}
		for b = b[1:]; len(b) > 0 && b[0] != 'e'; {
			k, r, err := dec(b, deep+1)
			if err != nil {
				return nil, nil, err
			}
			ks, ok := k.(string)
			if !ok {
				return nil, nil, errBen
			}
			v, r2, err := dec(r, deep+1)
			if err != nil {
				return nil, nil, err
			}
			out[ks], b = v, r2
		}
		if len(b) == 0 {
			return nil, nil, errBen
		}
		return out, b[1:], nil
	case c >= '0' && c <= '9':
		i := bytes.IndexByte(b, ':')
		if i < 1 || i > 10 {
			return nil, nil, errBen
		}
		n, err := strconv.Atoi(string(b[:i]))
		if err != nil || n < 0 || n > len(b)-i-1 {
			return nil, nil, errBen
		}
		return string(b[i+1 : i+1+n]), b[i+1+n:], nil
	}
	return nil, nil, errBen
}

// raw finds a key in the outermost dictionary and gives its value exactly as written, which is what an info hash covers.
func raw(b []byte, key string) ([]byte, error) {
	if len(b) == 0 || b[0] != 'd' {
		return nil, errBen
	}
	for b = b[1:]; len(b) > 0 && b[0] != 'e'; {
		k, r, err := decode(b)
		if err != nil {
			return nil, err
		}
		_, r2, err := decode(r)
		if err != nil {
			return nil, err
		}
		if k == key {
			return r[:len(r)-len(r2)], nil
		}
		b = r2
	}
	return nil, errBen
}

func encode(v any) []byte {
	var b bytes.Buffer
	enc(&b, v)
	return b.Bytes()
}

func enc(b *bytes.Buffer, v any) {
	switch x := v.(type) {
	case int:
		b.WriteString("i" + strconv.Itoa(x) + "e")
	case int64:
		b.WriteString("i" + strconv.FormatInt(x, 10) + "e")
	case string:
		b.WriteString(strconv.Itoa(len(x)) + ":" + x)
	case []byte:
		enc(b, string(x))
	case []any:
		b.WriteByte('l')
		for _, y := range x {
			enc(b, y)
		}
		b.WriteByte('e')
	case map[string]any:
		ks := make([]string, 0, len(x))
		for k := range x {
			ks = append(ks, k)
		}
		sort.Strings(ks)
		b.WriteByte('d')
		for _, k := range ks {
			enc(b, k)
			enc(b, x[k])
		}
		b.WriteByte('e')
	}
}

func dict(v any) map[string]any { m, _ := v.(map[string]any); return m }
func text(v any) string         { s, _ := v.(string); return s }
func num(v any) int64           { n, _ := v.(int64); return n }
func list(v any) []any          { l, _ := v.([]any); return l }
