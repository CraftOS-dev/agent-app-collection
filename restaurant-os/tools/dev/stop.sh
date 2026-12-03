#!/bin/bash
# Stop the scratch server listening on a port: tools/dev/stop.sh <port>
# Only the process that listens on that port is stopped, never by image name
# (other apps run from the same PocketBase binary).
PORT="${1:?usage: stop.sh <port>}"
if [ "$PORT" -ge 3100 ] && [ "$PORT" -le 3199 ]; then echo "refusing live port $PORT" >&2; exit 2; fi
if [ "$PORT" -eq 3213 ] || [ "$PORT" -ge 3900 ]; then echo "refusing port $PORT" >&2; exit 2; fi
if [ "${OS:-}" = "Windows_NT" ]; then
  for p in $(netstat -ano | grep "127.0.0.1:$PORT " | grep LISTENING | awk '{print $5}' | sort -u); do
    [ "$p" -gt 0 ] 2>/dev/null && taskkill //F //PID "$p" > /dev/null 2>&1 && echo "stopped pid $p"
  done
else
  for p in $(lsof -ti tcp:"$PORT" -s tcp:listen 2>/dev/null); do kill "$p" && echo "stopped pid $p"; done
fi
sleep 0.5
