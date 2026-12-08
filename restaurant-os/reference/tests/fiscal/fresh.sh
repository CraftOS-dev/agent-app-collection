#!/bin/bash
# SCRATCH ONLY: (re)start the fiscal scratch server on 3253 with test hooks and the mock providers.
set -u
SCR="C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros"
APP="${1:-$SCR/fiscal/app}"
T="$SCR/fiscal/tests"
PORTFILE=$T/mock.port
if [ ! -s "$PORTFILE" ] || ! curl -s -o /dev/null "http://127.0.0.1:$(cat $PORTFILE)/_calls"; then
  rm -f "$PORTFILE"
  (node $T/mock.mjs "$PORTFILE" > $T/mock.log 2>&1 &)
  for i in $(seq 1 40); do [ -s "$PORTFILE" ] && break; sleep 0.25; done
fi
MP=$(cat $PORTFILE)
curl -s -X POST "http://127.0.0.1:$MP/_reset" > /dev/null
cp $T/testhooks/*.js "$APP/pb/pb_hooks/"
cp "C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/restaurant-os/reference/tests/register/testhooks/"*.js "$APP/pb/pb_hooks/"
node $T/prep.mjs "$APP" "$MP"
(cd "$APP" && node tools/gen.mjs > /dev/null && node tools/gen_triggers.mjs > /dev/null)
node "C:/Users/zfoong/Desktop/agent/code/git/living-ui-marketplace/restaurant-os/reference/tests/packs/scratch_events.mjs" "$APP" > /dev/null
bash "$APP/tools/dev/stop.sh" 3253 > /dev/null 2>&1
bash "$APP/tools/dev/reset.sh" "$APP" > /dev/null 2>&1
bash "$APP/tools/dev/serve.sh" "$APP" 3253
echo "mock port $MP"
