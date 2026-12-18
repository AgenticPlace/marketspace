#!/usr/bin/env bash
# rehearse-bankon-names-mainnet.sh: the ENSv2 route to paid yourname.bankon.eth, end to end, on a local anvil fork of
# Ethereum mainnet: bankon.eth migrates to ENSv2 and gets a UserRegistry, the AgentNames registrar
# (ens/contracts/src/agent_names.sol) is put in front of it, and a buyer mints a name by paying.
#
#   ens/test/rehearse-bankon-names-mainnet.sh
#
# Nothing is sent to mainnet and no key is used. The wallet where the wrapped name sits and bankon.eth's own address
# are impersonated on the fork. The migration transactions are exactly the `to:` and `calldata:` that agentens.sh
# prints in its dry-run mode.
#
#   MAINNET_RPC  upstream to fork (default https://ethereum-rpc.publicnode.com), read-only
#   PORT         local anvil port (default 8573)      TERM_S  seconds a name is registered for (default 100 years)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1
PORT=${PORT:-8573}; TERM_S=${TERM_S:-3153600000}
export NAME=bankon.eth CONFIG=$HERE/../config/mainnet.json
OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169   # bankon.eth's address: the registrar's controller here
PAYEE=0x00000000000000000000000000000000000FA7EE
OUTSIDER=0x000000000000000000000000000000000000dEaD
BUYER=0x00000000000000000000000000000000000B0B01
BUYER2=0x00000000000000000000000000000000000B0B02
PDNS=0x0662616e6b6f6e0365746800                        # bankon.eth in DNS wire form
. "$HERE/lib-fork.sh"

UR=$(jq -r .universalResolver "$CONFIG"); WRAPPER=$(jq -r .v1.nameWrapper "$CONFIG")
FACTORY=$(jq -r .verifiableFactory "$CONFIG"); IMPL=$(jq -r .permissionedResolverImpl "$CONFIG")
REG_FACTORY=$(jq -r .userRegistryFactory "$CONFIG"); REG_IMPL=$(jq -r .userRegistryImpl "$CONFIG")
ETHREG=$(c "$(c "$(c "$UR" 'implementation()(address)')" 'ROOT_REGISTRY()(address)')" 'getSubregistry(string)(address)' eth)
NODE=$(cast namehash "$NAME")
HOLDER=$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$NODE")
EXPIRY=$(c "$ETHREG" 'getExpiry(uint256)(uint64)' "$(cast keccak bankon)" | awk '{print $1}')
echo "# $NAME: the wrapped name sits in $HOLDER; reserved ENSv2 expiry $EXPIRY ($(date -u -d "@$EXPIRY" +%F))"
impersonate "$HOLDER" "$OVERLORD" "$OUTSIDER" "$BUYER" "$BUYER2"
cast rpc --rpc-url "$FORK" anvil_setBalance "$PAYEE" 0x0 >/dev/null
dns() { python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1"; }
addr60() { local r; r=$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$(dns "$1")" "$(cast calldata 'addr(bytes32)' "$(cast namehash "$1")")" 2>/dev/null | head -1) || true
  [[ -z $r ]] || cast abi-decode 'f()(address)' "$r"; }
primary() { c "$UR" 'reverse(bytes,uint256)(string,address,address)' "$1" 60 2>/dev/null | head -1 | tr -d '"'; }
tx() { local from=$1 rc; shift
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); }
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; SETUP=$((SETUP + G)); else bad "$1: $(head -c 200 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
info() { echo "info $*"; }
PRICES='[5000000000000000,2500000000000000,1000000000000000,500000000000000,250000000000000,200000000000000,150000000000000,100000000000000,50000000000000]'
RESERVED='[www,admin,root,mail,api,app,ens,eth,agenticplace,bankon,support,help,security,official,wallet]'
P7=250000000000000   # the price of a 7-character label in the list above
SETUP=0

