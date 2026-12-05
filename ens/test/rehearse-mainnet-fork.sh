#!/usr/bin/env bash
# rehearse-mainnet-fork.sh: bankon.eth moved to ENSv2 and agent-8004.bankon.eth created, on a local anvil fork of
# Ethereum mainnet.
#
#   flock <heavy.lock> ens/test/rehearse-mainnet-fork.sh
#
# Nothing is sent to mainnet and no key is used. The holder of bankon.eth is impersonated on the fork, and the
# transactions sent there are exactly the `to:` and `calldata:` that agentens.sh prints in its dry-run mode.
#
#   MAINNET_RPC  upstream to fork (default https://ethereum-rpc.publicnode.com), read-only
#   PORT         local anvil port (default 8572)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1
PORT=${PORT:-8572}
export NAME=bankon.eth CONFIG=$HERE/../config/mainnet.json
OUTSIDER=0x000000000000000000000000000000000000dEaD
OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
. "$HERE/lib-fork.sh"

UR=$(jq -r .universalResolver "$CONFIG")
WRAPPER=$(jq -r .v1.nameWrapper "$CONFIG")
ETHREG=$(c "$(c "$(c "$UR" 'implementation()(address)')" 'ROOT_REGISTRY()(address)')" 'getSubregistry(string)(address)' eth)
NODE=$(cast namehash "$NAME")
HOLDER=$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$NODE")
EXPIRY=$(c "$ETHREG" 'getExpiry(uint256)(uint64)' "$(cast keccak bankon)" | awk '{print $1}')
echo "# $NAME: NameWrapper holder $HOLDER, reserved ENSv2 expiry $EXPIRY ($(date -u -d "@$EXPIRY" +%F))"
impersonate "$HOLDER" "$OUTSIDER"
addr60() { local r; r=$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$(python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1")" \
  "$(cast calldata 'addr(bytes32)' "$(cast namehash "$1")")" 2>/dev/null | head -1) || true; [[ -z $r ]] || cast abi-decode 'f()(address)' "$r"; }
primary() { c "$UR" 'reverse(bytes,uint256)(string,address,address)' "$1" 60 2>/dev/null | head -1 | tr -d '"'; }

echo; echo "## 0. before: bankon.eth is an unmigrated ENSv1 name"
expect "ENSv2 has no owner for bankon.eth (the slot is reserved)" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$ZERO"
expect "bankon.eth resolves to the OVERLORD address through the v1 mirror" "$(addr60 bankon.eth)" "$OVERLORD"
expect "the OVERLORD address has bankon.eth as its primary name" "$(primary "$OVERLORD")" "bankon.eth"
would_succeed "$OUTSIDER" parent && bad "an outsider could start the migration" || ok "an account that does not hold the name gets no migration step that succeeds"

echo; echo "## 1. the holder migrates bankon.eth to ENSv2 (parent, with the name's own records)"
export PARENT_RECORDS=$HERE/../agents/mainnet/bankon.eth.json
run_all "$HOLDER" parent
expect "the migration takes 4 transactions (resolver, subname registry, token transfer, setParent)" "$SENT" 4
GAS_PARENT=$GAS
expect "ENSv2 owner of bankon.eth is the holder" "$(c "$ETHREG" 'findOwner(string)(address)' bankon)" "$HOLDER"
expect "the expiry is unchanged" "$(c "$ETHREG" 'getExpiry(uint256)(uint64)' "$(cast keccak bankon)" | awk '{print $1}')" "$EXPIRY"
expect "the NameWrapper no longer holds the name for the holder" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$NODE")" "$ZERO"
expect "bankon.eth still resolves to the OVERLORD address, now from its ENSv2 resolver" "$(addr60 bankon.eth)" "$OVERLORD"
expect "the avatar record was carried over" "$(text bankon.eth avatar)" "$(jq -r .texts.avatar "$PARENT_RECORDS")"
expect "com.twitter was carried over" "$(text bankon.eth com.twitter)" "$(jq -r '.texts["com.twitter"]' "$PARENT_RECORDS")"
expect "the OVERLORD address still has bankon.eth as its primary name" "$(primary "$OVERLORD")" "bankon.eth"
PREG=$(c "$ETHREG" 'getSubregistry(string)(address)' bankon)
[[ $PREG != "$ZERO" ]] && ok "bankon.eth has a subname registry $PREG" || bad "no subname registry"
run_all "$HOLDER" parent; expect "a second run of parent sends nothing" "$SENT" 0
unset PARENT_RECORDS

