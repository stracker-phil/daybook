#!/bin/zsh
# Captures the README screenshots from the debug app with a made-up day, never the owner's data.
# Usage: scripts/dev/demo/screens.sh [out-dir]   (default: docs/screens)
# Seeds the debug app with a demo day on a demo vault in a temp folder (`daybook dev seed`, ADR 0033), captures,
# then seeds it back onto the scratch vault.
set -e
HERE=${0:A:h}
ROOT=${HERE:h:h:h}
DEV="$ROOT/scripts/dev"
BIN="$ROOT/src-tauri/target/debug/bundle/macos/Daybook (Debug).app/Contents/MacOS/daybook"
OUT=${1:-$ROOT/docs/screens}
TMP=$(mktemp -d "${TMPDIR:-/tmp}/daybook-demo.XXXXXX")
[[ -x "$BIN" ]] || { echo "Build first: bun run build:app" >&2; exit 1; }

"$ROOT/scripts/stop-app.sh" "$BIN"
done_capturing() {
  "$ROOT/scripts/stop-app.sh" "$BIN"
  "$BIN" dev seed --yes
  rm -rf "$TMP"
  echo "The debug app is back on the scratch vault; start it again with scripts/dev/launch.sh"
}
trap done_capturing EXIT

"$BIN" dev seed --yes --vault "$TMP/vault"
"$DEV/launch.sh"
sleep 6
mkdir -p "$OUT"

tab() { "$DEV/js.sh" "(()=>{[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='$1')?.click()})()"; sleep 2; }
overlay() {
  "$BIN" command "$1"
  sleep 1.5
  "$DEV/screenshot.sh" "$OUT/$2.png" --overlay
  "$DEV/js.sh" "void window.__TAURI_INTERNALS__.invoke('panel_close')"
  sleep 0.5
}

"$BIN" show
tab Todos
"$DEV/screenshot.sh" "$OUT/day.png"
tab Activity
"$DEV/screenshot.sh" "$OUT/day-activity.png"
tab Todos
overlay activity:switch activity-overlay
overlay status:toggle status-overlay
overlay journal:open journal-overlay
overlay focus:open focus-overlay
overlay palette:open palette-overlay
ls -1 "$OUT"/*.png
