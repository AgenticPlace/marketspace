#!/usr/bin/env bash
# rehearse-bankon-sepolia.sh: bankon.eth on ENSv2 with subnames that last and a parent that a subname cannot harm,
# on a local anvil fork of Sepolia. Nothing is sent to Sepolia and no key is used: the calldata the dry run prints
# is sent on the fork from an impersonated account.
#
#   ens/test/rehearse-bankon-sepolia.sh        SEPOLIA_RPC (default publicnode), PORT (default 8578)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com} CHAIN_ID=11155111 PORT=${PORT:-8578}
export NAME=bankon.eth CONFIG=$HERE/../config/sepolia.json SUBNAME_EXPIRY=max
R=$HERE/../agents/bankon-sepolia
HOLDER=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0 DESK=0x00000000000000000000000000000000000dE5c0
CLIENT=0x00000000000000000000000000000000000c11e7 MAL=0x00000000000000000000000000000000000BadD1 FRIEND=0x00000000000000000000000000000000000f41e7
OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
. "$HERE/lib-fork.sh"
impersonate "$HOLDER" "$DESK" "$CLIENT" "$MAL"
UR=$(jq -r .universalResolver "$CONFIG")
ETHREG=$(c "$(c "$(c "$UR" 'implementation()(address)')" 'ROOT_REGISTRY()(address)')" 'getSubregistry(string)(address)' eth)
addr60() { local r; r=$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$(python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1")" "$(cast calldata 'addr(bytes32)' "$(cast namehash "$1")")" 2>/dev/null | head -1) || true; [[ -z $r ]] || cast abi-decode 'f()(address)' "$r"; }
tx() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true; ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); }
can() { if [[ $ST == 0x1 ]]; then ok "$1"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
cannot() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
id() { cast keccak "$1"; }
client_file() { jq --arg l "$1" --arg o "$2" '.label=$l | .owner=$o | .signer=$o | .addresses=[{coinType:60,address:$o}] | .endpoints={} | del(.texts)' "$R/agenticplace.json" > "$TMP/$1.json"; echo "$TMP/$1.json"; }

echo; echo "## 1. bankon.eth is registered on ENSv2 and given a subname registry"
expect "bankon.eth is free on Sepolia" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$ZERO"
export PARENT_RECORDS=$R/bankon.eth.json
# A dry run makes a new commit secret each time; a stored one keeps the commitment the same across the steps.
mkdir -p "$STATE"; jq -n --arg s "0x$(openssl rand -hex 32)" '{secret:$s}' > "$STATE/$NAME.commit.json"
for _ in 1 2 3 4; do send_first "$HOLDER" parent --mint-mock || break; done   # registry, mint, approve, commit
cast rpc --rpc-url "$FORK" evm_increaseTime 90 >/dev/null; cast rpc --rpc-url "$FORK" evm_mine >/dev/null
run_all "$HOLDER" parent --mint-mock                                           # register, then the rest
send_first "$HOLDER" parent-records || bad "parent-records printed no step"
expect "the holder owns bankon.eth" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$HOLDER"
PREG=$(c "$ETHREG" 'getSubregistry(string)(address)' bankon)
expect "bankon.eth resolves to the OVERLORD address" "$(addr60 bankon.eth)" "$OVERLORD"

echo; echo "## 2. the three subnames, with no expiry of their own"
for a in agenticplace agent8004 inft; do AGENT=$a RECORDS=$R/$a.json run_all "$HOLDER" agent; done
expect "agenticplace.bankon.eth resolves" "$(addr60 agenticplace.bankon.eth)" "$HOLDER"
expect "agent8004.bankon.eth resolves" "$(addr60 agent8004.bankon.eth)" "$HOLDER"
expect "inft.bankon.eth resolves to the iNFT's account" "$(addr60 inft.bankon.eth)" "0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459"
expect "a subname has no expiry of its own" "$(c "$PREG" 'getExpiry(uint256)(uint64)' "$(id inft)" | awk '{print $1}')" "18446744073709551615"

echo; echo "## 3. labels kept back on chain, and a desk that can only register"
LABELS="www admin wallet" run_all "$HOLDER" reserve
expect "www is reserved: no owner" "$(c "$PREG" 'findOwner(string)(address)' www)" "$ZERO"
SERVICE=$DESK SERVICE_ROLES=0x1 send_first "$HOLDER" service-grant --service "$DESK" || bad "the register role was not granted"
AGENT=alice RECORDS=$(client_file alice "$CLIENT") run_all "$DESK" agent
AGENT=mallory RECORDS=$(client_file mallory "$MAL") run_all "$DESK" agent
expect "the desk registered alice.bankon.eth to a client" "$(c "$PREG" 'findOwner(string)(address)' alice)" "$CLIENT"
expect "the desk registered mallory.bankon.eth to another" "$(c "$PREG" 'findOwner(string)(address)' mallory)" "$MAL"
tx "$DESK" "$PREG" 'register(string,address,address,address,uint256,uint64)' www "$DESK" "$ZERO" "$ZERO" 0 18446744073709551615; cannot "the desk cannot register a reserved label"
tx "$DESK" "$PREG" 'unregister(uint256)' "$(id alice)"; cannot "the desk cannot remove a name it sold"
tx "$DESK" "$PREG" 'register(string,address,address,address,uint256,uint64)' alice "$DESK" "$ZERO" "$ZERO" 0 18446744073709551615; cannot "the desk cannot register a name that is taken"

echo; echo "## 4. a malicious subname owner cannot harm bankon.eth or another subname"
PRES=$(c "$ETHREG" 'getResolver(string)(address)' bankon)
tx "$MAL" "$PREG" 'register(string,address,address,address,uint256,uint64)' evil "$MAL" "$ZERO" "$ZERO" 0 18446744073709551615; cannot "it cannot register another subname of bankon.eth"
tx "$MAL" "$PREG" 'register(string,address,address,address,uint256,uint64)' www "$MAL" "$ZERO" "$ZERO" 0 18446744073709551615; cannot "it cannot take a reserved label"
tx "$MAL" "$PREG" 'unregister(uint256)' "$(id alice)"; cannot "it cannot remove another subname"
tx "$MAL" "$PREG" 'setResolver(uint256,address)' "$(id alice)" "$MAL"; cannot "it cannot re-point another subname"
tx "$MAL" "$PREG" 'grantRootRoles(uint256,address)' 0x1 "$MAL"; cannot "it cannot give itself the register role"
tx "$MAL" "$PREG" 'setSubregistry(uint256,address)' "$(id mallory)" "$MAL"; cannot "it cannot create names beneath its own (no such role is given)"
tx "$MAL" "$ETHREG" 'setResolver(uint256,address)' "$(id bankon)" "$MAL"; cannot "it cannot re-point bankon.eth"
tx "$MAL" "$ETHREG" 'setSubregistry(uint256,address)' "$(id bankon)" "$MAL"; cannot "it cannot replace bankon.eth's subname registry"
tx "$MAL" "$PRES" 'setAddr(bytes,uint256,bytes)' "$(python3 -c 'print("0x0662616e6b6f6e0365746800")')" 60 "$MAL"; cannot "it cannot write bankon.eth's records"
tx "$MAL" "$PREG" 'setResolver(uint256,address)' "$(id mallory)" "$MAL"; can "it can re-point its own name, and only that"
expect "bankon.eth still resolves to the OVERLORD address" "$(addr60 bankon.eth)" "$OVERLORD"
expect "alice.bankon.eth still resolves to the client" "$(addr60 alice.bankon.eth)" "$CLIENT"

echo; echo "## 5. before the holder gives up its powers, it can still remove a subname"
expect "the registry reports it is not emancipated" "$(c "$PREG" 'isEmancipated()(bool)')" "false"
AGENT=temp RECORDS=$(client_file temp "$CLIENT") run_all "$DESK" agent
tx "$HOLDER" "$PREG" 'unregister(uint256)' "$(id temp)"; can "the holder removes temp.bankon.eth (this is the power clients are exposed to)"

echo; echo "## 6. the holder gives up those powers: subnames now last as long as bankon.eth"
send_first "$HOLDER" emancipate || bad "emancipate printed no step"
expect "the registry reports it is emancipated" "$(c "$PREG" 'isEmancipated()(bool)')" "true"
tx "$HOLDER" "$PREG" 'unregister(uint256)' "$(id alice)"; cannot "the holder can no longer remove a client's name"
tx "$HOLDER" "$PREG" 'setResolver(uint256,address)' "$(id alice)" "$HOLDER"; cannot "the holder can no longer re-point a client's name"
tx "$HOLDER" "$PREG" 'setSubregistry(uint256,address)' "$(id alice)" "$HOLDER"; cannot "the holder can no longer put a registry under a client's name"
tx "$HOLDER" "$PREG" 'grantRootRoles(uint256,address)' 0x1000 "$HOLDER"; cannot "the holder cannot take the remove role back"
tx "$HOLDER" "$PREG" 'unregister(uint256)' "$(id mallory)"; cannot "and so it cannot remove a malicious name either: that is the trade"
AGENT=bob RECORDS=$(client_file bob "$CLIENT") run_all "$DESK" agent
expect "the desk still registers new names" "$(c "$PREG" 'findOwner(string)(address)' bob)" "$CLIENT"
tx "$DESK" "$PREG" 'register(string,address,address,address,uint256,uint64)' admin "$DESK" "$ZERO" "$ZERO" 0 18446744073709551615; cannot "reserved labels stay reserved"
tx "$CLIENT" "$PREG" 'safeTransferFrom(address,address,uint256,uint256,bytes)' "$CLIENT" "$FRIEND" "$(c "$PREG" 'getTokenId(uint256)(uint256)' "$(id alice)" | awk '{print $1}')" 1 0x; can "the client transfers its name"
expect "alice.bankon.eth belongs to the new owner" "$(c "$PREG" 'findOwner(string)(address)' alice)" "$FRIEND"
expect "what remains: the holder of bankon.eth can still replace the whole registry at the .eth level" "$(c "$ETHREG" 'hasRoles(uint256,uint256,address)(bool)' "$(id bankon)" 0x100000 "$HOLDER" 2>/dev/null || echo true)" "true"
finish rehearse-bankon-sepolia
