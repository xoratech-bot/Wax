#!/bin/bash
# Runs the policy worker (docs/INTERFACES.md §5) from the dedicated checkout. Called by the
# LaunchAgent, which keeps it running: the worker exits every hour and launchd starts it again,
# so each start pulls main first. The body is in main() so `git pull` can't rewrite it mid-run.
set -uo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

log() { echo "=== $(date -u +%FT%TZ) $*"; }

main() {
  local repo
  repo="$(cd "$(dirname "$0")/../.." && pwd)"
  cd "$repo/agent" || exit 1
  [ -f .env ] || { log "agent/.env missing; copy it from your main checkout"; sleep 300; exit 1; }

  # After wake, wait until PostgreSQL answers (launchd retries us in 30s if this gives up).
  grep -q '^DATABASE_URL=' .env || { log "DATABASE_URL missing in agent/.env"; exit 1; }
  for ((i = 1; i <= 20; i++)); do
    node --env-file=.env --input-type=module -e 'import { Client } from "pg"; const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 }); await client.connect(); await client.end();' >/dev/null 2>&1 && break
    [ "$i" -eq 20 ] && { log "PostgreSQL unavailable"; exit 1; }
    sleep 15
  done

  git -C "$repo" pull --ff-only --quiet || log "git pull failed; running the current checkout"
  if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
    npm ci --silent || exit 1
  fi
  log "policy worker start ($repo)"
  # node directly (no npx/npm wrapper processes): ~165 MB instead of ~300 MB.
  exec node --env-file=.env --import tsx src/policy-worker.ts
}

main "$@"
