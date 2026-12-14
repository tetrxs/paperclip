#!/usr/bin/env bash
# V3: one code, no choice, in four network situations. Each lab server is
# restarted with its own address (PAPERCLIP_PUBLIC_URL); "closed off" means an
# address nobody answers at. The agents still talk to their own server on
# loopback (PAPERCLIP_API_URL), as they would behind a real firewall. Both know the relay (PAPERCLIP_FEDERATION_RELAY_URL),
# which must run on port 3499 (`npx tsx server/scripts/federation-relay.ts --port 3499`).
# Run as root from the repository: bash webscale/lab/verbund/netzlagen.sh [lage...]
set -euo pipefail
cd "$(dirname "$0")/../../.."
DEAD="http://100.100.100.99:3100"
RELAY="${G3_RELAY:-http://127.0.0.1:3499}"
L=(runuser -u lab -- env PATH="/opt/node24/bin:$PATH" HOME=/home/lab NODE_ENV=production PAPERCLIP_FEDERATION_RELAY_URL="$RELAY")

restart() { # name port public-url
  local home=/home/lab/.paperclip-lab; [ "$2" = 3399 ] && home=/home/lab/.paperclip-lab-b
  "${L[@]}" LAB_HOME="$home" LAB_PORT="$2" bash webscale/lab/lab.sh stop >/dev/null 2>&1 || true
  "${L[@]}" LAB_HOME="$home" LAB_PORT="$2" PAPERCLIP_PUBLIC_URL="$3" PAPERCLIP_API_URL="http://127.0.0.1:$2" bash webscale/lab/lab.sh start | tail -1
}

lage() { # name a-url b-url
  echo "== $1"
  restart A 3199 "$2"
  restart B 3399 "$3"
  G3_FIREWALL=auto labrun webscale/lab/verbund/g3run.mjs setup | tail -1
  labrun webscale/lab/verbund/g3run.mjs frage | tail -1
}

wanted="${*:-offen b-zu a-zu beide-zu}"
for name in $wanted; do
  case "$name" in
    offen) lage offen http://127.0.0.1:3199 http://127.0.0.1:3399 ;;
    b-zu) lage b-zu http://127.0.0.1:3199 "$DEAD" ;;
    a-zu) lage a-zu "$DEAD" http://127.0.0.1:3399 ;;
    beide-zu) lage beide-zu "$DEAD" "$DEAD" ;;
  esac
done
