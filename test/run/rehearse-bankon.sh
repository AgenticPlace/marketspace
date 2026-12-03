#!/usr/bin/env bash
# rehearse-bankon.sh: the mainnet shape on anvil. bankon.eth is impersonated (no key), the default vanity salts are used,
# and custody is OVERLORD-direct. Expect 8/8 stages and iNFT_7857 at 0x7857…5d88, THOT_v1 at 0x8887…b888, Agency at 0x77AE…9777.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); PORT=${PORT:-8547}; RPC=http://127.0.0.1:$PORT
B=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
anvil --port $PORT --auto-impersonate --silent & APID=$!; trap 'kill $APID' EXIT; sleep 2
cast rpc anvil_setBalance $B 0x56BC75E2D63100000 --rpc-url $RPC > /dev/null
cd "$ROOT/contracts/inft4"
env -u DEPLOYER_PRIVATE_KEY OVERLORD=$B ORACLE=0x0AC1E4f98c1B61b5fD42ad5636975582164E3cf1 \
  forge script script/DeployINFT4.s.sol --rpc-url $RPC --broadcast --unlocked --sender $B --skip test
git -C "$ROOT" checkout -- contracts/inft4/deployments/31337/inft4.json 2>/dev/null || true   # keep the imported baseline receipt