echo; echo "## 0. before: bankon.eth is an unmigrated ENSv1 name"
expect "the ENSv2 slot is RESERVED (status 1)" "$(c "$ETHREG" 'getStatus(uint256)(uint8)' "$(cast keccak bankon)")" "1"
expect "ENSv2 has no owner for bankon.eth" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$ZERO"
expect "bankon.eth resolves to its address through the v1 mirror" "$(addr60 bankon.eth)" "$OVERLORD"
tx "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$(cast keccak bankon)" "$OUTSIDER"; refused "before migration nobody can attach a registry to bankon.eth, not even the wallet holding it"

echo; echo "## 1. the wallet holding the name migrates bankon.eth to ENSv2, with its records and a registry for names under it"
export PARENT_RECORDS=$HERE/../agents/mainnet/bankon.eth.json
run_all "$HOLDER" parent
expect "the migration takes 4 transactions (resolver, registry, token transfer, setParent)" "$SENT" 4
GAS_MIGRATE=$GAS
expect "ENSv2 owner of bankon.eth is the wallet that migrated it" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$HOLDER"
expect "the name is REGISTERED (status 2)" "$(c "$ETHREG" 'getStatus(uint256)(uint8)' "$(cast keccak bankon)")" "2"
expect "the expiry is unchanged" "$(c "$ETHREG" 'getExpiry(uint256)(uint64)' "$(cast keccak bankon)" | awk '{print $1}')" "$EXPIRY"
expect "the Name Wrapper no longer holds the name for that wallet" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$NODE")" "$ZERO"
expect "bankon.eth still resolves to its address, now from its ENSv2 resolver" "$(addr60 bankon.eth)" "$OVERLORD"
expect "the avatar record was written again" "$(text bankon.eth avatar)" "$(jq -r .texts.avatar "$PARENT_RECORDS")"
expect "that address still has bankon.eth as its primary name" "$(primary "$OVERLORD")" "bankon.eth"
REG=$(c "$ETHREG" 'getSubregistry(string)(address)' bankon)
[[ $REG != "$ZERO" ]] && ok "bankon.eth has a registry for names under it: $REG" || bad "no registry"
expect "UserRegistryFactory vouches for that registry and names the current UserRegistryImpl" "$(c "$REG_FACTORY" 'verifyContract(address)(address)' "$REG" 2>/dev/null || echo failed)" "$REG_IMPL"
expect "the registry points back at the .eth registry" "$(c "$REG" 'getParent()(address,string)' | head -1)" "$ETHREG"
run_all "$HOLDER" parent; expect "a second run of the migration sends nothing" "$SENT" 0
unset PARENT_RECORDS

echo; echo "## 2. the registrar is deployed; before it is set up, nothing works"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out/agent_names.sol/AgentNames.json")
ARGS=$(cast abi-encode 'c(address,address,address,bytes,uint64,address)' "$REG" "$FACTORY" "$IMPL" "$PDNS" "$TERM_S" "$OVERLORD")
rc=$(cast send --rpc-url "$FORK" --unlocked --from "$OUTSIDER" --json --create "$CODE${ARGS#0x}")
AN=$(jq -r .contractAddress <<<"$rc"); GAS_DEPLOY=$(( $(jq -r .gasUsed <<<"$rc") )); echo "     AgentNames at $AN ($GAS_DEPLOY gas, deployed by an unrelated account)"
expect "the controller is bankon.eth's address, whoever deployed" "$(c "$AN" 'controller()(address)')" "$OVERLORD"
expect "it starts closed" "$(c "$AN" 'open()(bool)')" "false"
tx "$OUTSIDER" "$AN" 'setOpen(bool)' true; refused "an outsider cannot open it"
tx "$OUTSIDER" "$AN" 'setPrices(uint256[9])' "$PRICES"; refused "an outsider cannot set prices"
tx "$HOLDER" "$AN" 'setPayee(address)' "$HOLDER"; refused "the wallet that held the name is not the controller and cannot set the payee"
tx "$OVERLORD" "$AN" 'setPrices(uint256[9])' "$PRICES"; sent "bankon.eth sets the nine prices"
tx "$OVERLORD" "$AN" 'setPayee(address)' "$PAYEE"; sent "bankon.eth sets the payee"
tx "$OVERLORD" "$AN" 'reserve(string[],bool)' "$RESERVED" true; sent "bankon.eth reserves 15 labels"
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' trader7 "$BUYER"; refused "nobody mints while it is closed"
tx "$OVERLORD" "$AN" 'setOpen(bool)' true; sent "bankon.eth opens it"
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' trader7 "$BUYER"; refused "open, but without the registrar role on the registry the mint reverts"
expect "nothing was paid for the refused mints" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "0"
tx "$OVERLORD" "$REG" 'grantRootRoles(uint256,address)' 1 "$AN"; refused "bankon.eth's address holds no role on the registry, so it cannot grant the registrar role"

