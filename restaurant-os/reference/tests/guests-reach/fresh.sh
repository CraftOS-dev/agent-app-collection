#!/bin/bash
# SCRATCH ONLY: copy the test hooks again, reset the database and start a scratch copy.
#   fresh.sh [app dir] [port]   (default: ../app next to this folder, port 3248)
T="$(cd "$(dirname "$0")" && pwd)"
APP="${1:-$T/../app}"
PORT="${2:-3248}"
[ -f "$APP/pb/pb_migrations/1740006000_bookings.js" ] || cp "$T/stubs/1740006000_bookings_stub_scratch.js" "$APP/pb/pb_migrations/"
cp "$T/testhooks/cat_test_gr.js" "$T/testhooks/lib_test_gr.js" "$T/testhooks/testmock.pb.js" "$APP/pb/pb_hooks/"
(cd "$APP" && node tools/gen.mjs >/dev/null && node tools/gen_triggers.mjs >/dev/null && node "$T/scratch_events.mjs" "$APP" >/dev/null)
cd "$APP" && bash tools/dev/stop.sh "$PORT" >/dev/null; bash tools/dev/reset.sh "$APP" >/dev/null; bash tools/dev/serve.sh "$APP" "$PORT" | tail -1
