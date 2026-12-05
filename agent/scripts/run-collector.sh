#!/bin/bash
# Runs the price collector from a dedicated checkout (outside iCloud). Called by the LaunchAgent.
#
# The whole body is in main() and runs on the last line, so bash has parsed everything before
# `git pull` can rewrite this file mid-run.
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

NETWORK_TRIES=${NETWORK_TRIES:-20}   # x NETWORK_WAIT = up to 10 min for the network after wake
NETWORK_WAIT=${NETWORK_WAIT:-30}
RETRY_DELAY=${RETRY_DELAY:-600}      # one retry of a failed run, 10 min later

log() { echo "=== $(date -u +%FT%TZ) $*"; }

# After the Mac wakes, launchd can start us before Wi-Fi is back. Wait until PostgreSQL answers.
wait_for_database() {
  grep -q '^DATABASE_URL=' .env || { log "DATABASE_URL missing in agent/.env"; return 1; }
  for ((i = 1; i <= NETWORK_TRIES; i++)); do
    node --env-file=.env --input-type=module -e 'import { Client } from "pg"; const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 }); await client.connect(); await client.end();' >/dev/null 2>&1 && return 0
    log "PostgreSQL unavailable (try $i/$NETWORK_TRIES), waiting ${NETWORK_WAIT}s"
    sleep "$NETWORK_WAIT"
  done
  log "PostgreSQL unavailable after $NETWORK_TRIES tries"
  return 1
}

run_once() {
  wait_for_database || return 1
  npx tsx --env-file=.env src/collect.ts
}

main() {
  local repo status
  repo="$(cd "$(dirname "$0")/../.." && pwd)"
  cd "$repo" || exit 1
  log "collector start ($repo)"

  cd agent || exit 1
  if [ ! -f .env ]; then
    log "agent/.env missing; copy it from your main checkout"
    exit 1
  fi

  # Pick up products.csv and code changes from main. A failed pull never stops the run.
  if wait_for_database; then
    git -C "$repo" pull --ff-only --quiet || log "git pull failed; running the current checkout"
  fi
  if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    npm ci --silent || exit 1
  fi

  run_once
  status=$?
  if [ "$status" -ne 0 ]; then
    log "run failed (exit $status), retrying once in ${RETRY_DELAY}s"
    sleep "$RETRY_DELAY"
    run_once
    status=$?
  fi
  log "collector exit $status"
  exit "$status"
}

main "$@"
