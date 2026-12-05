#!/usr/bin/env bash
# rehearse-fork.sh: the Hedera testnet deploy, rehearsed against a local fork of Hedera testnet. No key, no network
# writes: anvil forks Hashio, the signer's address is impersonated (--unlocked --sender), and every transaction lands
# on the fork only. Same salts and env as deploy-testnet.sh --broadcast.
#
#   hedera/scripts/rehearse-fork.sh            # receipt -> hedera/deployments/rehearsals/296-fork-<signer>-impersonated.json
#
# Uses its own port (FORK_PORT, default 8551) and stops only the anvil it started. Never run two forge jobs at once.
# The five salted addresses hold code on Hedera testnet since the live deploy (hedera/deployments/296.json), and Create3d
# reverts on an occupied address, so a fork of the present chain can only rehearse a deploy under new salt labels.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SIGNER=${SIGNER:-agent-8004}
ME=$(cat "$ROOT/bankon-vault/$SIGNER.address")
ORACLE=$(cat "$ROOT/bankon-vault/oracle-0ac1e.address")
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
NICK=0x4e59b44847b379578588920cA78FbF26c0B4956C
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A
PORT=${FORK_PORT:-8551}; F=http://127.0.0.1:$PORT
STAGE=hedera-testnet-forkrehearsal
OUT="$ROOT/hedera/deployments/rehearsals/296-fork-$SIGNER-impersonated.json"
case $PORT in 8546|8547|8548) echo "port $PORT belongs to a long-running anvil: pick another FORK_PORT"; exit 1;; esac
ss -ltn | grep -q ":$PORT " && { echo "port $PORT is in use"; exit 1; }

anvil --fork-url "${HEDERA_RPC_URL:-https://testnet.hashio.io/api}" --port "$PORT" --chain-id 296 --silent & ANVIL=$!
trap 'kill $ANVIL 2>/dev/null' EXIT
for i in $(seq 1 60); do cast chain-id --rpc-url $F >/dev/null 2>&1 && break; sleep 1; done
echo "fork          block $(cast block-number --rpc-url $F) of Hedera testnet; signer $SIGNER $ME, $(cast balance "$ME" --rpc-url $F --ether) HBAR"
cast rpc anvil_impersonateAccount "$ME" --rpc-url $F >/dev/null

if [[ $(cast code $FACTORY --rpc-url $F) == 0x ]]; then
  INIT=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["bytecode"])' "$ROOT/contracts/artifacts/create3d/Create3d.json")
  cast send $NICK "$(cast keccak deltaverse.create3d.v1)${INIT#0x}" --from "$ME" --unlocked --rpc-url $F > /dev/null
  echo "create3d      placed via Nick's proxy on the fork, code keccak $(cast keccak "$(cast code $FACTORY --rpc-url $F)")"
fi

cd "$ROOT/contracts/inft4"
env -u DEPLOYER_PRIVATE_KEY \
  EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$ORACLE" RECEIPT_STAGE=$STAGE \
  INFT_SALT=agenticplace.hedera-testnet.inft7857.v1 THOT_SALT=agenticplace.hedera-testnet.thot.v1 AGENCY_SALT=agenticplace.hedera-testnet.agency.v1 \
  ERC6551_REGISTRY_SALT=agenticplace.hedera-testnet.erc6551registry.v1 INFT_ACCOUNT_SALT=agenticplace.hedera-testnet.inftaccount.v1 \
  forge script script/DeployINFT4.s.sol --rpc-url $F --broadcast --slow --skip test --sender "$ME" --unlocked

# The receipt is a rehearsal: move it out of deployments/ and say so in the file itself.
python3 - "deployments/296/$STAGE.json" "$OUT" <<'PY'
import json, sys, collections, os
d = json.load(open(sys.argv[1]), object_pairs_hook=collections.OrderedDict)
note = ("REHEARSAL. 'broadcast: true' means broadcast to a LOCAL anvil fork of Hedera testnet, not to Hedera. "
        "None of these addresses exist on Hedera testnet until deploy-testnet.sh --broadcast runs.")
json.dump(collections.OrderedDict([("_note", note)] + list(d.items())), open(sys.argv[2], "w"), indent=2)
open(sys.argv[2], "a").write("\n"); os.remove(sys.argv[1])
PY
rmdir deployments/296 2>/dev/null || true
echo "receipt       ${OUT#$ROOT/}"
