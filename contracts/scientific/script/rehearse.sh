#!/usr/bin/env bash
# rehearse.sh: SCIEN·TIFIC on a local copy of each next chain, as bankon.eth. New work, 2026-12-14.
#   script/rehearse.sh [chainId…]        (from contracts/scientific; default: every chain in the list)
# For each chain: the deployer page signs the list with a stand-in wallet (deploy/test_inft_page.mjs), the copy is put
# back, then deploy/replay_bridge.py sends the same list and the token is read back. Nothing is sent to a real network
# and no key is used. A copy is not the network: gas comes from each network's own estimate (config/mainnet.json).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
LIST=../../deploy/docroot/overlord/src/inft.json; PORT=${PORT:-8598}; R=http://127.0.0.1:$PORT; W=$(mktemp -d); PASS=0; FAIL=0; A=
trap 'kill $A 2>/dev/null || true; rm -rf "$W"' EXIT
ok() { PASS=$((PASS + 1)); echo "ok   $*"; }; bad() { FAIL=$((FAIL + 1)); echo "FAIL $*"; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got $2, wanted $3"; fi; }
j() { python3 -c "import json,sys;d=json.load(open('$LIST'));print(eval(sys.argv[1]))" "$1"; }
OV=$(j "d['deployer']"); AT=$(j "d['scien']['address']"); T=0x7070707070707070707070707070707070707071
HASH=$(python3 -c "import json;print(json.load(open('config/mainnet.json'))['runtimeHash'])")
MAX=115792089237316195423570985008687907853269984665640564039457584007913129639935
for CID in ${@:-$(j "' '.join(str(c['chainId']) for c in d['scien']['chains'])")}; do
  RPC=$(j "[c for c in d['scien']['chains'] if c['chainId']==$CID][0]['rpc']"); N=$(j "[c for c in d['scien']['chains'] if c['chainId']==$CID][0]['name']")
  B=$(($(cast block-number --rpc-url "$RPC") - 5)) # a few blocks back: public RPCs sit behind load balancers
  anvil --fork-url "$RPC" --fork-block-number "$B" --port "$PORT" --chain-id "$CID" --auto-impersonate --silent --timeout 120000 --retries 10 & A=$!
  for _ in $(seq 1 90); do cast chain-id --rpc-url $R >/dev/null 2>&1 && break; sleep 1; done
  echo "== $N ($CID), copied at block $B"
  for a in $OV $T; do cast rpc anvil_setBalance $a 0x21E19E0C9BAB2400000 --rpc-url $R >/dev/null; done
  SNAP=$(cast rpc evm_snapshot --rpc-url $R | tr -d '"')
  if ONLY=scien node ../../deploy/test_inft_page.mjs "$CID" $R >"$W/page.log" 2>&1; then ok "$N: the page: $(tail -1 "$W/page.log" | grep -oE '[0-9]+ passed, [0-9]+ failed')"; else bad "$N: the page test"; tail -12 "$W/page.log"; fi
  cast rpc evm_revert "$SNAP" --rpc-url $R >/dev/null
  python3 -c "import json;d=json.load(open('$LIST'));d['chains']=[c for c in d['scien']['chains'] if c['chainId']==$CID];json.dump(d,open('$W/one.json','w'))"
  if python3 ../../deploy/replay_bridge.py "$W/one.json" "$CID=$R" | sed 's/^/   /'; [ "${PIPESTATUS[0]}" = 0 ]; then ok "$N: the list went through"; else bad "$N: the list did not replay"; kill $A; wait $A 2>/dev/null || true; continue; fi
  c() { cast call $AT "$@" --rpc-url $R | cut -d' ' -f1; }
  is "$N: the code is the code live on Ethereum" "$(cast keccak "$(cast code $AT --rpc-url $R)")" "$HASH"
  is "$N: SCIEN / TIFIC" "$(c 'name()(string)')/$(c 'symbol()(string)')" '"SCIEN"/"TIFIC"'
  is "$N: bankon.eth holds the whole supply, 2^256-1" "$(c 'totalSupply()(uint256)')/$(c 'balanceOf(address)(uint256)' $OV)" "$MAX/$MAX"
  is "$N: bankon.eth is the overlord" "$(c 'overlord()(address)')" "$OV"
  cast send $AT 'transfer(address,uint256)' $T 1000000000000000000 --from $OV --unlocked --rpc-url $R >/dev/null
  is "$N: a transfer moves one token" "$(c 'balanceOf(address)(uint256)' $T)" 1000000000000000000
  if cast call $AT 'sendValue(address,uint256)' $T 0 --from $T --rpc-url $R >/dev/null 2>&1; then bad "$N: a stranger used the treasury"; else ok "$N: a stranger cannot use the treasury"; fi
  kill $A; wait $A 2>/dev/null || true
done
echo; echo "SCIEN·TIFIC rehearsal: $PASS passed, $FAIL failed (local copies only; nothing was sent to a real network)"; [ "$FAIL" = 0 ]
