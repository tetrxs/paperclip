#!/usr/bin/env bash
# Ping-pong across both labs, once with the hop limit and once without it.
#   bash webscale/lab/verbund/run-pingpong.sh <max-hops> <wait-seconds>
set -u
cd "$(dirname "$0")/../../.."
pkill -u lab -f "verbund/bridge.mjs"; sleep 1
nohup node webscale/lab/verbund/bridge.mjs --max-hops "$1" --directive-file webscale/lab/verbund/directives-pingpong.json >> /home/lab/bridge.out 2>&1 &
sleep 2
timeout $(( $2 + 30 )) node webscale/lab/verbund/fedcheck.mjs pingpong --wait "$2"
