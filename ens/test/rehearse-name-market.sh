#!/usr/bin/env bash
# rehearse-name-market.sh: NameMarket (ens/contracts/src/name_market.sol) on a local fork of Sepolia, against the live
# ENSv2 registry of the test copy of bankon.eth and the two names minted there (we, i). Impersonated accounts; nothing
# is sent to a real network.   ens/test/rehearse-name-market.sh
set -uo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$ROOT"
PORT=8585; F=http://127.0.0.1:$PORT; U=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com}
B=$(( $(cast block-number --rpc-url $U) - 5 )); anvil --fork-url $U --fork-block-number $B --port $PORT --silent >/dev/null 2>&1 & AP=$!; trap 'kill $AP 2>/dev/null' EXIT
for _ in $(seq 1 60); do (echo > /dev/tcp/127.0.0.1/$PORT) 2>/dev/null && break; sleep 0.5; done
O=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; REG=0xA1b073df3E524cF6293B1164566475a03dAb530c; UR=$(jq -r .universalResolver ens/config/sepolia.json)
BUYER=0x00000000000000000000000000000000000B0B01; FRIEND=0x00000000000000000000000000000000000F00D1; THIEF=0x000000000000000000000000000000000000BAD1
FACTORY=$(jq -r .verifiableFactory ens/config/sepolia.json); IMPL=$(jq -r .permissionedResolverImpl ens/config/sepolia.json)
for x in $O $BUYER $FRIEND $THIEF; do cast rpc --rpc-url $F anvil_impersonateAccount $x >/dev/null; cast rpc --rpc-url $F anvil_setBalance $x 0x56BC75E2D63100000 >/dev/null; done
dns() { python3 -c 'import sys; print("0x"+"".join("%02x"%len(l)+l.encode().hex() for l in sys.argv[1].split("."))+"00")' "$1"; }
PASS=0; FAIL=0
ok() { if [[ "${2,,}" == "${3,,}" ]]; then PASS=$((PASS+1)); echo "ok    $1"; else FAIL=$((FAIL+1)); echo "FAIL  $1: got '$2' want '$3'"; fi; }
s() { local o; o=$(cast send --rpc-url $F --unlocked --json "$@" 2>&1); jq -r '.status' <<<"$o" 2>/dev/null | grep -q 0x1 && echo sent || echo "refused $(grep -o '0x[0-9a-f]\{8\}\b' <<<"$o" | head -1)"; }
c() { cast call --rpc-url $F "$@" 2>/dev/null | head -1 | cut -d' ' -f1; }
lc() { tr 'A-Z' 'a-z'; }
addr() { cast call --rpc-url $F $UR 'resolve(bytes,bytes)(bytes,address)' $(dns $1) $(cast calldata 'addr(bytes32)' $(cast namehash $1)) 2>/dev/null | head -1 | cut -c27-66; }
e() { cast sig "$1"; }
(cd ens/contracts && forge build --offline >/dev/null) || { echo "build failed"; exit 1; }
CODE=$(jq -r .bytecode.object ens/contracts/out/name_market.sol/NameMarket.json)
ARGS=$(cast abi-encode 'c(address,address,address,bytes)' $REG $FACTORY $IMPL $(dns bankon.eth))
M=$(cast send --rpc-url $F --unlocked --from $THIEF --json --create "$CODE${ARGS#0x}" | jq -r .contractAddress); echo "NameMarket $M  runtime $(( ($(cast code --rpc-url $F $M | wc -c) - 3) / 2 )) bytes"
P=1000000000000000
ok "we is the operator's before"                 "$(c $REG 'findOwner(string)(address)' we)" $O
ok "list without approval is refused"            "$(s --from $O $M 'list(string,uint256)' we $P)" "refused $(e 'NotApproved()')"
ok "send without approval is refused"            "$(s --from $O $M 'send(string,address)' we $FRIEND)" "refused $(e 'NotApproved()')"
ok "owner approves the market on the registry"   "$(s --from $O $REG 'setApprovalForAll(address,bool)' $M true)" sent
ok "a stranger cannot list it"                   "$(s --from $THIEF $M 'list(string,uint256)' we $P)" "refused $(e 'NotOwner()')"
ok "a stranger cannot send it"                   "$(s --from $THIEF $M 'send(string,address)' we $THIEF)" "refused $(e 'NotOwner()')"
ok "a price of zero is refused"                  "$(s --from $O $M 'list(string,uint256)' we 0)" "refused $(e 'NoPrice()')"
ok "buying an unlisted name is refused"          "$(s --from $BUYER --value $P $M 'buy(string,address)' we $BUYER)" "refused $(e 'NotListed()')"
ok "owner lists we at 0.001 ETH"                 "$(s --from $O $M 'list(string,uint256)' we $P)" sent
ok "quote shows it can be bought"                "$(cast call --rpc-url $F $M 'quote(string)(address,address,uint256,bool)' we | tr '\n' ' ' | cut -d' ' -f3,5)" "$P true"
ok "underpaying is refused"                      "$(s --from $BUYER --value 1 $M 'buy(string,address)' we $BUYER)" "refused $(e 'WrongPayment()')"
ok "overpaying is refused"                       "$(s --from $BUYER --value $((P+1)) $M 'buy(string,address)' we $BUYER)" "refused $(e 'WrongPayment()')"
ok "a stranger cannot take the listing down"     "$(s --from $THIEF $M 'unlist(string)' we)" "refused $(e 'NotListed()')"
B0=$(cast balance --rpc-url $F $O)
ok "buyer pays and receives we"                  "$(s --from $BUYER --value $P $M 'buy(string,address)' we $BUYER)" sent
ok "the buyer owns we.bankon.eth"                "$(c $REG 'findOwner(string)(address)' we)" $BUYER
ok "the seller was paid the price"               "$(( $(cast balance --rpc-url $F $O) - B0 ))" $P
ok "the market holds no money"                   "$(cast balance --rpc-url $F $M)" 0
ok "ENS resolves we.bankon.eth to the buyer"     "$(addr we.bankon.eth)" "$(echo ${BUYER#0x} | lc)"
RES=$(c $REG 'getResolver(string)(address)' we); D=$(dns we.bankon.eth)
ok "the seller cannot edit the new resolver"     "$(s --from $O $RES 'setAddress(bytes,uint256,bytes)' $D 60 $O | cut -d' ' -f1)" refused
ok "the buyer can edit it"                       "$(s --from $BUYER $RES 'setText(bytes,string,string)' $D description mine)" sent
ok "the listing is gone"                         "$(cast call --rpc-url $F $M 'quote(string)(address,address,uint256,bool)' we | tr '\n' ' ' | cut -d' ' -f2,4)" "0x0000000000000000000000000000000000000000 false"
ok "it cannot be bought twice"                   "$(s --from $FRIEND --value $P $M 'buy(string,address)' we $FRIEND)" "refused $(e 'NotListed()')"
ok "the seller cannot send it any more"          "$(s --from $O $M 'send(string,address)' we $O)" "refused $(e 'NotOwner()')"
ok "owner sends i to a friend, free"             "$(s --from $O $M 'send(string,address)' i $FRIEND)" sent
ok "the friend owns i.bankon.eth"                "$(c $REG 'findOwner(string)(address)' i)" $FRIEND
ok "ENS resolves i.bankon.eth to the friend"     "$(addr i.bankon.eth)" "$(echo ${FRIEND#0x} | lc)"
ok "sending to yourself is refused"              "$(s --from $FRIEND $REG 'setApprovalForAll(address,bool)' $M true >/dev/null; s --from $FRIEND $M 'send(string,address)' i $FRIEND)" "refused $(e 'BadReceiver()')"
ok "the friend lists i, then takes it down"      "$(s --from $FRIEND $M 'list(string,uint256)' i $P >/dev/null; s --from $FRIEND $M 'unlist(string)' i)" sent
ok "a listing dies when approval is withdrawn"   "$(s --from $FRIEND $M 'list(string,uint256)' i $P >/dev/null; s --from $FRIEND $REG 'setApprovalForAll(address,bool)' $M false >/dev/null; cast call --rpc-url $F $M 'quote(string)(address,address,uint256,bool)' i | tr '\n' ' ' | cut -d' ' -f5)" false
ok "and a buyer is refused, keeping the money"   "$(s --from $BUYER --value $P $M 'buy(string,address)' i $BUYER)" "refused $(e 'NotApproved()')"
ok "a listing dies when the name moves away"     "$(s --from $FRIEND $REG 'unsafeTransfer(address,uint256,bytes)' $THIEF $(c $REG 'getTokenId(uint256)(uint256)' $(cast keccak i)) 0x >/dev/null; s --from $BUYER --value $P $M 'buy(string,address)' i $BUYER)" "refused $(e 'NotListed()')"
ok "bankon.eth itself is unchanged"              "$(addr bankon.eth)" "$(echo ${O#0x} | lc)"
echo "$PASS passed, $FAIL failed"; [[ $FAIL == 0 ]]
