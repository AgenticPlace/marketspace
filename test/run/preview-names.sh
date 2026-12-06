#!/usr/bin/env bash
# preview-names.sh: look at the Names page on this machine. Starts the agent's desk against local fakes (no key, no
# payment can settle) and serves www/ on http://127.0.0.1:8090. ENS lookups are real: they read Sepolia and Ethereum.
# Prices are the fakes' (the fake balance is low, so they show raised). Ctrl-C stops everything.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); W=$(mktemp -d); PIDS=()
trap 'kill "${PIDS[@]}" 2>/dev/null; rm -rf "$W"' EXIT
node "$ROOT/test/run/fakes/agent-fakes.mjs" "$W/h.sock" & PIDS+=($!); sleep 1
(cd "$ROOT/agent" && exec env SIGNERD_SOCKET=$W/h.sock SIGND_SOCKET=$W/none.sock FACILITATOR_URL=http://127.0.0.1:8499 HEDERA_MIRROR=http://127.0.0.1:8499 \
  NAME_ORDERS=$W/orders.jsonl node --import tsx src/server.ts > "$W/desk.log" 2>&1) & PIDS+=($!)
(cd "$ROOT/www" && exec python3 -m http.server 8090 --bind 127.0.0.1 >/dev/null 2>&1) & PIDS+=($!)
for _ in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8402/names && break; sleep 0.5; done
echo "open http://127.0.0.1:8090/names.html   (Ctrl-C to stop)"
wait
