# Sourced by scripts that start or stop Daybook. `app_pids path/to/daybook` lists the app process ids of the
# release or the debug build, whichever the path names, wherever it runs from: a process started by the
# bundle's binary path, with any flags (`--hidden`, `--log-level <level>`) and at most the words that start
# the app (`starts`). Every other word (`status`, `quit`, `hide`, `help`, `state`, `slack`, `command`, a
# command id) is a CLI client that asks the running app and never becomes it; command ids come from the app,
# so the client words are an open list and the app words a closed one.
app_pids() {
  local bundle='Daybook'
  [[ "$1" == *"Daybook (Debug).app/"* ]] && bundle='Daybook \(Debug\)'
  local flags='( --log-level [^ ]+| -[^ ]+)*'
  local starts='show|focus'
  pgrep -lf "^/.*/${bundle}\.app/Contents/MacOS/daybook( |$)" \
    | grep -E "/daybook${flags}( (${starts}))?$" | cut -d' ' -f1 | grep .
}
