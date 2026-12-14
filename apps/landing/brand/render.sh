#!/usr/bin/env bash
# Regenerates the raster brand assets in ../public from the HTML templates in
# this folder, using a locally installed Chromium browser in headless mode.
# Run by hand from Git Bash: `bash apps/landing/brand/render.sh`. Not wired into
# any build or install step.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
public="$(cd "$here/../public" && pwd)"

browser="${BROWSER_BIN:-}"
if [ -z "$browser" ]; then
  for candidate in \
    "/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe" \
    "/c/Program Files/Google/Chrome/Application/chrome.exe"; do
    if [ -x "$candidate" ]; then browser="$candidate"; break; fi
  done
fi
[ -n "$browser" ] || { echo "No Edge/Chrome found; set BROWSER_BIN" >&2; exit 1; }

# Windows paths for the browser (C:/...); plain paths elsewhere.
winpath() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }

# template css-width css-height scale output [transparent]
# Headless windows have a minimum size, so small icons are laid out at 512 CSS
# px and scaled down with the device scale factor.
shot() {
  local bg=()
  [ "${6:-}" = transparent ] && bg=(--default-background-color=00000000)
  "$browser" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor="$4" \
    "${bg[@]}" --window-size="$2,$3" --screenshot="$(winpath "$public/$5")" \
    "file:///$(winpath "$here/$1")" >/dev/null 2>&1
  echo "wrote public/$5"
}

shot og.html 1200 630 1 og-image.png
shot apple-touch-icon.html 512 512 0.3515625 apple-touch-icon.png
shot icon.html 512 512 0.375 icon-192.png transparent
shot icon.html 512 512 1 icon-512.png transparent
shot favicon.html 32 32 1 favicon-32.png transparent