echo; echo "## 3. the registry's owner grants the registrar role, and anyone mints by paying"
tx "$HOLDER" "$REG" 'grantRootRoles(uint256,address)' 1 "$AN"; sent "the wallet that migrated the name grants ROLE_REGISTRAR"
expect "quote says trader7 can be minted" "$(c "$AN" 'quote(string)(bool,uint256,bool,bool,bool,bool)' trader7 | head -1)" "true"
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' trader7 "$BUYER"; MG=$G
if [[ $ST == 0x1 ]]; then ok "a buyer mints trader7.bankon.eth ($G gas)"; else bad "the mint failed: $(head -c 200 "$TMP/err" | tr '\n' ' ')"; fi
expect "the registry names the buyer as owner" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"
EXP7=$(c "$REG" 'findExpiry(string)(uint64)' trader7 | awk '{print $1}'); info "trader7.bankon.eth is registered until $(date -u -d "@$EXP7" +%F); bankon.eth itself until $(date -u -d "@$EXPIRY" +%F)"
RES=$(c "$REG" 'getResolver(string)(address)' trader7); echo "     its own resolver: $RES"
expect "VerifiableFactory vouches for that resolver and names PermissionedResolverImpl" "$(c "$FACTORY" 'verifyContract(address)(address)' "$RES" 2>/dev/null || echo failed)" "$IMPL"
expect "trader7.bankon.eth resolves to the buyer through the Universal Resolver" "$(addr60 trader7.bankon.eth)" "$BUYER"
expect "the payee received exactly the price" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "$P7"
expect "the contract holds no ETH" "$(cast balance --rpc-url "$FORK" "$AN")" "0"
DNS=$(dns trader7.bankon.eth)
tx "$BUYER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://trader7.example; if [[ $ST == 0x1 ]]; then ok "the owner writes a text record on its own resolver ($G gas)"; else bad "the owner could not write a record"; fi
expect "the record reads back through the Universal Resolver" "$(text trader7.bankon.eth url)" "https://trader7.example"
tx "$OUTSIDER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://evil.example; refused "an outsider cannot write to the owner's resolver"
tx "$HOLDER" "$RES" 'setText(bytes,string,string)' "$DNS" url https://parent.example; refused "the registry's owner cannot write to the buyer's resolver"
tx "$OVERLORD" "$RES" 'setText(bytes,string,string)' "$DNS" url https://parent.example; refused "bankon.eth's address cannot write to the buyer's resolver"
tx "$BUYER2" --value $P7 "$AN" 'mint(string,address)' gift007 "$BUYER"; if [[ $ST == 0x1 ]]; then ok "a payer mints a name for another owner ($G gas)"; MG2=$G; else bad "mint for another owner failed"; MG2=0; fi
expect "bankon.eth itself still resolves to its address" "$(addr60 bankon.eth)" "$OVERLORD"

