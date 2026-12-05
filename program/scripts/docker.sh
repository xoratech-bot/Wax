#!/usr/bin/env bash
# Runs a command inside the Anchor toolchain container, from program/:
#   ./scripts/docker.sh "anchor build"
#   ./scripts/docker.sh "yarn install && anchor test"
# target/, node_modules, .anchor (test ledger) and caches live in Wax Docker volumes.
# ~/.config/solana is mounted so the admin wallet stays on your machine.
set -euo pipefail
cd "$(dirname "$0")/.."

IMAGE=wax-anchor:0.31.1
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker build -t "$IMAGE" .

# Windows (Git Bash) needs Windows-style host paths and no MSYS path rewriting.
host_path() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
export MSYS_NO_PATHCONV=1
mkdir -p "$HOME/.config/solana"

TTY_FLAGS=-i
[ -t 0 ] && [ -t 1 ] && TTY_FLAGS=-it

exec docker run --rm $TTY_FLAGS \
  -v "$(host_path "$PWD")":/workspace \
  -v wax-target:/workspace/target \
  -v wax-node-modules:/workspace/node_modules \
  -v wax-anchor:/workspace/.anchor \
  -v wax-cargo-registry:/usr/local/cargo/registry \
  -v wax-solana-cache:/root/.cache/solana \
  -v "$(host_path "$HOME/.config/solana")":/root/.config/solana \
  -w /workspace \
  "$IMAGE" bash -c "$*"
