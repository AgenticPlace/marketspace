#!/usr/bin/env bash
# drawbridge-tps.sh: TPS hammer for the deployed DrawbridgeV2 (Foundry anvil), saved for reference (operator, 2026-12-04).
#   1. fork Base Sepolia (anvil, port 8559) and warm it: a mint, a raise, and a slam 30 days later, so every contract and
#      storage slot both storms touch (DrawbridgeV2, Troll, RoyalT, basePAI, LayerZero EndpointV2, send library, DVN,
#      executor, price feed) is pulled from the live chain once;
#   2. anvil_dumpState, stop the fork;
#   3. for each mode, a PLAIN anvil (port 8560) loaded with that state (--load-state, chain id 84532, 100 dev accounts,
#      Base's 120M block gas limit): no upstream round trips, so the numbers are the bridge's and anvil's, not the RPC's.
#      (A raise writes fresh storage slots; on a live fork each one costs a round trip to the upstream RPC: ~320 ms per tx.)
#   4. node test/tps/drawbridge-tps.mjs: raise storm, limiter burst, slam storm, books. JSON per mode in test/tps/.
# Usage: test/run/drawbridge-tps.sh [N=10000]      Local only; touches no live chain beyond reading it through the fork.
set -euo pipefail
cd "$(dirname "$0")/../.."
N="${1:-10000}"
DAY="$(date -u +%F)"
OUT=test/tps; LOG="test/logs/$DAY/drawbridge-tps.log"; mkdir -p "$OUT" "test/logs/$DAY"
TMP="$(mktemp -d)"; PIDS="$TMP/pids"
cleanup() { [ -f "$PIDS" ] && while read -r p; do kill "$p" 2>/dev/null || true; done < "$PIDS"; rm -rf "$TMP"; }
trap cleanup EXIT  # anvils are started inside the piped block (a subshell), so their pids go to a file
wait_port() { for _ in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/$1) 2>/dev/null && return 0; sleep 0.5; done; echo "port $1 never opened"; exit 1; }

{
echo "$(date -u +%FT%TZ) DrawbridgeV2 TPS hammer, N=$N; anvil $(anvil --version | head -1)"
echo "== 1. warm a fork of Base Sepolia"
anvil --fork-url https://sepolia.base.org --port 8559 -a 100 --silent > /dev/null 2>&1 & FORK=$!; echo $FORK >> "$PIDS"
wait_port 8559
node test/tps/drawbridge-tps.mjs --rpc http://127.0.0.1:8559 --warm-only --senders 100
cast rpc anvil_dumpState --rpc-url http://127.0.0.1:8559 | tr -d '"\n' > "$TMP/state.hex"
echo "dumped state: $(wc -c < "$TMP/state.hex") hex chars; fork block $(cast block-number --rpc-url http://127.0.0.1:8559)"
kill $FORK; wait $FORK 2>/dev/null || true
for MODE in automine blocks; do
  echo "== 2. plain anvil with the warmed state, mode $MODE"
  anvil --port 8560 -a 100 --chain-id 84532 --gas-limit 120000000 --silent > /dev/null 2>&1 & A=$!; echo $A >> "$PIDS"
  wait_port 8560
  { printf '{"jsonrpc":"2.0","id":1,"method":"anvil_loadState","params":["'; cat "$TMP/state.hex"; printf '"]}'; } > "$TMP/load.json"  # too big for argv
  curl -s -H 'content-type: application/json' --data-binary @"$TMP/load.json" http://127.0.0.1:8560 | grep -q '"result":true' || { echo "anvil_loadState failed"; exit 1; }
  node test/tps/drawbridge-tps.mjs --rpc http://127.0.0.1:8560 --mode "$MODE" --n "$N" --senders 100 --out "$OUT/drawbridge-tps-$MODE-$DAY.json" || echo "checks FAILED in mode $MODE"
  kill $A; wait $A 2>/dev/null || true
done
} 2>&1 | tee "$LOG"
