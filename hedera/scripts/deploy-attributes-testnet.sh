#!/usr/bin/env bash
# deploy-attributes-testnet.sh: iNFTEvolution, dNFTEvolution and iNFTAttributes beside the iNFT suite on Hedera
# testnet (296), then agent-8004's own iNFT #1 evolves once, receives its evolution dNFT, and names its attributes.
# Signed with agent-8004's keystore; the password comes from the vault through keycreator/with-password.sh.
#
#   hedera/scripts/deploy-attributes-testnet.sh            dry: prints what it would do
#   hedera/scripts/deploy-attributes-testnet.sh --broadcast
# Steps already done are skipped: addresses are kept in hedera/deployments/296-attributes.json.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$ROOT"
RPC=${HEDERA_RPC_URL:-https://testnet.hashio.io/api}
[[ $(cast chain-id --rpc-url "$RPC") == 296 ]] || { echo "error: not Hedera testnet" >&2; exit 1; }
S=hedera/deployments/296.json OUT=hedera/deployments/296-attributes.json
INFT=$(jq -r .iNFT_7857 $S) THOT=$(jq -r .THOT_v1 $S) REG=$(jq -r .ERC6551Registry $S) IMPL=$(jq -r .iNFTAccount $S)
AGENT=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0 TOKEN=1 KS=bankon-vault/keystore/agent-8004
BROADCAST=0; [[ ${1:-} == --broadcast ]] && BROADCAST=1
[[ -f $OUT ]] || echo '{}' > $OUT
have() { jq -r --arg k "$1" '.[$k] // empty' $OUT; }
keep() { local t; t=$(mktemp); jq --arg k "$1" --arg v "$2" '.[$k]=$v' $OUT > "$t" && mv "$t" $OUT; }
c() { cast call --rpc-url "$RPC" "$@"; }
deploy() { # key contract args...
  local key=$1 path=$2; shift 2
  local a; a=$(have "$key"); if [[ -n $a ]]; then echo "have   $key $a"; return; fi
  if ((!BROADCAST)); then echo "would  deploy $key ($path) with: $*"; return; fi
  a=$(cd contracts/inft4 && "$ROOT/keycreator/with-password.sh" agent-8004 -- forge create "$path" --rpc-url "$RPC" --keystore "$ROOT/$KS" --password-file {PW} \
        --broadcast --json --constructor-args "$@" | jq -r '.deployedTo, .transactionHash' | paste -sd' ')
  [[ $a == 0x* ]] || { echo "error: $key was not deployed" >&2; exit 1; }
  keep "$key" "${a%% *}"; keep "$key.tx" "${a##* }"; echo "sent   $key ${a%% *} (tx ${a##* })"
}
send() { # label key to sig args...
  local label=$1 key=$2 to=$3; shift 3
  if [[ -n $(have "$key") ]]; then echo "have   $label"; return; fi
  if ((!BROADCAST)); then echo "would  send $label"; return; fi
  cast call --rpc-url "$RPC" --from "$AGENT" "$to" "$@" >/dev/null || { echo "error: $label would revert" >&2; exit 1; }
  local tx; tx=$(keycreator/with-password.sh agent-8004 -- cast send "$to" "$@" --rpc-url "$RPC" --keystore "$KS" --password-file {PW} --json | jq -r 'select(.status=="0x1") | .transactionHash')
  [[ $tx == 0x* ]] || { echo "error: $label failed" >&2; exit 1; }
  keep "$key" "$tx"; echo "sent   $label (tx $tx)"
}

[[ $(c "$INFT" 'ownerOf(uint256)(address)' $TOKEN) == "$AGENT" ]] || { echo "error: agent-8004 does not hold iNFT #$TOKEN" >&2; exit 1; }
deploy iNFTEvolution  src/iNFTEvolution.sol:iNFTEvolution   "$INFT" "$THOT" "$REG" "$IMPL"
EVO=$(have iNFTEvolution)
deploy dNFTEvolution  src/dNFTEvolution.sol:dNFTEvolution   "$INFT" "${EVO:-0x0000000000000000000000000000000000000000}"
deploy iNFTAttributes src/iNFTAttributes.sol:iNFTAttributes "$INFT" "$THOT" "$REG" "$IMPL" "$(cast to-bytes32 0)" "${EVO:-0x0000000000000000000000000000000000000000}"
DNFT=$(have dNFTEvolution) ATTR=$(have iNFTAttributes)
((BROADCAST)) || { echo "dry run: nothing was sent"; exit 0; }
ACCT=$(c "$ATTR" 'accountOf(uint256)(address)' $TOKEN); keep account "$ACCT"

# The agent's first evolution: what it is now is its published agent-context (the ENS record of the same text).
CTX=ens/agents/agent-8004.context.md
ROOTHASH=$(cast keccak "0x$(xxd -p $CTX | tr -d '\n')")
URI=https://raw.githubusercontent.com/AgenticPlace/marketspace/main/$CTX
send "evolve iNFT #$TOKEN to version 1 (content root = keccak256 of $CTX)" evolve.tx "$EVO" \
  'evolve(uint256,(bytes32,string,bytes32,uint256,bytes32),uint256,bytes)' $TOKEN "($ROOTHASH,$URI,$(cast to-bytes32 0),0,$(cast to-bytes32 0))" 0 0x
keep evolve.contentRoot "$ROOTHASH"
send "mint the evolution dNFT of iNFT #$TOKEN to its account" dnft.mint.tx "$DNFT" 'mint(uint256)' $TOKEN
SET='set(uint256,string,uint8,address,uint256,bytes)' Z=0x0000000000000000000000000000000000000000
send "attribute ens = agent-8004.agenticplace.eth" attr.ens.tx "$ATTR" "$SET" $TOKEN ens 1 $Z 0 "$(cast from-utf8 agent-8004.agenticplace.eth)"
send "attribute evolution = the dNFT its account holds" attr.evolution.tx "$ATTR" "$SET" $TOKEN evolution 3 "$DNFT" $TOKEN 0x
send "attribute context-v1 = version 1" attr.version.tx "$ATTR" "$SET" $TOKEN context-v1 6 $Z 1 0x

# An owned contract: the iNFT's account deploys a small Ownable contract (it is the owner) and the agent names it.
CODE=$(jq -r .bytecode.object contracts/inft4/out/iNFTAttributes_suite.t.sol/SelfOwnedCollection.json)
SALT=$(cast keccak "agent-8004/collection/1")
if [[ -z $(have owned) ]]; then
  OWNED=$(cast call --rpc-url "$RPC" --from "$AGENT" "$ACCT" 'deployContract(bytes32,bytes,uint256)(address)' "$SALT" "$CODE" 0)
  send "the iNFT's account deploys a contract it owns" owned.tx "$ACCT" 'deployContract(bytes32,bytes,uint256)' "$SALT" "$CODE" 0
  keep owned "$OWNED"
fi
OWNED=$(have owned)
send "attribute collection = the contract its account owns" attr.owned.tx "$ATTR" "$SET" $TOKEN collection 5 "$OWNED" 0 0x

echo; echo "# read back"
for k in ens evolution context-v1 collection; do echo "has($TOKEN, $k) = $(c "$ATTR" 'has(uint256,string)(bool)' $TOKEN "$k")"; done
echo "ens value        = $(c "$ATTR" 'get(uint256,string)(bool,(uint8,address,uint256,uint40,address,bytes),bytes)' $TOKEN ens | tail -1 | xargs cast to-utf8 2>/dev/null || true)"
echo "version          = $(c "$EVO" 'versionCount(uint256)(uint256)' $TOKEN)"
echo "dNFT owner       = $(c "$DNFT" 'ownerOf(uint256)(address)' $TOKEN) (account $ACCT)"
echo "owned.owner()    = $(c "$OWNED" 'owner()(address)')"
echo "iNFT #$TOKEN owner  = $(c "$INFT" 'ownerOf(uint256)(address)' $TOKEN)"
