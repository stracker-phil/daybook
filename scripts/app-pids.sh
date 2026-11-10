# Sourced by scripts that start or stop Daybook. `app_pids path/to/daybook` lists the app process ids of the
# release or the debug build, whichever the path names, wherever it runs from: its binary without a
# subcommand (the CLI has one).
app_pids() {
  local bundle='Daybook'
  [[ "$1" == *"Daybook (Debug).app/"* ]] && bundle='Daybook \(Debug\)'
  pgrep -f "${bundle}\.app/Contents/MacOS/daybook( --hidden)?$"
}
