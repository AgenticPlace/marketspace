#!/usr/bin/env bash
# rehearse-name-desk.sh: the bankon.eth subname desk (ens/contracts/src/name_desk.sol), on a local anvil fork of
# Ethereum mainnet.
#
#   ens/test/rehearse-name-desk.sh
#
# Nothing is sent to mainnet and no key is used. The contract is deployed on the fork, the holder of bankon.eth is
# impersonated there to approve it and to name the desk, and the desk account registers subnames.
#
#   MAINNET_RPC  upstream to fork (default https://ethereum-rpc.publicnode.com), read-only
#   PORT         local anvil port (default 8573)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1
PORT=${PORT:-8573}
CONFIG=$HERE/../config/mainnet.json
. "$HERE/lib-fork.sh"

WRAPPER=$(jq -r .v1.nameWrapper "$CONFIG")
REGISTRY=0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e
RESOLVER=0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63   # the ENSv1 Public Resolver bankon.eth already uses
PARENT=$(cast namehash bankon.eth)
HOLDER=$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")
DESK=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0        # the agent's account
DEPLOYER=0x00000000000000000000000000000000000D3910
OUTSIDER=0x000000000000000000000000000000000000dEaD
BUYER=0x00000000000000000000000000000000000B0B01
BUYER2=0x00000000000000000000000000000000000B0B02
impersonate "$HOLDER" "$DESK" "$DEPLOYER" "$OUTSIDER"
echo "# bankon.eth: NameWrapper holder $HOLDER"

tx() { # from to sig args...   -> sets ST (0x1 on success) and G (gas)
  local from=$1 rc; shift
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) ))
}
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }

echo; echo "## 1. deploy"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out/name_desk.sol/NameDesk.json")
ARGS=$(cast abi-encode 'c(address,address,address,bytes32)' "$WRAPPER" "$REGISTRY" "$RESOLVER" "$PARENT")
rc=$(cast send --rpc-url "$FORK" --unlocked --from "$DEPLOYER" --json --create "$CODE${ARGS#0x}")
ND=$(jq -r .contractAddress <<<"$rc"); echo "     NameDesk at $ND ($(( $(jq -r .gasUsed <<<"$rc") )) gas)"
expect "the contract reads the holder of bankon.eth from the NameWrapper" "$(c "$ND" 'holder()(address)')" "$HOLDER"
expect "no desk is named at deployment" "$(c "$ND" 'desk()(address)')" "$ZERO"

echo; echo "## 2. before the holder acts, nothing works"
tx "$OUTSIDER" "$ND" 'setDesk(address)' "$OUTSIDER"; refused "an outsider cannot name the desk"
tx "$DEPLOYER" "$ND" 'setDesk(address)' "$DEPLOYER"; refused "the deployer cannot name the desk"
tx "$DESK" "$ND" 'register(string,address)' alice "$BUYER"; refused "the desk account cannot register before it is named"
tx "$HOLDER" "$ND" 'setDesk(address)' "$DESK"; sent "the holder names the desk"
tx "$DESK" "$ND" 'register(string,address)' alice "$BUYER"; refused "the desk cannot register before the holder approves the contract on the NameWrapper"

echo; echo "## 3. the holder approves the contract, and the desk registers"
tx "$HOLDER" "$WRAPPER" 'setApprovalForAll(address,bool)' "$ND" true; sent "the holder approves the contract on the NameWrapper"
expect "alice.bankon.eth is free" "$(c "$ND" 'available(string)(bool)' alice)" "true"
tx "$DESK" "$ND" 'register(string,address)' alice "$BUYER"; sent "the desk registers alice.bankon.eth to the buyer"
ALICE=$(cast namehash alice.bankon.eth)
expect "the buyer holds alice.bankon.eth in the NameWrapper" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$ALICE")" "$BUYER"
expect "alice.bankon.eth resolves to the buyer" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$ALICE")" "$BUYER"
expect "its resolver is the Public Resolver" "$(c "$REGISTRY" 'resolver(bytes32)(address)' "$ALICE")" "$RESOLVER"
expect "alice is no longer free" "$(c "$ND" 'available(string)(bool)' alice)" "false"
expect "the contract counts one registration" "$(c "$ND" 'registered()(uint256)')" "1"

echo; echo "## 4. what the desk cannot do"
tx "$DESK" "$ND" 'register(string,address)' alice "$BUYER2"; refused "a registered name cannot be registered again or taken from its owner"
expect "the buyer still holds alice.bankon.eth" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$ALICE")" "$BUYER"
tx "$OUTSIDER" "$ND" 'register(string,address)' bob "$OUTSIDER"; refused "an outsider cannot register"
tx "$HOLDER" "$ND" 'register(string,address)' bob "$HOLDER"; refused "even the holder registers only through the desk account"
for l in Alice a_b -ab ab- a.b; do tx "$DESK" "$ND" 'register(string,address)' "$l" "$BUYER"; refused "the label '$l' is refused"; done
tx "$DESK" "$ND" 'register(string,address)' carol "$ZERO"; refused "the zero address cannot be an owner"
tx "$DESK" "$ND" 'register(string,address)' q7 "$BUYER"; sent "a two-character name can be registered"
expect "q7.bankon.eth resolves to the buyer" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$(cast namehash q7.bankon.eth)")" "$BUYER"
expect "bankon.eth is still held by the same holder" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")" "$HOLDER"
expect "bankon.eth still resolves to the same address" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$PARENT")" "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169"
n=$(jq -r '[.abi[] | select(.type=="function" and (.stateMutability=="nonpayable" or .stateMutability=="payable")) | .name] | sort | join(",")' "$HERE/../contracts/out/name_desk.sol/NameDesk.json")
expect "the contract's only state-changing functions" "$n" "register,setDesk"

echo; echo "## 5. the holder stops it, two ways"
tx "$HOLDER" "$ND" 'setDesk(address)' "$ZERO"; sent "the holder closes the desk"
tx "$DESK" "$ND" 'register(string,address)' dave "$BUYER"; refused "a closed desk registers nothing"
tx "$HOLDER" "$ND" 'setDesk(address)' "$DESK"; sent "the holder names the desk again"
tx "$DESK" "$ND" 'register(string,address)' dave "$BUYER2"; sent "the desk registers dave.bankon.eth"
tx "$HOLDER" "$WRAPPER" 'setApprovalForAll(address,bool)' "$ND" false; sent "the holder revokes the approval on the NameWrapper"
tx "$DESK" "$ND" 'register(string,address)' erin "$BUYER"; refused "without the approval the desk registers nothing"
expect "names already registered stay with their owners" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$(cast namehash dave.bankon.eth)")" "$BUYER2"

finish rehearse-name-desk
