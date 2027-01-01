// Package web holds the app's page.
package web

import "embed"

//go:embed *.html *.css *.js *.svg *.png *.webmanifest lib fonts thistle themes vis plugins skins
var Files embed.FS
