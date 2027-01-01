#!/bin/sh
# Builds every download into dist/. Needs Go, zip and tar.   tools/build.sh [only one, such as darwin-arm64]
set -e; cd "$(dirname "$0")/.."; v=$(cat VERSION); mkdir -p dist build
for t in windows-amd64 windows-arm64 darwin-arm64 darwin-amd64 linux-amd64 linux-arm64 freebsd-amd64; do
  [ -z "$1" ] || [ "$1" = "$t" ] || continue; os=${t%-*} arch=${t#*-}; d="build/$t"; rm -rf "$d"; mkdir -p "$d"; x=""; w=""; [ $os = windows ] && x=.exe w="-H windowsgui"
  CGO_ENABLED=0 GOOS=$os GOARCH=$arch go build -trimpath -ldflags "-s -w $w -X main.version=$v" -o "$d/edx-player$x" ./cmd/edx-player
  case $os in
    darwin) a="$d/EDX Player.app/Contents"; mkdir -p "$a/MacOS" "$a/Resources"; mv "$d/edx-player" "$a/MacOS/"; sed "s/VERSION/$v/g" packaging/Info.plist > "$a/Info.plist"; cp packaging/icon.icns "$a/Resources/"; if command -v codesign >/dev/null; then codesign --force --deep --sign - "$d/EDX Player.app"; else echo "not sealed: only a Mac can do that" >&2; fi; (cd "$d" && rm -f "../../dist/EDX-Player-$v-mac-$arch.zip" && zip -qry "../../dist/EDX-Player-$v-mac-$arch.zip" "EDX Player.app");;
    windows) (cd "$d" && mv edx-player.exe "EDX Player.exe" && rm -f "../../dist/EDX-Player-$v-windows-$arch.zip" && zip -q "../../dist/EDX-Player-$v-windows-$arch.zip" "EDX Player.exe");;
    *) cp packaging/edx-player.desktop packaging/install.sh web/icon.svg "$d/"; tar -czf "dist/EDX-Player-$v-$os-$arch.tar.gz" -C "$d" edx-player edx-player.desktop install.sh icon.svg;;
  esac; echo "$t"
done
