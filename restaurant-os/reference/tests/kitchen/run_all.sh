#!/bin/bash
# Every kitchen test, each on a fresh database: bash run_all.sh <app dir> <port> [shots dir]
APP="${1:?app dir}"; PORT="${2:-3245}"; SHOTS="${3:-}"
HERE="$(cd "$(dirname "$0")" && pwd)"
run() {
  bash "$APP/tools/dev/stop.sh" "$PORT" >/dev/null
  bash "$APP/tools/dev/reset.sh" "$APP" >/dev/null
  bash "$APP/tools/dev/serve.sh" "$APP" "$PORT" | tail -1
  node "$HERE/$1" "$APP" "$PORT" ${2:-} 2>&1 | grep -E "^FAIL|passed|console errors|overflow|Error"
  grep -E "\[ro\].*failed|ReferenceError|TypeError|panic" "$APP/logs/scratch_$PORT.log" | head -5
}
run sweep.mjs
run flows.mjs
run burst.mjs
run e2e.mjs
if [ -n "$SHOTS" ]; then rm -rf "$SHOTS"; run shots.mjs "$SHOTS"; fi
bash "$APP/tools/dev/stop.sh" "$PORT"
