#!/usr/bin/env bash
# rehearse-mindx-mainnet.sh: opening yourname.mindx.eth on a local anvil fork of Ethereum mainnet, sending exactly the
# steps deploy/mindx-names.json lists, from mindx.eth's holder (impersonated), then minting as a stranger. Nothing is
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
HOLDER=$(j .holder) ETHREG=$(j .ethRegistry) REG=$(j .registry) AN=$(j .registrar) UR=$(jq -r .universalResolver "$CONFIG")
BUYER=0x00000000000000000000000000000000000B0B01 OUTSIDER=0x000000000000000000000000000000000000dEaD FRIEND=0x00000000000000000000000000000000000F41e4
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
impersonate "$HOLDER" "$BUYER" "$OUTSIDER" "$FRIEND" "$BANKON"
raw() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) ))
  local gp; gp=$(jq -r '.effectiveGasPrice // empty' <<<"$rc" 2>/dev/null || true); GF=$(( G * ${gp:-0} )); }   # what the sender paid in gas, in wei
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 240 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }

echo; echo "## 1. before"
expect "the holder in the file owns mindx.eth in ENSv2" "$(c "$ETHREG" 'findOwner(string)(address)' mindx)" "$HOLDER"
expect "mindx.eth has no subname registry yet" "$(c "$ETHREG" 'getSubregistry(string)(address)' mindx)" "$ZERO"
expect "nothing is at the planned registry address" "$(cast code --rpc-url "$FORK" "$REG")" 0x
expect "nothing is at the planned registrar address" "$(cast code --rpc-url "$FORK" "$AN")" 0x
self() { c "$UR" 'resolve(bytes,bytes)(bytes,address)' 0x056d696e64780365746800 "$(cast calldata "$1" "$(cast namehash mindx.eth)" ${2:+"$2"})" | tr '\n' ' '; }
before="$(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)"; [[ ${before,,} == *"$(tr A-Z a-z <<<"${HOLDER#0x}")"* ]] && ok "mindx.eth resolves to its holder" || bad "mindx.eth does not resolve to its holder: $before"

echo; echo "## 2. the steps, in order, from the holder"
step() { # index: send step i from the holder, after an outsider is refused it
  local i=$1 to data what; to=$(j ".steps[$i].to"); data=$(j ".steps[$i].data"); what=$(j ".steps[$i].what")
  if ((i >= 2)); then raw "$OUTSIDER" "$to" "$data"; refused "an outsider cannot do: $what"; fi
  raw "$HOLDER" "$to" "$data"; sent "$((i + 1)). $what"; TOTAL=$((TOTAL + G)); }
idx() { j "[.steps[].id] | index(\"$1\")"; }
n=$(j '[.steps[] | select(.optional | not)] | length'); TOTAL=0
for ((i = 0; i < n; i++)); do step "$i"; done
echo "     the $n required steps: $TOTAL gas"
expect "the registry is attached to mindx.eth" "$(c "$ETHREG" 'getSubregistry(string)(address)' mindx)" "$REG"
expect "the registrar is at its planned address and the holder controls it" "$(c "$AN" 'controller()(address)')" "$HOLDER"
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

echo; echo "## 5. asking prices and offers"
ETH() { cast to-wei "$1"; } ; BAL() { cast balance --rpc-url "$FORK" "$1"; }
PAYEE=$(j .payee) R1=$(j '.reserved[0]') R2=$(j '.reserved[1]')
raw "$OUTSIDER" "$AN" 'setAsk(string,uint256,address)' "$R1" "$(ETH 0.05)" "$ZERO"; refused "an outsider cannot set an asking price"
raw "$HOLDER" "$AN" 'setAsk(string,uint256,address)' "$R1" "$(ETH 0.05)" "$ZERO"; sent "the holder asks 0.05 ETH for the reserved label $R1"
raw "$BUYER" --value "$(ETH 0.002)" "$AN" 'mint(string,address)' "$R1" "$BUYER"; refused "the length price no longer buys it"
B0=$(BAL "$PAYEE"); raw "$BUYER" --value "$(ETH 0.05)" "$AN" 'mint(string,address)' "$R1" "$BUYER"; sent "a buyer pays the asking price for $R1.mindx.eth"
expect "the buyer owns $R1.mindx.eth" "$(c "$REG" 'findOwner(string)(address)' "$R1")" "$BUYER"
expect "the payee received the asking price" "$(python3 -c "print($(BAL "$PAYEE")-$B0)")" "$(ETH 0.05)"
expect "the ask is gone once sold" "$(c "$AN" 'asks(bytes32)(uint256,address)' "$(cast keccak -- "$R1")" | head -1)" 0
raw "$HOLDER" "$AN" 'setAsk(string,uint256,address)' "$R2" "$(ETH 0.03)" "$FRIEND"; sent "the holder asks 0.03 ETH for $R2, for one named buyer"
raw "$BUYER" --value "$(ETH 0.03)" "$AN" 'mint(string,address)' "$R2" "$BUYER"; refused "anyone else is refused that ask"
raw "$FRIEND" --value "$(ETH 0.03)" "$AN" 'mint(string,address)' "$R2" "$FRIEND"; sent "the named buyer takes it"
raw "$BUYER" --value "$(ETH 0.01)" "$AN" 'offer(string,address,bool)' alpha77 "$BUYER" false; sent "a buyer offers 0.01 ETH for alpha77"
raw "$BUYER" --value "$(ETH 0.005)" "$AN" 'offer(string,address,bool)' alpha77 "$BUYER" false; sent "and adds 0.005 ETH"
raw "$FRIEND" --value "$(ETH 0.02)" "$AN" 'offer(string,address,bool)' alpha77 "$FRIEND" false; sent "a second buyer offers 0.02 ETH"
expect "the registrar holds exactly the open offers" "$(BAL "$AN")" "$(ETH 0.035)"
expect "and says so" "$(c "$AN" 'held()(uint256)' | cut -d' ' -f1)" "$(ETH 0.035)"
raw "$OUTSIDER" "$AN" 'acceptOffer(string,address,uint256)' alpha77 "$BUYER" "$(ETH 0.015)"; refused "an outsider cannot accept an offer"
raw "$HOLDER" "$AN" 'acceptOffer(string,address,uint256)' alpha77 "$BUYER" "$(ETH 0.01)"; refused "the holder must accept the exact amount on chain"
B0=$(BAL "$PAYEE"); raw "$HOLDER" "$AN" 'acceptOffer(string,address,uint256)' alpha77 "$BUYER" "$(ETH 0.015)"; sent "the holder accepts the first buyer's 0.015 ETH"
expect "the first buyer owns alpha77.mindx.eth" "$(c "$REG" 'findOwner(string)(address)' alpha77)" "$BUYER"
expect "the payee received the offer (the payee is the holder, who also paid the gas)" "$(python3 -c "print($(BAL "$PAYEE")-$B0+$GF)")" "$(ETH 0.015)"
raw "$HOLDER" "$AN" 'acceptOffer(string,address,uint256)' alpha77 "$FRIEND" "$(ETH 0.02)"; refused "the other offer cannot be accepted for a taken name"
F0=$(BAL "$FRIEND"); raw "$FRIEND" "$AN" 'withdrawOffer(string)' alpha77; sent "the other buyer takes its 0.02 ETH back"
expect "the registrar holds nothing now" "$(BAL "$AN")" 0
raw "$FRIEND" "$AN" 'withdrawOffer(string)' alpha77; refused "it cannot be taken twice"
raw "$HOLDER" --value "$(ETH 0.01)" "$AN" 'offer(string,address,bool)' gamma77 "$HOLDER" false; sent "an offer while minting stays open (gamma77)"
raw "$HOLDER" "$AN" 'withdrawOffer(string)' gamma77; sent "and its withdrawal"
raw "$BUYER" --value "$(python3 -c "print($P+10**16)")" "$AN" 'mint(string,address,bool)' excl77 "$BUYER" true; refused "no exclusive name is sold before the registry is guarded"
expect "the registry is not guarded yet" "$(c "$AN" 'guarded()(bool)')" false
TRES=$(c "$REG" 'getResolver(string)(address)' trader7)
raw "$HOLDER" "$REG" 'setResolver(uint256,address)' "$(cast keccak trader7)" "$TRES"; sent "the holder can still change a normal name's resolver directly"

echo; echo "## 6. exclusive names: the optional steps"
for id in powers guard exclusive; do step "$(idx $id)"; done
expect "the registry is guarded" "$(c "$AN" 'guarded()(bool)')" true
FEE=$(c "$AN" 'exclusiveFee()(uint256)' | cut -d' ' -f1); PX=$(c "$AN" 'priceOf(string)(uint256)' excl77 | cut -d' ' -f1)
raw "$BUYER" --value "$PX" "$AN" 'mint(string,address,bool)' excl77 "$BUYER" true; refused "exclusive costs the price plus the fee"
B0=$(BAL "$PAYEE"); raw "$BUYER" --value "$(python3 -c "print($PX+$FEE)")" "$AN" 'mint(string,address,bool)' excl77 "$BUYER" true; sent "a buyer buys excl77.mindx.eth as exclusive"
expect "the payee received price plus fee" "$(python3 -c "print($(BAL "$PAYEE")-$B0)")" "$(python3 -c "print($PX+$FEE)")"
expect "it is marked exclusive" "$(c "$AN" 'exclusive(bytes32)(bool)' "$(cast keccak excl77)")" true
raw "$HOLDER" "$REG" 'setResolver(uint256,address)' "$(cast keccak excl77)" "$TRES"; refused "the holder can no longer reach the registry directly"
raw "$HOLDER" "$REG" 'unregister(uint256)' "$(cast keccak excl77)"; refused "nor unregister a name"
raw "$HOLDER" "$REG" 'grantRootRoles(uint256,address)' 16777216 "$HOLDER"; refused "nor give itself the powers back"
raw "$HOLDER" "$AN" 'parentSetResolver(string,address)' excl77 "$TRES"; refused "through the registrar, an exclusive name is refused"
raw "$HOLDER" "$AN" 'parentUnregister(string)' excl77; refused "and cannot be removed"
raw "$HOLDER" "$AN" 'parentSetResolver(string,address)' trader7 "$TRES"; sent "a normal name can still be managed through the registrar"
raw "$OUTSIDER" "$AN" 'parentSetResolver(string,address)' trader7 "$TRES"; refused "by the controller only"
raw "$OUTSIDER" --value "$FEE" "$AN" 'makeExclusive(string)' alpha77; refused "only its owner can make a name exclusive"
raw "$BUYER" --value "$FEE" "$AN" 'makeExclusive(string)' alpha77; sent "the owner of alpha77 makes it exclusive"
raw "$HOLDER" "$AN" 'parentSetResolver(string,address)' alpha77 "$TRES"; refused "and from then on it cannot be overridden"
raw "$OUTSIDER" --value "$(ETH 0.03)" "$AN" 'offer(string,address,bool)' beta77 "$OUTSIDER" true; sent "an exclusive offer for beta77"
raw "$HOLDER" "$AN" 'acceptOffer(string,address,uint256)' beta77 "$OUTSIDER" "$(ETH 0.03)"; sent "accepted"
expect "beta77 is exclusive and its buyer's" "$(c "$AN" 'exclusive(bytes32)(bool)' "$(cast keccak beta77)") $(c "$REG" 'findOwner(string)(address)' beta77)" "true $OUTSIDER"
MID=$(cast keccak mindx)
cast call --rpc-url "$FORK" --from "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$MID" "$ZERO" >/dev/null 2>&1 && ok "before the lock, the holder could still detach the whole registry (dry run only)" || bad "the holder could not detach the registry before the lock"
step "$(idx lock)"
cast call --rpc-url "$FORK" --from "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$MID" "$ZERO" >/dev/null 2>&1 && bad "after the lock the holder can still detach the registry" || ok "after the lock the holder cannot detach the registry"
expect "mindx.eth still resolves exactly as before" "$(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)" "$before"
expect "excl77.mindx.eth resolves to its buyer" "0x$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$(c "$AN" 'dnsName(string)(bytes)' excl77)" "$(cast calldata 'addr(bytes32)' "$(cast namehash excl77.mindx.eth)")" 2>/dev/null | head -1 | tail -c 41)" "$BUYER"

echo; echo "## 7. a buyer opens minting under its own name: bot.alpha77.mindx.eth"
ALLR=0x$(printf '1%.0s' $(seq 64))
rc=$(cast send --rpc-url "$FORK" --unlocked --from "$BUYER" --json "$(jq -r .userRegistryFactory "$CONFIG")" 'deployProxy(address,uint256,bytes)' "$(jq -r .userRegistryImpl "$CONFIG")" 77 "$(cast calldata 'initialize((address,uint256)[])' "[($BUYER,$ALLR)]")" 2>"$TMP/err") || true
SUB=$(jq -r '.logs[0].address // empty' <<<"$rc"); [[ -n $SUB ]] && ok "the owner of alpha77 creates its own registry ($SUB)" || bad "no registry: $(head -c 200 "$TMP/err")"
args=$(cast abi-encode 'c(address,address,address,bytes,uint64,address)' "$SUB" "$(jq -r .verifiableFactory "$CONFIG")" "$(jq -r .permissionedResolverImpl "$CONFIG")" "0x07$(printf alpha77 | xxd -p)05$(printf mindx | xxd -p)03$(printf eth | xxd -p)00" 3153600000 "$BUYER")
rc=$(cast send --rpc-url "$FORK" --unlocked --from "$BUYER" --json --create "$(jq -r .bytecode.object "$ROOT/ens/contracts/out/agent_names_v2.sol/AgentNamesV2.json")${args#0x}" 2>"$TMP/err") || true
AN2=$(jq -r '.contractAddress // empty' <<<"$rc"); [[ -n $AN2 ]] && ok "and its own registrar ($AN2)" || bad "no registrar: $(head -c 200 "$TMP/err")"
raw "$BUYER" "$SUB" 'grantRootRoles(uint256,address)' 1 "$AN2"; sent "lets that registrar register names"
raw "$BUYER" "$SUB" 'setParent(address,string)' "$REG" alpha77; sent "tells its registry its name is alpha77.mindx.eth"
raw "$BUYER" "$REG" 'setSubregistry(uint256,address)' "$(cast keccak alpha77)" "$SUB"; sent "attaches it to alpha77.mindx.eth (its own right, though the name is exclusive)"
raw "$HOLDER" "$REG" 'setSubregistry(uint256,address)' "$(cast keccak alpha77)" "$ZERO"; refused "mindx.eth's holder cannot detach it"
raw "$BUYER" "$AN2" 'setPrices(uint256[9])' "[1,1,1,1,1,1,1,1,1]"; sent "sets its prices"
raw "$BUYER" "$AN2" 'setPayee(address)' "$BUYER"; sent "and its payee"
raw "$BUYER" "$AN2" 'setOpen(bool)' true; sent "and opens"
raw "$OUTSIDER" --value 1 "$AN2" 'mint(string,address)' bot "$OUTSIDER"; sent "a stranger mints bot.alpha77.mindx.eth"
expect "ENS resolves bot.alpha77.mindx.eth to that stranger" "0x$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$(c "$AN2" 'dnsName(string)(bytes)' bot)" "$(cast calldata 'addr(bytes32)' "$(cast namehash bot.alpha77.mindx.eth)")" 2>/dev/null | head -1 | tail -c 41)" "$OUTSIDER"

echo; echo "## 8. what the holder can still do, and how to stop"
raw "$HOLDER" "$REG" "$(cast calldata 'register(string,address,address,address,uint256,uint64)' overlord "$BANKON" "$ZERO" "$ZERO" "$(c "$AN" 'TOKEN_ROLES()(uint256)' | cut -d' ' -f1)" 2000000000)"; sent "the holder gives overlord.mindx.eth to bankon.eth by hand"
expect "bankon.eth owns overlord.mindx.eth" "$(c "$REG" 'findOwner(string)(address)' overlord)" "$BANKON"
ID=$(c "$REG" 'getTokenId(uint256)(uint256)' "$(cast keccak trader7)" | cut -d' ' -f1)
raw "$OUTSIDER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$OUTSIDER" "$ID" 0x; refused "an outsider cannot move a buyer's name"
raw "$BUYER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$FRIEND" "$ID" 0x; sent "the owner gives the name to someone else"
expect "the new holder owns it" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$FRIEND"
raw "$HOLDER" "$AN" 'setOpen(bool)' false; sent "the holder closes minting"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later77 "$BUYER"; refused "closed: nothing mints"
raw "$HOLDER" "$REG" 'revokeRootRoles(uint256,address)' 1 "$AN"; sent "the holder takes the registrar's right back"
echo; echo "     one mint: $MG gas"
finish rehearse-mindx-mainnet
