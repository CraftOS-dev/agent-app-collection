#!/bin/bash
# Every builder's shipped test suite against one app copy, each test on a fresh database,
# with only that builder's scratch test hooks installed:
#   bash suites.sh <app dir> <port> <log dir> [builder ...]
APP="${1:?app dir}"; PORT="${2:?port}"; LOGS="${3:?log dir}"; shift 3
T="C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/restaurant-os/reference/tests"
BUILDERS="${*:-kernel-backend menu floor register kitchen home-reports kernel-frontend integration-1}"
HOOKS="cat_app_test.js lib_test.js cat_test_kitchen.js lib_test_kitchen.js cat_app_zzmenutest.js lib_zzmenutest.js cat_test_seed.js lib_testseed.js cat_test_rseed.js lib_test_rseed.js cat_zzitest_core.js events_zzitest.js lib_zzitest.js"
mkdir -p "$LOGS"
hooks() {
  for h in $HOOKS; do rm -f "$APP/pb/pb_hooks/$h"; done
  local H="$T/$1/testhooks"
  [ -d "$(dirname "$0")/hooks/$1" ] && H="$(dirname "$0")/hooks/$1"
  [ -d "$H" ] && cp "$H/"*.js "$APP/pb/pb_hooks/"
  (cd "$APP" && node tools/gen.mjs > /dev/null) || echo "gen failed for $1"
}
fresh() {
  bash "$APP/tools/dev/stop.sh" "$PORT" > /dev/null
  bash "$APP/tools/dev/reset.sh" "$APP" > /dev/null
  bash "$APP/tools/dev/serve.sh" "$APP" "$PORT" | tail -1
}
run() { # builder test [args...]
  local b="$1" f="$2"; shift 2
  local L="$LOGS/$b.$(basename "$f" .mjs).log"
  local t0=$(date +%s)
  (cd "$T/$b" && node "$f" "$@") > "$L" 2>&1
  local code=$?
  local s=$(grep -E -i "passed|[0-9]+/[0-9]+|FAIL|console errors|overflow" "$L" | tail -3 | tr '\n' ' ')
  echo "$b/$f exit=$code $(( $(date +%s) - t0 ))s :: $s"
  grep -E "\[ro\].*failed|ReferenceError|TypeError|panic" "$APP/logs/scratch_$PORT.log" | head -3
}
for b in $BUILDERS; do
  hooks "$b"
  case "$b" in
    kernel-backend)
      for f in sweep.mjs flows.mjs more.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    menu)
      for f in sweep.mjs flows.mjs perf.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    floor)
      for f in sweep.mjs backend.mjs integration.mjs live.mjs editor.mjs pick.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    register)
      for f in sweep.mjs flows.mjs e2e.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    kitchen)
      for f in sweep.mjs flows.mjs burst.mjs e2e.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    home-reports)
      fresh > /dev/null; run "$b" flows.mjs "$APP" "$PORT" ;;
    integration-1)
      fresh > /dev/null; L="$LOGS/integration-1.backend.log"; node "$(dirname "$0")/backend.mjs" "$APP" "$PORT" > "$L" 2>&1; echo "integration-1/backend.mjs exit=$? :: $(tail -1 "$L")" ;;
    kernel-frontend)
      fresh > /dev/null; run "$b" e2e.mjs "http://127.0.0.1:$PORT" "$LOGS/kf-e2e"; run "$b" approval.mjs "http://127.0.0.1:$PORT" "$LOGS/kf-approval" ;;
  esac
done
for h in $HOOKS; do rm -f "$APP/pb/pb_hooks/$h"; done
(cd "$APP" && node tools/gen.mjs > /dev/null)
bash "$APP/tools/dev/stop.sh" "$PORT" > /dev/null
echo "suites done"
