#!/usr/bin/env bash
# rehearse-mindx-mainnet.sh: opening yourname.mindx.eth on a local anvil fork of Ethereum mainnet, sending exactly the
# steps deploy/mindx-names.json lists, all from the wallet that holds mindx.eth (impersonated), then minting as a stranger. Nothing is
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
for ((i = 0; i < n - 1; i++)); do
  to=$(j ".steps[$i].to"); data=$(j ".steps[$i].data"); what=$(j ".steps[$i].what")
  from=$(j ".steps[$i].from"); other=$BANKON name=mindx.eth; [[ $from == "$HOLDER" ]] || bad "step $((i + 1)) is not signed by mindx.eth"
  if ((i >= 2)); then raw "$OUTSIDER" "$to" "$data"; refused "an outsider cannot do: $what"; raw "$other" "$to" "$data"; refused "nor can bankon.eth"; fi
  raw "$from" "$to" "$data"; sent "$((i + 1)). ($name) $what"; TOTAL=$((TOTAL + G))
done
echo "     the first $((n - 1)) steps: $TOTAL gas"
expect "the registry is attached to mindx.eth" "$(c "$ETHREG" 'getSubregistry(string)(address)' mindx)" "$REG"
expect "the registrar is at its planned address and mindx.eth controls it" "$(c "$AN" 'controller()(address)')" "$DEPLOYER"
expect "bankon.eth has no right on the registry" "$(c "$REG" 'roles(uint256,address)(uint256)' 0 "$BANKON")" 0
raw "$BANKON" "$REG" 'grantRootRoles(uint256,address)' 1 "$BANKON"; refused "and cannot give itself one"
expect "the registrar may register names, and nothing else" "$(c "$REG" 'roles(uint256,address)(uint256)' 0 "$AN")" 1
expect "the nine prices are the ones in the file" "$(for i in 0 1 2 3 4 5 6 7 8; do c "$AN" 'prices(uint256)(uint256)' $i | cut -d' ' -f1; done | xargs)" "$(for x in $(jq -r '.pricesEth[]' "$M"); do cast to-wei "$x"; done | xargs)"
expect "the payee is the one in the file" "$(c "$AN" 'payee()(address)')" "$(j .payee)"
expect "nobody can remove, redirect, transfer or upgrade over the whole registry" "$(c "$REG" 'isEmancipated()(bool)') $(c "$REG" 'getAssigneeCount(uint256,uint256)(uint256,uint256)' 0 "$(python3 -c 'print(1<<124|1<<252)')" | head -1)" "true 0"
raw "$HOLDER" "$REG" 'grantRootRoles(uint256,address)' 4096 "$HOLDER"; refused "the holder cannot give itself the right to remove names"
raw "$HOLDER" "$REG" 'upgradeToAndCall(address,bytes)' "$(jq -r .userRegistryImpl "$CONFIG")" 0x; refused "nor upgrade the registry"
expect "minting is open" "$(c "$AN" 'open()(bool)')" true
miss=0; for l in $(j '.reserved[]'); do [[ $(c "$AN" 'reserved(bytes32)(bool)' "$(cast keccak -- "$l")") == true ]] || { miss=1; bad "label $l is not reserved"; }; done   # by hash: cast reads a bare "help" as its own command
((miss)) || ok "all $(j '.reserved | length') reserved labels are reserved in the contract"
expect "a label outside the list is not" "$(c "$AN" 'reserved(bytes32)(bool)' "$(cast keccak trader7)")" false
after="$(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)"
expect "mindx.eth itself resolves exactly as before" "$after" "$before"

