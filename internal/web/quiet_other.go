//go:build !windows

package web

import "os/exec"

func quiet(*exec.Cmd) {}
