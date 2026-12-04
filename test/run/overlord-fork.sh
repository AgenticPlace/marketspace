#!/usr/bin/env bash
# overlord-fork.sh: every action on the OVERLORD page (www/overlord/), rehearsed on an anvil fork of Base Sepolia.
# No key is used: role holders are impersonated on the fork. Nothing is sent to a live chain.
# Usage: test/run/overlord-fork.sh            (starts its own fork on port 8563)
#        FORK=http://127.0.0.1:<port> test/run/overlord-fork.sh   (uses a fork that is already running, and leaves it up)
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -z "${FORK:-}" ]; then
  PORT=8563; FORK=http://127.0.0.1:$PORT
  anvil --fork-url https://sepolia.base.org --port $PORT --silent > /dev/null 2>&1 & A=$!; trap 'kill $A 2>/dev/null' EXIT
  for _ in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 0.5; done
fi
(cd bloxchain && RPC_URL=$FORK npx tsx overlord-fork.ts)
