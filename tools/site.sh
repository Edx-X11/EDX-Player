#!/bin/sh
# Puts the website together in build/site: the front page, and the web version under app/
set -e; cd "$(dirname "$0")/.."; o=build/site; rm -rf $o; mkdir -p $o/app; cp site/* docs/*.png web/icon.svg $o/; cp -R web/fonts $o/; cp -R web/*.html web/*.css web/*.js web/*.svg web/*.png web/*.webmanifest web/lib web/thistle web/fonts web/themes web/vis web/plugins web/skins web/songs $o/app/; rm -f $o/app/back.*
python3 - "$o/app/index.html" <<'P'
import sys; p = sys.argv[1]; s = open(p).read()
csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self'; media-src 'self' data: blob: https:; connect-src 'self' ws: wss: blob: https:; frame-src https://www.youtube-nocookie.com https://w.soundcloud.com https://player-widget.mixcloud.com; manifest-src 'self'; worker-src 'self'; form-action 'none'; base-uri 'none'"
open(p, 'w').write(s.replace('<meta charset="utf-8">', f'<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="{csp}"><meta name="referrer" content="strict-origin-when-cross-origin">', 1))
P
echo $o
