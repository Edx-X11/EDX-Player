package web

import (
	"os/exec"
	"strconv"
	"syscall"
)

// quiet keeps a helper from flashing a console window.
func quiet(c *exec.Cmd) { c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }

// family makes stopping a helper stop whatever it started too.
func family(c *exec.Cmd) {
	c.Cancel = func() error {
		k := exec.Command("taskkill", "/T", "/F", "/PID", strconv.Itoa(c.Process.Pid))
		quiet(k)
		if k.Run() != nil {
			return c.Process.Kill()
		}
		return nil
	}
}
