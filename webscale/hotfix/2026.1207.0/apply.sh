#!/bin/sh
# Applies our two fixes to an installed Paperclip 2026.1207.0 (npm install).
# Checks every file by SHA-256 before and after, keeps a backup, never
# restarts Paperclip by itself. Safe to run twice.
#
# Usage: sh apply.sh [path to @paperclipai/server]
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
SERVER=${1:-}
if [ -z "$SERVER" ]; then
  for candidate in "$HOME/.paperclip/cli/installs/npm/2026.1207.0/node_modules/@paperclipai/server" \
    $(npm root -g 2>/dev/null)/paperclipai/node_modules/@paperclipai/server \
    $(npm root -g 2>/dev/null)/@paperclipai/server; do
    [ -f "$candidate/package.json" ] && SERVER=$candidate && break
  done
fi
[ -n "$SERVER" ] && [ -f "$SERVER/package.json" ] || { echo "Paperclip server package not found. Pass its path: sh apply.sh <.../node_modules/@paperclipai/server>"; exit 1; }
VERSION=$(node -p "require('$SERVER/package.json').version")
[ "$VERSION" = "2026.1207.0" ] || { echo "Found version $VERSION. These files only fit 2026.1207.0."; exit 1; }

D=$SERVER/dist/services
HB_ORIG=d286a2a0dd220469464cfb91096caff50538540440a558a480aa2cae6948342c
HB_FIXED=9a54890aa487d764a08bf748e193208c61518365d7069a639b444f6cae54690f
RW_FIXED=9d4b146a6758ce098f9ef12400b10d518b9e5d68e8adf2bb301c90540c72058a
PH_ORIG=29bd5eb10f5022a0e9b28978645d358fbe965cb137f414ffd64fcb0f9a832ef3
PH_FIXED=5ac7cc56f41fd659cad750e34151fc341f2e5c584f4baea83e17fb82e09eadf7
sha() { sha256sum "$1" | cut -d' ' -f1; }

HB=$(sha "$D/heartbeat.js"); PH=$(sha "$D/plugin-host-services.js")
case "$HB" in $HB_ORIG|$HB_FIXED) ;; *) echo "heartbeat.js is neither the original nor our fixed file. Stopping, nothing changed."; exit 1;; esac
case "$PH" in $PH_ORIG|$PH_FIXED) ;; *) echo "plugin-host-services.js is neither the original nor our fixed file. Stopping, nothing changed."; exit 1;; esac
if [ "$HB" = "$HB_FIXED" ] && [ "$PH" = "$PH_FIXED" ]; then echo "Both fixes are already applied."; exit 0; fi

BACKUP=$SERVER/../paperclip-hotfix-backup-$(date +%Y%m%d-%H%M%S)
mkdir -p "$BACKUP"
cp -p "$D/heartbeat.js" "$D/plugin-host-services.js" "$BACKUP/"
[ -f "$D/heartbeat/handoff-owner-rewake.js" ] && cp -p "$D/heartbeat/handoff-owner-rewake.js" "$BACKUP/" || true
echo "$SERVER" > "$BACKUP/SERVER_PATH"

TMP=$(mktemp -d)
if [ "$HB" = "$HB_ORIG" ]; then
  patch -s -o "$TMP/heartbeat.js" "$D/heartbeat.js" < "$HERE/heartbeat.js.patch"
  [ "$(sha "$TMP/heartbeat.js")" = "$HB_FIXED" ] || { echo "heartbeat.js check failed after patching. Nothing changed."; exit 1; }
  [ "$(sha "$HERE/handoff-owner-rewake.js")" = "$RW_FIXED" ] || { echo "handoff-owner-rewake.js is damaged. Nothing changed."; exit 1; }
fi
if [ "$PH" = "$PH_ORIG" ]; then
  patch -s -o "$TMP/plugin-host-services.js" "$D/plugin-host-services.js" < "$HERE/plugin-host-services.js.patch"
  [ "$(sha "$TMP/plugin-host-services.js")" = "$PH_FIXED" ] || { echo "plugin-host-services.js check failed after patching. Nothing changed."; exit 1; }
fi

if [ "$HB" = "$HB_ORIG" ]; then
  cp "$HERE/handoff-owner-rewake.js" "$D/heartbeat/handoff-owner-rewake.js"
  cp "$TMP/heartbeat.js" "$D/heartbeat.js"
fi
[ "$PH" = "$PH_ORIG" ] && cp "$TMP/plugin-host-services.js" "$D/plugin-host-services.js"
rm -rf "$TMP"
echo "Fixes applied. Backup: $BACKUP"
echo "Restart Paperclip when no run is active, so the new files load."