echo; echo "## 4. what is refused"
tx "$BUYER2" --value $P7 "$AN" 'mint(string,address)' trader7 "$BUYER2"; refused "a minted name cannot be minted again"
tx "$BUYER" --value $((P7 - 1)) "$AN" 'mint(string,address)' bob0001 "$BUYER"; refused "paying less than the price"
tx "$BUYER" --value $((P7 + 1)) "$AN" 'mint(string,address)' bob0001 "$BUYER"; refused "paying more than the price"
tx "$BUYER" --value 5000000000000000 "$AN" 'mint(string,address)' www "$BUYER"; refused "a reserved label"
for l in Alice01 a_b0001 -ab0001 ab0001- a.b0001; do tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' "$l" "$BUYER"; refused "the label '$l'"; done
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' carol01 "$ZERO"; refused "the zero address as owner"
tx "$BUYER" "$REG" 'register(string,address,address,address,uint256,uint64)' free001 "$BUYER" "$ZERO" "$ZERO" 0 "$EXP7"; refused "a buyer cannot register in the registry directly and skip the price"
expect "after all refusals the payee has only the two payments" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "$((P7 * 2))"

echo; echo "## 5. stopping it"
tx "$OVERLORD" "$AN" 'setOpen(bool)' false; sent "bankon.eth closes it"
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' dave001 "$BUYER"; refused "closed: nothing mints"
tx "$OVERLORD" "$AN" 'setOpen(bool)' true; sent "bankon.eth opens it again"
tx "$HOLDER" "$REG" 'revokeRootRoles(uint256,address)' 1 "$AN"; sent "the registry's owner takes the registrar role back"
tx "$BUYER" --value $P7 "$AN" 'mint(string,address)' dave001 "$BUYER"; refused "without the role nothing mints"
expect "names already minted stay with their owners" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"

echo; echo "## 6. what a buyer is trusting (observed, with the registry's owner still holding every root role)"
expect "the registry is not emancipated" "$(c "$REG" 'isEmancipated()(bool)')" "false"
TID=$(c "$REG" 'findTokenId(string)(uint256)' gift007 | awk '{print $1}')
tx "$BUYER" "$REG" 'safeTransferFrom(address,address,uint256,uint256,bytes)' "$BUYER" "$BUYER2" "$TID" 1 0x
info "the buyer sends gift007 to another wallet with safeTransferFrom: $([[ $ST == 0x1 ]] && echo "sent ($G gas)" || echo "refused ($(grep -o 'Transfer[A-Za-z]*' "$TMP/err" | head -1))")"
if [[ $ST != 0x1 ]]; then tx "$BUYER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$BUYER2" "$TID" 0x
  info "the same with unsafeTransfer: $([[ $ST == 0x1 ]] && echo "sent ($G gas)" || echo refused)"; fi
info "owner of gift007 is now $(c "$REG" 'findOwner(string)(address)' gift007)"
tx "$OUTSIDER" "$REG" 'unregister(uint256)' "$(cast keccak trader7)"; refused "an outsider cannot remove a buyer's name"
tx "$OVERLORD" "$REG" 'unregister(uint256)' "$(cast keccak trader7)"; refused "bankon.eth's address, holding no role, cannot remove a buyer's name"
tx "$HOLDER" "$REG" 'unregister(uint256)' "$(cast keccak trader7)"
info "the registry's owner removes trader7.bankon.eth with unregister: $([[ $ST == 0x1 ]] && echo "it worked; owner is now $(c "$REG" 'findOwner(string)(address)' trader7)" || echo refused)"

GP=$(cast gas-price --rpc-url "$UPSTREAM"); eth() { cast to-unit $(( $1 * GP )) ether; }
echo
echo "# gas"
echo "#   migration of bankon.eth, 4 transactions, signed by $HOLDER   $GAS_MIGRATE"
echo "#   AgentNames deployment, any account                                                    $GAS_DEPLOY"
echo "#   set-up and stop/start calls counted above (prices, payee, reserved, open, role ...)     $SETUP"
echo "#   one mint, paid by the buyer (resolver deployed, address set, name registered)          $MG   (a second: $MG2)"
echo "# at the gas price read from mainnet now ($(cast to-unit "$GP" gwei) gwei):"
echo "#   migration $(eth $GAS_MIGRATE) ETH, deployment $(eth $GAS_DEPLOY) ETH, one mint $(eth $MG) ETH on top of the name's price"
finish rehearse-bankon-names-mainnet
