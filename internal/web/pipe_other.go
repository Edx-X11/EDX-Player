//go:build !windows

package web

import (
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"time"
)

func discordPipe() (io.ReadWriteCloser, error) {
	for _, e := range []string{"XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"} {
		if d := os.Getenv(e); d != "" {
			if c := knock(d); c != nil {
				return c, nil
			}
		}
	}
	if c := knock("/tmp"); c != nil {
		return c, nil
	}
	return nil, errors.New("nothing is listening")
}

func knock(d string) io.ReadWriteCloser {
	for _, in := range []string{"", "app/com.discordapp.Discord", "snap.discord", "app/dev.vencord.Vesktop"} {
		for i := range 10 {
			if c, err := net.DialTimeout("unix", filepath.Join(d, in, fmt.Sprintf("discord-ipc-%d", i)), time.Second); err == nil {
				return c
			}
		}
	}
	return nil
}
