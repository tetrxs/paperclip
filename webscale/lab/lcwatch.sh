#!/bin/sh
# Prints an agent's status, lifecycle state and operation (including why the
# lifecycle worker is waiting) and its running-run count whenever they change.
# Usage: sh lcwatch.sh [agent name, default Paul] [seconds, default 1500]
AGENT=${1:-Paul}
SECONDS_MAX=${2:-1500}
DIR=$(cd "$(dirname "$0")" && pwd)
prev=""
i=0
while [ "$i" -lt "$SECONDS_MAX" ]; do
  cur=$(runuser -u lab -- env PATH=/opt/node24/bin:$PATH HOME=/home/lab node "$DIR/sql.mjs" "select status, lifecycle_state, lifecycle_operation - 'id' - 'responsibleUserId' - 'completedPluginIds' as op, (select count(*) from heartbeat_runs r where r.agent_id=a.id and r.status='running') as running from agents a where name='$AGENT' and company_id=(select id from companies order by created_at limit 1)" 800 | tr -d '\n ')
  if [ "$cur" != "$prev" ]; then echo "$(date +%T) $cur"; prev=$cur; fi
  sleep 1
  i=$((i + 1))
done
