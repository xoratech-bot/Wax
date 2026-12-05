#!/bin/bash
# Install (or reinstall) the agent's LaunchAgents for this checkout:
#   dev.wax.collector      price collector at 00:17, 08:17, 16:17
#   dev.wax.policy-worker  policy worker, always running
# Usage: agent/scripts/install-launchagent.sh          install and load both
#        agent/scripts/install-launchagent.sh --remove  unload and delete both
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"

case "$REPO" in
  "$HOME/Desktop"*|"$HOME/Documents"*)
    echo "This checkout is in Desktop/Documents (iCloud, blocked for background jobs). Use a clone elsewhere, e.g. ~/wax-collector." >&2
    exit 1 ;;
esac

for NAME in collector policy-worker; do
  LABEL="dev.wax.$NAME"
  TARGET="$HOME/Library/LaunchAgents/$LABEL.plist"
  LOG="$HOME/Library/Logs/wax-$NAME.log"
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  if [ "${1:-}" = "--remove" ]; then
    rm -f "$TARGET"
    echo "removed $LABEL"
    continue
  fi
  sed -e "s|__REPO__|$REPO|g" -e "s|__LOG__|$LOG|g" "$REPO/agent/scripts/$LABEL.plist" > "$TARGET"
  plutil -lint "$TARGET" >/dev/null
  launchctl bootstrap "gui/$(id -u)" "$TARGET"
  echo "installed $LABEL (log: $LOG)"
done
[ "${1:-}" = "--remove" ] || echo "run the collector now: launchctl kickstart gui/$(id -u)/dev.wax.collector"
