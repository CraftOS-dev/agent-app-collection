#!/bin/bash
# SCRATCH ONLY: make the scratch app testable (test ops, the mock providers,
# the bookings stub, the provider file pointed at the mock, events.json with
# the triggers), or put it back as shipped with: prep.sh <app> --undo
set -eu
APP="${1:?usage: prep.sh <app dir> [--undo]}"
T="$(cd "$(dirname "$0")" && pwd)"
PORT="${PORT:-3248}"
P="$APP/pb/pb_hooks/lib_messaging_providers.js"
if [ "${2:-}" = "--undo" ]; then
  rm -f "$APP/pb/pb_hooks/cat_test_gr.js" "$APP/pb/pb_hooks/lib_test_gr.js" "$APP/pb/pb_hooks/testmock.pb.js" "$APP/pb/pb_migrations/1740006000_bookings_stub_scratch.js"
  sed -i "s#http://127.0.0.1:$PORT/mock/twilio/2010-04-01#https://api.twilio.com/2010-04-01#; s#http://127.0.0.1:$PORT/mock/meta/v21.0#https://graph.facebook.com/v21.0#" "$P"
  (cd "$APP" && node tools/gen.mjs >/dev/null && node tools/gen_triggers.mjs >/dev/null)
  grep -q "127.0.0.1" "$P" && { echo "provider file still points at the mock" >&2; exit 1; }
  echo "scratch app back to shipped form"
  exit 0
fi
cp "$T/testhooks/cat_test_gr.js" "$T/testhooks/lib_test_gr.js" "$T/testhooks/testmock.pb.js" "$APP/pb/pb_hooks/"
[ -f "$APP/pb/pb_migrations/1740006000_bookings.js" ] || cp "$T/stubs/1740006000_bookings_stub_scratch.js" "$APP/pb/pb_migrations/"
sed -i "s#https://api.twilio.com/2010-04-01#http://127.0.0.1:$PORT/mock/twilio/2010-04-01#; s#https://graph.facebook.com/v21.0#http://127.0.0.1:$PORT/mock/meta/v21.0#" "$P"
(cd "$APP" && node tools/gen.mjs && node tools/gen_triggers.mjs)
node "$T/scratch_events.mjs" "$APP"
