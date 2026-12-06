#!/usr/bin/env bash
# rehearse-agent-names.sh: the ENSv2 subname registrar (ens/contracts/src/agent_names.sol) on a local anvil fork of
# Sepolia, against the live agenticplace.eth registry. Nothing is sent to a real network and no key is used.
#
#   ens/test/rehearse-agent-names.sh
#   SEPOLIA_RPC  upstream to fork (default https://ethereum-sepolia-rpc.publicnode.com)   PORT  default 8576
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com} CHAIN_ID=11155111
PORT=${PORT:-8576}
CONFIG=$HERE/../config/sepolia.json
. "$HERE/lib-fork.sh"

REG=0x4191e5AbE53c9d8f93276c7834e3b37A3AD0eCa2      # agenticplace.eth's UserRegistry
FACTORY=$(jq -r .verifiableFactory "$CONFIG"); IMPL=$(jq -r .permissionedResolverImpl "$CONFIG")
HOLDER=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0   # holds agenticplace.eth and the registry's root roles
PAYEE=0x00000000000000000000000000000000000FA7EE
OUTSIDER=0x000000000000000000000000000000000000dEaD
BUYER=0x00000000000000000000000000000000000B0B01
BUYER2=0x00000000000000000000000000000000000B0B02
PDNS=0x0c6167656e746963706c6163650365746800          # agenticplace.eth in DNS wire form
impersonate "$HOLDER" "$OUTSIDER" "$BUYER" "$BUYER2"
cast rpc --rpc-url "$FORK" anvil_setBalance "$PAYEE" 0x0 >/dev/null
tx() { local from=$1 rc; shift
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); }
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 200 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
PRICES='[5000000000000000,2500000000000000,1000000000000000,500000000000000,250000000000000,200000000000000,150000000000000,100000000000000,50000000000000]'

echo; echo "## 1. deploy"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out/agent_names.sol/AgentNames.json")
ARGS=$(cast abi-encode 'c(address,address,address,bytes,uint64,address)' "$REG" "$FACTORY" "$IMPL" "$PDNS" 31536000 "$HOLDER")
rc=$(cast send --rpc-url "$FORK" --unlocked --from "$OUTSIDER" --json --create "$CODE${ARGS#0x}")
AN=$(jq -r .contractAddress <<<"$rc"); echo "     AgentNames at $AN ($(( $(jq -r .gasUsed <<<"$rc") )) gas)"
expect "the controller is the account named at deployment" "$(c "$AN" 'controller()(address)')" "$HOLDER"
expect "it starts closed" "$(c "$AN" 'open()(bool)')" "false"

echo; echo "## 2. before it is set up, nothing works"
tx "$OUTSIDER" "$AN" 'setOpen(bool)' true; refused "an outsider cannot open it"
tx "$OUTSIDER" "$AN" 'setPrices(uint256[9])' "$PRICES"; refused "an outsider cannot set prices"
tx "$OUTSIDER" "$AN" 'setController(address)' "$OUTSIDER"; refused "an outsider cannot take control"
tx "$HOLDER" "$AN" 'setPrices(uint256[9])' "$PRICES"; sent "the controller sets the nine prices"
tx "$HOLDER" "$AN" 'setPayee(address)' "$PAYEE"; sent "the controller sets the payee"
tx "$HOLDER" "$AN" 'reserve(string[],bool)' '[www,admin]' true; sent "the controller reserves two labels"
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' trader7 "$BUYER"; refused "nobody mints while it is closed"
tx "$HOLDER" "$AN" 'setOpen(bool)' true; sent "the controller opens it"
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' trader7 "$BUYER"; refused "open, but without the registrar role on the registry the mint reverts"
expect "nothing was paid for the refused mint" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "0"

