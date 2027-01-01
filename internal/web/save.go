package web

import (
	"bufio"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

var going = regexp.MustCompile(`^EDX (\d+) ([\d.]+|NA)`)

// helpers makes sure yt-dlp finds ffmpeg and Deno too: a program opened from the Dock isn't told where Homebrew's are.
func (s *Server) helpers(c *exec.Cmd) {
	p := []string{os.Getenv("PATH")}
	for _, n := range []string{"yt-dlp", "ffmpeg", "deno"} {
		if b := s.bins[n]; b != "" {
			p = append(p, filepath.Dir(b))
		}
	}
	c.Env = append(os.Environ(), "PATH="+strings.Join(p, string(os.PathListSeparator)), "PYTHONIOENCODING=utf-8")
}

// save keeps a page's sound or video with yt-dlp, which the person has to have installed and turned on.
func (s *Server) save(key, u, want string, f map[string]string) error {
	if s.bins["yt-dlp"] == "" {
		return errors.New("yt-dlp isn't installed on this computer")
	}
	if !web(u) || (want != "sound" && want != "video") {
		return errors.New("that can't be saved")
	}
	return s.job(key, func(ctx context.Context, g *got) (string, error) { return s.saving(ctx, u, want, f, g) })
}

func (s *Server) saving(ctx context.Context, u, want string, f map[string]string, g *got) (string, error) {
	dir, err := Downloads()
	if err == nil {
		err = os.MkdirAll(dir, 0o755)
	}
	if err != nil {
		return "", errors.New("the folder for downloads couldn't be made")
	}
	tmp, err := os.MkdirTemp(dir, ".coming-*")
	if err != nil {
		return "", errors.New("there's no writing to " + dir)
	}
	defer os.RemoveAll(tmp)
	a := []string{"--ignore-config", "--no-playlist", "-I", "1", "--no-mtime", "--newline", "--progress", "--max-filesize", "8G", "--match-filters", "!is_live", "--socket-timeout", "30",
		"--progress-template", "download:EDX %(progress.downloaded_bytes)d %(progress.total_bytes,progress.total_bytes_estimate)s", "-o", filepath.Join(strings.ReplaceAll(tmp, "%", "%%"), "%(title).120B.%(ext)s")}
	if s.Info.FFmpeg {
		a = append(a, "--ffmpeg-location", filepath.Dir(s.bins["ffmpeg"]), "--embed-metadata")
	}
	switch {
	case want == "sound" && s.Info.FFmpeg:
		a = append(a, "-f", "ba[ext=m4a]/ba[ext=mp3]/ba/b", "-x")
	case want == "sound": // without ffmpeg the sound can't be taken out of a video
		a = append(a, "-f", "ba[ext=m4a]/ba[ext=mp3]/ba")
	case s.Info.FFmpeg:
		a = append(a, "-f", "bv*[vcodec^=avc1][height<=1080]+ba[ext=m4a]/bv*[height<=1080]+ba/b", "--merge-output-format", "mp4/mkv")
	default:
		a = append(a, "-f", "b[ext=mp4]/b")
	}
	c := exec.CommandContext(ctx, s.bins["yt-dlp"], append(a, "--", u)...)
	quiet(c)
	family(c)
	s.helpers(c)
	c.WaitDelay = 5 * time.Second
	r, w := io.Pipe()
	c.Stdout, c.Stderr = w, w
	if err := c.Start(); err != nil {
		return "", errors.New("yt-dlp didn't start")
	}
	end := make(chan error, 1)
	go func() { e := c.Wait(); w.Close(); end <- e }()
	bad, told := "", time.Time{}
	l := bufio.NewScanner(r)
	l.Buffer(nil, 1<<20)
	for l.Scan() {
		t := strings.TrimSpace(l.Text())
		if m := going.FindStringSubmatch(t); m != nil {
			g.N, _ = strconv.ParseInt(m[1], 10, 64)
			n, _ := strconv.ParseFloat(m[2], 64)
			g.Of = int64(n)
			if time.Since(told) > 250*time.Millisecond {
				told = time.Now()
				s.tell("free", *g)
			}
		} else if x, ok := strings.CutPrefix(t, "ERROR:"); ok && bad == "" {
			bad = strings.TrimSpace(x)
		}
	}
	io.Copy(io.Discard, r)
	err = <-end
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	if err != nil {
		if strings.Contains(bad, "Requested format") && !s.Info.FFmpeg {
			return "", errors.New("that one needs ffmpeg, which isn't installed")
		}
		if bad == "" {
			bad = "it gave no reason"
		}
		return "", errors.New("yt-dlp couldn't save it: " + bad[:min(len(bad), 300)])
	}
	from, big := "", int64(0)
	es, _ := os.ReadDir(tmp)
	for _, e := range es {
		if i, err := e.Info(); err == nil && i.Mode().IsRegular() && kinds[strings.ToLower(filepath.Ext(e.Name()))] != "" && i.Size() > big {
			from, big = filepath.Join(tmp, e.Name()), i.Size()
		}
	}
	if from == "" {
		return "", errors.New("nothing was saved. Live shows can't be, and neither can very big files")
	}
	g.N, g.Of = big, big
	if f["title"] == "" {
		f = map[string]string{"title": strings.TrimSuffix(filepath.Base(from), filepath.Ext(from))}
	}
	writing.Lock()
	defer writing.Unlock()
	return s.keep(from, dir, strings.ToLower(filepath.Ext(from)), f)
}
