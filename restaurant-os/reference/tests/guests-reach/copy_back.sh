#!/bin/bash
# Copy the guests-reach builder's owned files from the scratch app into APP
# (the receipt and e-receipt edits are applied separately, in place).
set -eu
SRC="${1:?usage: copy_back.sh <scratch app> <APP>}"
DST="${2:?usage: copy_back.sh <scratch app> <APP>}"
P="$SRC/pb/pb_hooks/lib_messaging_providers.js"
if grep -q "127.0.0.1" "$P"; then echo "the provider file still points at the mock: run prep.sh --undo first" >&2; exit 1; fi
H=pb/pb_hooks
for f in "$SRC"/$H/lib_guests*.js "$SRC"/$H/lib_loyalty.js "$SRC"/$H/lib_messaging*.js "$SRC"/$H/lib_feedback.js "$SRC"/$H/lib_reviews.js "$SRC"/$H/lib_campaigns.js "$SRC"/$H/lib_journeys.js "$SRC"/$H/lib_reach*.js "$SRC"/$H/cat_guests_*.js "$SRC"/$H/cat_reach_*.js "$SRC"/$H/events_guests.js "$SRC"/$H/jobs_reach.js "$SRC"/$H/guide_guests.js "$SRC"/$H/search_guests.js "$SRC"/$H/cron_reach.js; do cp "$f" "$DST/$H/"; done
cp "$SRC/$H/data/messaging_rules.js" "$DST/$H/data/"
cp "$SRC"/pb/pb_migrations/1740005000_guests.js "$SRC"/pb/pb_migrations/1740005010_reach.js "$DST/pb/pb_migrations/"
F=frontend/src/app
mkdir -p "$DST/$F/pages/guests" "$DST/$F/pages/reach" "$DST/$F/components/guests" "$DST/$F/components/reach"
cp "$SRC"/$F/pages/guests/* "$DST/$F/pages/guests/"
cp "$SRC"/$F/pages/reach/* "$DST/$F/pages/reach/"
cp "$SRC"/$F/components/guests/* "$DST/$F/components/guests/"
cp "$SRC"/$F/components/reach/* "$DST/$F/components/reach/"
cp "$SRC/$F/i18n/guests.en.ts" "$SRC/$F/i18n/reach.en.ts" "$DST/$F/i18n/"
echo "copied"