echo; echo "## 3. the holder of agenticplace.eth grants the registrar role, and anyone mints by paying"
tx "$HOLDER" "$REG" 'grantRootRoles(uint256,address)' 1 "$AN"; sent "the holder grants ROLE_REGISTRAR on the name's registry"
expect "quote says trader7 can be minted" "$(c "$AN" 'quote(string)(bool,uint256,bool,bool,bool,bool)' trader7 | head -1)" "true"
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' trader7 "$BUYER"; sent "a buyer mints trader7.agenticplace.eth"; MG=$G
expect "the registry names the buyer as owner" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"
RES=$(c "$REG" 'getResolver(string)(address)' trader7); echo "     its own resolver: $RES"
UR=$(jq -r .universalResolver "$CONFIG"); NODE=$(cast namehash trader7.agenticplace.eth)
ur() { cast call --rpc-url "$FORK" "$UR" 'resolve(bytes,bytes)(bytes,address)' "$1" "$2" 2>/dev/null | head -1; }   # cast's own resolve-name still asks the ENSv1 registry
expect "the name resolves to the buyer through the Universal Resolver" "0x$(ur "$(c "$AN" 'dnsName(string)(bytes)' trader7)" "$(cast calldata 'addr(bytes32)' "$NODE")" | tail -c 41)" "$BUYER"
expect "the payee received exactly the price" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "250000000000000"
expect "the contract holds no ETH" "$(cast balance --rpc-url "$FORK" "$AN")" "0"
DNS=$(c "$AN" 'dnsName(string)(bytes)' trader7)
tx "$BUYER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://trader7.example; sent "the owner writes a text record on its own resolver"
expect "the record reads back through the Universal Resolver" "$(cast abi-decode --input 'x(string)' "$(ur "$DNS" "$(cast calldata 'text(bytes32,string)' "$NODE" url)")" 2>/dev/null | tr -d '"' || echo failed)" "https://trader7.example"
tx "$OUTSIDER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://evil.example; refused "an outsider cannot write to the owner's resolver"
tx "$HOLDER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://parent.example; refused "the parent's holder cannot write to the owner's resolver either"
tx "$BUYER2" --value 250000000000000 "$AN" 'mint(string,address)' gift007 "$BUYER"; sent "a payer can mint a name for another owner"

echo; echo "## 4. what is refused"
tx "$BUYER2" --value 250000000000000 "$AN" 'mint(string,address)' trader7 "$BUYER2"; refused "a minted name cannot be minted again"
tx "$BUYER2" --value 150000000000000 "$AN" 'mint(string,address)' agent-8004 "$BUYER2"; refused "a name that already exists in the registry (agent-8004)"
expect "agent-8004.agenticplace.eth still belongs to the agent" "$(c "$REG" 'findOwner(string)(address)' agent-8004)" "$HOLDER"
tx "$BUYER" --value 249999999999999 "$AN" 'mint(string,address)' bob0001 "$BUYER"; refused "paying less than the price"
tx "$BUYER" --value 250000000000001 "$AN" 'mint(string,address)' bob0001 "$BUYER"; refused "paying more than the price"
tx "$BUYER" --value 5000000000000000 "$AN" 'mint(string,address)' www "$BUYER"; refused "a reserved label"
for l in Alice01 a_b0001 -ab0001 ab0001- a.b0001; do tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' "$l" "$BUYER"; refused "the label '$l'"; done
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' carol01 0x0000000000000000000000000000000000000000; refused "the zero address as owner"
expect "after all refusals the payee has only the two payments" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "500000000000000"

echo; echo "## 5. stopping it"
tx "$HOLDER" "$AN" 'setOpen(bool)' false; sent "the controller closes it"
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' dave001 "$BUYER"; refused "closed: nothing mints"
tx "$HOLDER" "$AN" 'setOpen(bool)' true; sent "the controller opens it again"
tx "$HOLDER" "$REG" 'revokeRootRoles(uint256,address)' 1 "$AN"; sent "the holder takes the registrar role back"
tx "$BUYER" --value 250000000000000 "$AN" 'mint(string,address)' dave001 "$BUYER"; refused "without the role nothing mints"
expect "names already minted stay with their owners" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"

echo; echo "     gas for one mint (resolver deployed, address set, name registered, payment forwarded): $MG"
finish rehearse-agent-names
