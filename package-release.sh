#!/bin/sh
set -eu
cd "$(dirname "$0")"
version=$(node -p "require('./manifest.json').version")
case "$version" in ''|*[!0-9.]*) echo "Invalid extension version" >&2; exit 1;; esac
mkdir -p dist
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT HUP INT TERM
zip -q -X "$tmp/twitch-wipe-swap-$version.zip" manifest.json background.js content.js geometry.js overlay.css README.md LICENSE
unzip -tq "$tmp/twitch-wipe-swap-$version.zip"
mv "$tmp/twitch-wipe-swap-$version.zip" "dist/twitch-wipe-swap-$version.zip"
printf '%s\n' "dist/twitch-wipe-swap-$version.zip"
