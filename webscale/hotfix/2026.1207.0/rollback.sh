#!/bin/sh
# Restores the files from a backup made by apply.sh. Restart Paperclip afterwards.
# Usage: sh rollback.sh <backup dir>
set -eu
BACKUP=$(cd "$1" && pwd)
SERVER=$(cat "$BACKUP/SERVER_PATH")
D=$SERVER/dist/services
cp -p "$BACKUP/heartbeat.js" "$BACKUP/plugin-host-services.js" "$D/"
if [ -f "$BACKUP/handoff-owner-rewake.js" ]; then
  cp -p "$BACKUP/handoff-owner-rewake.js" "$D/heartbeat/"
else
  rm -f "$D/heartbeat/handoff-owner-rewake.js"
fi
echo "Restored. Restart Paperclip."
