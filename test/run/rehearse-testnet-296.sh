#!/usr/bin/env bash
# rehearse-testnet-296.sh: the Hedera testnet runbook on anvil started with --chain-id 296, so every live-chain guard fires.
# Uses a throwaway keycreator keystore in a temporary vault; it is deleted afterwards. Expect 8/8 stages and roles handed to bankon.eth.
set -euo pipefail
# Port 8557 (never 8546-8548, which belong to long-running anvils); refuses a port that is already in use, because the
# runbook would otherwise broadcast to whatever is listening there. Stops only the anvil it started.
ROOT=$(cd "$(dirname "$0")/../.." && pwd); PORT=${PORT:-8557}; RPC=http://127.0.0.1:$PORT
case $PORT in 8546|8547|8548) echo "port $PORT belongs to a long-running anvil" >&2; exit 2;; esac
(echo > /dev/tcp/127.0.0.1/$PORT) 2>/dev/null && { echo "port $PORT is already in use; not touching it" >&2; exit 2; }
T=$(mktemp -d); APID=; trap '[[ -n $APID ]] && kill $APID 2>/dev/null; rm -rf "$T"' EXIT
VAULT=$T "$ROOT/keycreator/keycreator.sh" throwaway --starts-with 00 > /dev/null
echo 0x0AC1E4f98c1B61b5fD42ad5636975582164E3cf1 > "$T/oracle-0ac1e.address"
anvil --port $PORT --chain-id 296 --silent & APID=$!; sleep 2
cast rpc anvil_setBalance "$(cat $T/throwaway.address)" 0x56BC75E2D63100000 --rpc-url $RPC > /dev/null
VAULT=$T SIGNER=throwaway HEDERA_RPC_URL=$RPC "$ROOT/hedera/scripts/deploy-testnet.sh" --broadcast
rm -f "$ROOT/contracts/inft4/deployments/296/hedera-testnet.json"; rmdir "$ROOT/contracts/inft4/deployments/296" 2>/dev/null || true
