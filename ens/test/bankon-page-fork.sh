#!/usr/bin/env bash
# bankon-page-fork.sh: the owner's mint page for bankon.eth (deploy/docroot/overlord/src/bankon.html), driven in a
# headless browser against a local anvil fork of Ethereum mainnet with a stand-in wallet. Nothing is sent to a real
# network and no key is used: the fork impersonates the accounts.
#
#   ens/test/bankon-page-fork.sh
#   MAINNET_RPC upstream to fork (default publicnode)   PORT anvil (8574)   WEB local server (8791)   DEVTOOLS (9334)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd); ROOT=$HERE/../..
TOOL=$HERE/../scripts/agentens.sh CONFIG=$HERE/../config/mainnet.json
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1 PORT=${PORT:-8574}; WEB=${WEB:-8791}; DEVTOOLS=${DEVTOOLS:-9334}
BROWSER=${BROWSER_BIN:-$(command -v brave-browser || command -v chromium || command -v google-chrome)}
. "$HERE/lib-fork.sh"
export HOLDER=$(c "$(jq -r .v1.nameWrapper "$CONFIG")" 'ownerOf(uint256)(address)' "$(cast namehash bankon.eth)")
impersonate "$HOLDER" 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 0x000000000000000000000000000000000000dEaD
python3 "$ROOT/deploy/local.py" "$WEB" >/dev/null 2>&1 & SRV=$!
PROFILE=$(mktemp -d)
"$BROWSER" --headless=new --disable-gpu --no-first-run --user-data-dir="$PROFILE" --remote-debugging-port="$DEVTOOLS" --remote-allow-origins='*' about:blank >/dev/null 2>&1 & BR=$!
trap 'kill $ANVIL $SRV $BR 2>/dev/null || true; rm -rf "$TMP" "$PROFILE"' EXIT
for _ in $(seq 1 60); do curl -s "http://127.0.0.1:$DEVTOOLS/json/version" >/dev/null 2>&1 && curl -s "http://127.0.0.1:$WEB/overlord/bankon.html" >/dev/null 2>&1 && break; sleep 0.5; done
node "$HERE/bankon-page-fork.mjs" "http://127.0.0.1:$DEVTOOLS" "http://127.0.0.1:$WEB/overlord/bankon.html" "$FORK"