echo; echo "## 2. the holder creates agent-8004.bankon.eth"
export AGENT=agent-8004 RECORDS=$HERE/../agents/mainnet/agent-8004.json
G0=$GAS
run_all "$HOLDER" agent 2>/dev/null
expect "the spawn takes 3 transactions" "$SENT" 3
GAS_AGENT=$((GAS - G0))
expect "agent-8004.bankon.eth is owned by the owner in its records file" "$(c "$PREG" 'findOwner(string)(address)' agent-8004)" "$(jq -r .owner "$RECORDS")"
expect "agent-endpoint[mcp] resolves through the Universal Resolver" "$(text agent-8004.bankon.eth 'agent-endpoint[mcp]')" "$(jq -r .endpoints.mcp "$RECORDS")"
expect "agent-8004.bankon.eth resolves to the agent's address" "$(addr60 agent-8004.bankon.eth)" "$(jq -r '.addresses[0].address' "$RECORDS")"
V=$("$TOOL" verify 2>/dev/null)
grep -q '\[222\] = "1"  -> verified' <<<"$V" && ok "verify: the ENSIP-25 record for agentId 222 is set" || bad "verify: ENSIP-25 record missing"
grep -q "payment-preference: 0x0001000002012800" <<<"$V" && ok "verify: ENSIP-31 payment preference" || bad "verify: payment-preference missing"
grep -qE "^accounts\[296\]: (<empty>|0x)$" <<<"$V" && ok "verify: no ENSIP-28 account is published while the consents are unsigned" || bad "verify: accounts[296] is not empty"

echo; echo "## 3. minting as a service, and prune"
impersonate "$OVERLORD"
run_all "$HOLDER" service-grant --service "$OVERLORD"; expect "the grant is one transaction" "$SENT" 1
mkdir -p "$TMP/agents"
jq --arg o "$OVERLORD" '.label = "agent-3" | .owner = $o | .signer = $o | .addresses[0].address = $o' "$HERE/../agents/agent-2.json" >"$TMP/agents/agent-3.json"
cp "$HERE/../agents/agent-2.context.md" "$TMP/agents/"
export AGENT=agent-3 RECORDS=$TMP/agents/agent-3.json
run_all "$OVERLORD" agent; expect "the service account spawns agent-3.bankon.eth in 3 transactions" "$SENT" 3
expect "agent-3.bankon.eth resolves" "$(text agent-3.bankon.eth 'agent-endpoint[web]')" "$(jq -r .endpoints.web "$RECORDS")"
send_first "$OVERLORD" prune >/dev/null && ok "the service account pruned agent-3" || bad "prune by the service failed"
expect "agent-3 has no owner after the prune" "$(c "$PREG" 'findOwner(string)(address)' agent-3)" "$ZERO"

GP=$(cast gas-price --rpc-url "$UPSTREAM")
echo; echo "# gas: migration of bankon.eth $GAS_PARENT, agent-8004.bankon.eth $GAS_AGENT"
echo "# at the gas price read from mainnet now ($(cast to-unit "$GP" gwei) gwei): $(cast to-unit $((GAS_PARENT * GP)) ether) ETH and $(cast to-unit $((GAS_AGENT * GP)) ether) ETH"
finish rehearse-mainnet-fork
