#!/usr/bin/env bash
# rehearse-suite.sh: the whole production suite, end to end. It writes the deployer's list of transactions
# (deploy/publish_bridge.py), replays that list (deploy/replay_bridge.py), then crosses PAI both ways with the bridge's
# own executor (src/porter.sol + script/porter.mjs) and, unless WATCH=0, its own verifier (src/watch.sol +
# script/watch.mjs) as a third required one. All on local
# copies of Base mainnet and Hedera mainnet. New work, 2026-12-08.
#
#   script/rehearse-suite.sh             three verifiers, with the Watch (from bridge/drawbridge; about ten minutes)
#   WATCH=0 script/rehearse-suite.sh     two verifiers, as the suite is written when no watcher is named
#   MEASURE=<file> script/rehearse-suite.sh   also record the gas each step used
#
# Nothing is sent to a real network and no key is used: bankon.eth, a USDC holder and the verifiers' contracts are
# impersonated on the forks. What is real: LayerZero's endpoints and libraries, Base USDC, our contracts and the
# porter and watch services. What is stood in: the two outside verifiers' own servers (their contracts are called directly, as they would
# call them) and Hedera's token service (test/mocks/MockHTS at 0x167). On a fork the Hedera EVM counts in the
# wire's 18 decimals, so amounts on that side are tinybar figures read as wei; the logic is the same.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
PORT=${PORT:-8561}; B=http://127.0.0.1:$PORT; H=http://127.0.0.1:$((PORT + 1))
OV=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; C3=0xa5A2581d564248801cc5e06DbB764c99c170320A
DB=0x0a52b5fD272eB4dd988B54233D24B9328c1C01AD; TR=0x0576DB780BBD5CC74B8A97E80e61f4890aE0a640; PAI=0x4E6FC0cbF9e95484f961ec588b3a701dC3A6d24e; WELL=0xb383D3A0EFb1FF279a8c8Db5ee19a6143DD9039e
USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913; T=0x3304E22DDaa22bCdC5fCa2269b418046aE7b566A   # a USDC holder on Base: the traveller
RUNNER=0x7070707070707070707070707070707070707070            # the porter service's account here
EPB=0x1a44076050125825900e736c501f859c50fE728c; SLB=0xB5320B0B3a13cC860893E2Bd79FCd7e13484Dda2; RLB=0xc70AB6f32772f59fBfc23889Caf4Ba3376C84bAf
EPH=0x3A73033C0b1407574C76BdBAc67f126f6b4a9AA9; SLH=0x2367325334447C5E1E0f1b3a6fB947b262F58312; RLH=0xc1B621b18187F74c8F6D52a6F709Dd2780C09821
DVB="0x9e059a54699a285714207b43B055483E78FAac25,0xa7b5189bcA84Cd304d8553977c7C614329750d99"; DVH="0xce8358bc28dd8296Ce8cAF1CD2b44787abd65887,0xd0f50363E1AE33FEAc8e0E067e42d0070C394525"
W=$(mktemp -d); PASS=0; FAIL=0; WITH_WATCH=${WATCH:-1}; unset WATCH
ok() { PASS=$((PASS + 1)); echo "ok   $*"; }; bad() { FAIL=$((FAIL + 1)); echo "FAIL $*"; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got $2, wanted $3"; fi; }
tx() { local r=$1; shift; cast send "$@" --unlocked --rpc-url "$r" --json | python3 -c "import sys,json;d=json.load(sys.stdin);assert d['status'] in('0x1',1),d;print(int(d['gasUsed'],16))"; }
num() { cut -d' ' -f1; }
# a read from a fork can time out while anvil fetches state upstream: reads are retried, sends never
cast() { if [ "$1" = call ] || [ "$1" = balance ] || [ "$1" = codesize ]; then local i; for i in 1 2 3 4 5; do command cast "$@" && return 0; sleep 4; done; return 1; else command cast "$@"; fi; }
anvil --fork-url "${BASE_RPC:-https://mainnet.base.org}" --port "$PORT" --auto-impersonate --silent --timeout 120000 --retries 10 & A1=$!
anvil --fork-url "${HEDERA_RPC:-https://mainnet.hashio.io/api}" --port $((PORT + 1)) --chain-id 295 --auto-impersonate --silent --timeout 120000 --retries 10 & A2=$!
trap 'kill $A1 $A2 2>/dev/null; rm -rf "$W"' EXIT
for r in $B $H; do for _ in $(seq 1 60); do cast chain-id --rpc-url $r >/dev/null 2>&1 && break; sleep 1; done; done

echo "== the suite: the deployer's own list of transactions, replayed in order as bankon.eth"
cast rpc anvil_setCode 0x0000000000000000000000000000000000000167 "$(forge inspect test/mocks/MockHTS.sol:MockHTS deployedBytecode | tail -1)" --rpc-url $H >/dev/null
for a in $OV $T $RUNNER; do cast rpc anvil_setBalance $a 0x10F0CF064DD59200000 --rpc-url $H >/dev/null; cast rpc anvil_setBalance $a 0xDE0B6B3A7640000 --rpc-url $B >/dev/null; done
if [ "$WITH_WATCH" = 1 ]; then
  node -e "import('ethers').then(async({ethers})=>{const w=ethers.Wallet.createRandom();require('fs').writeFileSync('$W/watcher.json',await w.encrypt('rehearsal',{scrypt:{N:4096}}));console.log(w.address)})" >"$W/watcher.addr"; echo rehearsal >"$W/pw"
  WATCHER=$(cat "$W/watcher.addr"); for r in $B $H; do cast rpc anvil_setBalance $WATCHER 0x10F0CF064DD59200000 --rpc-url $r >/dev/null; done
  OUT="$W/suite.json" PAYEE=$RUNNER WATCHERS=$WATCHER QUORUM=1 python3 ../../deploy/publish_bridge.py | sed 's/^/     /'
else OUT="$W/suite.json" PAYEE=$RUNNER WATCHERS= QUORUM= NO_WATCH=1 python3 ../../deploy/publish_bridge.py | sed 's/^/     /'; fi
python3 ../../deploy/replay_bridge.py "$W/suite.json" 8453=$B 295=$H ${MEASURE:+--measure "$MEASURE"} | sed 's/^/   /'
[ "${PIPESTATUS[0]}" = 0 ] && ok "every step of the suite went through and its check holds, on both chains" || { bad "the suite did not replay"; exit 1; }
adr() { python3 -c "import json;print(json.load(open('$W/suite.json'))['chains'][0]['addresses'].get('$1',''))"; }
PORTER=$(adr porter); WATCH=$(adr watch); [ -n "$WATCH" ] || WATCH=0x0000000000000000000000000000000000000000
is "Base names the Porter as its executor to Hedera" "$(cast call $SLB 'getExecutorConfig(address,uint32)((uint32,address))' $DB 30316 --rpc-url $B | grep -o '0x[0-9a-fA-F]*')" "$PORTER"
is "Hedera names the Porter as its executor to Base" "$(cast call $SLH 'getExecutorConfig(address,uint32)((uint32,address))' $DB 30184 --rpc-url $H | grep -o '0x[0-9a-fA-F]*')" "$PORTER"
is "the gate is down (open) both ways" "$(cast call $DB 'gate(uint32)(bool,bytes32,uint256,uint256)' 30316 --rpc-url $B | head -1)/$(cast call $DB 'gate(uint32)(bool,bytes32,uint256,uint256)' 30184 --rpc-url $H | head -1)" "true/true"

echo "== what a message costs now"
PAY=$(cast abi-encode 'f(uint8,bytes32,address,uint128,uint64)' 1 "$(cast keccak x)" $T 2000000000000000000 1796700000); PEER=0x000000000000000000000000${DB:2}
q() { cast call $2 'quote((uint32,bytes32,bytes,bytes,bool),address)((uint256,uint256))' "($3,$PEER,$PAY,$(printf '0x0003010011010000000000000000%016x' $4),false)" $DB --rpc-url $1 | tr -d '(,' | num; }
FB=$(q $B $EPB 30316 1500000); FH=$(q $H $EPH 30184 700000); AB=$(cast call $DB 'ackFee(uint32)(uint256)' 30316 --rpc-url $B | num); AH=$(cast call $DB 'ackFee(uint32)(uint256)' 30184 --rpc-url $H | num)
python3 - <<PY
print(f"     Base to Hedera, 1,500,000 gas: {$FB/1e18:.9f} ETH    (LayerZero's executor, two verifiers: 0.000279383 ETH)")
print(f"     Hedera to Base,   700,000 gas: {$FH/1e8:.4f} HBAR        (LayerZero's executor, two verifiers: 57.7355 HBAR)")
print(f"     an answer from Base: {$AB/1e18:.9f} ETH; an answer from Hedera: {$AH/1e8:.4f} HBAR   (were 0.000199091 ETH and 57.8067 HBAR)")
PY
[ "$FH" -lt 1000000000 ] && ok "a crossing from Hedera is quoted under 10 HBAR" || bad "Hedera quote $FH"

cat >"$W/porter.json" <<JSON
{"state":"$W/state.json","watchState":"$W/watch-state.json","chains":{
 "base":{"chainId":8453,"eid":30184,"rpc":"$B","endpoint":"$EPB","sendLib":"$SLB","receiveLib":"$RLB","bridge":"$DB","porter":"$PORTER","watch":"$WATCH","toWire":1,"startBlock":$(cast block-number --rpc-url $B)},
 "hedera":{"chainId":295,"eid":30316,"rpc":"$H","endpoint":"$EPH","sendLib":"$SLH","receiveLib":"$RLH","bridge":"$DB","porter":"$PORTER","watch":"$WATCH","toWire":1,"startBlock":$(cast block-number --rpc-url $H)}}}
JSON
porter() { node script/porter.mjs --config "$W/porter.json" "$@"; }
# our own verifier: the watch service, with its own key. Blocks are mined first so the message is deep enough.
watch_() { [ "$WITH_WATCH" = 1 ] || return 0; for r in $B $H; do cast rpc anvil_mine 25 --rpc-url $r >/dev/null; done; node script/watch.mjs --config "$W/porter.json" --keystore "$W/watcher.json" --password-file "$W/pw" --once | sed 's/^/     /'; }
# the two outside verifiers' part, stood in: each one's contract attests every packet that is waiting
attest() { porter --list | python3 -c "
import sys,json
t=sys.stdin.read(); print('\n'.join(f\"{p['dst']} {p['header']} {p['payloadHash']}\" for p in json.loads(t[t.index('['):]) if p['status']=='waiting for the verifiers'))" | while read -r dst header hash; do
    if [ "$dst" = hedera ]; then r=$H; lib=$RLH; dv=$DVH; conf=10; else r=$B; lib=$RLB; dv=$DVB; conf=20; fi
    for d in ${dv//,/ }; do cast rpc anvil_setBalance $d 0xDE0B6B3A7640000 --rpc-url $r >/dev/null; tx $r $lib 'verify(bytes,bytes32,uint64)' $header $hash $conf --from $d >/dev/null; done; done; }

echo "== crossing 1: 2 PAI from Base to Hedera"
tx $H 0x0000000000000000000000000000000000000167 'associate(address)' "$(cast call $PAI 'token()(address)' --rpc-url $H)" --from $T >/dev/null
tx $B $USDC 'approve(address,uint256)' $WELL 5000000 --from $T >/dev/null; tx $B $WELL 'deposit(uint256,address)' 5000000 $T --from $T >/dev/null
G=$(tx $B $DB 'raise(uint32,address,uint128,bytes)' 30316 $T 2000000000000000000 0x --from $T --value 0.001ether); echo "     raise: $G gas"
is "2 PAI are in flight on Base" "$(cast call $DB 'inFlight()(uint256)' --rpc-url $B | num)" 2000000000000000000
is "the Porter was credited the fee on Base" "$(cast call $SLB 'fees(address)(uint256)' $PORTER --rpc-url $B | num)" "$(python3 -c "print((1500000+250000)*70000000)")"
porter --unlocked $RUNNER --once | sed 's/^/     /'
is "before the verifiers attest, nothing is delivered" "$(cast call $PAI 'balanceAsPAI(address)(uint256)' $T --rpc-url $H | num)" 0
attest; porter --unlocked $RUNNER --once | sed 's/^/     /'
[ "$WITH_WATCH" = 1 ] && is "the two outside verifiers attested, the Watch has not: still nothing is delivered" "$(cast call $PAI 'balanceAsPAI(address)(uint256)' $T --rpc-url $H | num)" 0
watch_; porter --unlocked $RUNNER --once | sed 's/^/     /'
is "2 hbarPAI arrived on Hedera" "$(cast call $PAI 'balanceAsPAI(address)(uint256)' $T --rpc-url $H | num)" 2000000000000000000
is "the answer is still on its way: 2 PAI in flight" "$(cast call $DB 'inFlight()(uint256)' --rpc-url $B | num)" 2000000000000000000
attest; watch_; porter --unlocked $RUNNER --once | sed 's/^/     /'
is "the answer arrived: nothing in flight on Base" "$(cast call $DB 'inFlight()(uint256)' --rpc-url $B | num)" 0

# on a fork the toll is counted at the wire gas price (18 decimals), so the raise carries 5 coins; what is not owed comes back
echo "== crossing 2: 1 PAI back from Hedera to Base, prepaying the return fare with a native drop to the Troll"
M0=$(cast call $TR 'moat()(uint256)' --rpc-url $B | num); P0=$(cast call $PAI 'balanceOf(address)(uint256)' $T --rpc-url $B | num)
DROP=$(printf '0x000301003102%032x%064s' 100000000000000 "${TR:2}" | tr ' ' 0 | tr 'A-F' 'a-f')
tx $H $DB 'raise(uint32,address,uint128,bytes)' 30184 $T 1000000000000000000 $DROP --from $T --value 5ether >/dev/null
porter --unlocked $RUNNER --once >/dev/null; attest; watch_; porter --unlocked $RUNNER --once | sed 's/^/     /'
is "1 basePAI arrived on Base" "$(python3 -c "print($(cast call $PAI 'balanceOf(address)(uint256)' $T --rpc-url $B | num)-$P0)")" 1000000000000000000
M1=$(cast call $TR 'moat()(uint256)' --rpc-url $B | num)
is "the Troll on Base got the drop and paid the answer from it" "$(python3 -c "print($M1-$M0+$AB)")" 100000000000000
attest; watch_; porter --unlocked $RUNNER --once | sed 's/^/     /'
is "the answer arrived: nothing in flight on Hedera" "$(cast call $DB 'inFlight()(uint256)' --rpc-url $H | num)" 0
is "1 hbarPAI left on Hedera" "$(cast call $PAI 'balanceAsPAI(address)(uint256)' $T --rpc-url $H | num)" 1000000000000000000
porter --unlocked $RUNNER --once >/dev/null; is "a second run sends nothing more" "$(python3 -c "import json;print(sum(1 for r in json.load(open('$W/state.json'))['packets'].values() if r.get('status')!='delivered'))")" 0

echo "== the fees reach the payee"
[ "$WITH_WATCH" = 1 ] && tx $H $WATCH 'collect()' --from $T >/dev/null && is "the Watch's fees on Hedera are collected" "$(cast call $SLH 'fees(address)(uint256)' $WATCH --rpc-url $H | num)" 0
R0=$(cast balance $RUNNER --rpc-url $B); tx $B $PORTER 'collect()' --from $T >/dev/null
[ "$(python3 -c "print($(cast balance $RUNNER --rpc-url $B)-$R0 > 0)")" = True ] && ok "collect() pays the Porter's fees on Base to the payee" || bad "collect on Base"
is "nothing is left in the send library for the Porter" "$(cast call $SLB 'fees(address)(uint256)' $PORTER --rpc-url $B | num)" 0
python3 -c "
import json
for g,r in json.load(open('$W/state.json'))['packets'].items(): print('     ',r['src'],'->',r['dst'],'paid',r['fee'],'delivery gas used',r.get('gasUsed'))"
echo; echo "Suite rehearsal (watch=$WITH_WATCH): $PASS passed, $FAIL failed (local forks only; nothing was sent to a real network)"; [ "$FAIL" = 0 ]
