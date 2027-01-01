package web

import (
	"os/exec"
	"syscall"
)

// quiet keeps a helper from flashing a console window.
func quiet(c *exec.Cmd) { c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true} }
