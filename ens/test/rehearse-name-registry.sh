#!/usr/bin/env bash
# rehearse-name-registry.sh: our own registry for bankon.eth names (ens/contracts/src/name_registry.sol), on local
# anvil forks of Ethereum mainnet and of Base.
#
#   ens/test/rehearse-name-registry.sh
#
# Nothing is sent to a real network and no key is used. bankon.eth's address and the wallet where the wrapped name
# sits are impersonated on the fork.
#
#   MAINNET_RPC  upstream to fork (default https://ethereum-rpc.publicnode.com), read-only
#   BASE_RPC     second upstream (default https://base-rpc.publicnode.com), read-only; SKIP_BASE=1 leaves it out
#   PORT         local anvil port (default 8576); the Base fork uses PORT+1
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1
PORT=${PORT:-8576}
CONFIG=$HERE/../config/mainnet.json
. "$HERE/lib-fork.sh"

FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A      # Create3d, the same address on every chain it is placed on
WRAPPER=$(jq -r .v1.nameWrapper "$CONFIG")
UR=$(jq -r .universalResolver "$CONFIG")
OLD=0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63          # the resolver bankon.eth uses today
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169       # bankon.eth's address: deploys and owns the registry
PARENT=$(cast namehash bankon.eth)
HOLDER=$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")   # the wallet where the wrapped name sits
SALT_TEXT=bankon.names.11wof0o
SALT=$(cast keccak "$SALT_TEXT")
PAYEE=0x00000000000000000000000000000000000FA7EE
OUTSIDER=0x000000000000000000000000000000000000dEaD
BUYER=0x00000000000000000000000000000000000B0B01
BUYER2=0x00000000000000000000000000000000000B0B02
impersonate "$BANKON" "$HOLDER" "$OUTSIDER" "$BUYER" "$BUYER2"
cast rpc --rpc-url "$FORK" anvil_setBalance "$PAYEE" 0x0 >/dev/null
echo "# bankon.eth's address $BANKON; the wrapped name sits in $HOLDER"

