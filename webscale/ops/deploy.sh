#!/bin/sh
# Copies a build from build.sh into an installed Paperclip and restarts it.
# Refuses while runs are active: start maintenance mode first (instance
# settings, or POST /api/instance/task-drain) and wait until nothing runs.
# Keeps a backup per deploy under $BACKUP_ROOT for rollback.sh.
#
# Usage: deploy.sh <build dir>
set -eu
BUILD=$(cd "$1" && pwd)
INSTALL=${PAPERCLIP_INSTALL_DIR:-/home/agent/.paperclip/cli/installs/npm/2026.1207.0}
SERVER=$INSTALL/node_modules/@paperclipai/server
BACKUP_ROOT=${BACKUP_ROOT:-/root/paperclip-deploys}
SERVICE=${PAPERCLIP_SERVICE:-paperclip}
RUN_AS=${PAPERCLIP_USER:-agent}
HERE=$(cd "$(dirname "$0")" && pwd)

[ -f "$BUILD/ui-dist/index.html" ] && [ -f "$BUILD/server-files.txt" ] || { echo "Not a build directory: $BUILD"; exit 1; }
ACTIVE=$(sudo -u "$RUN_AS" env PAPERCLIP_INSTALL_DIR="$INSTALL" node "$HERE/active-runs.mjs")
[ "$ACTIVE" = "0" ] || { echo "$ACTIVE runs are active. Start maintenance mode and wait."; exit 1; }

STAMP=$(date +%Y%m%d-%H%M%S)
BACKUP=$BACKUP_ROOT/$STAMP
mkdir -p "$BACKUP/server-dist"
cp -a "$SERVER/ui-dist" "$BACKUP/ui-dist"
while read -r f; do
  if [ -f "$SERVER/dist/$f" ]; then
    mkdir -p "$BACKUP/server-dist/$(dirname "$f")"
    cp -a "$SERVER/dist/$f" "$BACKUP/server-dist/$f"
  else
    echo "$f" >> "$BACKUP/new-files.txt"
  fi
done < "$BUILD/server-files.txt"
cp "$BUILD/server-files.txt" "$BACKUP/"
cp "$BUILD/COMMIT" "$BACKUP/DEPLOYED_COMMIT" 2>/dev/null || true

cp -a "$BUILD/server-dist/." "$SERVER/dist/"
rm -rf "$SERVER/ui-dist.next" && cp -a "$BUILD/ui-dist" "$SERVER/ui-dist.next"
mv "$SERVER/ui-dist" "$SERVER/ui-dist.prev" && mv "$SERVER/ui-dist.next" "$SERVER/ui-dist" && rm -rf "$SERVER/ui-dist.prev"
chown -R "$RUN_AS:$RUN_AS" "$SERVER/dist" "$SERVER/ui-dist"

if [ -n "${PAPERCLIP_RESTART_CMD:-}" ]; then sh -c "$PAPERCLIP_RESTART_CMD"; else systemctl restart "$SERVICE"; fi
echo "deployed $(cat "$BUILD/COMMIT" 2>/dev/null), backup: $BACKUP"
