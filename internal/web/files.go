package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"
)

var kinds = map[string]string{
	".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".m4b": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".weba": "audio/webm",
	".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/mp4", ".ogv": "video/ogg", ".mkv": "video/x-matroska",
	// these need ffmpeg
	".avi": "video/x-msvideo", ".wmv": "video/x-ms-wmv", ".flv": "video/x-flv", ".mpg": "video/mpeg", ".mpeg": "video/mpeg", ".ts": "video/mp2t", ".m2ts": "video/mp2t", ".vob": "video/mpeg", ".3gp": "video/3gpp", ".divx": "video/x-msvideo", ".rm": "application/vnd.rn-realmedia", ".rmvb": "application/vnd.rn-realmedia", ".asf": "video/x-ms-asf",
	".wma": "audio/x-ms-wma", ".aiff": "audio/aiff", ".aif": "audio/aiff", ".ape": "audio/x-ape", ".wv": "audio/x-wavpack", ".mka": "audio/x-matroska", ".ac3": "audio/ac3", ".dts": "audio/vnd.dts", ".amr": "audio/amr", ".mpc": "audio/x-musepack", ".tta": "audio/x-tta",
}

// beside a song: words, subtitles, covers and lists
var extras = map[string]string{".lrc": "text/plain", ".srt": "text/plain", ".vtt": "text/plain", ".ass": "text/plain", ".ssa": "text/plain", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".m3u": "text/plain", ".m3u8": "text/plain", ".pls": "text/plain", ".xspf": "text/plain", ".wsz": "application/zip", ".torrent": "application/x-bittorrent"}

func kind(p string) string {
	e := strings.ToLower(filepath.Ext(p))
	if k := kinds[e]; k != "" {
		return k
	}
	return extras[e]
}

// find looks for a helper on the PATH and in the places programs opened from an icon don't see.
func find(name string) string {
	if p := os.Getenv("EDX_PLAYER_" + strings.ToUpper(strings.ReplaceAll(name, "-", "_"))); p != "" {
		return p
	}
	if p, err := exec.LookPath(name); err == nil {
		return p
	}
	x := ""
	if runtime.GOOS == "windows" {
		x = ".exe"
	}
	h, _ := os.UserHomeDir()
	me, _ := os.Executable()
	for _, d := range []string{"/opt/homebrew/bin", "/usr/local/bin", "/opt/local/bin", filepath.Join(h, ".local/bin"), filepath.Dir(me)} {
		p := filepath.Join(d, name+x)
		if i, err := os.Stat(p); err == nil && !i.IsDir() {
			return p
		}
	}
	return ""
}

// allow lets the page read one file the person opened by hand, and the folder's extras beside it.
func (s *Server) allow(p string) {
	s.mu.Lock()
	s.single[filepath.Clean(p)] = true
	s.mu.Unlock()
}

// real gives the true path of a file the page may read: one in a library folder, or one opened by hand.
func (s *Server) real(p string) (string, error) {
	no := errors.New("that file isn't in your library")
	if !filepath.IsAbs(p) || kind(p) == "" {
		return "", no
	}
	p = filepath.Clean(p)
	true_, err := filepath.EvalSymlinks(p)
	if err != nil {
		return "", errors.New("that file has moved, or its drive isn't connected")
	}
	if kind(true_) == "" { // a link that looks like a song and isn't
		return "", no
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	for o := range s.single {
		if p == o || (filepath.Dir(p) == filepath.Dir(o) && extras[strings.ToLower(filepath.Ext(p))] != "") {
			return true_, nil
		}
	}
	for _, r := range append([]string{s.shelf()}, s.roots...) {
		rr, err := filepath.EvalSymlinks(r)
		if err != nil {
			continue
		}
		if rel, err := filepath.Rel(rr, true_); err == nil && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			return true_, nil
		}
	}
	return "", no
}

func (s *Server) file(w http.ResponseWriter, r *http.Request) {
	p, err := s.real(r.URL.Query().Get("p"))
	if err != nil {
		http.Error(w, sentence(err.Error()), http.StatusNotFound)
		return
	}
	f, err := os.Open(p)
	if err != nil {
		http.Error(w, "That file couldn't be opened.", http.StatusNotFound)
		return
	}
	defer f.Close()
	i, err := f.Stat()
	if err != nil || !i.Mode().IsRegular() {
		http.Error(w, "That isn't a file.", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", kind(p))
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	short(r)
	http.ServeContent(w, r, "", i.ModTime(), f)
}

// short answers "everything from here on" with a few megabytes. Players ask again for the rest, and meanwhile the
// connection is free: a browser keeps only six to one place, and half-read films would use them up.
func short(r *http.Request) {
	g, ok := strings.CutPrefix(r.Header.Get("Range"), "bytes=")
	if !ok || !strings.HasSuffix(g, "-") {
		return
	}
	if n, err := strconv.ParseInt(strings.TrimSuffix(g, "-"), 10, 64); err == nil && n >= 0 && n < 1<<60 {
		r.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", n, n+(4<<20)-1))
	}
}

// root adds or removes a library folder.
func (s *Server) root(p string, add bool) (any, error) {
	if h, err := os.UserHomeDir(); err == nil && (p == "~" || strings.HasPrefix(p, "~/")) {
		p = filepath.Join(h, p[1:])
	}
	p = filepath.Clean(p)
	if add {
		if i, err := os.Stat(p); !filepath.IsAbs(p) || err != nil || !i.IsDir() {
			return nil, errors.New("there's no folder there. Give its whole path, such as " + example())
		}
	}
	s.mu.Lock()
	s.roots = slices.DeleteFunc(s.roots, func(x string) bool { return x == p })
	if add {
		s.roots = append(s.roots, p)
	}
	b, _ := json.Marshal(s.roots)
	out := slices.Clone(s.roots)
	s.mu.Unlock()
	return out, s.S.Write("roots", b)
}

func example() string {
	h, err := os.UserHomeDir()
	if err != nil {
		return "/home/you/Music"
	}
	return filepath.Join(h, "Music")
}

type found struct {
	Path string `json:"p"`
	Size int64  `json:"s"`
	Time int64  `json:"t"`
}

// scan lists every song and video in the library folders.
func (s *Server) scan() (any, error) {
	s.mu.Lock()
	roots := slices.Clone(s.roots)
	s.mu.Unlock()
	out, lost, seen := []found{}, []string{}, map[string]bool{}
	for _, r := range roots {
		if _, err := os.Stat(r); err != nil {
			lost = append(lost, r)
			continue
		}
		filepath.WalkDir(r, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return nil
			}
			n := d.Name()
			if p != r && (strings.HasPrefix(n, ".") || n == "node_modules" || n == "$RECYCLE.BIN") {
				if d.IsDir() {
					return fs.SkipDir
				}
				return nil
			}
			if d.IsDir() || kinds[strings.ToLower(filepath.Ext(n))] == "" || seen[p] || len(out) >= 200000 {
				return nil
			}
			if i, err := d.Info(); err == nil && i.Mode().IsRegular() {
				seen[p] = true
				out = append(out, found{p, i.Size(), i.ModTime().Unix()})
			}
			return nil
		})
	}
	return map[string]any{"files": out, "lost": lost}, nil
}

