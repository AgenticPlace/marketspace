#!/usr/bin/env bash
# rehearse.sh: the MASTERMIND (MIND) deployment on a local copy of Ethereum, as bankon.eth. New work, 2026-12-09.
#   script/rehearse.sh        (from contracts/mastermind-token)
# It sends the page's own list for the token (deploy/docroot/overlord/src/inft.json, "mind": written by
# deploy/publish_inft.py) through deploy/replay_bridge.py, then reads the token back. Nothing is sent to a real
# network and no key is used: the copy's node signs for bankon.eth. The gas it measures is written into
# contracts/inft4/deployments/mainnet-rehearsal/measured.json ("mind"), which the publisher reads next time.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
LIST=${LIST:-../../deploy/docroot/overlord/src/inft.json}; M=../inft4/deployments/mainnet-rehearsal/measured.json
PORT=${PORT:-8597}; R=http://127.0.0.1:$PORT; W=$(mktemp -d); PASS=0; FAIL=0
ok() { PASS=$((PASS + 1)); echo "ok   $*"; }; bad() { FAIL=$((FAIL + 1)); echo "FAIL $*"; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got $2, wanted $3"; fi; }
j() { python3 -c "import json,sys;d=json.load(open('$LIST'));print(eval(sys.argv[1]))" "$1"; }
OV=$(j "d['deployer']"); AT=$(j "d['mind']['address']"); T=0x7070707070707070707070707070707070707071
for CID in $(j "' '.join(str(c['chainId']) for c in d['mind']['chains'])"); do
  RPC=$(j "[c for c in d['mind']['chains'] if c['chainId']==$CID][0]['rpc']")
  anvil --fork-url "$RPC" --port "$PORT" --chain-id "$CID" --auto-impersonate --silent --timeout 120000 --retries 10 & A=$!
  trap 'kill $A 2>/dev/null; rm -rf "$W"' EXIT
  for _ in $(seq 1 90); do cast chain-id --rpc-url $R >/dev/null 2>&1 && break; sleep 1; done
  for a in $OV $T; do cast rpc anvil_setBalance $a 0x21E19E0C9BAB2400000 --rpc-url $R >/dev/null; done
  python3 -c "import json;d=json.load(open('$LIST'));d['chains']=[c for c in d['mind']['chains'] if c['chainId']==$CID];json.dump(d,open('$W/one.json','w'))"
  if python3 ../../deploy/replay_bridge.py "$W/one.json" "$CID=$R" --measure "$W/gas.json" | sed 's/^/   /'; [ "${PIPESTATUS[0]}" = 0 ]; then ok "chain $CID: the MIND list went through and its check holds"; else bad "chain $CID: the list did not replay"; kill $A; continue; fi
  c() { cast call $AT "$@" --rpc-url $R | cut -d' ' -f1; }
  is "name and symbol" "$(c 'name()(string)')/$(c 'symbol()(string)')" '"MASTER"/"MIND"'
  is "the supply is 221,200,200" "$(c 'totalSupply()(uint256)')" 221200200000000000000000000
  is "bankon.eth holds all of it" "$(c 'balanceOf(address)(uint256)' $OV)" 221200200000000000000000000
  is "bankon.eth is the overlord" "$(c 'overlord()(address)' | tr 'A-F' 'a-f')" "$(echo $OV | tr 'A-F' 'a-f')"
  is "bankon.eth is the controller, with no agent bound" "$(c 'controller()(address)' | tr 'A-F' 'a-f')/$(c 'agentBound()(bool)')" "$(echo $OV | tr 'A-F' 'a-f')/false"
  is "the factory holds nothing" "$(c 'balanceOf(address)(uint256)' "$(j "d['factory']")")" 0
  cast send $AT 'transfer(address,uint256)' $T 1000000000000000000 --from $OV --unlocked --rpc-url $R >/dev/null
  is "a transfer moves one token" "$(c 'balanceOf(address)(uint256)' $T)" 1000000000000000000
  if cast call $AT 'orchestrate((address,uint256,bytes)[],bytes32)' "[($T,0,0x)]" $(cast keccak x) --from $T --rpc-url $R >/dev/null 2>&1; then bad "a stranger ran a campaign"; else ok "a stranger cannot run a campaign"; fi
  if cast call $AT 'transferOverlord(address)' $AT --from $OV --rpc-url $R >/dev/null 2>&1; then bad "the contract could become its own overlord"; else ok "the contract cannot become its own overlord"; fi
  python3 - "$M" "$CID" "$W/gas.json" <<'PY'
import json, sys
m, cid, g = sys.argv[1:]; d = json.load(open(m)); d.setdefault("mind", {})[cid] = json.load(open(g))[cid]; json.dump(d, open(m, "w"), indent=1)
PY
  kill $A; wait $A 2>/dev/null || true
done
echo; echo "MASTERMIND rehearsal: $PASS passed, $FAIL failed (a local copy only; nothing was sent to a real network)"; [ "$FAIL" = 0 ]
