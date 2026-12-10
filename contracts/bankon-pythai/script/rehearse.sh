#!/usr/bin/env bash
# rehearse.sh: the BANKON PYTHAI deployment on a local copy of Ethereum, as bankon.eth. New work, 2026-12-09.
#   script/rehearse.sh        (from contracts/bankon-pythai)
# It sends the page's own list for the token (deploy/docroot/overlord/src/inft.json, "token": written by
# deploy/publish_inft.py) through deploy/replay_bridge.py, then reads the token back. Nothing is sent to a real
# network and no key is used: the copy's node signs for bankon.eth. The gas it measures is written into
# contracts/inft4/deployments/mainnet-rehearsal/measured.json ("token"), which the publisher reads next time.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
LIST=${LIST:-../../deploy/docroot/overlord/src/inft.json}; M=../inft4/deployments/mainnet-rehearsal/measured.json
PORT=${PORT:-8594}; R=http://127.0.0.1:$PORT; W=$(mktemp -d); PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); echo "ok   $*"; }; bad() { FAIL=$((FAIL + 1)); echo "FAIL $*"; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got $2, wanted $3"; fi; }
j() { python3 -c "import json,sys;d=json.load(open('$LIST'));print(eval(sys.argv[1]))" "$1"; }
OV=$(j "d['deployer']"); AT=$(j "d['token']['address']"); T=0x7070707070707070707070707070707070707071
for CID in $(j "' '.join(str(c['chainId']) for c in d['token']['chains'])"); do
  RPC=$(j "[c for c in d['token']['chains'] if c['chainId']==$CID][0]['rpc']")
  anvil --fork-url "$RPC" --port "$PORT" --chain-id "$CID" --auto-impersonate --silent --timeout 120000 --retries 10 & A=$!
  trap 'kill $A 2>/dev/null; rm -rf "$W"' EXIT
  for _ in $(seq 1 90); do cast chain-id --rpc-url $R >/dev/null 2>&1 && break; sleep 1; done
  for a in $OV $T; do cast rpc anvil_setBalance $a 0x21E19E0C9BAB2400000 --rpc-url $R >/dev/null; done
  python3 -c "import json;d=json.load(open('$LIST'));d['chains']=[c for c in d['token']['chains'] if c['chainId']==$CID];json.dump(d,open('$W/one.json','w'))"
  if python3 ../../deploy/replay_bridge.py "$W/one.json" "$CID=$R" --measure "$W/gas.json" | sed 's/^/   /'; [ "${PIPESTATUS[0]}" = 0 ]; then ok "chain $CID: the token's list went through and its check holds"; else bad "chain $CID: the list did not replay"; kill $A; continue; fi
  c() { cast call $AT "$@" --rpc-url $R | cut -d' ' -f1; }
  is "name and symbol" "$(c 'name()(string)')/$(c 'symbol()(string)')" '"BANKON"/"PYTHAI"'
  is "the supply is 111111.111111111111111111" "$(c 'totalSupply()(uint256)')" 111111111111111111111111
  is "bankon.eth holds all of it" "$(c 'balanceOf(address)(uint256)' $OV)" 111111111111111111111111
  is "bankon.eth is the overlord" "$(c 'overlord()(address)' | tr 'A-F' 'a-f')" "$(echo $OV | tr 'A-F' 'a-f')"
  is "the factory's proxy holds nothing" "$(c 'balanceOf(address)(uint256)' "$(j "d['factory']")")" 0
  [ "$CID" = 1 ] && is "on Ethereum the first pair asset is wBTC" "$(c 'primaryPairAsset()(address)' | tr 'A-F' 'a-f')" 0x2260fac5e5542a773aa44fbcfedf7c193bc2c599
  cast send $AT 'transfer(address,uint256)' $T 1000000000000000000 --from $OV --unlocked --rpc-url $R >/dev/null
  is "a transfer moves one token" "$(c 'balanceOf(address)(uint256)' $T)" 1000000000000000000
  python3 - "$M" "$CID" "$W/gas.json" <<'PY'
import json, sys
m, cid, g = sys.argv[1:]; d = json.load(open(m)); d.setdefault("token", {})[cid] = json.load(open(g))[cid]; json.dump(d, open(m, "w"), indent=1)
PY
  kill $A; wait $A 2>/dev/null || true
done
echo; echo "BANKON PYTHAI rehearsal: $PASS passed, $FAIL failed (a local copy only; nothing was sent to a real network)"; [ "$FAIL" = 0 ]
