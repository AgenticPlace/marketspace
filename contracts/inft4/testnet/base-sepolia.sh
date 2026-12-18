#!/usr/bin/env bash
# base-sepolia.sh: the mainnet suite with THOT v3 and THlNK, plus THOTSeal, on Base Sepolia (84532), then used.
#   testnet/base-sepolia.sh                    preflight only: reads, signs nothing
#   testnet/base-sepolia.sh --fork             the whole run on a local copy of Base Sepolia
#   testnet/base-sepolia.sh --broadcast        the real one (test coins)
# Signers come from bankon-vault keystores; each password goes from the vault into a 0600 temp file, shredded on exit.
# Custody: every role goes to bankon.eth, and stage 7 of the deploy run proves agent-8004 kept none.
# Unlike mainnet, the Agency can mint at once (DEFER_AGENCY_MINTER=0): bankon.eth does not sign here.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."; N4=$PWD; ROOT=$(cd ../.. && pwd); VAULT=$ROOT/bankon-vault; MODE=${1:-}
LIVE=${BASE_SEPOLIA_RPC:-https://sepolia.base.org}; RPC=$LIVE; TAG=${TAG:-v3.1}
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A; BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
ME=$(cat "$VAULT/agent-8004.address"); ORACLE=$(cat "$VAULT/oracle-0ac1e.address"); BUYER=$(cat "$VAULT/buyer-1.address")
[ "$(cast chain-id --rpc-url "$LIVE")" = 84532 ] || { echo "not Base Sepolia"; exit 1; }
declare -A L; for k in inft7857 thot agency erc6551registry inftaccount evolution dnft attributes thlnk registry seal; do L[$k]=agenticplace.base-sepolia.$k.$TAG; done
BUSY=0; for k in "${!L[@]}"; do a=$(cast call $FACTORY 'addressOf(address,bytes32)(address)' "$ME" "$(cast keccak "${L[$k]}")" --rpc-url "$LIVE"); c=$(cast code "$a" --rpc-url "$LIVE"); [ "$c" = 0x ] || { BUSY=$((BUSY+1)); echo "occupied: ${L[$k]} $a"; }; done
echo "agent-8004 $ME $(cast balance -e "$ME" --rpc-url "$LIVE") ETH; $BUSY of ${#L[@]} addresses occupied"
[ "$MODE" = --fork ] || [ "$MODE" = --broadcast ] || { echo "preflight done"; exit 0; }
[ $BUSY = 0 ] || { echo "refused: use another TAG"; exit 1; }
W=$(mktemp -d); chmod 700 "$W"; AP=
trap '[ -z "$AP" ] || kill $AP 2>/dev/null; shred -u "$W"/*.pw 2>/dev/null; rm -rf "$W"' EXIT
export BANKON_VAULT_DIR=$VAULT/store BANKON_DATA_DIR=$VAULT/data
for a in agent-8004 buyer-1 oracle-0ac1e; do "$ROOT/vault/.venv/bin/python" "$ROOT/vault/agentvault.py" password-to --agent $a --out "$W/$a.pw" >/dev/null; done
STAGE=base-sepolia; OUT=testnet/base-sepolia.json
if [ "$MODE" = --fork ]; then
  anvil --fork-url "$LIVE" --chain-id 84532 --port 8591 --silent --retries 10 & AP=$!; RPC=http://127.0.0.1:8591; STAGE=base-sepolia-fork; OUT=testnet/base-sepolia.fork.json
  for _ in $(seq 60); do cast chain-id --rpc-url $RPC >/dev/null 2>&1 && break; sleep 1; done
fi
j() { python3 -c "import json;d=json.load(open('config/mainnet.json'));print($1)"; }
env -u DEPLOYER_PRIVATE_KEY EXPECTED_CHAIN_ID=84532 OVERLORD=$BANKON FEE_RECIPIENT=$BANKON ORACLE="$ORACLE" RECEIPT_STAGE=$STAGE \
  TOKEN_NAME="$(j "d['token']['name']")" TOKEN_SYMBOL="$(j "d['token']['symbol']")" ROYALTY_FEE_BPS="$(j "d['token']['royaltyBps']")" \
  THOT_PLATFORM=$BANKON \
  SEAT_GAS_UNITS="$(j "d['launch']['8453']['seatGasUnits']")" CREATION_GAS_UNITS="$(j "d['launch']['8453']['creationGasUnits']")" GAS_PRICE_FLOOR_WEI="$(j "d['launch']['8453']['gasPriceFloorWei']")" \
  AGENCIES_PER_DAY="$(j "d['launch']['8453']['agenciesPerDay']")" SEAT_CAP="$(j "d['launch']['8453']['seatCap']")" DEFER_AGENCY_MINTER=0 \
  INFT_SALT="${L[inft7857]}" THOT_SALT="${L[thot]}" AGENCY_SALT="${L[agency]}" ERC6551_REGISTRY_SALT="${L[erc6551registry]}" INFT_ACCOUNT_SALT="${L[inftaccount]}" \
  EVOLUTION_SALT="${L[evolution]}" DNFT_EVOLUTION_SALT="${L[dnft]}" ATTRIBUTES_SALT="${L[attributes]}" THLNK_SALT="${L[thlnk]}" COMMITMENT_REGISTRY_SALT="${L[registry]}" \
  forge script script/DeployINFT4.s.sol --rpc-url "$RPC" --broadcast --slow --skip test --keystore "$VAULT/keystore/agent-8004" --password-file "$W/agent-8004.pw" --sender "$ME" | grep -E "stage|Error|rror:" | cut -c1-160
RPC=$RPC FORK=$([ "$MODE" = --fork ] && echo 1 || true) PW=$W VAULT=$VAULT SEAL_LABEL="${L[seal]}" RECEIPT=deployments/84532/$STAGE.json RUN=broadcast/DeployINFT4.s.sol/84532/run-latest.json OUT=$OUT \
  "$ROOT/vault/.venv/bin/python" testnet/use.py
