#!/usr/bin/env bash
# rehearse-mindx-mainnet.sh: opening yourname.mindx.eth on a local anvil fork of Ethereum mainnet, sending exactly the
# steps deploy/mindx-names.json lists, each from its own signer (bankon.eth or mindx.eth's holder, impersonated), then minting as a stranger. Nothing is
# sent to a real network and no key is used.
#
#   ens/test/rehearse-mindx-mainnet.sh        MAINNET_RPC  upstream to fork     PORT  default 8577
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd); ROOT=$HERE/../..
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1 PORT=${PORT:-8577}
CONFIG=$HERE/../config/mainnet.json
. "$HERE/lib-fork.sh"
M=$ROOT/deploy/mindx-names.json
python3 "$ROOT/deploy/publish_mindx.py" --check || { echo "deploy/mindx-names.json is stale: run deploy/publish_mindx.py" >&2; exit 1; }
j() { jq -r "$1" "$M"; }
HOLDER=$(j .holder) DEPLOYER=$(j .deployer) ETHREG=$(j .ethRegistry) REG=$(j .registry) AN=$(j .registrar) UR=$(jq -r .universalResolver "$CONFIG")
BUYER=0x00000000000000000000000000000000000B0B01 OUTSIDER=0x000000000000000000000000000000000000dEaD FRIEND=0x00000000000000000000000000000000000F41e4
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
impersonate "$HOLDER" "$BUYER" "$OUTSIDER" "$FRIEND" "$BANKON"
raw() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); }
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 240 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }

