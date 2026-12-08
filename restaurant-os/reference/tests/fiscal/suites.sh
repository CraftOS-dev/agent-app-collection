#!/bin/bash
# SCRATCH ONLY: rerun the register's and packs' suites (and fiscal flows) on fresh databases of an app copy.
#   bash suites.sh [app dir]   logs in tests/logs/
set -u
SCR="C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros"
APP="${1:-$SCR/fiscal/app}"
T="$SCR/fiscal/tests"
REF="C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/restaurant-os/reference/tests"
mkdir -p $T/logs
fresh() {
  bash "$APP/tools/dev/stop.sh" 3253 > /dev/null 2>&1
  bash "$APP/tools/dev/reset.sh" "$APP" > /dev/null 2>&1
  bash "$APP/tools/dev/serve.sh" "$APP" 3253 > /dev/null 2>&1
}
cp $REF/register/testhooks/*.js $REF/packs/testhooks/*.js $T/testhooks/*.js "$APP/pb/pb_hooks/"
# The providers point at the mock (never the real services in tests); put back with prep.mjs --undo.
if [ ! -s "$T/mock.port" ] || ! curl -s -o /dev/null "http://127.0.0.1:$(cat $T/mock.port)/_calls"; then
  rm -f "$T/mock.port"
  (node $T/mock.mjs "$T/mock.port" > $T/mock.log 2>&1 &)
  for i in $(seq 1 40); do [ -s "$T/mock.port" ] && break; sleep 0.25; done
fi
curl -s -X POST "http://127.0.0.1:$(cat $T/mock.port)/_reset" > /dev/null
node $T/prep.mjs "$APP" "$(cat $T/mock.port)"
(cd "$APP" && node tools/gen.mjs > /dev/null && node tools/gen_triggers.mjs > /dev/null)
node $REF/packs/scratch_events.mjs "$APP" > /dev/null
for s in "register/sweep.mjs" "register/flows.mjs" "packs/flows.mjs"; do
  fresh
  name=$(echo $s | tr '/' '_')
  node $REF/$s "$APP" 3253 > $T/logs/$name.log 2>&1
  echo "$s: $(grep -E 'passed|^[0-9]+/[0-9]+' $T/logs/$name.log | tail -1) fails=$(grep -c '^FAIL' $T/logs/$name.log)"
done
fresh
node $T/flows.mjs "$APP" 3253 $(cat $T/mock.port) > $T/logs/fiscal_flows.log 2>&1
echo "fiscal/flows.mjs: $(tail -1 $T/logs/fiscal_flows.log)"
grep -h -E "ReferenceError|TypeError|\[ro\].*failed" "$APP/logs/scratch_3253.log" | head -5
node $T/prep.mjs "$APP" --undo
