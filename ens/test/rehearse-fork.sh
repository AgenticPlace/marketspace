#!/usr/bin/env bash
# rehearse-fork.sh: the spawn, prune and minting-service flows, rehearsed on a local anvil fork of Sepolia.
#
#   flock <heavy.lock> ens/test/rehearse-fork.sh
#
# Nothing is sent to Sepolia and no key is used. agentens.sh runs in its dry-run mode against the fork; this script
# takes the `to:` and `calldata:` it prints and sends exactly those bytes on the fork from an impersonated account.
# So what is rehearsed is the calldata the operator would sign.
#
#   SEPOLIA_RPC  upstream to fork (default https://ethereum-sepolia-rpc.publicnode.com), read-only
#   PORT         local anvil port (default 8571)
#   NAME         parent name (default agenticplace.eth)
#   OPERATOR     the account that holds NAME (default: read from the .eth registry)
#   SERVICE      the account rehearsed as the minting service (default 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
SEPOLIA_RPC=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com}
PORT=${PORT:-8571}
export NAME=${NAME:-agenticplace.eth}
SERVICE=${SERVICE:-0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169}
OUTSIDER=0x000000000000000000000000000000000000dEaD
UPSTREAM=$SEPOLIA_RPC CHAIN_ID=11155111
export CONFIG=$HERE/../config/sepolia.json
. "$HERE/lib-fork.sh"

UR=$(jq -r .universalResolver "$HERE/../config/sepolia.json")
ETHREG=$(c "$(c "$(c "$UR" 'implementation()(address)')" 'ROOT_REGISTRY()(address)')" 'getSubregistry(string)(address)' eth)
PLABEL=${NAME%.eth}
OPERATOR=${OPERATOR:-$(c "$ETHREG" 'findOwner(string)(address)' "$PLABEL")}
PREG=$(c "$ETHREG" 'getSubregistry(string)(address)' "$PLABEL")
[[ $OPERATOR != "$ZERO" && $PREG != "$ZERO" ]] || { echo "error: $NAME is not registered with a subname registry" >&2; exit 1; }
echo "# $NAME: holder $OPERATOR, subname registry $PREG, service $SERVICE"

impersonate "$OPERATOR" "$SERVICE" "$OUTSIDER"

echo; echo "## 1. spawn agent-2.$NAME (holder signs)"
export AGENT=agent-2
unset RECORDS
expect "agent-2 is not registered before the spawn" "$(c "$PREG" 'findOwner(string)(address)' agent-2)" "$ZERO"
run_all "$OPERATOR" agent
expect "the spawn takes 3 transactions" "$SENT" 3
expect "agent-2 is owned by the owner in its records file" "$(c "$PREG" 'findOwner(string)(address)' agent-2)" "$(jq -r .owner "$HERE/../agents/agent-2.json")"
RES2=$(c "$PREG" 'getResolver(string)(address)' agent-2)
RES8004=$(c "$PREG" 'getResolver(string)(address)' agent-8004)
[[ $RES2 != "$ZERO" && ${RES2,,} != "${RES8004,,}" ]] && ok "agent-2 has its own resolver $RES2 (agent-8004 keeps $RES8004)" || bad "agent-2 resolver $RES2 vs agent-8004 $RES8004"
expect "agent-endpoint[web] resolves through the Universal Resolver" "$(text "agent-2.$NAME" 'agent-endpoint[web]')" "$(jq -r .endpoints.web "$HERE/../agents/agent-2.json")"
V=$("$TOOL" verify 2>&1)
grep -q "payment-preference: 0x0001000002012800" <<<"$V" && ok "verify reads the ENSIP-31 payment preference (HBAR on 296)" || bad "verify: payment-preference missing"
grep -q "agent-context: \"# agent-2" <<<"$V" && ok "verify reads the ENSIP-26 agent-context" || bad "verify: agent-context missing"
V=$(AGENT=agent-8004 "$TOOL" verify 2>&1)
grep -q '\[222\] = "1"  -> verified' <<<"$V" && ok "agent-8004's ENSIP-25 record is untouched" || bad "agent-8004 ENSIP-25 record changed"
run_all "$OPERATOR" agent; expect "a second run of the spawn sends nothing" "$SENT" 0

