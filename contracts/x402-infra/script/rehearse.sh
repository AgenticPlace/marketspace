#!/usr/bin/env bash
# rehearse.sh: send calls/calls.json as mindx.eth on local copies of 0G Aristotle and Injective, then read back.
# Nothing reaches a real network; no key is used (anvil impersonates).   script/rehearse.sh [chainId…]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."; J=calls/calls.json; PORT=${PORT:-8597}; R=http://127.0.0.1:$PORT; A=; P=0; F=0
trap 'kill $A 2>/dev/null || true' EXIT
q() { python3 -c "import json,sys;d=json.load(open('$J'));print(eval(sys.argv[1]))" "$1"; }
is() { if [ "$2" = "$3" ]; then P=$((P+1)); echo "ok   $1"; else F=$((F+1)); echo "FAIL $1: got $2, wanted $3"; fi; }
lc() { tr 'A-F' 'a-f'; }
M=$(q "d['signer']"); DM=$(q "d['delegationManager']"); X=$(q "d['x402ExactPermit2Proxy']"); S=0x7070707070707070707070707070707070707071
for CID in ${@:-16661 1776}; do
  RPC=$(q "d['chains']['$CID']['rpc']"); N=$(q "d['chains']['$CID']['name']")
  for a in $(q "' '.join(s['address'] for s in d['chains']['$CID']['steps'])"); do is "$N: $a is empty on the live network" "$(cast code $a --rpc-url $RPC)" 0x; done
  anvil --fork-url "$RPC" --fork-block-number $(($(cast block-number --rpc-url "$RPC") - 5)) --port $PORT --chain-id $CID --auto-impersonate --silent --timeout 120000 --retries 10 & A=$!
  for _ in $(seq 1 90); do cast chain-id --rpc-url $R >/dev/null 2>&1 && break; sleep 1; done
  cast rpc anvil_setBalance $M 0xDE0B6B3A7640000 --rpc-url $R >/dev/null
  for i in $(q "' '.join(str(s['n']) for s in d['chains']['$CID']['steps'])"); do
    to=$(q "[s for s in d['chains']['$CID']['steps'] if s['n']==$i][0]['to']"); at=$(q "[s for s in d['chains']['$CID']['steps'] if s['n']==$i][0]['address']")
    g=$(cast send $to "$(q "[s for s in d['chains']['$CID']['steps'] if s['n']==$i][0]['data']")" --from $M --unlocked --rpc-url $R --json | python3 -c "import json,sys;print(int(json.load(sys.stdin)['gasUsed'],16))")
    is "$N step $i: code lands at $at ($g gas)" "$( [ $(cast code $at --rpc-url $R | wc -c) -gt 10 ] && echo yes)" yes
  done
  is "$N: the DelegationManager's owner is mindx.eth" "$(cast call $DM 'owner()(address)' --rpc-url $R | lc)" "$(echo $M | lc)"
  if cast send $DM 'pause()' --from $S --unlocked --rpc-url $R >/dev/null 2>&1; then is "$N: a stranger cannot pause it" no yes; else is "$N: a stranger cannot pause it" yes yes; fi
  cast send $DM 'pause()' --from $M --unlocked --rpc-url $R >/dev/null; is "$N: mindx.eth can pause it" "$(cast call $DM 'paused()(bool)' --rpc-url $R)" true
  if [ "$CID" = 16661 ]; then SD=$(q "d['statelessDeleGator']"); is "$N: the DeleGator answers to our DelegationManager" "$(cast call $SD 'delegationManager()(address)' --rpc-url $R | lc)" "$(echo $DM | lc)"; fi
  if [ "$CID" = 1776 ]; then is "$N: the x402 proxy uses Permit2" "$(cast call $X 'PERMIT2()(address)' --rpc-url $R)" 0x000000000022D473030F116dDEE9F6B43aC78BA3; fi
  kill $A; wait $A 2>/dev/null || true
done
echo; echo "x402 infra rehearsal: $P passed, $F failed (local copies only)"; [ $F = 0 ]
