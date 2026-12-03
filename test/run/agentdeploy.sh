#!/usr/bin/env bash
# agentdeploy.sh: the guards of hedera/agentdeploy.py, against live Hedera testnet, read-only. Nothing is signed:
# every deploy here is a dry run or is refused before signing, and the agent's balance must not move.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT"
AD=(python3 -I hedera/agentdeploy.py)
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
pass=0; fail=0
ok()  { echo "ok   $1"; pass=$((pass+1)); }
bad() { echo "FAIL $1"; echo "$2" | tail -5 | sed 's/^/     /'; fail=$((fail+1)); }
expect() { # name, grep pattern, command...
  local n=$1 pat=$2; shift 2; local out; out=$("$@" 2>&1)
  if echo "$out" | grep -qE -e "$pat"; then ok "$n"; else bad "$n" "$out"; fi; }
bal() { "${AD[@]}" status | awk '/^balance/{print $2}'; }

B0=$(bal); H0=$(cat testnet/proof.json | sha256sum); R0=$(ls hedera/deployments/296-agent 2>/dev/null | wc -l)
P=contracts/inft4; REG=src/ERC6551Registry.sol:ERC6551Registry; NEW=agenticplace.hedera-testnet.agentdeploy-selftest.v1

expect "status names the signer and the limits"          "agent-8004 0x80040C8C.*" "${AD[@]}" status
expect "a label outside the testnet prefix is refused"   "label must start with"   "${AD[@]}" predict --label deltaverse.create3d.v1
expect "an occupied label is reported"                   "OCCUPIED"                "${AD[@]}" predict --label agenticplace.hedera-testnet.inft7857.v1
expect "a free label is reported"                        "free"                    "${AD[@]}" predict --label $NEW
expect "deploy is a dry run by default"                  "dry run .*nothing signed" "${AD[@]}" deploy --project $P --contract $REG --label $NEW
expect "deploy to an occupied address is refused"        "already has code"        "${AD[@]}" deploy --project $P --contract $REG --label agenticplace.hedera-testnet.erc6551registry.v1 --broadcast
expect "--arg without --sig is refused"                  "--arg given without --sig" "${AD[@]}" deploy --project $P --contract $REG --label $NEW --arg 1
expect "a missing artifact is refused"                   "no artifact"             "${AD[@]}" deploy --project $P --contract src/Nope.sol:Nope --label $NEW
expect "another chain is refused (Base Sepolia RPC)"     "Hedera testnet \(296\) only" env HEDERA_RPC_URL=https://base-sepolia-rpc.publicnode.com "${AD[@]}" status

echo '{"limits":{"maxGasPerDeploy":100000}}' > "$W/low-gas.json"
expect "a gas estimate over the limit is refused, even with --broadcast" "refused: gas" env AGENTDEPLOY_CONFIG="$W/low-gas.json" "${AD[@]}" deploy --project $P --contract $REG --label $NEW --broadcast
echo '{"limits":{"maxHbarPerDeploy":0.0001}}' > "$W/low-hbar.json"
expect "a cost over the per-deploy HBAR limit is refused" "refused: cost"        env AGENTDEPLOY_CONFIG="$W/low-hbar.json" "${AD[@]}" deploy --project $P --contract $REG --label $NEW --broadcast
echo '{"limits":{"balanceFloorHbar":1000000}}' > "$W/floor.json"
expect "a deploy that would cross the balance floor is refused" "< floor"        env AGENTDEPLOY_CONFIG="$W/floor.json" "${AD[@]}" deploy --project $P --contract $REG --label $NEW --broadcast
echo '{"limits":{"maxGasPerDeploy":99000000,"maxHbarPer24h":1000000,"balanceFloorHbar":0}}' > "$W/raise.json"
expect "an override cannot raise a limit or lower the floor" "gas/deploy 8,000,000; HBAR/deploy 15" env AGENTDEPLOY_CONFIG="$W/raise.json" "${AD[@]}" status
expect "  ... and the floor stays"                       "floor 100"               env AGENTDEPLOY_CONFIG="$W/raise.json" "${AD[@]}" status

expect "verify finds the suite already verified on Sourcify" "already exact_match" "${AD[@]}" verify --project $P --contract src/THOT_v1.sol:THOT_v1 --address 0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6

B1=$(bal)
[[ "$B0" == "$B1" ]] && ok "the agent's balance did not move ($B1 HBAR)" || bad "balance moved" "$B0 -> $B1"
[[ "$H0" == "$(cat testnet/proof.json | sha256sum)" && "$R0" == "$(ls hedera/deployments/296-agent 2>/dev/null | wc -l)" ]] && ok "no receipt or proof entry written by a dry run or refusal" || bad "a dry run wrote proof" "proof.json or 296-agent changed"
echo "$pass passed, $fail failed"
exit $((fail > 0))
