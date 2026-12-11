#!/bin/sh
# Restores the state before a deploy from its backup and restarts Paperclip.
# Usage: rollback.sh <backup dir from deploy.sh>
set -eu
BACKUP=$(cd "$1" && pwd)
INSTALL=${PAPERCLIP_INSTALL_DIR:-/home/agent/.paperclip/cli/installs/npm/2026.1207.0}
SERVER=$INSTALL/node_modules/@paperclipai/server
SERVICE=${PAPERCLIP_SERVICE:-paperclip}
RUN_AS=${PAPERCLIP_USER:-agent}

[ -f "$BACKUP/ui-dist/index.html" ] || { echo "Not a backup directory: $BACKUP"; exit 1; }
cp -a "$BACKUP/server-dist/." "$SERVER/dist/"
if [ -f "$BACKUP/new-files.txt" ]; then
  while read -r f; do
    rm -f "$SERVER/dist/$f"
    d=$(dirname "$f")
    while [ "$d" != "." ] && rmdir "$SERVER/dist/$d" 2>/dev/null; do d=$(dirname "$d"); done
  done < "$BACKUP/new-files.txt"
fi
rm -rf "$SERVER/ui-dist.next" && cp -a "$BACKUP/ui-dist" "$SERVER/ui-dist.next"
mv "$SERVER/ui-dist" "$SERVER/ui-dist.prev" && mv "$SERVER/ui-dist.next" "$SERVER/ui-dist" && rm -rf "$SERVER/ui-dist.prev"
chown -R "$RUN_AS:$RUN_AS" "$SERVER/dist" "$SERVER/ui-dist"
if [ -n "${PAPERCLIP_RESTART_CMD:-}" ]; then sh -c "$PAPERCLIP_RESTART_CMD"; else systemctl restart "$SERVICE"; fi
echo "rolled back to the state before $(cat "$BACKUP/DEPLOYED_COMMIT" 2>/dev/null || echo deploy)"
