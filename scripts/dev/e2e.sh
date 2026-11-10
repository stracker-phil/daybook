#!/bin/zsh
# Checks that nothing jumps in the running debug app's Daybook window (docs/ux.md → Stable controls): clicks the
# events' "hide past" toggle and the inspector tabs twice each, measuring the sidebar, the board's toolbar, the
# first board section and the clicked control after every step. Exits 1 on any drift of 1px or more.
# Start the app first: bun run build:app && scripts/dev/launch.sh
set -e
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
BIN="$ROOT/src-tauri/target/debug/bundle/macos/Daybook (Debug).app/Contents/MacOS/daybook"
LOG="${TMPDIR:-/tmp}/daybook-dev.log"
MARK="E2E-$(date +%s)-$$"
"$BIN" status >/dev/null 2>&1 || { echo "The debug app isn't running: scripts/dev/launch.sh"; exit 1; }
"$BIN" show >/dev/null
sleep 1.5

"$ROOT/scripts/dev/js.sh" "(async () => {
  const report = (text) => window.__TAURI_INTERNALS__.invoke('log_frontend_error', { message: '$MARK ' + text });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const rect = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map(Math.round).join(',');
  };
  const parts = (control) => ({
    sidebar: rect(document.querySelector('.sidebar')),
    toolbar: rect(document.querySelector('.toolbar')),
    section: rect(document.querySelector('.board-section-head')),
    control: rect(control),
  });
  const drift = [];
  const compare = (step, before, after) => {
    for (const name of Object.keys(before)) {
      if (before[name] !== after[name]) drift.push(step + ': ' + name + ' ' + before[name] + ' -> ' + after[name]);
    }
  };
  const clickTwice = async (name, first, second = first) => {
    const control = document.querySelector(first);
    if (!control) return drift.push(name + ': not found (' + first + ')');
    const before = parts(control);
    control.click();
    await wait(700);
    compare(name + ' on', before, parts(control));
    const back = document.querySelector(second);
    if (!back) return drift.push(name + ': not found (' + second + ')');
    back.click();
    await wait(700);
    compare(name + ' off', before, parts(control));
  };
  try {
    await clickTwice('hide past events', '.board-section-head .icon-btn[aria-pressed]');
    const tabs = '.segmented[aria-label=\"Inspector tab\"] button';
    if (document.querySelector(tabs)) {
      await clickTwice('inspector tabs', tabs + ':not([aria-pressed=true])', tabs + ':not([aria-pressed=true])');
    }
    report(drift.length === 0 ? 'OK' : 'DRIFT ' + drift.join(' | '));
  } catch (error) {
    report('ERROR ' + error);
  }
})()"

for _ in {1..30}; do
  sleep 0.5
  line=$(grep -a -o "$MARK [^\"]*" "$LOG" | head -1) && [[ -n "$line" ]] && break
done
result=${line#"$MARK "}
case "$result" in
  OK) echo "No drift"; exit 0 ;;
  "") echo "No result in $LOG"; exit 1 ;;
  *) echo "${result//' | '/$'\n'}"; exit 1 ;;
esac
