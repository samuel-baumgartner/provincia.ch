#!/usr/bin/env bash
# Upload a browser build of the game and point /play at it.
# Usage: scripts/publish-web-game.sh <folder made by the game's tools/portable/build_portable.sh web web-phone>
# Afterwards commit and push web-game.json; Vercel then puts it online.
set -euo pipefail
build="$(cd "${1:?folder of the browser build}" && pwd)"
cd "$(dirname "$0")/.."
[[ -f "$build/index.pck" && -f "$build/phone-light.pck" && -f "$build/phone-full.pck" && -f "$build/page.json" ]] || { echo "No browser build in $build" >&2; exit 1; }
repo="samuel-baumgartner/provincia.ch"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
tar -C "$build" --sort=name --owner=0 --group=0 --numeric-owner -cf - . | gzip -n > "$work/provincia-web.tar.gz"
sha="$(sha256sum "$work/provincia-web.tar.gz" | cut -d' ' -f1)"
version="$(date +%Y-%m-%d)-${sha:0:8}"
gh release create "web-$version" "$work/provincia-web.tar.gz" -R "$repo" --latest=false --prerelease \
  --title "Browser version ($version)" --notes "Files of https://provincia.ch/play. The site fetches them when it is built."
cat > web-game.json <<JSON
{
  "version": "$version",
  "url": "https://github.com/$repo/releases/download/web-$version/provincia-web.tar.gz",
  "sha256": "$sha"
}
JSON
echo "web-game.json now names $version. Commit and push it to put it online."
