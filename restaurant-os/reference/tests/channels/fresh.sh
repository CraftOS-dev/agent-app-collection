#!/bin/bash
# SCRATCH ONLY: (re)start the channels scratch server on 3252 with the test hooks and the mock.
#   bash fresh.sh [--keep-db]
SCR="C:/Users/zfoong/AppData/Local/Temp/claude/c--Users-zfoong-Desktop-agent-code-git-living-ui-marketplace/0785e98b-ce8d-485e-8078-009e8b26417f/scratchpad/ros"
A=${APPDIR:-$SCR/channels/app}
T=$SCR/channels/tests
PORTFILE=$T/mock.port
if [ ! -s "$PORTFILE" ] || ! curl -s -o /dev/null "http://127.0.0.1:$(cat $PORTFILE)/_calls"; then
  rm -f "$PORTFILE"
  (node $T/mock.mjs "$PORTFILE" > $T/mock.log 2>&1 &)
  for i in $(seq 1 40); do [ -s "$PORTFILE" ] && break; sleep 0.25; done
fi
MP=$(cat $PORTFILE)
node $T/prep.mjs $A $MP
cp $T/testhooks/*.js $A/pb/pb_hooks/
(cd $A && node tools/gen.mjs > /dev/null && node tools/gen_triggers.mjs > /dev/null)
node $T/scratch_events.mjs $A > /dev/null
bash $A/tools/dev/stop.sh 3252 > /dev/null 2>&1
if [ "${1:-}" != "--keep-db" ]; then rm -rf $A/pb/pb_data; fi
bash $A/tools/dev/serve.sh $A 3252 2>&1 | tail -2
echo "mock port $MP"
