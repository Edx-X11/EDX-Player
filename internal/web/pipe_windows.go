package web

import (
	"errors"
	"fmt"
	"io"
	"os"
)

func discordPipe() (io.ReadWriteCloser, error) {
	for i := range 10 {
		if f, err := os.OpenFile(fmt.Sprintf(`\\.\pipe\discord-ipc-%d`, i), os.O_RDWR, 0); err == nil {
			return f, nil
		}
	}
	return nil, errors.New("nothing is listening")
}