// beside lists the lyrics, subtitles and covers that go with a file.
func (s *Server) beside(p string) (any, error) {
	if _, err := s.real(p); err != nil {
		return nil, err
	}
	es, err := os.ReadDir(filepath.Dir(p))
	if err != nil {
		return nil, err
	}
	stem := strings.ToLower(strings.TrimSuffix(filepath.Base(p), filepath.Ext(p)))
	out := map[string][]string{"words": {}, "subs": {}, "cover": {}}
	for _, e := range es {
		n := strings.ToLower(e.Name())
		full := filepath.Join(filepath.Dir(p), e.Name())
		switch x := filepath.Ext(n); x {
		case ".lrc":
			if strings.HasPrefix(n, stem) {
				out["words"] = append(out["words"], full)
			}
		case ".srt", ".vtt", ".ass", ".ssa":
			if strings.HasPrefix(n, stem) {
				out["subs"] = append(out["subs"], full)
			}
		case ".jpg", ".jpeg", ".png", ".webp":
			if b := strings.TrimSuffix(n, x); b == stem || slices.Contains([]string{"cover", "folder", "front", "album"}, b) {
				out["cover"] = append(out["cover"], full)
			}
		}
	}
	return out, nil
}

// pick shows the system's own window for choosing a folder or files.
func (s *Server) pick(ctx context.Context, folder bool) (any, error) {
	ctx, stop := context.WithTimeout(ctx, 10*time.Minute)
	defer stop()
	var c *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		q := `set x to choose file with prompt "Open in EDX Player" with multiple selections allowed
set o to ""
repeat with f in x
set o to o & POSIX path of f & linefeed
end repeat
o`
		if folder {
			q = `POSIX path of (choose folder with prompt "Add a folder to EDX Player")`
		}
		c = exec.CommandContext(ctx, "/usr/bin/osascript", "-e", "activate", "-e", q)
	case "windows":
		q := `Add-Type -AssemblyName System.Windows.Forms;[Console]::OutputEncoding=[Text.Encoding]::UTF8;$o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true};`
		if folder {
			q += `$d=New-Object System.Windows.Forms.FolderBrowserDialog;if($d.ShowDialog($o) -eq 'OK'){$d.SelectedPath}`
		} else {
			q += `$d=New-Object System.Windows.Forms.OpenFileDialog;$d.Multiselect=$true;if($d.ShowDialog($o) -eq 'OK'){$d.FileNames}`
		}
		c = exec.CommandContext(ctx, "powershell", "-NoProfile", "-STA", "-Command", q)
		quiet(c)
	default:
		if p := find("zenity"); p != "" {
			a := []string{"--file-selection", "--title=EDX Player", "--separator=\n"}
			if folder {
				a = append(a, "--directory")
			} else {
				a = append(a, "--multiple")
			}
			c = exec.CommandContext(ctx, p, a...)
		} else if p := find("kdialog"); p != "" {
			if folder {
				c = exec.CommandContext(ctx, p, "--getexistingdirectory", example())
			} else {
				c = exec.CommandContext(ctx, p, "--getopenfilename", example(), "--multiple", "--separate-output")
			}
		} else {
			return nil, errors.New("there's no file window to show here. Type the folder's path instead, or install zenity or kdialog")
		}
	}
	b, err := c.Output()
	if err != nil {
		return []string{}, nil // closed without choosing
	}
	out := []string{}
	for _, l := range strings.Split(string(b), "\n") {
		if l = strings.TrimRight(l, "\r"); l != "" && filepath.IsAbs(l) {
			l = filepath.Clean(l)
			if !folder {
				if kind(l) == "" {
					continue
				}
				s.allow(l)
			}
			out = append(out, l)
		}
	}
	return out, nil
}

func init() {
	mime.AddExtensionType(".rbis", "text/plain; charset=utf-8")
	mime.AddExtensionType(".wasm", "application/wasm")
}
