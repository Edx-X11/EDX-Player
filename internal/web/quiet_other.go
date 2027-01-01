//go:build !windows

package web

import (
	"os/exec"
	"syscall"
)

func quiet(*exec.Cmd) {}

// family makes stopping a helper stop whatever it started too.
func family(c *exec.Cmd) {
	c.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	c.Cancel = func() error { return syscall.Kill(-c.Process.Pid, syscall.SIGKILL) }
}
