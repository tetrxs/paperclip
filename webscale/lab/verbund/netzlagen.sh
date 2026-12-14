#!/usr/bin/env bash
# V3/V4: one code, no choice, in four network situations. Each lab server is
# restarted with its own address (PAPERCLIP_PUBLIC_URL); "closed off" means an
# address nobody answers at. The agents still talk to their own server on
# loopback (PAPERCLIP_API_URL), as they would behind a real firewall. Both know
# the relay (PAPERCLIP_FEDERATION_RELAY_URL), which must run on port 3499
# (`npx tsx server/scripts/federation-relay.ts --port 3499` from server/, as lab).
#
# Run as root from the repository:
#   bash webscale/lab/verbund/netzlagen.sh [lage...]
# Scenarios per situation (G3_SCENARIOS, default "frage"): frage chat pingpong
# pause neustart-b relais-weg. neustart-b stops lab B and relais-weg stops the
# relay for G3_OUTAGE_S seconds (default 150) while Lena asks.
set -euo pipefail
cd "$(dirname "$0")/../../.."
REPO="$(pwd)"
DEAD="http://100.100.100.99:3100"
RELAY="${G3_RELAY:-http://127.0.0.1:3499}"
RELAY_PORT="${RELAY##*:}"
SCENARIOS="${G3_SCENARIOS:-frage}"
L=(runuser -u lab -- env PATH="/opt/node24/bin:$PATH" HOME=/home/lab NODE_ENV=production PAPERCLIP_FEDERATION_RELAY_URL="$RELAY")

# The environment one lab server runs with, as a string for a command line.
labenv() { # port public-url
  local home=/home/lab/.paperclip-lab; [ "$1" = 3399 ] && home=/home/lab/.paperclip-lab-b
  echo "NODE_ENV=production PAPERCLIP_FEDERATION_RELAY_URL=$RELAY LAB_HOME=$home LAB_PORT=$1 PAPERCLIP_PUBLIC_URL=$2 PAPERCLIP_API_URL=http://127.0.0.1:$1"
}

restart() { # port public-url
  "${L[@]}" $(labenv "$1" "$2") bash webscale/lab/lab.sh stop >/dev/null 2>&1 || true
  "${L[@]}" $(labenv "$1" "$2") bash webscale/lab/lab.sh start | tail -1
}

run() { # scenario b-url
  local out
  case "$1" in
    neustart-b)
      out=$(G3_DOWN="env $(labenv 3399 "$2") bash $REPO/webscale/lab/lab.sh stop" \
        G3_UP="env $(labenv 3399 "$2") bash $REPO/webscale/lab/lab.sh start" \
        labrun webscale/lab/verbund/g3run.mjs ausfall | tail -1) ;;
    relais-weg)
      out=$(G3_DOWN="pkill -f 'federation-relay[.]ts --port $RELAY_PORT' || true" \
        G3_UP="$(relay_start_cmd)" \
        labrun webscale/lab/verbund/g3run.mjs ausfall | tail -1) ;;
    *) out=$(labrun webscale/lab/verbund/g3run.mjs "$1" | tail -1) ;;
  esac
  echo "$1 $out" | sed -E 's/,"(textOnB|answerOnA|answerInChat|projectA|projectB|paulOnA|linkB)":("([^"\\]|\\.)*"|null)//g'
}

# Started detached (setsid), so it outlives the shell that started it.
relay_start_cmd() {
  echo "exec </dev/null >/dev/null 2>&1; cd $REPO/server && setsid nohup npx tsx scripts/federation-relay.ts --port $RELAY_PORT >>/home/lab/relay.log 2>&1 </dev/null & for i in \$(seq 30); do curl -sf $RELAY/relay/v1/health >/dev/null && break; sleep 1; done"
}
ensure_relay() {
  curl -sf "$RELAY/relay/v1/health" >/dev/null && return
  echo "relay not running, starting it"
  runuser -u lab -- env PATH="/opt/node24/bin:$PATH" HOME=/home/lab bash -c "$(relay_start_cmd)"
}

lage() { # name a-url b-url
  echo "== $1"
  restart 3199 "$2"
  restart 3399 "$3"
  ensure_relay
  G3_FIREWALL=auto labrun webscale/lab/verbund/g3run.mjs setup | tail -1 | sed -E 's/,"(projectA|projectB|paulOnA|linkB)":"[^"]*"//g'
  for scenario in $SCENARIOS; do run "$scenario" "$3"; done
}

ensure_relay
wanted="${*:-offen b-zu a-zu beide-zu}"
for name in $wanted; do
  case "$name" in
    offen) lage offen http://127.0.0.1:3199 http://127.0.0.1:3399 ;;
    b-zu) lage b-zu http://127.0.0.1:3199 "$DEAD" ;;
    a-zu) lage a-zu "$DEAD" http://127.0.0.1:3399 ;;
    beide-zu) lage beide-zu "$DEAD" "$DEAD" ;;
  esac
done
