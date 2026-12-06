#!/usr/bin/env bash
# deploy-escrow-base-sepolia.sh: NameEscrow and mintPAI on Base Sepolia (84532), beside the live PAI, CreditWell and
# swapPAI. Signed with agent-8004's keystore; the password comes from the vault through keycreator/with-password.sh.
# The approver is the wallet bankon.eth resolves to, so only that wallet can accept or reject a request.
#
#   ens/scripts/deploy-escrow-base-sepolia.sh            dry: prints what it would do
#   ens/scripts/deploy-escrow-base-sepolia.sh --broadcast
# A contract already deployed is skipped: addresses are kept in ens/deployments/84532.json.
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd); cd "$ROOT"
RPC=${BASE_SEPOLIA_RPC_URL:-https://sepolia.base.org}
[[ $(cast chain-id --rpc-url "$RPC") == 84532 ]] || { echo "error: not Base Sepolia" >&2; exit 1; }
B=bridge/drawbridge/deployments/testnet.json OUT=ens/deployments/84532.json KS=bankon-vault/keystore/agent-8004
addr() { jq -r --arg k "$1" '.chains["84532"].contracts[$k].address' $B; }
PAI=$(addr PAI) WELL=$(addr CreditWell) SWAP=$(addr swapPAI)
APPROVER=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 E=000000000000000000
PRICES="[100$E,50$E,20$E,10$E,5$E,4$E,3$E,2$E,1$E]"   # 1-3, 4, 5, 6, 7, 8, 9, 10, 11 or more characters, in PAI
BROADCAST=0; [[ ${1:-} == --broadcast ]] && BROADCAST=1
[[ -f $OUT ]] || echo '{}' > $OUT
have() { jq -r --arg k "$1" '.[$k] // empty' $OUT; }
keep() { local t; t=$(mktemp); jq --arg k "$1" --arg v "$2" '.[$k]=$v' $OUT > "$t" && mv "$t" $OUT; }
deploy() { # key contract args...
  local key=$1 path=$2; shift 2
  local a; a=$(have "$key"); if [[ -n $a ]]; then echo "have   $key $a"; return; fi
  if ((!BROADCAST)); then echo "would  deploy $key ($path) with: $*"; return; fi
  a=$(cd ens/contracts && "$ROOT/keycreator/with-password.sh" agent-8004 -- forge create "$path" --rpc-url "$RPC" --keystore "$ROOT/$KS" --password-file {PW} \
        --broadcast --json --constructor-args "$@" | jq -r '.deployedTo, .transactionHash' | paste -sd' ')
  [[ $a == 0x* ]] || { echo "error: $key was not deployed" >&2; exit 1; }
  keep "$key" "${a%% *}"; keep "$key.tx" "${a##* }"; echo "sent   $key ${a%% *} (tx ${a##* })"
}
for c in "$PAI" "$WELL" "$SWAP"; do [[ $(cast code --rpc-url "$RPC" "$c") != 0x ]] || { echo "error: no contract at $c" >&2; exit 1; }; done
deploy NameEscrow src/name_escrow.sol:NameEscrow "$PAI" bankon.eth "$APPROVER" "$PRICES"
ESC=$(have NameEscrow)
deploy mintPAI src/mint_pai.sol:mintPAI "${ESC:-0x0000000000000000000000000000000000000000}" "$WELL" "$SWAP"
((BROADCAST)) || { echo "dry run: nothing was sent"; exit 0; }
keep chainId 84532; keep PAI "$PAI"; keep approver "$APPROVER"
c() { cast call --rpc-url "$RPC" "$@"; }
echo "check  approver $(c "$ESC" 'approver()(address)')  payee $(c "$ESC" 'payee()(address)')  parent $(c "$ESC" 'PARENT()(string)')"
for l in abc abcd abcde abcdef abcdefg abcdefgh abcdefghi abcdefghij abcdefghijk; do echo "check  ${#l} characters cost $(c "$ESC" 'price(string)(uint256)' $l | awk '{print $1}') PAI units"; done
