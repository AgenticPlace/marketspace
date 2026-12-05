#!/usr/bin/env bash
# run.sh: the offline tests of ens/. No RPC, no key, nothing heavy.
#   ens/test/run.sh
# The two fork rehearsals are separate because they start anvil and read a public RPC:
#   flock <heavy.lock> ens/test/rehearse-fork.sh            Sepolia: spawn, prune, minting service
#   flock <heavy.lock> ens/test/rehearse-mainnet-fork.sh    mainnet: bankon.eth to ENSv2, agent-8004.bankon.eth
set -uo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
PASS=0 FAIL=0
ok()  { echo "ok   $*"; PASS=$((PASS + 1)); }
bad() { echo "FAIL $*"; FAIL=$((FAIL + 1)); }
# refuses <description> <expected text in the error> <command...>: the command must fail with that message
refuses() {
  local d=$1 want=$2 out; shift 2
  if out=$("$@" 2>&1); then bad "$d: the command succeeded"
  elif grep -qF -- "$want" <<<"$out"; then ok "$d"
  else bad "$d: failed, but with: $(head -c 160 <<<"$out")"; fi
}
unset RPC NAME AGENT RECORDS CONFIG PRIVATE_KEY ETH_PRIVATE_KEY PARENT_RECORDS

echo "## selftest (encodings, hashes, CREATE2 addresses)"
if out=$("$TOOL" selftest 2>&1); then echo "$out" | sed 's/^/   /'; ok "selftest without RPC or NAME"; else echo "$out"; bad "selftest"; fi

echo "## function signatures against the deployed ABIs"
if out=$(bash "$HERE/abi-check.sh" 2>&1); then ok "$(tail -1 <<<"$out")"; else echo "$out" | grep -v '^ok'; bad "abi-check"; fi

echo "## the script refuses unsafe use before it reads any RPC"
export RPC=http://127.0.0.1:9 NAME=agenticplace.eth      # a closed port: reaching it would be an error of its own
refuses "--private-key is refused"            "is not accepted"                    "$TOOL" check --private-key 0x01
refuses "--mnemonic is refused"               "is not accepted"                    "$TOOL" check --mnemonic x
refuses "--interactive is refused"            "is not accepted"                    "$TOOL" check --interactive
refuses "PRIVATE_KEY in the environment"      "a private key is set"               env PRIVATE_KEY=0x01 "$TOOL" check
refuses "ETH_PRIVATE_KEY in the environment"  "a private key is set"               env ETH_PRIVATE_KEY=0x01 "$TOOL" check
refuses "--broadcast without a keystore"      "--broadcast needs --keystore"       "$TOOL" agent --broadcast --sender 0x80040C8C06B886654bCc48fFf648514b7A2dC9F0
refuses "--broadcast without --sender"        "--broadcast needs --keystore"       "$TOOL" agent --broadcast --keystore /dev/null --password-file /dev/null
refuses "an unknown flag"                     "unknown flag"                       "$TOOL" check --yolo
refuses "a missing config file"               "not found"                          env CONFIG=/nonexistent.json "$TOOL" selftest
unset RPC NAME

echo "## records files"
for f in "$HERE"/../agents/*.json "$HERE"/../agents/mainnet/*.json "$HERE"/../config/*.json "$HERE"/vectors.json; do
  jq -e . "$f" >/dev/null 2>&1 && ok "valid JSON: ${f#"$HERE"/../}" || bad "invalid JSON: $f"
done
for f in "$HERE"/../agents/*.json "$HERE"/../agents/mainnet/agent-*.json; do
  c=$(jq -r '.contextFile // empty' "$f"); [[ -z $c ]] && continue
  [[ -r $(dirname "$f")/$c ]] && ok "contextFile of ${f##*/} exists" || bad "contextFile $c of $f is missing"
  n=$(wc -c <"$(dirname "$f")/$c"); ((n <= 1024)) && ok "agent-context of ${f##*/} is $n bytes (limit kept here: 1024)" || bad "agent-context of $f is $n bytes"
done
now=$(date -u +%s)
while IFS=$'\t' read -r f a e; do
  ((e > now + 30 * 86400)) && ok "ENSIP-28 expiresAt for $a in $f is more than 30 days ahead ($(date -u -d "@$e" +%F))" || bad "ENSIP-28 expiresAt for $a in $f is within 30 days or past"
done < <(cd "$HERE/.." && for f in agents/*.json agents/mainnet/agent-*.json; do jq -r --arg f "$f" '.accounts // [] | .[] | [$f, .address, (.expiresAt|tostring)] | @tsv' "$f"; done)

echo; echo "ens offline tests: $PASS passed, $FAIL failed"
((FAIL == 0))
