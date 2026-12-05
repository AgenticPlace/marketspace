#!/usr/bin/env bash
# bloxchain-base-fork.sh: rehearse the Base handoff (bloxchain/DESIGN.md Base steps 3-5) on an anvil fork of Base Sepolia, then
# the timelock drill (a Drawbridge owner call requested through the governed account, 24 h, approved by the owner only).
# agent-8004 signs each batch's EIP-712 data (keycreator/with-password.sh); relayer K is impersonated on the fork.
# Usage: test/run/bloxchain-base-fork.sh
# These batches (g1-g3, r1-r5) set up an account that has no functions or roles yet. They were sent live on 2026-12-04, so
# on a fork taken after that day base-handoff.ts refuses the first prepare and this script stops there. For a redeployed
# bridge the account needs only the whitelist batches (w1, w2): bloxchain/base-rebind.sh fork.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT=8562; FORK=http://127.0.0.1:$PORT; W=$(mktemp -d); chmod 700 "$W"
anvil --fork-url https://sepolia.base.org --port $PORT --silent > /dev/null 2>&1 & A=$!; trap 'kill $A 2>/dev/null; rm -rf "$W"' EXIT
for _ in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 0.5; done
K=0xB10cB75dF2287a56a2811F7fDB196e7860463F80
cast rpc anvil_setBalance $K 0x56BC75E2D63100000 --rpc-url $FORK > /dev/null
cast rpc anvil_impersonateAccount $K --rpc-url $FORK > /dev/null
for B in g1 g2 g3 r1 r2 r3 r4 r5; do
  mkdir -p "$W/$B"
  (cd bloxchain && RPC_URL=$FORK npx tsx base-handoff.ts prepare $B "$W/$B")
  keycreator/with-password.sh agent-8004 -- cast wallet sign --data --from-file "$W/$B/typed.json" --keystore bankon-vault/keystore/agent-8004 --password-file {PW} > "$W/$B/sig.txt"
  (cd bloxchain && RPC_URL=$FORK npx tsx base-handoff.ts submit $B "$W/$B")
  H=$(cast send 0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2 "$(cat "$W/$B/calldata.txt")" --from $K --unlocked --gas-limit 16000000 --rpc-url $FORK --json | python3 -c "import sys,json;print(json.load(sys.stdin)['transactionHash'])")
  (cd bloxchain && RPC_URL=$FORK npx tsx base-handoff.ts verify $H)
done
(cd bloxchain && RPC_URL=$FORK npx tsx base-handoff.ts state)
(cd bloxchain && RPC_URL=$FORK npx tsx base-handoff.ts drill)
