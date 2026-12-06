#!/usr/bin/env bash
# rehearse-free-names.sh: free and paid names of bankon.eth side by side, on a local anvil fork of Sepolia.
# Free names (10 or more letters and digits) are kept by a gateway and resolved through CCIP-Read; the desk can edit
# and remove them. Paid names are registered on chain and, once the holder gives up its powers, cannot be taken back.
# Nothing is sent to Sepolia. The gateway's signing key is made for this run and deleted with it.
#
#   ens/test/rehearse-free-names.sh        SEPOLIA_RPC (default publicnode), PORT (default 8579), GW_PORT (default 8412)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh AGENT_DIR=$HERE/../../agent
UPSTREAM=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com} CHAIN_ID=11155111 PORT=${PORT:-8579} GW_PORT=${GW_PORT:-8412}
export NAME=bankon.eth CONFIG=$HERE/../config/sepolia.json SUBNAME_EXPIRY=max
HOLDER=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0 OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
CLIENT=0x00000000000000000000000000000000000c11e7 OTHER=0x00000000000000000000000000000000000f41e7
. "$HERE/lib-fork.sh"
impersonate "$HOLDER"
GW=http://127.0.0.1:$GW_PORT GWPID=
trap 'kill $ANVIL $GWPID 2>/dev/null || true; rm -rf "$TMP"' EXIT
UR=$(jq -r .universalResolver "$CONFIG")
ETHREG=$(c "$(c "$(c "$UR" 'implementation()(address)')" 'ROOT_REGISTRY()(address)')" 'getSubregistry(string)(address)' eth)
PREG=$(c "$ETHREG" 'getSubregistry(string)(address)' bankon) PRES=$(c "$ETHREG" 'getResolver(string)(address)' bankon)
id() { cast keccak "$1"; }
dns() { python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1"; }
tx() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true; ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); }
can() { if [[ $ST == 0x1 ]]; then ok "$1"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
cannot() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
look() { (cd "$AGENT_DIR" && ENS_RPC_11155111=$FORK node --import tsx src/tools/ens-lookup.ts sepolia "$1" 2>&1 | tail -1 | cut -d' ' -f2-); }
http() { curl -s -o "$TMP/body" -w '%{http_code}' "$@"; }
gateway() { # key file
  [[ -z $GWPID ]] || { kill "$GWPID" 2>/dev/null || true; wait "$GWPID" 2>/dev/null || true; }
  (cd "$AGENT_DIR" && FREE_NAMES_CONFIG="{\"enabled\":true,\"parent\":\"bankon.eth\",\"chainId\":$CHAIN_ID,\"resolver\":\"$FN\",\"minLength\":10,\"reserved\":[\"administrator\"]}" \
    FREE_NAMES_KEY_FILE=$1 FREE_NAMES_BOOK=$TMP/free.json FREE_NAMES_PORT=$GW_PORT FREE_NAMES_ADMIN_TOKEN_FILE=$TMP/token \
    FREE_NAMES_RPC=$FORK FREE_NAMES_REGISTRY=$PREG exec node --import tsx src/tools/free-names-gateway.ts) >"$TMP/gw.log" 2>&1 &
  GWPID=$!
  for _ in $(seq 1 60); do curl -s "$GW/names/free" >/dev/null 2>&1 && return; sleep 0.5; done; bad "the gateway did not start: $(head -c 200 "$TMP/gw.log")"
}
claim() { http -X POST "$GW/names/free/claim" -H 'content-type: application/json' -d "{\"label\":\"$1\",\"owner\":\"$2\"}"; }
admin() { http -X "$1" "$GW/names/free/$2" -H "authorization: Bearer $(cat "$TMP/token")" -H 'content-type: application/json' ${3:+-d "$3"}; }
client_file() { jq --arg l "$1" --arg o "$2" '.label=$l | .owner=$o | .signer=$o | .addresses=[{coinType:60,address:$o}] | .endpoints={} | del(.texts)' "$HERE/../agents/bankon-sepolia/agenticplace.json" > "$TMP/$1.json"; echo "$TMP/$1.json"; }

echo; echo "## 1. the FreeNames resolver becomes bankon.eth's resolver"
(umask 077; echo "0x$(openssl rand -hex 32)" > "$TMP/key"; echo "0x$(openssl rand -hex 32)" > "$TMP/key2"; openssl rand -hex 16 > "$TMP/token")
SIGNER=$(cd "$AGENT_DIR" && KEYFILE=$TMP/key node --input-type=module -e 'import{readFileSync}from"node:fs";import{privateKeyToAccount}from"viem/accounts";console.log(privateKeyToAccount(readFileSync(process.env.KEYFILE,"utf8").trim()).address)')
FN=$(cd "$HERE/../contracts" && forge create src/free_names.sol:FreeNames --rpc-url "$FORK" --unlocked --from "$HOLDER" --broadcast --json \
  --constructor-args "$(dns bankon.eth)" "$PRES" 10 "$SIGNER" "[$GW/ccip/{sender}/{data}.json]" "$HOLDER" | jq -r .deployedTo)
[[ $FN == 0x* ]] && ok "FreeNames deployed on the fork" || bad "FreeNames was not deployed"
tx "$HOLDER" "$ETHREG" 'setResolver(uint256,address)' "$(id bankon)" "$FN"; can "bankon.eth's holder sets it as the name's resolver"
gateway "$TMP/key"
expect "bankon.eth itself still resolves on chain, to the OVERLORD address" "$(look bankon.eth)" "$OVERLORD"
expect "a registered name still resolves on chain" "$(look agenticplace.bankon.eth)" "$HOLDER"

echo; echo "## 2. the free tier: 10 or more letters and digits"
expect "a free name is claimed" "$(claim freeagent01 "$CLIENT")" 201
expect "it resolves through the gateway" "$(look freeagent01.bankon.eth)" "$CLIENT"
expect "9 characters are refused" "$(claim shortname "$CLIENT")" 400
expect "a hyphen is refused" "$(claim with-hyphen1 "$CLIENT")" 400
expect "a taken free name is refused" "$(claim freeagent01 "$OTHER")" 409
expect "a name registered on chain is refused" "$(claim agenticplace "$CLIENT")" 409
expect "a label on the gateway's reserved list is refused" "$(claim administrator "$CLIENT")" 400
expect "the contract itself serves a 10-character name" "$(c "$FN" 'served(bytes)(bool)' "$(dns abcdefghij.bankon.eth)")" true
expect "the contract refuses 9 characters, whatever the gateway says" "$(c "$FN" 'served(bytes)(bool)' "$(dns shortname.bankon.eth)")" false
expect "the contract refuses a name beneath a subname" "$(c "$FN" 'served(bytes)(bool)' "$(dns deeper.freeagent01.bankon.eth)")" false
expect "the contract refuses another parent" "$(c "$FN" 'served(bytes)(bool)' "$(dns freeagent01.example.eth)")" false
expect "a short name that is not registered does not resolve" "$(look shortname.bankon.eth)" "none"
expect "a free name nobody claimed has no address" "$(look nobodyclaimed.bankon.eth)" "none"

echo; echo "## 3. a free name served from Hedera testnet"
expect "a second free name is claimed" "$(claim hederaagent8004 "$OTHER")" 201
expect "the desk ties it to Hedera account 0.0.11711769" "$(admin PUT hederaagent8004 '{"hedera":"0.0.11711769"}')" 200
expect "it resolves to the address Hedera reports for that account" "$(look hederaagent8004.bankon.eth)" "$HOLDER"

echo; echo "## 4. the desk keeps the power to edit and remove free names"
expect "an edit without the desk's token is refused" "$(http -X PUT "$GW/names/free/freeagent01" -H 'content-type: application/json' -d "{\"addresses\":{\"60\":\"$OTHER\"}}")" 401
expect "a removal without the desk's token is refused" "$(http -X DELETE "$GW/names/free/freeagent01")" 401
expect "the desk edits the name" "$(admin PUT freeagent01 "{\"addresses\":{\"60\":\"$OTHER\"}}")" 200
expect "it resolves to the new address" "$(look freeagent01.bankon.eth)" "$OTHER"
expect "the desk removes the name" "$(admin DELETE freeagent01)" 200
expect "it no longer resolves to anyone" "$(look freeagent01.bankon.eth)" "none"

echo; echo "## 5. an answer signed by another key is refused on chain"
expect "a free name for this check" "$(claim signercheck01 "$CLIENT")" 201
gateway "$TMP/key2"
expect "the resolver rejects the answer" "$(look signercheck01.bankon.eth)" "none"
gateway "$TMP/key"
expect "with the right key it resolves again" "$(look signercheck01.bankon.eth)" "$CLIENT"

echo; echo "## 6. paying once moves a name on chain, out of the gateway's reach"
expect "a free name that will be paid for" "$(claim upgrademe001 "$OTHER")" 201
expect "free: resolves to what the gateway holds" "$(look upgrademe001.bankon.eth)" "$OTHER"
AGENT=upgrademe001 RECORDS=$(client_file upgrademe001 "$CLIENT") run_all "$HOLDER" agent
expect "paid: registered on chain to the buyer" "$(c "$PREG" 'findOwner(string)(address)' upgrademe001)" "$CLIENT"
expect "paid: resolves from the chain now" "$(look upgrademe001.bankon.eth)" "$CLIENT"
expect "the desk edits its old free record" "$(admin PUT upgrademe001 "{\"addresses\":{\"60\":\"$HOLDER\"}}")" 200
expect "the edit changes nothing: the chain answers" "$(look upgrademe001.bankon.eth)" "$CLIENT"
expect "the desk removes its old free record" "$(admin DELETE upgrademe001)" 200
expect "the removal changes nothing either" "$(look upgrademe001.bankon.eth)" "$CLIENT"
AGENT=abc RECORDS=$(client_file abc "$CLIENT") run_all "$HOLDER" agent
expect "a short paid name resolves from the chain" "$(look abc.bankon.eth)" "$CLIENT"

echo; echo "## 7. the holder gives up its powers: a paid name's owner can no longer be overridden"
send_first "$HOLDER" emancipate || bad "emancipate printed no step"
expect "the registry reports it is emancipated" "$(c "$PREG" 'isEmancipated()(bool)')" "true"
tx "$HOLDER" "$PREG" 'unregister(uint256)' "$(id upgrademe001)"; cannot "the holder cannot remove a paid name"
tx "$HOLDER" "$PREG" 'setResolver(uint256,address)' "$(id abc)" "$FN"; cannot "the holder cannot re-point a paid name"
tx "$HOLDER" "$FN" 'setSigner(address)' "$OTHER"; can "the holder can still change the free tier's signer"
expect "which stops free names resolving" "$(look signercheck01.bankon.eth)" "none"
expect "and leaves paid names as they were" "$(look upgrademe001.bankon.eth)" "$CLIENT"
expect "bankon.eth still resolves to the OVERLORD address" "$(look bankon.eth)" "$OVERLORD"
finish rehearse-free-names