R=$FORK
tx() { # from [--value v] to sig args...   -> sets ST (0x1 on success) and G (gas)
  local from=$1 rc; shift
  rc=$(cast send --rpc-url "$R" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); GP=$(( $(jq -r '.effectiveGasPrice // 0' <<<"$rc" 2>/dev/null || echo 0) ))
}
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
ens() { # full-name -> the address ENS gives for it through the Universal Resolver (wildcard-aware), or "none"
  local dns node r
  dns=$(python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1")
  node=$(cast namehash "$1")
  r=$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$dns" "$(cast calldata 'addr(bytes32)' "$node")" 2>/dev/null | head -1) || true
  [[ -n $r && $r != 0x && $r != 0x0000000000000000000000000000000000000000000000000000000000000000 ]] && cast abi-decode 'f()(address)' "$r" || echo none
}
P_ETH='[40000000000000000,20000000000000000,8000000000000000,4000000000000000,2000000000000000,1600000000000000,1200000000000000,800000000000000,400000000000000]'
P_TOK='[100000000,50000000,20000000,10000000,5000000,4000000,3000000,2000000,1000000]'

echo; echo "## 1. deploy through Create3d, from bankon.eth's address"
(cd "$HERE/../contracts" && FOUNDRY_PROFILE=allchain forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out-allchain/name_registry.sol/NameRegistry.json")
[[ $(c "$FACTORY" 'isDeployed(address,bytes32)(bool)' "$BANKON" "$SALT") == false ]] && ok "the Create3d factory is on Ethereum and the salt \"$SALT_TEXT\" is free" || bad "factory missing or salt used"
WANT=$(c "$FACTORY" 'addressOf(address,bytes32)(address)' "$BANKON" "$SALT")
init() { echo "$CODE$(cast abi-encode 'c(bytes32,string,address,address)' "$PARENT" bankon.eth "$1" "$BANKON" | cut -c3-)"; }
tx "$OUTSIDER" "$FACTORY" 'deploy(bytes32,bytes)' "$SALT" "$(init "$ZERO")"; OTHER=$(c "$FACTORY" 'addressOf(address,bytes32)(address)' "$OUTSIDER" "$SALT")
[[ $ST == 0x1 && ${OTHER,,} != "${WANT,,}" && $(cast code --rpc-url "$FORK" "$WANT") == 0x ]] && ok "another account using the same salt lands elsewhere; the predicted address stays free" || bad "the salt could be taken"
tx "$BANKON" "$FACTORY" 'deploy(bytes32,bytes)' "$SALT" "$(init "$ZERO")"; sent "deployed"
NR=$WANT; echo "     NameRegistry at $NR"
[[ $(cast code --rpc-url "$FORK" "$NR") != 0x ]] && ok "the code is at the address the factory predicted" || bad "no code at $NR"
echo "     runtime code: $(( ($(cast code --rpc-url "$FORK" "$NR" | wc -c) - 3) / 2 )) bytes (limit 24576)"
expect "its owner is bankon.eth's address" "$(c "$NR" 'owner()(address)')" "$BANKON"
expect "its parent is bankon.eth" "$(c "$NR" 'PARENT()(bytes32)')" "$PARENT"
expect "it starts closed" "$(c "$NR" 'open()(bool)')" "false"

echo; echo "## 2. before the owner acts, nothing works"
tx "$OUTSIDER" "$NR" 'setOpen(bool)' true; refused "an outsider cannot open it"
tx "$HOLDER" "$NR" 'setPayee(address)' "$HOLDER"; refused "the wallet where the wrapped name sits cannot set the payee (it does not own this contract)"
tx "$OUTSIDER" "$NR" 'setPrices(uint256[9])' "$P_ETH"; refused "an outsider cannot set prices"
tx "$OUTSIDER" "$NR" 'grant(string,address)' alice "$OUTSIDER"; refused "an outsider cannot grant a name"
tx "$OUTSIDER" "$NR" 'setParentResolver(address)' "$OUTSIDER"; refused "an outsider cannot set the parent's resolver"
tx "$BUYER" --value 0.004ether "$NR" 'mint(string,address)' alice1 "$BUYER"; refused "nobody can mint while it is closed"

echo; echo "## 3. the owner sets it up"
tx "$BANKON" "$NR" 'setPrices(uint256[9])' "$P_ETH"; sent "prices"
tx "$BANKON" "$NR" 'setPayee(address)' "$PAYEE"; sent "payee"
tx "$BANKON" "$NR" 'reserve(string[],bool)' '[www,admin,overlord]' true; sent "reserved labels"
tx "$BANKON" "$NR" 'setParentResolver(address)' "$OLD"; sent "the parent's own resolver"
tx "$BANKON" "$NR" 'setOpen(bool)' true; sent "open"

echo; echo "## 4. a buyer mints with one payment"
Q=$(c "$NR" 'quote(string)(bool,uint256,bool,bool,bool,bool)' alice1 | tr '\n' ' ')
[[ $Q == true\ 4000000000000000* ]] && ok "quote(alice1): can mint, price 0.004 ETH" || bad "quote(alice1) = $Q"
tx "$BUYER" --value 0.004ether "$NR" 'mint(string,address)' alice1 "$BUYER"; sent "mint alice1.bankon.eth"; MINT_GAS=$G
A=$(cast namehash alice1.bankon.eth)
expect "the buyer holds the token" "$(c "$NR" 'ownerOf(uint256)(address)' "$A")" "$BUYER"
expect "its address record is the buyer" "$(c "$NR" 'addr(bytes32)(address)' "$A")" "$BUYER"
expect "the payee received exactly the price" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "4000000000000000"
expect "the contract kept nothing" "$(cast balance --rpc-url "$FORK" "$NR")" "0"
tx "$BUYER2" --value 0.004ether "$NR" 'mint(string,address)' alice1 "$BUYER2"; refused "a taken name is refused"
tx "$BUYER2" --value 0.04ether "$NR" 'mint(string,address)' www "$BUYER2"; refused "a reserved label is refused"
tx "$BUYER2" --value 0.004ether "$NR" 'mint(string,address)' Alice2 "$BUYER2"; refused "a label with a capital letter is refused"
tx "$BUYER2" --value 0.004ether "$NR" 'mint(string,address)' -alice "$BUYER2"; refused "a label starting with a hyphen is refused"
tx "$BUYER2" --value 0.004ether "$NR" 'mint(string,address)' al--ice "$BUYER2"; refused "a label with two hyphens as its third and fourth characters is refused (ENS clients could never look it up)"
expect "valid(al--ice) is false, valid(a-l-ice) and valid(ali--ce) are true" "$(c "$NR" 'valid(string)(bool)' al--ice) $(c "$NR" 'valid(string)(bool)' a-l-ice) $(c "$NR" 'valid(string)(bool)' ali--ce)" "false true true"
tx "$BUYER2" --value 0.0039ether "$NR" 'mint(string,address)' alice2 "$BUYER2"; refused "too little is refused"
tx "$BUYER2" --value 0.004ether "$NR" 'mint(string,address)' alice2 "$ZERO"; refused "the zero address as owner is refused"
expect "no refusal moved money" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "4000000000000000"
B0=$(cast balance --rpc-url "$FORK" "$BUYER2")
tx "$BUYER2" --value 0.0041ether "$NR" 'mint(string,address)' alice2 "$BUYER2"; sent "sending more than the price mints"
expect "the payee received exactly the price again" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "8000000000000000"
expect "the rest came straight back: apart from gas the buyer is out exactly the price" "$(python3 -c "print($B0 - $(cast balance --rpc-url "$FORK" "$BUYER2") - $G*$GP)")" "4000000000000000"
expect "the contract kept nothing" "$(cast balance --rpc-url "$FORK" "$NR")" "0"

echo; echo "## 5. nobody but the name's owner can touch it"
tx "$BANKON" "$NR" 'transferFrom(address,address,uint256)' "$BUYER" "$BANKON" "$A"; refused "the owner of the contract cannot take the name"
tx "$BANKON" "$NR" 'setAddr(bytes32,address)' "$A" "$BANKON"; refused "the owner of the contract cannot edit its records"
tx "$BANKON" "$NR" 'grant(string,address)' alice1 "$BANKON"; refused "the owner of the contract cannot grant it again"
tx "$HOLDER" "$NR" 'setAddr(bytes32,address)' "$A" "$HOLDER"; refused "the wallet where bankon.eth sits cannot edit its records"
tx "$OUTSIDER" "$NR" 'setText(bytes32,string,string)' "$A" url x; refused "an outsider cannot edit its records"
tx "$BUYER" "$NR" 'setText(bytes32,string,string)' "$A" url https://example.org; sent "its owner writes a text record"
tx "$BUYER" "$NR" 'setAddr(bytes32,uint256,bytes)' "$A" 2147492101 "$BUYER"; sent "its owner writes an address for Base (coin type 2147492101)"
# ENSIP-19, the default address: an EVM chain with no address of its own answers with the default (coin type 0x80000000)
ARB=2147525809; DEF=2147483648; LOW=$(tr 'A-F' 'a-f' <<<"$BUYER2")
expect "before a default is set, Arbitrum One has no address" "$(c "$NR" 'addr(bytes32,uint256)(bytes)' "$A" $ARB)" 0x
tx "$BUYER" "$NR" 'setAddr(bytes32,uint256,bytes)' "$A" $DEF 0x1234; refused "a default address that is not 20 bytes is refused"
tx "$BUYER" "$NR" 'setAddr(bytes32,uint256,bytes)' "$A" $DEF "$BUYER2"; sent "its owner sets a default address for every EVM chain"
expect "Arbitrum One now answers with the default" "$(c "$NR" 'addr(bytes32,uint256)(bytes)' "$A" $ARB)" "$LOW"
expect "Base keeps its own address, Ethereum keeps its own" "$(c "$NR" 'addr(bytes32,uint256)(bytes)' "$A" 2147492101 | tr 'A-F' 'a-f') $(c "$NR" 'addr(bytes32)(address)' "$A")" "$(tr 'A-F' 'a-f' <<<"$BUYER") $BUYER"
expect "a coin that is not an EVM chain (Bitcoin, 0) does not use the default" "$(c "$NR" 'addr(bytes32,uint256)(bytes)' "$A" 0)" 0x
tx "$BUYER" "$NR" 'setAddr(bytes32,uint256,bytes)' "$A" $DEF 0x; sent "its owner clears the default"
M1=$(cast calldata 'setText(bytes32,string,string)' "$A" description "an agent"); M2=$(cast calldata 'setText(bytes32,string,string)' "$A" 'agent-endpoint[mcp]' https://example.org/mcp); M3=$(cast calldata 'setPrimary(bytes32)' "$A")
tx "$BUYER" "$NR" 'multicall(bytes[])' "[$M1,$M2,$M3]"; sent "its owner writes two text records and its primary name in one transaction"
expect "both records and the primary name read back" "$(c "$NR" 'text(bytes32,string)(string)' "$A" description) | $(c "$NR" 'text(bytes32,string)(string)' "$A" 'agent-endpoint[mcp]') | $(c "$NR" 'nameOf(address)(string)' "$BUYER")" '"an agent" | "https://example.org/mcp" | "alice1.bankon.eth"'
tx "$OUTSIDER" "$NR" 'multicall(bytes[])' "[$M1]"; refused "an outsider cannot write through the one-transaction call"
tx "$BANKON" "$NR" 'multicall(bytes[])' "[$M1]"; refused "nor can the owner of the contract"
MB=$(cast calldata 'setText(bytes32,string,string)' "$A" url changed); MX=$(cast calldata 'setText(bytes32,string,string)' "$(cast namehash nobody.bankon.eth)" url x)
tx "$BUYER" "$NR" 'multicall(bytes[])' "[$MB,$MX]"; refused "if one entry fails the whole call fails"
expect "and nothing of it was kept" "$(c "$NR" 'text(bytes32,string)(string)' "$A" url)" '"https://example.org"'
tx "$BUYER2" "$NR" 'multicall(bytes[])' "[$(cast calldata 'mint(string,address)' freebie1 "$BUYER2")]"; refused "a mint through it without payment is refused"
expect "the contract says it answers multicall" "$(c "$NR" 'supportsInterface(bytes4)(bool)' 0xac9650d8)" "true"

echo; echo "## 6. ENS does not know the registry yet"
expect "alice1.bankon.eth does not resolve in ENS" "$(ens alice1.bankon.eth)" "none"
expect "bankon.eth resolves to its address" "$(ens bankon.eth)" "$BANKON"
AV=$(text bankon.eth avatar)

echo; echo "## 7. the wallet where the name sits points bankon.eth at the registry: one call, undone the same way"
tx "$OUTSIDER" "$WRAPPER" 'setResolver(bytes32,address)' "$PARENT" "$NR"; refused "an outsider cannot do it"
tx "$BANKON" "$WRAPPER" 'setResolver(bytes32,address)' "$PARENT" "$NR"; refused "bankon.eth's address cannot do it today (the Name Wrapper answers only to the wallet holding the token)"
tx "$HOLDER" "$WRAPPER" 'setResolver(bytes32,address)' "$PARENT" "$NR"; sent "setResolver(bankon.eth, registry) on the Name Wrapper"
expect "alice1.bankon.eth now resolves through the Universal Resolver" "$(ens alice1.bankon.eth)" "$BUYER"
# an ENS primary name (docs: Primary Names; ENSIP-19): the reverse record is the holder's own, ENS checks it against the forward address
REV=0xa58E81fe9b61B5c3fE2AFD33CF304c454AbFc7Cb   # L1 Reverse Registrar (docs: learn/deployments)
tx "$BUYER" "$REV" 'setName(string)' alice1.bankon.eth; sent "the holder sets alice1.bankon.eth as its reverse record on Ethereum"
expect "ENS gives alice1.bankon.eth as the holder's primary name on Ethereum" "$(c "$UR" 'reverse(bytes,uint256)(string,address,address)' "$BUYER" 60 2>&1 | head -1)" '"alice1.bankon.eth"'
# Not checked here: a primary name on Base or another layer 2. ENS's reverse resolver for those proves the layer 2's
# state on Ethereum (it answered InvalidGameTypeBitMask on this fork), which a local fork cannot serve.
expect "its text record resolves" "$(text alice1.bankon.eth url)" "https://example.org"
expect "bankon.eth still resolves to its address" "$(ens bankon.eth)" "$BANKON"
expect "bankon.eth's avatar record still answers ($AV)" "$(text bankon.eth avatar)" "$AV"
expect "a name nobody minted resolves to nothing" "$(ens nobody-here.bankon.eth)" "none"
tx "$BUYER2" --value 0.0004ether "$NR" 'mint(string,address)' elevenchars "$BUYER2"; sent "a second buyer mints elevenchars.bankon.eth for 0.0004 ETH"
expect "it resolves at once, with no further step" "$(ens elevenchars.bankon.eth)" "$BUYER2"

echo; echo "## 8. the token moves, and the records follow its owner"
tx "$BUYER" "$NR" 'transferFrom(address,address,uint256)' "$BUYER" "$BUYER2" "$A"; sent "the buyer transfers alice1 to another wallet"
tx "$BUYER" "$NR" 'setAddr(bytes32,address)' "$A" "$BUYER"; refused "the former owner can no longer edit it"
tx "$BUYER2" "$NR" 'setAddr(bytes32,address)' "$A" "$BUYER2"; sent "the new owner points it at itself"
expect "ENS resolves alice1.bankon.eth to the new owner" "$(ens alice1.bankon.eth)" "$BUYER2"
tx "$BUYER2" "$NR" 'setPrimary(bytes32)' "$A"; sent "the owner chooses it as the name of its address in the registry"
expect "nameOf reads back" "$(c "$NR" 'nameOf(address)(string)' "$BUYER2" | tr -d '"')" "alice1.bankon.eth"

echo; echo "## 9. the owner grants, closes and reopens"
tx "$BANKON" "$NR" 'grant(string,address)' overlord "$BANKON"; sent "the owner grants the reserved label overlord to bankon.eth's address, unpaid"
expect "overlord.bankon.eth resolves" "$(ens overlord.bankon.eth)" "$BANKON"
tx "$BANKON" "$NR" 'setOpen(bool)' false; sent "close"
tx "$BUYER" --value 0.004ether "$NR" 'mint(string,address)' alice3 "$BUYER"; refused "closed: nobody can buy"
expect "names already minted still resolve" "$(ens elevenchars.bankon.eth)" "$BUYER2"
tx "$BANKON" "$NR" 'setOpen(bool)' true; sent "reopen"
tx "$BANKON" "$NR" 'transferOwnership(address)' "$HOLDER"; sent "ownership is offered to another wallet"
expect "the owner has not changed until that wallet accepts" "$(c "$NR" 'owner()(address)')" "$BANKON"

echo; echo "## 10. undo: bankon.eth points back at its old resolver"
tx "$HOLDER" "$WRAPPER" 'setResolver(bytes32,address)' "$PARENT" "$OLD"; sent "setResolver(bankon.eth, old resolver)"
expect "bankon.eth resolves as before" "$(ens bankon.eth)" "$BANKON"
expect "names in the registry no longer resolve in ENS" "$(ens alice1.bankon.eth)" "none"
expect "but the tokens are still held in the registry" "$(c "$NR" 'ownerOf(uint256)(address)' "$A")" "$BUYER2"

echo; echo "## 11. a copy paid in a token"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
TK=$(cast send --rpc-url "$FORK" --unlocked --from "$OUTSIDER" --json --create "$(jq -r .bytecode.object "$HERE/../contracts/out/test_token.sol/TestToken.json")" | jq -r .contractAddress)
SALT2=$(cast keccak "$SALT_TEXT/token-rehearsal")
tx "$BANKON" "$FACTORY" 'deploy(bytes32,bytes)' "$SALT2" "$(init "$TK")"; sent "deployed with a token as the price currency"
N2=$(c "$FACTORY" 'addressOf(address,bytes32)(address)' "$BANKON" "$SALT2")
tx "$BANKON" "$N2" 'setPrices(uint256[9])' "$P_TOK"; tx "$BANKON" "$N2" 'setPayee(address)' "$PAYEE"; tx "$BANKON" "$N2" 'setOpen(bool)' true
tx "$OUTSIDER" "$TK" 'mint(address,uint256)' "$BUYER" 50000000
tx "$BUYER" "$N2" 'mint(string,address)' carol1 "$BUYER"; refused "no allowance: no mint"
tx "$BUYER" --value 1 "$N2" 'mint(string,address)' carol1 "$BUYER"; refused "coin sent to a token-priced copy is refused"
tx "$BUYER" "$TK" 'approve(address,uint256)' "$N2" 10000000; tx "$BUYER" "$N2" 'mint(string,address)' carol1 "$BUYER"; sent "with an allowance of the exact price it mints"
expect "the payee received 10 tokens" "$(c "$TK" 'balanceOf(address)(uint256)' "$PAYEE" | cut -d' ' -f1)" "10000000"
C1=$(cast namehash carol1.bankon.eth)
tx "$OUTSIDER" "$N2" 'renounceOwnership()'; refused "an outsider cannot give up the contract's ownership"
tx "$BANKON" "$N2" 'renounceOwnership()'; sent "the owner gives ownership of this copy up for good"
expect "it has no owner" "$(c "$N2" 'owner()(address)')" "$ZERO"
tx "$BANKON" "$N2" 'setPrices(uint256[9])' "$P_ETH"; refused "the former owner can no longer set prices"
tx "$BANKON" "$N2" 'setOpen(bool)' false; refused "nor close minting"
tx "$BANKON" "$N2" 'grant(string,address)' gift22 "$BANKON"; refused "nor grant a name"
expect "the name minted before is still its buyer's" "$(c "$N2" 'ownerOf(uint256)(address)' "$C1")" "$BUYER"
tx "$BUYER" "$N2" 'setText(bytes32,string,string)' "$C1" url https://example.org; sent "and its owner still writes its records"
tx "$BUYER" "$TK" 'approve(address,uint256)' "$N2" 10000000; tx "$BUYER" "$N2" 'mint(string,address)' carol2 "$BUYER"; sent "and minting goes on at the prices it was left with"

echo; echo "## 13. priced in dollars or in bitcoin, paid in ETH: no token (the real price feeds, as the fork has them)"
(cd "$HERE/../contracts" && FOUNDRY_PROFILE=allchain forge build --offline >/dev/null)
RCODE=$(jq -r .bytecode.object "$HERE/../contracts/out-allchain/coin_rate.sol/CoinRate.json")
FEED_USD=0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419   # "ETH / USD", 8 decimals
FEED_BTC=0xdeb288F737066589598e9214E782fa5A8eD689e8   # "BTC / ETH", 18 decimals
expect "the two feeds say what they are" "$(c "$FEED_USD" 'description()(string)') $(c "$FEED_BTC" 'description()(string)')" '"ETH / USD" "BTC / ETH"'
rate() { cast send --rpc-url "$FORK" --unlocked --from "$BANKON" --json --create "$RCODE$(cast abi-encode 'c(address,bool,uint8,uint8,uint256)' "$@" | cut -c3-)" | jq -r .contractAddress; }
RUSD=$(rate "$FEED_USD" false 6 18 10800); RBTC=$(rate "$FEED_BTC" true 8 18 93600)
SALT3=$(cast keccak "$SALT_TEXT/rate-rehearsal")
tx "$BANKON" "$FACTORY" 'deploy(bytes32,bytes)' "$SALT3" "$(init "$ZERO")"; sent "a copy paid in ETH"
N3=$(c "$FACTORY" 'addressOf(address,bytes32)(address)' "$BANKON" "$SALT3")
tx "$OUTSIDER" "$N3" 'setRate(address)' "$RUSD"; refused "an outsider cannot set the rate contract"
tx "$BANKON" "$N3" 'setPrices(uint256[9])' "$P_TOK"; tx "$BANKON" "$N3" 'setRate(address)' "$RUSD"; sent "the owner prices it in dollars (100 down to 1) through the ETH / USD feed"
tx "$BANKON" "$N3" 'setPayee(address)' "$PAYEE"; tx "$BANKON" "$N3" 'setOpen(bool)' true
USD=$(c "$FEED_USD" 'latestRoundData()(uint80,int256,uint256,uint256,uint80)' | sed -n 2p | cut -d' ' -f1)
WANT_USD=$(python3 -c "print(-(-10*10**6*10**26 // ($USD*10**6)))")
Q=$(c "$N3" 'quote(string)(bool,uint256,bool,bool,bool,bool)' dollar | sed -n 1,2p | cut -d' ' -f1 | tr '\n' ' ')
expect "quote(dollar): 10 dollars is $(cast from-wei "$WANT_USD") ETH at $(python3 -c "print($USD/1e8)") dollars an ETH" "$Q" "true $WANT_USD "
P0=$(cast balance --rpc-url "$FORK" "$PAYEE"); B0=$(cast balance --rpc-url "$FORK" "$BUYER")
tx "$BUYER" --value "$((WANT_USD - 1))" "$N3" 'mint(string,address)' dollar "$BUYER"; refused "one wei less than the price is refused"
B0=$(cast balance --rpc-url "$FORK" "$BUYER")
tx "$BUYER" --value "$(python3 -c "print($WANT_USD*102//100)")" "$N3" 'mint(string,address)' dollar "$BUYER"; sent "the buyer sends the quote plus 2% and mints"
expect "the payee received exactly the price, in ETH" "$(python3 -c "print($(cast balance --rpc-url "$FORK" "$PAYEE") - $P0)")" "$WANT_USD"
expect "apart from gas the buyer is out exactly the price: the 2% came back" "$(python3 -c "print($B0 - $(cast balance --rpc-url "$FORK" "$BUYER") - $G*$GP)")" "$WANT_USD"
expect "the contract kept nothing" "$(cast balance --rpc-url "$FORK" "$N3")" "0"
tx "$BANKON" "$N2" 'setRate(address)' "$RUSD"; refused "a copy paid in a token takes no rate"
P_SAT='[200000,100000,40000,20000,10000,8000,6000,4000,2000]'
BTC=$(c "$FEED_BTC" 'latestRoundData()(uint80,int256,uint256,uint256,uint80)' | sed -n 2p | cut -d' ' -f1)
tx "$BANKON" "$N3" 'setPrices(uint256[9])' "$P_SAT"; tx "$BANKON" "$N3" 'setRate(address)' "$RBTC"; sent "the owner reprices it in bitcoin (sats) through the BTC / ETH feed"
WANT_BTC=$(python3 -c "print(-(-20000*$BTC*10**18 // 10**26))")
Q=$(c "$N3" 'quote(string)(bool,uint256,bool,bool,bool,bool)' satosh | sed -n 1,2p | cut -d' ' -f1 | tr '\n' ' ')
expect "quote(satosh): 20,000 sats is $(cast from-wei "$WANT_BTC") ETH at $(python3 -c "print($BTC/1e18)") ETH a bitcoin" "$Q" "true $WANT_BTC "
P0=$(cast balance --rpc-url "$FORK" "$PAYEE")
tx "$BUYER" --value "$(python3 -c "print($WANT_BTC*102//100)")" "$N3" 'mint(string,address)' satosh "$BUYER"; sent "a name priced in sats is paid for in ETH"
expect "the payee received exactly that" "$(python3 -c "print($(cast balance --rpc-url "$FORK" "$PAYEE") - $P0)")" "$WANT_BTC"
tx "$BANKON" "$N3" 'setRate(address)' "$RUSD"; tx "$BANKON" "$N3" 'setPrices(uint256[9])' "$P_TOK"
cast rpc --rpc-url "$FORK" evm_increaseTime 14400 >/dev/null; cast rpc --rpc-url "$FORK" evm_mine >/dev/null
Q=$(c "$N3" 'quote(string)(bool,uint256,bool,bool,bool,bool)' later1 | sed -n 1,2p | cut -d' ' -f1 | tr '\n' ' ')
expect "four hours with no new answer from the feed: the quote still reads, and says the name cannot be bought" "$Q" "false 0 "
tx "$BUYER" --value 1ether "$N3" 'mint(string,address)' later1 "$BUYER"; refused "and a mint is refused: a stale price is never used"
tx "$BANKON" "$N3" 'setRate(address)' "$ZERO"; tx "$BANKON" "$N3" 'setPrices(uint256[9])' "$P_ETH"; sent "the owner can always fall back to plain ETH prices"
tx "$BUYER" --value 0.004ether "$N3" 'mint(string,address)' later1 "$BUYER"; sent "and names sell again"

echo; echo "## 14. HBAR on Hedera: the network's own dollar rate (system contract 0x168), with a stand-in for it on this fork"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
XR=$(cast send --rpc-url "$FORK" --unlocked --from "$OUTSIDER" --json --create "$(jq -r .bytecode.object "$HERE/../contracts/out/test_exchange_rate.sol/TestExchangeRate.json")" | jq -r .contractAddress)
cast rpc --rpc-url "$FORK" anvil_setCode 0x0000000000000000000000000000000000000168 "$(cast code --rpc-url "$FORK" "$XR")" >/dev/null
HR=$(cast send --rpc-url "$FORK" --unlocked --from "$BANKON" --json --create "$(jq -r .bytecode.object "$HERE/../contracts/out-allchain/hbar_rate.sol/HbarRate.json")$(cast abi-encode 'c(uint8)' 6 | cut -c3-)" | jq -r .contractAddress)
expect "10 dollars is 200.9929049 HBAR in tinybars, plus the 1 tinybar rounding" "$(c "$HR" 'coinFor(uint256)(uint256)' 10000000 | cut -d' ' -f1)" "20099290491"
expect "1 dollar is 20.09929049 HBAR" "$(c "$HR" 'coinFor(uint256)(uint256)' 1000000 | cut -d' ' -f1)" "2009929050"
tx "$BANKON" "$N3" 'setPrices(uint256[9])' "$P_TOK"; tx "$BANKON" "$N3" 'setRate(address)' "$HR"; sent "the registry takes it as its rate"
expect "quote(hedera): 10 dollars, in tinybars" "$(c "$N3" 'quote(string)(bool,uint256,bool,bool,bool,bool)' hedera | sed -n 1,2p | cut -d' ' -f1 | tr '\n' ' ')" "true 20099290491 "
LIVE=$(cast call --rpc-url https://testnet.hashio.io/api 0x0000000000000000000000000000000000000168 'tinycentsToTinybars(uint256)(uint256)' 10000000000 2>/dev/null | cut -d' ' -f1 || true)
[[ ${LIVE:-0} -gt 0 ]] && ok "read-only, Hedera testnet itself: one dollar is $(python3 -c "print($LIVE/1e8)") HBAR at 0x168 right now" || bad "Hedera testnet did not answer at 0x168"

if [[ -z ${SKIP_BASE:-} ]]; then
  echo; echo "## 12. the same address on a second chain (a fork of Base), with different constructor arguments"
  BPORT=$((PORT + 1)); BFORK=http://127.0.0.1:$BPORT
  anvil --fork-url "${BASE_RPC:-https://base-rpc.publicnode.com}" --port "$BPORT" --silent & BANVIL=$!
  trap 'kill $ANVIL $BANVIL 2>/dev/null || true; rm -rf "$TMP"' EXIT
  for _ in $(seq 1 60); do cast chain-id --rpc-url "$BFORK" >/dev/null 2>&1 && break; sleep 0.5; done
  expect "the second fork is Base" "$(cast chain-id --rpc-url "$BFORK")" "8453"
  for a in "$BANKON" "$BUYER"; do cast rpc --rpc-url "$BFORK" anvil_impersonateAccount "$a" >/dev/null; cast rpc --rpc-url "$BFORK" anvil_setBalance "$a" 0xde0b6b3a7640000 >/dev/null; done
  R=$BFORK
  BUSDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
  tx "$BANKON" "$FACTORY" 'deploy(bytes32,bytes)' "$SALT" "$(init "$BUSDC")"; sent "deployed on the Base fork, priced in Base USDC"
  [[ $(cast code --rpc-url "$BFORK" "$NR") != 0x ]] && ok "it is at $NR, the same address as on Ethereum" || bad "not at the same address"
  expect "its price currency there is Base USDC" "$(cast call --rpc-url "$BFORK" "$NR" 'TOKEN()(address)')" "$BUSDC"
  tx "$BANKON" "$NR" 'grant(string,address)' alice1 "$BUYER"; sent "the owner grants alice1 there"
  expect "the two copies do not know each other: alice1 has a different owner on each chain" "$(cast call --rpc-url "$BFORK" "$NR" 'ownerOf(uint256)(address)' "$A")" "$BUYER"
  R=$FORK
fi

echo; echo "gas on the fork: mint paid in ETH $MINT_GAS"
finish "NameRegistry rehearsal"
