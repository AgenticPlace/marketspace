#!/usr/bin/env bash
# deploy-testnet.sh: put Create3d and the iNFT4 suite on Hedera testnet (296), signed by the agent's keystore.
#
#   hedera/scripts/deploy-testnet.sh            # preflight only: read-only, opens no keystore and no password
#   hedera/scripts/deploy-testnet.sh --broadcast
#
# Signer: bankon-vault/keystore/agent-8004 (encrypted). Its password is a file alongside or, for a keycreator --agent
#         key, comes from the BANKON vault into a 0600 temp file that is shredded on exit. No key in the environment.
#         The preflight needs only the public address file bankon-vault/agent-8004.address; --broadcast opens the
#         keystore and refuses to go on unless it holds that same address.
# OVERLORD: bankon.eth. Every role is handed to it, and stage 7 proves the deployer kept nothing.
# ORACLE:   bankon-vault/oracle-0ac1e.address, a separate signer, as the script requires.
# Salts:    testnet-only labels, so testnet addresses never look like the mainnet vanity set.
# ERC-6551: the canonical registry is absent on Hedera (docs/project/ARCHITECTURE.md:61), so the suite brings its own
#           ERC6551Registry + iNFTAccount implementation, through Create3d.
# Re-runs:  an address that already holds code cannot be deployed to again. The preflight reports each one, and
#           --broadcast stops before signing when any of the five is occupied. The live run is hedera/deployments/296.json.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
VAULT=${VAULT:-$ROOT/bankon-vault}
SIGNER=${SIGNER:-agent-8004}
KS="$VAULT/keystore/$SIGNER"; PW="$VAULT/$SIGNER.password"
RPC=${HEDERA_RPC_URL:-https://testnet.hashio.io/api}
NICK=0x4e59b44847b379578588920cA78FbF26c0B4956C
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
LABELS=(agenticplace.hedera-testnet.inft7857.v1 agenticplace.hedera-testnet.thot.v1 agenticplace.hedera-testnet.agency.v1
        agenticplace.hedera-testnet.erc6551registry.v1 agenticplace.hedera-testnet.inftaccount.v1)
[[ -f "$VAULT/$SIGNER.address" ]] || { echo "missing $VAULT/$SIGNER.address (run keycreator)"; exit 1; }
ME=$(cat "$VAULT/$SIGNER.address")
ORACLE=$(cat "$VAULT/oracle-0ac1e.address")

echo "== preflight (read-only)"
CID=$(cast chain-id --rpc-url "$RPC"); echo "chain id      $CID"; [[ $CID == 296 ]] || { echo "not Hedera testnet"; exit 1; }
echo "signer        $SIGNER $ME"
echo "balance       $(cast balance "$ME" --rpc-url "$RPC" --ether) HBAR"
echo "oracle        $ORACLE"
echo "overlord      $BANKON (bankon.eth)"
[[ $(cast code $NICK --rpc-url "$RPC") != 0x ]] && echo "nick proxy    present" || { echo "nick proxy absent"; exit 1; }
FCODE=$(cast code $FACTORY --rpc-url "$RPC"); [[ $FCODE != 0x ]] && echo "create3d      present" || echo "create3d      ABSENT (will be placed)"
OCCUPIED=0
if [[ $FCODE != 0x ]]; then
  for L in "${LABELS[@]}"; do
    A=$(cast call $FACTORY 'addressOf(address,bytes32)(address)' "$ME" "$(cast keccak "$L")" --rpc-url "$RPC")
    if [[ $(cast code "$A" --rpc-url "$RPC") != 0x ]]; then S=OCCUPIED; OCCUPIED=$((OCCUPIED+1)); else S=free; fi
    echo "predict       $L -> $A ($S)"
  done
fi
if (( OCCUPIED > 0 )); then
  echo "deployed      $OCCUPIED of ${#LABELS[@]} addresses already hold code for this signer (the live run: hedera/deployments/296.json)"
  [[ "${1:-}" == "--broadcast" ]] && { echo "refused: nothing is signed while an address is occupied. A new deploy needs new salt labels (…v2)"; exit 1; }
  echo "preflight done; there is nothing to deploy with these labels"; exit 0
fi
[[ "${1:-}" == "--broadcast" ]] || { echo "preflight done; re-run with --broadcast to deploy"; exit 0; }

[[ -f "$KS" ]] || { echo "missing keystore $KS (run keycreator)"; exit 1; }
if [[ ! -f "$PW" ]]; then
  export BANKON_VAULT_DIR=${BANKON_VAULT_DIR:-$VAULT/store} BANKON_DATA_DIR=${BANKON_DATA_DIR:-$VAULT/data}
  PWD_TMP=$(mktemp -d); chmod 700 "$PWD_TMP"; trap 'shred -u "$PWD_TMP/pw" 2>/dev/null; rmdir "$PWD_TMP"' EXIT
  "$ROOT/vault/.venv/bin/python" "$ROOT/vault/agentvault.py" password-to --agent "$SIGNER" --out "$PWD_TMP/pw" \
    || { echo "no password file $PW and no vault entry $SIGNER:keystore_password"; exit 1; }
  PW="$PWD_TMP/pw"; echo "signer password: from the BANKON vault (temp file, shredded on exit)"
fi
WALLET=(--keystore "$KS" --password-file "$PW")
KSADDR=$(cast wallet address "${WALLET[@]}")
[[ "${KSADDR,,}" == "${ME,,}" ]] || { echo "keystore $KS holds $KSADDR, not $ME from $SIGNER.address"; exit 1; }

if [[ $FCODE == 0x ]]; then
  echo "== place Create3d via Nick's proxy"
  INIT=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["bytecode"])' "$ROOT/contracts/artifacts/create3d/Create3d.json")
  cast send $NICK "$(cast keccak deltaverse.create3d.v1)${INIT#0x}" "${WALLET[@]}" --rpc-url "$RPC"
  # The relay can answer with no code for a few seconds after the receipt, so retry.
  for i in $(seq 1 20); do [[ $(cast code $FACTORY --rpc-url "$RPC") != 0x ]] && break; sleep 3; done
  [[ $(cast code $FACTORY --rpc-url "$RPC") != 0x ]] || { echo "Create3d did not land at $FACTORY"; exit 1; }
fi

echo "== deploy the suite"
cd "$ROOT/contracts/inft4"
env -u DEPLOYER_PRIVATE_KEY \
  EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$ORACLE" RECEIPT_STAGE=hedera-testnet \
  INFT_SALT="${LABELS[0]}" THOT_SALT="${LABELS[1]}" AGENCY_SALT="${LABELS[2]}" \
  ERC6551_REGISTRY_SALT="${LABELS[3]}" INFT_ACCOUNT_SALT="${LABELS[4]}" \
  forge script script/DeployINFT4.s.sol --rpc-url "$RPC" --broadcast --slow --skip test "${WALLET[@]}" --sender "$ME"
echo "receipt: contracts/inft4/deployments/296/hedera-testnet.json (copy to hedera/deployments/296.json)"
