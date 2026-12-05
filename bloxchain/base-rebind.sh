#!/usr/bin/env bash
# base-rebind.sh: the governed account 0x2B18…cBa2 on Base Sepolia takes the Drawbridge named in base-handoff.ts (DRAW).
# The account already has the seven owner functions and the roles; a new bridge address needs its whitelist rows and
# the bridge's ownership. Steps and their order: bloxchain/DESIGN.md, "Base Sepolia".
#
#   bloxchain/base-rebind.sh fork      rehearsal on an anvil fork of Base Sepolia (port 8564): the whitelist batches signed by
#                                      agent-8004 and sent by an impersonated K, then `state` and the timelock drill. Nothing is
#                                      sent to a live chain.
#   bloxchain/base-rebind.sh live      the whitelist batches on Base Sepolia: agent-8004 signs, relayer K sends, each is verified.
#   bloxchain/base-rebind.sh bridge    agent-8004 sends Drawbridge.transferOwnership(account). Refuses until the whitelist is complete.
#   bloxchain/base-rebind.sh approve   after bankon.eth's transferOwnershipRequest(): agent-8004 signs the approval, K sends it,
#                                      and bankon.eth owns the account (live-step8.ts with CHAIN=base).
#
# BATCHES chooses the batches for fork and live (default "w1 w2"; "x1 x2" removes the previous bridge from the whitelists).
# Every signature is made inside keycreator/with-password.sh, which asks the vault for the password; no key is read here.
set -euo pipefail
cd "$(dirname "$0")/.."
MODE=${1:-}; RPC=https://sepolia.base.org
ACCT=0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2; K=0xB10cB75dF2287a56a2811F7fDB196e7860463F80; AGENT=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0
DRAW=$(grep -oE "^const DRAW: Address = '0x[0-9a-fA-F]{40}'" bloxchain/base-handoff.ts | grep -oE '0x[0-9a-fA-F]{40}')
W=$(mktemp -d); chmod 700 "$W"; A=""; trap '[ -n "$A" ] && kill $A 2>/dev/null; rm -rf "$W"' EXIT
tool() { (cd bloxchain && RPC_URL=$RPC npx --no-install tsx "$@"); }
sign() { keycreator/with-password.sh agent-8004 -- cast wallet sign --data --from-file "$1/typed.json" --keystore bankon-vault/keystore/agent-8004 --password-file {PW} > "$1/sig.txt"; }
hash_of() { python3 -c "import sys,json;print(json.load(sys.stdin)['transactionHash'])"; }
k_sends() { keycreator/with-password.sh blox-relayer -- cast send $ACCT "$(cat "$1/calldata.txt")" --gas-limit "$2" --rpc-url $RPC --keystore bankon-vault/keystore/blox-relayer --password-file {PW} --json | hash_of; }

case "$MODE" in
fork)
  PORT=8564; RPC=http://127.0.0.1:$PORT
  anvil --fork-url https://sepolia.base.org --port $PORT --silent > /dev/null 2>&1 & A=$!
  for _ in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 0.5; done
  cast rpc anvil_setBalance $K 0x56BC75E2D63100000 --rpc-url $RPC > /dev/null
  cast rpc anvil_impersonateAccount $K --rpc-url $RPC > /dev/null
  for B in ${BATCHES:-w1 w2}; do
    mkdir -p "$W/$B"; tool base-handoff.ts prepare $B "$W/$B"; sign "$W/$B"; tool base-handoff.ts submit $B "$W/$B"
    H=$(cast send $ACCT "$(cat "$W/$B/calldata.txt")" --from $K --unlocked --gas-limit 4000000 --rpc-url $RPC --json | hash_of)
    tool base-handoff.ts verify $H
  done
  tool base-handoff.ts state
  tool base-handoff.ts drill
  ;;
live)
  for B in ${BATCHES:-w1 w2}; do
    mkdir -p "$W/$B"; tool base-handoff.ts prepare $B "$W/$B"; sign "$W/$B"; tool base-handoff.ts submit $B "$W/$B"
    H=$(k_sends "$W/$B" 4000000); echo "$B sent $H"
    tool base-handoff.ts verify $H
    sleep 2  # let the public RPC see the new nonce before the next prepare
  done
  tool base-handoff.ts state
  ;;
bridge)
  S=$(tool base-handoff.ts state); echo "$S"
  if echo "$S" | grep -q "batches [gw]1"; then echo "STOP: the account does not whitelist $DRAW for every owner function yet; run the live batches first" >&2; exit 1; fi
  OWNER=$(cast call $DRAW "owner()(address)" --rpc-url $RPC)
  if [ "${OWNER,,}" != "${AGENT,,}" ]; then echo "STOP: the Drawbridge owner is $OWNER, not agent-8004" >&2; exit 1; fi
  H=$(keycreator/with-password.sh agent-8004 -- cast send $DRAW "transferOwnership(address)" $ACCT --rpc-url $RPC --keystore bankon-vault/keystore/agent-8004 --password-file {PW} --json | hash_of)
  echo "transferOwnership sent $H"; sleep 2
  tool base-handoff.ts state
  ;;
approve)
  mkdir -p "$W/h"; (cd bloxchain && CHAIN=base npx --no-install tsx live-step8.ts prepare "$W/h"); sign "$W/h"
  (cd bloxchain && CHAIN=base npx --no-install tsx live-step8.ts submit "$W/h")
  H=$(k_sends "$W/h" 1000000); echo "approval sent $H"
  (cd bloxchain && CHAIN=base npx --no-install tsx live-step8.ts verify $H)
  ;;
*)
  echo "usage: bloxchain/base-rebind.sh fork | live | bridge | approve   (BATCHES=\"w1 w2\" by default; see the header)" >&2; exit 2
  ;;
esac
