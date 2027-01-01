#!/bin/sh
# Installs EDX Player for you alone: no root needed. Run it from the unpacked folder. ./install.sh --remove takes it away again.
set -e; cd "$(dirname "$0")"; b="$HOME/.local/bin" a="$HOME/.local/share/applications" i="$HOME/.local/share/icons/hicolor/scalable/apps"
if [ "$1" = --remove ]; then rm -f "$b/edx-player" "$a/edx-player.desktop" "$i/edx-player.svg"; echo "Removed. Your settings are still in ~/.config/EDX Player"; exit; fi
mkdir -p "$b" "$a" "$i"; cp edx-player "$b/"; chmod +x "$b/edx-player"; sed "s|^Exec=edx-player|Exec=$b/edx-player|" edx-player.desktop > "$a/edx-player.desktop"; cp icon.svg "$i/edx-player.svg"
command -v update-desktop-database >/dev/null && update-desktop-database "$a" || true
echo "Installed. Look for EDX Player in your menu, or run $b/edx-player"
