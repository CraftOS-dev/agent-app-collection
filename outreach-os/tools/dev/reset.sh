#!/bin/bash
# Wipe the scratch database of an app copy (stop its server first): tools/dev/reset.sh <app dir>
APP="${1:?usage: reset.sh <app dir>}"
case "$APP" in
  *agent_app/outreach_os_e1e23178|*agent_app/outreach_os_e1e23178/|*scratchpad/outreach_os/outreach_os_e1e23178|*scratchpad/outreach_os/outreach_os_e1e23178/) echo "refusing to wipe the app folder itself; use a scratch copy" >&2; exit 2 ;;
esac
rm -rf "$APP/pb/pb_data" && echo "wiped $APP/pb/pb_data"