echo; echo "## 3. a stranger mints live"
P=$(c "$AN" 'priceOf(string)(uint256)' trader7 | cut -d' ' -f1); raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' trader7 "$BUYER"; sent "trader7.mindx.eth minted for $(cast from-wei "$P") ETH"; MG=$G
expect "the buyer owns it" "$(c "$REG" 'findOwner(string)(address)' trader7)" "$BUYER"
expect "the minter holds exactly the price" "$(cast balance --rpc-url "$FORK" "$AN")" "$P"
DNS=$(c "$AN" 'dnsName(string)(bytes)' trader7) NODE=$(cast namehash trader7.mindx.eth)
ur() { c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$DNS" "$1" 2>/dev/null | head -1; }
for x in "Base 8453" "Arbitrum 42161" "0G 16661" "Hedera 295"; do set -- $x; expect "and on $1, chain $2" "$(cast abi-decode 'f()(bytes)' "$(ur "$(cast calldata 'addr(bytes32,uint256)' "$NODE" $((0x80000000 + $2)))")")" "$BUYER"; done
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

echo; echo "## 5. an ordinary name, and a sovereign one"
w() { cut -d' ' -f1; }
own() { c "$REG" 'findOwner(string)(address)' "$1"; }
sov() { c "$AN" 'isSovereign(string)(bool)' "$1"; }
F=$(c "$AN" 'sovereignFee()(uint256)' | w)
id() { c "$REG" 'getTokenId(uint256)(uint256)' "$(cast keccak "$1")" | w; }
KEEPER=$(c "$AN" 'KEEPER()(address)') LINK=$(python3 -c 'print(1<<20|1<<148)') MX=$(cast to-dec "$(cast keccak mindx)")
expect "the sovereign fee is phi from 0.001618, to 18 decimals" "$F" 1618033988749894
expect "trader7 is not sovereign, and removable" "$(sov trader7) $(c "$AN" 'removable(string)(bool)' trader7)" "false true"
raw "$BUYER" --value "$F" "$AN" 'makeSovereign(string)' trader7; refused "before mindx.eth is locked, no name can be made sovereign"
raw "$BUYER" --value $((P + F)) "$AN" 'mintSovereign(string,address)' early77 "$BUYER"; refused "nor minted sovereign"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' naughty "$BUYER"; sent "a second ordinary name, naughty.mindx.eth"
raw "$HOLDER" "$REG" 'unregister(uint256)' "$(id naughty)"; refused "the holder cannot remove it in the registry directly"
raw "$HOLDER" "$REG" 'setResolver(uint256,address)' "$(id naughty)" "$HOLDER"; refused "nor point it at another resolver"
raw "$HOLDER" "$REG" 'setSubregistry(uint256,address)' "$(id naughty)" "$HOLDER"; refused "nor take the names under it"
raw "$BANKON" "$AN" 'remove(string)' naughty; refused "bankon.eth cannot remove it"
raw "$OUTSIDER" "$AN" 'remove(string)' naughty; refused "an outsider cannot remove it"
raw "$HOLDER" "$KEEPER" 'remove(uint256)' "$(id naughty)"; refused "the keeper obeys nobody but the registrar"
raw "$BUYER" "$REG" 'revokeRoles(uint256,uint256,address)' "$(id naughty)" 4096 "$KEEPER"; refused "the buyer cannot shake the right off without paying"
raw "$HOLDER" "$AN" 'remove(string)' naughty; sent "the holder of mindx.eth removes an ordinary name"
expect "nobody holds it, and its label is reserved" "$(own naughty) $(c "$AN" 'reserved(bytes32)(bool)' "$(cast keccak naughty)")" "$ZERO true"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' naughty "$BUYER"; refused "so the bad actor cannot buy it again"

echo; echo "## 6. the lock"
i=$((n - 1)); to=$(j ".steps[$i].to"); data=$(j ".steps[$i].data")
expect "locked() says no" "$(c "$AN" 'locked()(bool)')" false
raw "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$MX" "$ZERO"; sent "before the lock mindx.eth can still be detached"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' nowhere7 "$BUYER"; refused "then nothing is sold, because it would resolve nowhere"
raw "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$MX" "$REG"; sent "and attached again"
raw "$OUTSIDER" "$to" "$data"; refused "an outsider cannot lock mindx.eth"; raw "$BANKON" "$to" "$data"; refused "nor can bankon.eth"
raw "$HOLDER" "$to" "$data"; sent "$n. (mindx.eth holder) $(j ".steps[$i].what")"
expect "locked() says yes" "$(c "$AN" 'locked()(bool)')" true
raw "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$MX" "$ZERO"; refused "mindx.eth's holder can no longer detach or swap the registry"
raw "$HOLDER" "$ETHREG" 'grantRoles(uint256,uint256,address)' "$MX" $((1 << 20)) "$HOLDER"; refused "nor give itself that right again"
expect "mindx.eth is still the holder's and resolves as before" "$(c "$ETHREG" 'findOwner(string)(address)' mindx) $(self 'addr(bytes32)') $(self 'text(bytes32,string)' url)" "$HOLDER $before"

echo; echo "## 7. paying to be sovereign"
KID=0x00000000000000000000000000000000000c41d0
raw "$BUYER" "$REG" 'setSubregistry(uint256,address)' "$(id trader7)" "$KID"; sent "the owner sets a child registry first"
EXP=$(c "$REG" 'getExpiry(uint256)(uint64)' "$(id trader7)") B0=$(cast balance --rpc-url "$FORK" "$AN")
raw "$OUTSIDER" --value "$F" "$AN" 'makeSovereign(string)' trader7; refused "only the owner can make a name sovereign"
raw "$BUYER" --value 1 "$AN" 'makeSovereign(string)' trader7; refused "a wrong fee is refused"
raw "$BUYER" --value "$F" "$AN" 'makeSovereign(string)' trader7; sent "the owner pays $(cast from-wei "$F") ETH: trader7.mindx.eth is sovereign"; SG=$G
expect "isSovereign says yes, removable says no" "$(sov trader7) $(c "$AN" 'removable(string)(bool)' trader7)" "true false"
expect "the minter holds exactly the fee more" "$(python3 -c "print($(cast balance --rpc-url "$FORK" "$AN")-$B0)")" "$F"
expect "owner, resolver, child registry and expiry are what they were" "$(own trader7) $(c "$REG" 'getResolver(string)(address)' trader7) $(c "$REG" 'getSubregistry(string)(address)' trader7) $(c "$REG" 'getExpiry(uint256)(uint64)' "$(id trader7)")" "$BUYER $RES $(cast to-check-sum-address $KID) $EXP"
expect "and the records" "$(text trader7.mindx.eth agenticplace.inft)" 'eip155:296/erc721:0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953/7'
raw "$BUYER" --value "$F" "$AN" 'makeSovereign(string)' trader7; refused "it cannot be paid for twice"
raw "$HOLDER" "$AN" 'remove(string)' trader7; refused "the holder of mindx.eth can no longer remove it"
raw "$HOLDER" "$REG" 'unregister(uint256)' "$(id trader7)"; refused "not in the registry either"
raw "$HOLDER" "$REG" 'setResolver(uint256,address)' "$(id trader7)" "$HOLDER"; refused "nor change it"
raw "$HOLDER" "$REG" 'register(string,address,address,address,uint256,uint64)' trader7 "$HOLDER" "$ZERO" "$ZERO" 0 4000000000; refused "nor register over it"
raw "$BANKON" "$AN" 'remove(string)' trader7; refused "bankon.eth cannot remove it"
raw "$BUYER" --value $((P + F)) "$AN" 'mintSovereign(string,address)' free777 "$BUYER"; sent "free777.mindx.eth is minted sovereign, price and fee together"; MS=$G
expect "it is sovereign" "$(sov free777)" true
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' plain77 "$BUYER"; sent "plain77.mindx.eth is minted ordinary"

echo; echo "## 8. transfers"
raw "$OUTSIDER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$OUTSIDER" "$(id trader7)" 0x; refused "an outsider cannot move a buyer's name"
safe() { cast calldata 'safeTransferFrom(address,address,uint256,uint256,bytes)' "$BUYER" "$FRIEND" "$(id "$1")" 1 0x; }
raw "$BUYER" "$REG" "$(safe plain77)"; refused "ENS refuses the ordinary market transfer for an ordinary name"
raw "$BUYER" "$REG" 'unsafeTransfer(address,uint256,bytes)' "$FRIEND" "$(id plain77)" 0x; sent "its owner can still hand it over"
expect "mindx.eth's right on it stays" "$(own plain77) $(sov plain77)" "$FRIEND false"
raw "$BUYER" "$REG" "$(safe trader7)"; sent "a sovereign name moves by the ordinary market transfer"
expect "and stays sovereign with its new owner" "$(own trader7) $(sov trader7)" "$FRIEND true"

echo; echo "## 9. the money: held, redeemed, rescued"
SAFE=0x00000000000000000000000000000000005aFe01 WETH=0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2 BAYC=0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D
bal() { cast balance --rpc-url "$FORK" "$1"; }
raw "$OUTSIDER" "$AN" 'setPayee(address)' "$OUTSIDER"; refused "an outsider cannot change the payee"
raw "$HOLDER" "$AN" 'setPayee(address)' "$SAFE"; sent "mindx.eth changes the payee"
expect "the new payee is what the chain has" "$(c "$AN" 'payee()(address)')" "$SAFE"
raw "$OUTSIDER" --value 5 "$AN"; sent "anyone can send it ETH"; HELD=$(bal "$AN")
raw "$OUTSIDER" "$AN" 'redeem()'; refused "an outsider cannot redeem"; raw "$BANKON" "$AN" 'redeem()'; refused "nor can bankon.eth"
raw "$HOLDER" "$AN" 'redeem()'; sent "mindx.eth redeems"
expect "all of it went to the new payee" "$(bal "$SAFE") $(bal "$AN")" "$HELD 0"
impersonate "$SAFE"; raw "$BUYER" --value 7 "$AN"; raw "$SAFE" "$AN" 'redeem()'; sent "the payee can redeem too"; expect "nothing is left" "$(bal "$AN")" 0
raw "$BUYER" --value 1000 "$WETH" 'deposit()'; raw "$BUYER" "$WETH" 'transfer(address,uint256)' "$AN" 1000
raw "$OUTSIDER" "$AN" 'rescue(address,uint256)' "$WETH" 1000; refused "an outsider cannot take tokens out"
raw "$HOLDER" "$AN" 'rescue(address,uint256)' "$WETH" 1001; refused "nor can more be taken than is there"
raw "$HOLDER" "$AN" 'rescue(address,uint256)' "$WETH" 1000; sent "an ERC-20 sent by mistake is rescued"
expect "it went to the payee" "$(c "$WETH" 'balanceOf(address)(uint256)' "$SAFE" | w)" 1000
APE=$(c "$BAYC" 'ownerOf(uint256)(address)' 1); impersonate "$APE"; raw "$APE" "$BAYC" 'transferFrom(address,address,uint256)' "$APE" "$AN" 1
raw "$OUTSIDER" "$AN" 'rescueNFT(address,uint256)' "$BAYC" 1; refused "an outsider cannot take an NFT out"
raw "$HOLDER" "$AN" 'rescueNFT(address,uint256)' "$BAYC" 1; sent "an NFT sent by mistake is rescued"
expect "it went to the payee" "$(c "$BAYC" 'ownerOf(uint256)(address)' 1)" "$SAFE"
raw "$HOLDER" "$AN" 'rescue(address,uint256)' "$OUTSIDER" 1; refused "an address that is no token is refused"
raw "$HOLDER" "$AN" 'setPayee(address)' "$WETH"; raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later55 "$BUYER"; sent "sales do not depend on the payee"
raw "$HOLDER" "$AN" 'setPayee(address)' "$REG"; raw "$HOLDER" "$AN" 'redeem()'; refused "a payee that cannot take ETH makes redeem fail, with nothing lost"
raw "$HOLDER" "$AN" 'setPayee(address)' "$(j .payee)"; raw "$HOLDER" "$AN" 'redeem()'; sent "put right, it redeems"

echo; echo "## 10. contracts it owns"
ART=$ROOT/ens/contracts/out/test_owned.sol/TestOwned.json; (cd "$ROOT/ens/contracts" && forge build >/dev/null)
ex() { local from=$1 to=$2; shift 2; raw "$from" "${V[@]}" "$AN" 'execute(address,bytes)' "$to" "$(cast calldata "$@")"; }; V=(--value 0)
OWNED=$(cast send --rpc-url "$FORK" --unlocked --from "$HOLDER" --json --create "$(jq -r .bytecode.object "$ART")$(cast abi-encode 'f(address)' "$HOLDER" | cut -c3-)" | jq -r .contractAddress)
opt() { c "$OWNED" 'options(string)(uint256)' "$1" | w; }
expect "a contract owned by mindx.eth's wallet is not the minter's" "$(c "$AN" 'owns(address)(bool)' "$OWNED")" false
raw "$HOLDER" "$OWNED" 'transferOwnership(address)' "$AN"; sent "its owner offers it to the minter"
ex "$OUTSIDER" "$OWNED" 'acceptOwnership()'; refused "an outsider cannot make the minter accept"
ex "$HOLDER" "$OWNED" 'acceptOwnership()'; sent "the minter accepts"
expect "the minter owns it" "$(c "$OWNED" 'owner()(address)') $(c "$AN" 'owns(address)(bool)' "$OWNED")" "$AN true"
raw "$HOLDER" "$OWNED" 'setOption(string,uint256)' limit 1; refused "mindx.eth's wallet can no longer set its options directly"
ex "$HOLDER" "$OWNED" 'setOption(string,uint256)' limit 42; sent "but can through the minter"; expect "the option is set" "$(opt limit)" 42
for x in "$OUTSIDER:an outsider" "$BANKON:bankon.eth" "$(j .registry):the registry"; do impersonate "${x%%:*}"; ex "${x%%:*}" "$OWNED" 'setOption(string,uint256)' limit 9; refused "${x#*:} cannot use it"; done
raw "$OUTSIDER" --value 11 "$AN"; HELD=$(bal "$AN"); V=(--value 5); ex "$HOLDER" "$OWNED" 'setOption(string,uint256)' paid 7; sent "a call that carries ETH"; V=(--value 0)
expect "spent what was sent with it, not what the minter holds" "$(bal "$OWNED") $(bal "$AN")" "5 $HELD"
ex "$HOLDER" "$OWNED" 'withdraw()'; sent "what the owned contract earns comes to the minter"; expect "and waits there for redeem" "$(bal "$AN")" $((HELD + 5))
ERR=$(cast call --rpc-url "$FORK" --from "$HOLDER" "$AN" 'execute(address,bytes)' "$OWNED" "$(cast calldata 'acceptOwnership()')" 2>&1 || true)
expect "the owned contract's own reason for a refusal comes through" "$(grep -c "$(cast sig 'NotOwner(address)' | cut -c3-)\|NotOwner" <<<"$ERR" | sed 's/^[1-9].*/yes/')" yes
for f in "redeem()" "setPayee(address) $OUTSIDER" "issue(string,address) stolen $OUTSIDER" "execute(address,bytes) $OWNED 0x"; do ex "$HOLDER" "$OWNED" 'callBack(bytes)' "$(cast calldata $f)"; refused "called back by it, the minter refuses ${f%%(*}"; done
ID=$(id trader7)
ex "$HOLDER" "$REG" 'register(string,address,address,address,uint256,uint64)' free99 "$HOLDER" "$ZERO" "$ZERO" 0 2000000000; refused "it cannot register a name past the price"
ex "$HOLDER" "$REG" 'unregister(uint256)' "$ID"; refused "nor touch a name in the registry"
ex "$HOLDER" "$(c "$AN" 'KEEPER()(address)')" 'remove(uint256)' "$(id plain77)"; refused "nor reach the keeper"
ex "$HOLDER" "$(c "$AN" 'FACTORY()(address)')" 'deployProxy(address,uint256,bytes)' "$(c "$AN" 'RESOLVER_IMPL()(address)')" 1 0x; refused "nor ENS's factory"
ex "$HOLDER" "$ETHREG" 'setSubregistry(uint256,address)' "$(id mindx)" "$ZERO"; refused "nor ENS's .eth registry"
ex "$HOLDER" "$AN" 'setController(address)' "$OUTSIDER"; refused "nor itself"
ex "$HOLDER" "$OUTSIDER" 'anything()'; refused "nor an address with no code"
C3=$(j .create3d); SALT=$(cast keccak mindx.owned.test); INIT=$(jq -r .bytecode.object "$ART")$(cast abi-encode 'f(address)' "$AN" | cut -c3-); BORN=$(c "$C3" 'addressOf(address,bytes32)(address)' "$AN" "$SALT")
ex "$HOLDER" "$C3" 'deploy(bytes32,bytes)' "$SALT" "$INIT"; sent "the minter deploys a contract of its own through Create3d"
expect "and owns it from the first block, at the address foretold" "$(c "$AN" 'owns(address)(bool)' "$BORN") $(c "$BORN" 'owner()(address)')" "true $AN"
ex "$HOLDER" "$OWNED" 'transferOwnership(address)' "$HOLDER"; raw "$HOLDER" "$OWNED" 'acceptOwnership()'; sent "ownership can be handed back"
expect "and then the minter has no say" "$(c "$AN" 'owns(address)(bool)' "$OWNED") $(c "$OWNED" 'owner()(address)')" "false $HOLDER"
expect "through all of it trader7 stayed its owner's, and sovereign" "$(own trader7) $(sov trader7)" "$FRIEND true"

echo; echo "## 11. what each of the two can still do, and how to stop"
raw "$HOLDER" "$AN" 'issue(string,address)' overlord "$BANKON"; sent "the holder gives overlord.mindx.eth to bankon.eth, ordinary, no payment"
expect "bankon.eth owns it, not sovereign" "$(own overlord) $(sov overlord)" "$BANKON false"
raw "$BANKON" "$AN" 'issue(string,address)' vip "$BANKON"; refused "bankon.eth cannot give names away"
raw "$HOLDER" "$REG" 'register(string,address,address,address,uint256,uint64)' dojo "$BANKON" "$ZERO" "$ZERO" "$(c "$AN" 'TOKEN_ROLES()(uint256)' | w)" 2000000000; sent "a name the holder registers in the registry by hand, past the minter"
expect "is sovereign from the start" "$(sov dojo)" true
raw "$OUTSIDER" "$AN" 'setSovereignFee(uint256)' 1; refused "an outsider cannot change the fee"; raw "$BANKON" "$AN" 'setPayee(address)' "$BANKON"; refused "bankon.eth cannot take the payments"
raw "$DEPLOYER" "$AN" 'setSovereignFee(uint256)' 0; sent "mindx.eth stops the sovereign sale"
raw "$FRIEND" --value 0 "$AN" 'makeSovereign(string)' plain77; refused "then nothing becomes sovereign, not even for nothing"
raw "$DEPLOYER" "$AN" 'setOpen(bool)' false; sent "mindx.eth closes minting"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later77 "$BUYER"; refused "closed: nothing mints"
raw "$HOLDER" "$REG" 'revokeRootRoles(uint256,address)' 1 "$AN"; sent "mindx.eth's holder takes the registrar's right back"
raw "$DEPLOYER" "$AN" 'setOpen(bool)' true; sent "mindx.eth opens minting again"
raw "$BUYER" --value "$P" "$AN" 'mint(string,address)' later77 "$BUYER"; refused "but without mindx.eth's permission nothing mints"
expect "trader7 is still sovereign" "$(own trader7) $(sov trader7)" "$FRIEND true"
echo; echo "     one ordinary mint: $MG gas; one sovereign mint: $MS gas; making a name sovereign: $SG gas"
finish rehearse-mindx-mainnet