echo; echo "## 1. before"
expect "the holder in the file owns mindx.eth in ENSv2" "$(c "$ETHREG" 'findOwner(string)(address)' mindx)" "$HOLDER"
expect "mindx.eth has no subname registry yet" "$(c "$ETHREG" 'getSubregistry(string)(address)' mindx)" "$ZERO"
expect "nothing is at the planned registry address" "$(cast code --rpc-url "$FORK" "$REG")" 0x
expect "nothing is at the planned registrar address" "$(cast code --rpc-url "$FORK" "$AN")" 0x
self() { c "$UR" 'resolve(bytes,bytes)(bytes,address)' 0x056d696e64780365746800 "$(cast calldata "$1" "$(cast namehash mindx.eth)" ${2:+"$2"})" | tr '\n' ' '; }
before="$(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)"; [[ ${before,,} == *"$(tr A-Z a-z <<<"${HOLDER#0x}")"* ]] && ok "mindx.eth resolves to its holder" || bad "mindx.eth does not resolve to its holder: $before"

echo; echo "## 2. the steps, in order, each from its signer"
n=$(j '.steps | length'); TOTAL=0
for ((i = 0; i < n; i++)); do
  to=$(j ".steps[$i].to"); data=$(j ".steps[$i].data"); what=$(j ".steps[$i].what")
  from=$(j ".steps[$i].from"); [[ $from == "$HOLDER" ]] && { other=$DEPLOYER name='mindx.eth holder'; } || { other=$HOLDER name=bankon.eth; }
  if ((i >= 2)); then raw "$OUTSIDER" "$to" "$data"; refused "an outsider cannot do: $what"; raw "$other" "$to" "$data"; refused "nor can the other of the two wallets"; fi
  raw "$from" "$to" "$data"; sent "$((i + 1)). ($name) $what"; TOTAL=$((TOTAL + G))
done
echo "     all $n steps: $TOTAL gas"
expect "the registry is attached to mindx.eth" "$(c "$ETHREG" 'getSubregistry(string)(address)' mindx)" "$REG"
expect "the registrar is at its planned address and bankon.eth controls it" "$(c "$AN" 'controller()(address)')" "$DEPLOYER"
expect "bankon.eth has no right on the registry" "$(c "$REG" 'roles(uint256,address)(uint256)' 0 "$DEPLOYER")" 0
raw "$DEPLOYER" "$REG" 'grantRootRoles(uint256,address)' 1 "$DEPLOYER"; refused "and cannot give itself one"
expect "the registrar may register names, and nothing else" "$(c "$REG" 'roles(uint256,address)(uint256)' 0 "$AN")" 1
expect "the nine prices are the ones in the file" "$(for i in 0 1 2 3 4 5 6 7 8; do c "$AN" 'prices(uint256)(uint256)' $i | cut -d' ' -f1; done | xargs)" "$(for x in $(jq -r '.pricesEth[]' "$M"); do cast to-wei "$x"; done | xargs)"
expect "the payee is the one in the file" "$(c "$AN" 'payee()(address)')" "$(j .payee)"
expect "minting is open" "$(c "$AN" 'open()(bool)')" true
miss=0; for l in $(j '.reserved[]'); do [[ $(c "$AN" 'reserved(bytes32)(bool)' "$(cast keccak -- "$l")") == true ]] || { miss=1; bad "label $l is not reserved"; }; done   # by hash: cast reads a bare "help" as its own command
((miss)) || ok "all $(j '.reserved | length') reserved labels are reserved in the contract"
expect "a label outside the list is not" "$(c "$AN" 'reserved(bytes32)(bool)' "$(cast keccak trader7)")" false
after="$(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)"
expect "mindx.eth itself resolves exactly as before" "$after" "$before"

echo; echo "## 3. a stranger mints live"
P=$(c "$AN" 'priceOf(string)(uint256)' trader7 | cut -d' ' -f1); B0=$(cast balance --rpc-url "$FORK" "$(j .payee)")
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' trader7 "$BUYER"; sent "trader7.mindx.eth minted for $(cast from-wei "$P") ETH"; MG=$G
expect "the buyer owns it" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"
expect "the payee was paid exactly the price" "$(python3 -c "print($(cast balance --rpc-url "$FORK" "$(j .payee)")-$B0)")" "$P"
expect "the registrar keeps no ETH" "$(cast balance --rpc-url "$FORK" "$AN")" 0
DNS=$(c "$AN" 'dnsName(string)(bytes)' trader7) NODE=$(cast namehash trader7.mindx.eth)
ur() { c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$DNS" "$1" 2>/dev/null | head -1; }
expect "ENS resolves trader7.mindx.eth to the buyer" "0x$(ur "$(cast calldata 'addr(bytes32)' "$NODE")" | tail -c 41)" "$BUYER"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' trader7 "$BUYER"; refused "it cannot be minted twice"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' overlord "$BUYER"; refused "a reserved label cannot be bought"
raw "$BUYER" --value 1 "$AN" 'mint(string,address)' cheap77 "$BUYER"; refused "a wrong payment is refused"

echo; echo "## 4. the workflow's record: one transaction to the name's own resolver"
RES=$(c "$REG" 'getResolver(string)(address)' trader7)
t() { cast calldata 'setText(bytes,string,string)' "$DNS" "$1" "$2"; }
raw "$BUYER" "$RES" 'multicall(bytes[])' "[$(t agenticplace.inft 'eip155:296/erc721:0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953/7'),$(t agenticplace.thot.genesis 'eip155:296/erc721:0xD29ed2D0153711Fc086B9A522d8EA5DCb3AA9Aa6/11')]"; sent "the owner records its iNFT and genesis THOT together"
expect "the record reads back through ENS" "$(text trader7.mindx.eth agenticplace.inft)" 'eip155:296/erc721:0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953/7'
raw "$HOLDER" "$RES" 'setText(bytes,string,string)' "$DNS" x y; refused "mindx.eth's holder cannot write a buyer's records"
raw "$OUTSIDER" "$RES" 'setText(bytes,string,string)' "$DNS" x y; refused "an outsider cannot write them either"

echo; echo "## 5. what each of the two can still do, and how to stop"
raw "$HOLDER" "$REG" "$(cast calldata 'register(string,address,address,address,uint256,uint64)' overlord "$BANKON" "$ZERO" "$ZERO" "$(c "$AN" 'TOKEN_ROLES()(uint256)' | cut -d' ' -f1)" 2000000000)"; sent "the holder gives overlord.mindx.eth to bankon.eth by hand"
expect "bankon.eth owns overlord.mindx.eth" "$(c "$REG" 'findOwner(string)(address)' overlord)" "$BANKON"
ID=$(c "$REG" 'getTokenId(uint256)(uint256)' "$(cast keccak trader7)" | cut -d' ' -f1)
raw "$OUTSIDER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$OUTSIDER" "$ID" 0x; refused "an outsider cannot move a buyer's name"
raw "$BUYER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$FRIEND" "$ID" 0x; sent "the owner gives the name to someone else"
expect "the new holder owns it" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$FRIEND"
raw "$DEPLOYER" "$AN" 'setOpen(bool)' false; sent "bankon.eth closes minting"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later77 "$BUYER"; refused "closed: nothing mints"
raw "$HOLDER" "$REG" 'revokeRootRoles(uint256,address)' 1 "$AN"; sent "mindx.eth's holder takes the registrar's right back"
raw "$DEPLOYER" "$AN" 'setOpen(bool)' true; sent "bankon.eth opens minting again"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later77 "$BUYER"; refused "but without mindx.eth's permission nothing mints"
echo; echo "     one mint: $MG gas"
finish rehearse-mindx-mainnet
