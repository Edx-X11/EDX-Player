package web

import (
	"context"
	"encoding/xml"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type episode struct {
	Title string  `json:"title"`
	URL   string  `json:"url"`
	Date  string  `json:"date"`
	Dur   float64 `json:"dur"`
	Art   string  `json:"art"`
	Link  string  `json:"link"`
}

type feed struct {
	Title    string    `json:"title"`
	Artist   string    `json:"artist"`
	Art      string    `json:"art"`
	Link     string    `json:"link"`
	Episodes []episode `json:"episodes"`
}

// seconds reads 3725, 62:05 and 1:02:05.
func seconds(s string) (t float64) {
	for _, p := range strings.Split(strings.TrimSpace(s), ":") {
		n, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil || n < 0 {
			return 0
		}
		t = t*60 + n
	}
	return t
}

func when(s string) string {
	s = strings.TrimSpace(s)
	for _, f := range []string{time.RFC1123Z, time.RFC1123, "Mon, 2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04:05 MST", "2 Jan 2006 15:04:05 -0700", "Mon, 2 Jan 2006 15:04 -0700", time.RFC3339, "2006-01-02"} {
		if t, err := time.Parse(f, s); err == nil {
			return t.UTC().Format(time.RFC3339)
		}
	}
	return ""
}

// readFeed takes what a player needs from a podcast's feed.
func readFeed(r io.Reader) (*feed, error) {
	const itunes = "http://www.itunes.com/dtds/podcast-1.0.dtd"
	type picture struct {
		Href string `xml:"href,attr"`
		URL  string `xml:"url"`
	}
	var v struct {
		XMLName xml.Name
		Channel struct {
			Titles []struct {
				XMLName xml.Name
				Text    string `xml:",chardata"`
			} `xml:"title"`
			Links []struct {
				XMLName xml.Name
				Text    string `xml:",chardata"`
			} `xml:"link"`
			Author string    `xml:"http://www.itunes.com/dtds/podcast-1.0.dtd author"`
			Images []picture `xml:"image"`
			Items  []struct {
				Titles []struct {
					XMLName xml.Name
					Text    string `xml:",chardata"`
				} `xml:"title"`
				Link  string `xml:"link"`
				Date  string `xml:"pubDate"`
				Sound struct {
					URL string `xml:"url,attr"`
				} `xml:"enclosure"`
				Dur   string    `xml:"http://www.itunes.com/dtds/podcast-1.0.dtd duration"`
				Image []picture `xml:"image"`
			} `xml:"item"`
		} `xml:"channel"`
	}
	d := xml.NewDecoder(r)
	d.Strict, d.Entity = false, xml.HTMLEntity
	d.CharsetReader = func(set string, in io.Reader) (io.Reader, error) {
		if s := strings.ToLower(set); s == "iso-8859-1" || s == "windows-1252" || s == "latin1" {
			b, err := io.ReadAll(in)
			return strings.NewReader(latin(string(b))), err
		}
		return in, nil
	}
	if err := d.Decode(&v); err != nil || v.XMLName.Local != "rss" {
		return nil, errors.New("that isn't a podcast's feed")
	}
	c := v.Channel
	f := &feed{Artist: strings.TrimSpace(c.Author), Episodes: []episode{}}
	for _, t := range c.Titles {
		if t.XMLName.Space != itunes || f.Title == "" {
			f.Title = strings.TrimSpace(t.Text)
		}
	}
	for _, l := range c.Links {
		if web(strings.TrimSpace(l.Text)) {
			f.Link = strings.TrimSpace(l.Text)
			break
		}
	}
	art := func(l []picture) string {
		for _, p := range l {
			if web(p.Href) {
				return p.Href
			}
		}
		for _, p := range l {
			if u := strings.TrimSpace(p.URL); web(u) {
				return u
			}
		}
		return ""
	}
	f.Art = art(c.Images)
	for _, i := range c.Items {
		if !web(i.Sound.URL) || len(f.Episodes) >= 3000 {
			continue
		}
		e := episode{URL: i.Sound.URL, Date: when(i.Date), Dur: seconds(i.Dur), Art: art(i.Image), Link: strings.TrimSpace(i.Link)}
		for _, t := range i.Titles {
			if t.XMLName.Space != itunes || e.Title == "" {
				e.Title = strings.TrimSpace(t.Text)
			}
		}
		f.Episodes = append(f.Episodes, e)
	}
	return f, nil
}

func (s *Server) feed(ctx context.Context, u string) (any, error) {
	if !web(u) {
		return nil, errors.New("that isn't a web address")
	}
	ctx, off := context.WithTimeout(ctx, 40*time.Second)
	defer off()
	q, err := http.NewRequestWithContext(ctx, "GET", u, nil)
	if err != nil {
		return nil, err
	}
	q.Header.Set("User-Agent", "EDX-Player/"+s.Info.Version+" (+https://github.com/Edx-X11/EDX-Player)")
	q.Header.Set("Accept", "application/rss+xml, application/xml;q=0.9, */*;q=0.5")
	a, err := (&http.Client{Transport: instead{}}).Do(q)
	if err != nil {
		return nil, errors.New(q.URL.Hostname() + " couldn't be reached")
	}
	defer a.Body.Close()
	if a.StatusCode != http.StatusOK {
		return nil, errors.New(q.URL.Hostname() + " answered " + strconv.Itoa(a.StatusCode))
	}
	return readFeed(io.LimitReader(a.Body, 40<<20))
}