echo; echo "## 2. prune agent-2.$NAME (holder signs)"
would_succeed "$OUTSIDER" prune && bad "an outsider could prune agent-2" || ok "an account without roles cannot prune agent-2"
send_first "$OPERATOR" prune && ok "prune sent" || bad "prune failed"
expect "agent-2 has no owner after the prune" "$(c "$PREG" 'findOwner(string)(address)' agent-2)" "$ZERO"
expect "agent-2's endpoint no longer resolves" "$(text "agent-2.$NAME" 'agent-endpoint[web]')" ""
expect "agent-8004 still resolves" "$(text "agent-8004.$NAME" 'agent-endpoint[web]')" "$(jq -r .endpoints.web "$HERE/../agents/agent-8004.json")"

echo; echo "## 3. spawn agent-2 again after the prune"
run_all "$OPERATOR" agent
[[ $SENT -ge 1 ]] && ok "the second spawn sent $SENT transaction(s) (the resolver from the first spawn is reused)" || bad "the second spawn sent nothing"
expect "agent-2 resolves again" "$(text "agent-2.$NAME" 'agent-endpoint[web]')" "$(jq -r .endpoints.web "$HERE/../agents/agent-2.json")"
send_first "$OPERATOR" prune >/dev/null && ok "pruned again" || bad "second prune failed"

echo; echo "## 4. minting as a service: the holder lets $SERVICE mint and prune subnames"
mkdir -p "$TMP/agents"
jq --arg o "$SERVICE" '.label = "agent-3" | .owner = $o | .signer = $o | .addresses[0].address = $o' "$HERE/../agents/agent-2.json" >"$TMP/agents/agent-3.json"
cp "$HERE/../agents/agent-2.context.md" "$TMP/agents/agent-2.context.md"
export AGENT=agent-3 RECORDS=$TMP/agents/agent-3.json
would_succeed "$SERVICE" service-grant --service "$SERVICE" && bad "the service could grant itself the roles" || ok "the service cannot grant itself the roles"
# the service deploys the customer's resolver first (anyone may), so its first role-gated step is the registration
send_first "$SERVICE" agent >/dev/null && ok "the service deployed agent-3's resolver" || bad "resolver deployment by the service failed"
would_succeed "$SERVICE" agent && bad "the service could register before the grant" || ok "before the grant, the service cannot register agent-3"
status_has "all of serviceRoleBitmap 0x1001: false" && ok "service-status reports no roles before the grant" || bad "service-status before the grant"
run_all "$OPERATOR" service-grant --service "$SERVICE"; expect "the grant is one transaction, and idempotent" "$SENT" 1
status_has "all of serviceRoleBitmap 0x1001: true" && ok "service-status reports the roles after the grant" || bad "service-status after the grant"
status_has "ROLE_REGISTRAR_ADMIN: false" && ok "the service holds no admin role" || bad "the service holds an admin role"
run_all "$SERVICE" agent; expect "the service finishes the spawn of agent-3 (register, delegate)" "$SENT" 2
expect "agent-3 is owned by the customer address" "$(c "$PREG" 'findOwner(string)(address)' agent-3)" "$SERVICE"
expect "agent-3 resolves through the Universal Resolver" "$(text "agent-3.$NAME" 'agent-endpoint[web]')" "$(jq -r .endpoints.web "$RECORDS")"
would_succeed "$SERVICE" service-grant --service "$OUTSIDER" && bad "the service could pass its roles on" || ok "the service cannot pass its roles on"
D=$(cast calldata 'setParent(address,string)' "$ZERO" x)
cast call --rpc-url "$FORK" --from "$SERVICE" "$PREG" "$D" >/dev/null 2>&1 && bad "the service could change the registry's parent" || ok "the service cannot change the registry's parent"
send_first "$SERVICE" prune >/dev/null && ok "the service pruned agent-3" || bad "prune by the service failed"
expect "agent-3 has no owner after the prune" "$(c "$PREG" 'findOwner(string)(address)' agent-3)" "$ZERO"

echo; echo "## 5. the holder takes the service's roles back"
send_first "$OPERATOR" service-revoke --service "$SERVICE" >/dev/null && ok "revoke sent" || bad "revoke failed"
status_has "ROLE_REGISTRAR: false" && ok "service-status reports no roles after the revoke" || bad "service-status after the revoke"
would_succeed "$SERVICE" agent && bad "the service could still register after the revoke" || ok "after the revoke, the service cannot register agent-3"

finish rehearse-fork
