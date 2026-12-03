#!/bin/bash
# The English suites against the languages scratch app, each on a fresh database with only that
# builder's scratch test hooks (integration-3's suites3.sh, port 3257):
#   bash suites.sh <log dir> [builder ...]
HERE="C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros/i18n"
APP="$HERE/app"
PORT=3257
LOGS="$(mkdir -p "${1:?log dir}" && cd "$1" && pwd)"; shift 1
T="$APP/reference/tests"
BUILDERS="${*:-kernel-frontend integration-1 integration-2 integration-3}"
HOOKS="cat_app_test.js lib_test.js cat_test_kitchen.js lib_test_kitchen.js cat_app_zzmenutest.js lib_zzmenutest.js cat_test_seed.js lib_testseed.js cat_test_rseed.js lib_test_rseed.js cat_zzitest_core.js events_zzitest.js lib_zzitest.js cat_test_bookings.js lib_test_bookings.js cat_test_gr.js lib_test_gr.js testmock.pb.js cat_test_i2.js lib_test_i2.js events_test_i2.js cat_test_stock.js lib_teststock.js cat_app_teamtest.js lib_teamtest.js cat_test_safety.js lib_testsafety.js cat_test_channels.js lib_chtest.js cat_test_packs.js lib_testpacks.js cat_zzi3_core.js lib_zzi3.js events_zzi3.js cat_zzi18n_core.js lib_zzi18n.js cat_test_fiscal.js lib_testfiscal.js"
P="$APP/pb/pb_hooks/lib_messaging_providers.js"
mock_on() { sed -i "s#https://api.twilio.com/2010-04-01#http://127.0.0.1:$PORT/mock/twilio/2010-04-01#; s#https://graph.facebook.com/v21.0#http://127.0.0.1:$PORT/mock/meta/v21.0#" "$P"; }
mock_off() { sed -i "s#http://127.0.0.1:$PORT/mock/twilio/2010-04-01#https://api.twilio.com/2010-04-01#; s#http://127.0.0.1:$PORT/mock/meta/v21.0#https://graph.facebook.com/v21.0#" "$P"; }
CHMOCK="$T/channels/mock.port"
ch_mock() {
  if [ ! -s "$CHMOCK" ] || ! curl -s -o /dev/null "http://127.0.0.1:$(cat "$CHMOCK")/_calls"; then
    rm -f "$CHMOCK"
    (node "$T/channels/mock.mjs" "$CHMOCK" > "$LOGS/channels-mock.log" 2>&1 &)
    for i in $(seq 1 40); do [ -s "$CHMOCK" ] && break; sleep 0.25; done
  fi
  node "$T/channels/prep.mjs" "$APP" "$(cat "$CHMOCK")" > /dev/null
}
hooks() {
  for h in $HOOKS; do rm -f "$APP/pb/pb_hooks/$h"; done
  mock_off
  node "$T/channels/prep.mjs" "$APP" --undo > /dev/null
  rm -rf "$APP/frontend/src/app/pages/scratchfloor"
  local H="$T/$1/testhooks"
  [ "$1" = "integration-1" ] && H="$T/integration-1/hooks/integration-1"
  [ "$1" = "integration-2" ] && H="$T/integration-2/hooks"
  [ "$1" = "integration-3" ] && H="$T/integration-3/hooks"
  [ -d "$H" ] && cp "$H/"*.js "$APP/pb/pb_hooks/"
  [ "$1" = "guests-reach" ] && mock_on
  [ "$1" = "channels" ] && ch_mock
  (cd "$APP" && node tools/gen.mjs > /dev/null && node tools/gen_triggers.mjs > /dev/null) || echo "gen failed for $1"
  node "$T/packs/scratch_events.mjs" "$APP" > /dev/null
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
    kernel-frontend)
      fresh > /dev/null; run "$b" e2e.mjs "http://127.0.0.1:$PORT" "$LOGS/kf-e2e"
      run "$b" approval.mjs "http://127.0.0.1:$PORT" "$LOGS/kf-approval" ;;
    integration-1)
      fresh > /dev/null; run "$b" e2e.mjs "$APP" "$PORT" "$LOGS/i1-e2e-MY" MY
      fresh > /dev/null; run "$b" e2e.mjs "$APP" "$PORT" "$LOGS/i1-e2e-DE" DE ;;
    integration-2)
      fresh > /dev/null; run "$b" e2e.mjs "$APP" "$PORT" "$LOGS/i2-e2e-MY" MY
      fresh > /dev/null; run "$b" e2e.mjs "$APP" "$PORT" "$LOGS/i2-e2e-DE" DE ;;
    integration-3)
      fresh > /dev/null; run "$b" backend.mjs "$APP" "$PORT"
      fresh > /dev/null; run "$b" public_i18n.mjs "$APP" "$PORT" "$LOGS/i3-public"
      fresh > /dev/null; run "$b" e2e.mjs "$APP" "$PORT" "$LOGS/i3-e2e" ;;
    guests-reach)
      fresh > /dev/null; run "$b" flows.mjs "$APP" "$PORT" ;;
    bookings)
      fresh > /dev/null; run "$b" flows.mjs "$APP" "$PORT" ;;
    kernel-backend)
      for f in flows.mjs more.mjs; do fresh > /dev/null; run "$b" "$f" "$APP" "$PORT"; done ;;
    fiscal)
      FT="$T/fiscal"
      if [ ! -s "$FT/mock.port" ] || ! curl -s -o /dev/null "http://127.0.0.1:$(cat "$FT/mock.port")/_calls"; then
        rm -f "$FT/mock.port"
        (node "$FT/mock.mjs" "$FT/mock.port" > "$LOGS/fiscal-mock.log" 2>&1 &)
        for i in $(seq 1 40); do [ -s "$FT/mock.port" ] && break; sleep 0.25; done
      fi
      curl -s -X POST "http://127.0.0.1:$(cat "$FT/mock.port")/_reset" > /dev/null
      cp "$T/register/testhooks/"*.js "$APP/pb/pb_hooks/"
      node "$FT/prep.mjs" "$APP" "$(cat "$FT/mock.port")" > /dev/null
      (cd "$APP" && node tools/gen.mjs > /dev/null && node tools/gen_triggers.mjs > /dev/null)
      fresh > /dev/null; run "$b" flows.mjs "$APP" "$PORT" "$(cat "$FT/mock.port")"
      node "$FT/prep.mjs" "$APP" --undo > /dev/null ;;
  esac
done
for h in $HOOKS; do rm -f "$APP/pb/pb_hooks/$h"; done
mock_off
node "$T/channels/prep.mjs" "$APP" --undo > /dev/null
(cd "$APP" && node tools/gen.mjs > /dev/null)
bash "$APP/tools/dev/stop.sh" "$PORT" > /dev/null
echo "suites done"
