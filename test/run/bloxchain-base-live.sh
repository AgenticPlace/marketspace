#!/usr/bin/env bash
# bloxchain-base-live.sh: the Base handoff batches LIVE on Base Sepolia (bloxchain/DESIGN.md Base step 3 + 4), one batch at a
# time: prepare -> agent-8004 signs (vault) -> check (signature, eth_call and estimate from K) -> K sends -> verify. Stops on any failure.
# Rehearsed first: test/run/bloxchain-base-fork.sh (15/15). Operator's OK: "go ahead ... use the tokens" (2026-12-04).
# These batches (g1-g3, r1-r5) were sent on 2026-12-04 (test/logs/2026-12-04/bloxchain-base-live.log) and cannot be sent
# twice: base-handoff.ts refuses a batch the account already holds. For a redeployed bridge: bloxchain/base-rebind.sh live.
set -euo pipefail
cd "$(dirname "$0")/../.."
RPC=https://sepolia.base.org; ACCT=0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2; W=$(mktemp -d); chmod 700 "$W"; trap 'rm -rf "$W"' EXIT
for B in ${BATCHES:-g1 g2 g3 r1 r2 r3 r4 r5}; do
  mkdir -p "$W/$B"
  (cd bloxchain && npx tsx base-handoff.ts prepare $B "$W/$B")
  keycreator/with-password.sh agent-8004 -- cast wallet sign --data --from-file "$W/$B/typed.json" --keystore bankon-vault/keystore/agent-8004 --password-file {PW} > "$W/$B/sig.txt"
  (cd bloxchain && npx tsx base-handoff.ts submit $B "$W/$B")
  H=$(keycreator/with-password.sh blox-relayer -- cast send $ACCT "$(cat "$W/$B/calldata.txt")" --gas-limit 4000000 --rpc-url $RPC --keystore bankon-vault/keystore/blox-relayer --password-file {PW} --json | python3 -c "import sys,json;print(json.load(sys.stdin)['transactionHash'])")
  echo "$B sent $H"
  (cd bloxchain && npx tsx base-handoff.ts verify $H)
  sleep 2  # let the public RPC see the new nonce before the next prepare
done
(cd bloxchain && npx tsx base-handoff.ts state)
