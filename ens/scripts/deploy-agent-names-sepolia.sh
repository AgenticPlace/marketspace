#!/usr/bin/env bash
# deploy-agent-names-sepolia.sh: deploys AgentNames (ens/contracts/src/agent_names.sol) on Sepolia for agenticplace.eth
# (the default), or for another parent the agent holds there:
#   PARENT=bankon.eth REG=0xA1b0…530c TERM=3153600000 ens/scripts/deploy-agent-names-sepolia.sh   the test copy of bankon.eth, 100 years
# REG is the parent's own registry (ETHRegistry.getSubregistry(label)); TERM is how long a name is registered for, in seconds.
# and opens it. Signed with agent-8004's keystore; the password comes from the vault through keycreator/with-password.sh
# and is never printed. Testnet only.
#   ens/scripts/deploy-agent-names-sepolia.sh            deploy and set up
#   AN=0x... ens/scripts/deploy-agent-names-sepolia.sh   set up an existing deployment
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$ROOT"
RPC=${SEPOLIA_RPC:-https://ethereum-sepolia-rpc.publicnode.com}; KS=bankon-vault/keystore/agent-8004
AGENT=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0
PARENT=${PARENT:-agenticplace.eth}; REG=${REG:-0x4191e5AbE53c9d8f93276c7834e3b37A3AD0eCa2}; TERM=${TERM:-31536000}
FACTORY=$(jq -r .verifiableFactory ens/config/sepolia.json); IMPL=$(jq -r .permissionedResolverImpl ens/config/sepolia.json)
PDNS=$(python3 -c 'import sys; print("0x"+"".join("%02x"%len(l)+l.encode().hex() for l in sys.argv[1].split("."))+"00")' "$PARENT")
PRICES='[5000000000000000,2500000000000000,1000000000000000,500000000000000,250000000000000,200000000000000,150000000000000,100000000000000,50000000000000]'
RESERVED='[www,admin,root,mail,api,app,ens,eth,agenticplace,bankon,support,help,security,official,wallet]'
[[ $(cast chain-id --rpc-url "$RPC") == 11155111 ]] || { echo "not Sepolia" >&2; exit 1; }
send() { keycreator/with-password.sh agent-8004 -- cast send --rpc-url "$RPC" --keystore "$ROOT/$KS" --password-file {PW} --json "$@" | jq -r '"\(.status) \(.transactionHash) gas \(.gasUsed)"'; }
if [[ -z ${AN:-} ]]; then
  (cd ens/contracts && forge build --offline >/dev/null)
  CODE=$(jq -r .bytecode.object ens/contracts/out/agent_names.sol/AgentNames.json)
  ARGS=$(cast abi-encode 'c(address,address,address,bytes,uint64,address)' "$REG" "$FACTORY" "$IMPL" "$PDNS" "$TERM" "$AGENT")
  rc=$(keycreator/with-password.sh agent-8004 -- cast send --rpc-url "$RPC" --keystore "$ROOT/$KS" --password-file {PW} --json --create "$CODE${ARGS#0x}")
  AN=$(jq -r .contractAddress <<<"$rc"); echo "deploy    $(jq -r '"\(.status) \(.transactionHash) gas \(.gasUsed)"' <<<"$rc")"
fi
echo "AgentNames $AN"
echo "prices    $(send "$AN" 'setPrices(uint256[9])' "$PRICES")"
echo "payee     $(send "$AN" 'setPayee(address)' "$AGENT")"
echo "reserved  $(send "$AN" 'reserve(string[],bool)' "$RESERVED" true)"
echo "role      $(send "$REG" 'grantRootRoles(uint256,address)' 1 "$AN")"
echo "open      $(send "$AN" 'setOpen(bool)' true)"
echo "quote(trader7): $(cast call --rpc-url "$RPC" "$AN" 'quote(string)(bool,uint256,bool,bool,bool,bool)' trader7 | tr '\n' ' ')"
