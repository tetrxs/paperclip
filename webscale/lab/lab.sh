#!/usr/bin/env bash
# Webscale lab: an isolated Paperclip instance for measurements.
#   webscale/lab/lab.sh up [--real]   fresh instance, start server, seed company
#   webscale/lab/lab.sh start          start server on the existing lab instance
#   webscale/lab/lab.sh stop           stop the lab server
#   webscale/lab/lab.sh status         health and seeded ids
#   webscale/lab/lab.sh logs           follow the server log
# Never touches ~/.paperclip: everything lives under $LAB_HOME.
set -euo pipefail

REPO="$(cd "$(dirname "$0")/../.." && pwd)"
# Embedded PostgreSQL refuses to run as root: run the lab as the user "lab".
if [ "$(id -u)" = "0" ]; then
  id lab >/dev/null 2>&1 || useradd -m -s /bin/bash lab
  exec runuser -u lab -- env LAB_HOME="${LAB_HOME:-/home/lab/.paperclip-lab}" LAB_PORT="${LAB_PORT:-3199}" LAB_REAL_CLAUDE="${LAB_REAL_CLAUDE:-}" \
    LAB_REAL_MODEL="${LAB_REAL_MODEL:-}" PAPERCLIP_DISCORD_API_URL="${PAPERCLIP_DISCORD_API_URL:-}" \
    HOME=/home/lab bash "$0" "$@"
fi
export LAB_HOME="${LAB_HOME:-$HOME/.paperclip-lab}"
export LAB_PORT="${LAB_PORT:-3199}"
export PAPERCLIP_HOME="$LAB_HOME/home"
export PAPERCLIP_INSTANCE_ID="lab"
export PORT="$LAB_PORT"
export PAPERCLIP_OPEN_ON_LISTEN=false
# Paperclip needs Node >= 24.11. Use $LAB_NODE_DIR when the system node is older.
LAB_NODE_DIR="${LAB_NODE_DIR:-/opt/node24/bin}"
if [ -x "$LAB_NODE_DIR/node" ]; then export PATH="$LAB_NODE_DIR:$PATH"; fi
# Scripted agents: `claude` on the server PATH is the lab fake (webscale/lab/bin/claude).
# Real agents are configured with the absolute path of the real CLI instead.
export PATH="$REPO/webscale/lab/bin:$PATH"
unset DATABASE_URL PAPERCLIP_DATABASE_URL
# Discord REST calls (board notifications) go to the lab fake, never to discord.com.
export PAPERCLIP_DISCORD_API_URL="${PAPERCLIP_DISCORD_API_URL:-http://127.0.0.1:3299/api/v10}"
# Links in notifications need a public URL; in the lab that is the lab itself.
export PAPERCLIP_PUBLIC_URL="${PAPERCLIP_PUBLIC_URL:-http://127.0.0.1:$LAB_PORT}"
LOG="$LAB_HOME/server.log"
PIDFILE="$LAB_HOME/server.pid"
URL="http://127.0.0.1:$LAB_PORT"

healthy() { curl -sf --noproxy "*" "$URL/api/health" >/dev/null 2>&1; }

start() {
  mkdir -p "$LAB_HOME"
  if healthy; then echo "lab already running at $URL"; return; fi
  cd "$REPO"
  # `run` onboards on first start (trusted loopback, embedded DB), then serves.
  # Pin the lab port in an existing config: the configured port wins over PORT.
  if [ -f "$PAPERCLIP_HOME/instances/lab/config.json" ]; then
    node -e '
      const fs=require("fs"),p=process.argv[1];
      const c=JSON.parse(fs.readFileSync(p,"utf8"));c.server=c.server||{};c.server.port=Number(process.argv[2]);fs.writeFileSync(p,JSON.stringify(c,null,2));
    ' "$PAPERCLIP_HOME/instances/lab/config.json" "$LAB_PORT"
  fi
  if [ -f "$PAPERCLIP_HOME/instances/lab/config.json" ]; then
    setsid nohup nice pnpm -s paperclipai run --instance lab --force </dev/null >>"$LOG" 2>&1 &
  else
    # First start: quickstart onboarding (trusted loopback) also starts the server.
    setsid nohup nice pnpm -s paperclipai onboard --yes --no-install-service </dev/null >>"$LOG" 2>&1 &
  fi
  echo $! >"$PIDFILE"
  for _ in $(seq 1 240); do healthy && break; sleep 2; done
  healthy || { echo "lab did not come up, see $LOG"; tail -40 "$LOG"; exit 1; }
  echo "lab running at $URL (log: $LOG)"
}

stop() {
  if [ -f "$PIDFILE" ]; then
    kill -TERM -- "-$(cat "$PIDFILE")" 2>/dev/null || true
    sleep 5
    rm -f "$PIDFILE"
  fi
  # Anything still listening on the lab port belongs to the lab.
  fuser -k "$LAB_PORT/tcp" 2>/dev/null || true
  echo "lab stopped"
}

case "${1:-status}" in
  up)
    stop || true
    rm -rf "$LAB_HOME"
    start
    node "$REPO/webscale/lab/seed.mjs" "${@:2}"
    ;;
  start) start ;;
  stop) stop ;;
  status)
    healthy && echo "up: $URL" || echo "down"
    [ -f "$LAB_HOME/lab.json" ] && cat "$LAB_HOME/lab.json" || true
    ;;
  logs) tail -f "$LOG" ;;
  *) echo "usage: $0 up|start|stop|status|logs"; exit 2 ;;
esac
