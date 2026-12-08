#!/bin/bash
# Wipe the scratch database of an app copy (stop its server first): tools/dev/reset.sh <app dir>
# Refuses the delivered app folder: work on a scratch copy.
APP="${1:?usage: reset.sh <app dir>}"
case "$(cd "$APP" 2>/dev/null && pwd)" in
  */living-ui-marketplace/restaurant-os) echo "refusing to wipe the delivered app folder; use a scratch copy" >&2; exit 2 ;;
esac
rm -rf "$APP/pb/pb_data" && echo "wiped $APP/pb/pb_data"
