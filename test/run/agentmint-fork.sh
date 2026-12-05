#!/usr/bin/env bash
# agentmint-fork.sh: hedera/agentmint.py --broadcast rehearsed end to end on a local anvil fork of Hedera testnet.
# agent-8004 is impersonated (AGENTMINT_FORK=1 -> cast send --unlocked): no key is loaded, no chain-296 transaction is
# signed, receipts go to a temp dir. Steps: mint (createAgency -> releaseAgent -> createAccount), an ERC-8004 register
# on the fork, bind, then the guards. Port 8552 (never 8546-8548); stops only the anvil it started.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); PORT=${FORK_PORT:-8552}; F=http://127.0.0.1:$PORT
case $PORT in 8546|8547|8548) echo "port $PORT belongs to a long-running anvil"; exit 1;; esac
W=$(mktemp -d /tmp/ap-mint-XXXX); AN=
trap '[[ -n $AN ]] && kill $AN 2>/dev/null; rm -rf "$W"' EXIT
pass=0; fail=0
ok() { if [[ $1 == PASS ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; printf "%-5s %s\n" "$1" "$2"; }
LIVE=${HEDERA_LIVE_RPC:-https://testnet.hashio.io/api}
# The real mint (2026-12-03) used this content root, and iNFT_7857 refuses a root twice: fork from the block before it.
MINT_TX=$(python3 -c "import json;print(json.load(open('$ROOT/hedera/deployments/296-agent-inft.json'))['txs'][0]['evmHash'])" 2>/dev/null)
FB=(); [[ -n $MINT_TX ]] && FB=(--fork-block-number $(( $(cast receipt $MINT_TX blockNumber --rpc-url $LIVE) - 1 )))
anvil --fork-url "$LIVE" "${FB[@]}" --port $PORT --chain-id 296 --silent & AN=$!
for i in $(seq 1 40); do cast chain-id --rpc-url $F >/dev/null 2>&1 && break; sleep 0.5; done
ME=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0; B=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169   # agent-8004 and bankon.eth, public addresses
N=0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953; AG=0x7Da6A164D9B2ED2Fbc9841947C9e90FF4CFaf4DD; REG=0x8004A818BFB912233c491871b3d84c89A494BD9e
cast rpc anvil_impersonateAccount "$ME" --rpc-url $F >/dev/null
export HEDERA_RPC_URL=$F AGENTDEPLOY_OUT=$W AGENTMINT_FORK=1
M() { python3 -I "$ROOT/hedera/agentmint.py" "$@"; }
echo "fork of 296 at block $(cast block-number --rpc-url $F), agent $ME"
REPO_SUM=$(sha256sum "$ROOT/testnet/proof.json" "$ROOT/hedera/deployments/296-agent-inft.json" 2>/dev/null | md5sum)
BB=$(cast balance $B --rpc-url $F); AB=$(cast balance $ME --rpc-url $F)
M mint --broadcast 2>&1 | tee "$W/mint.out"
T=$(python3 -c "import json;print(json.load(open('$W/296-agent-inft.json'))['tokenId'])" 2>/dev/null)
A=$(python3 -c "import json;print(json.load(open('$W/296-agent-inft.json'))['agencyId'])" 2>/dev/null)
TBA=$(python3 -c "import json;print(json.load(open('$W/296-agent-inft.json'))['tba'])" 2>/dev/null)
[[ -n $T ]] && ok PASS "mint --broadcast: token #$T, agency #$A, TBA $TBA" || { ok FAIL "mint"; echo "$pass passed, $fail failed"; exit 1; }
[[ $(cast call $N 'ownerOf(uint256)(address)' $T --rpc-url $F) == "$ME" ]] && ok PASS "iNFT #$T is owned by agent-8004 (released from Agency)" || ok FAIL "token owner"
[[ $(cast call $AG 'ownerOf(uint256)(address)' $A --rpc-url $F) == "$ME" ]] && ok PASS "agency parent #$A is owned by agent-8004" || ok FAIL "agency owner"
[[ $(cast call $N 'openMint(uint256)(bool)' $T --rpc-url $F) == true ]] && ok PASS "token is OPEN (no sealed key claimed)" || ok FAIL "openMint"
[[ $(cast code $TBA --rpc-url $F) != 0x ]] && ok PASS "TBA has code" || ok FAIL "TBA code"
TK=$(cast call $TBA 'token()(uint256,address,uint256)' --rpc-url $F | tr '\n' ' ')
[[ $TK == "296 $N $T " ]] && ok PASS "TBA.token() = (296, iNFT_7857, #$T)" || ok FAIL "TBA token: $TK"
[[ $(cast call $TBA 'owner()(address)' --rpc-url $F) == "$ME" ]] && ok PASS "TBA.owner() = agent-8004" || ok FAIL "TBA owner"
Q=$(python3 -c "import re;print(re.search(r'quote ([0-9,]+)', open('$W/mint.out').read()).group(1).replace(',',''))")
D=$(python3 -c "print($(cast balance $B --rpc-url $F) - $BB)")
[[ $D == "$Q" ]] && ok PASS "bankon.eth (feeRecipient) received exactly the quoted fee ($Q); the 2x overpayment was refunded" || ok FAIL "fee delta $D vs quote $Q"
# ERC-8004 register on the fork (impersonated), so the bind step has a real agentId
URI="data:application/json;base64,$(base64 -w0 "$ROOT/agent/registration/agent-8004.json")"
RJ=$(cast send $REG 'register(string)' "$URI" --unlocked --from $ME --rpc-url $F --json)
ID=$(echo "$RJ" | python3 -c "import sys,json;r=json.load(sys.stdin);print([int(l['topics'][1],16) for l in r['logs'] if l['address'].lower()=='$REG'.lower() and l['topics'][0].startswith('0xca52e62c')][0])")
echo "{\"agentId\": $ID}" > "$W/296-erc8004.json"; ok PASS "ERC-8004 register on the fork: agentId $ID"
M bind --broadcast 2>&1 | tail -2
[[ $(cast call $N 'getAgentId(uint256)(string)' $T --rpc-url $F) == "\"$ID\"" ]] && ok PASS "bindAgentId: iNFT #$T -> agentId $ID" || ok FAIL "bind: $(cast call $N 'getAgentId(uint256)(string)' $T --rpc-url $F)"
# guards
O=$(M mint 2>&1); grep -q "already minted" <<<"$O" && ok PASS "second mint refused" || ok FAIL "second mint"
O=$(M bind --broadcast 2>&1); grep -q "already bound" <<<"$O" && ok PASS "second bind refused (one-shot)" || ok FAIL "second bind"
O=$(HEDERA_RPC_URL=https://testnet.hashio.io/api M status 2>&1); grep -q "needs HEDERA_RPC_URL on 127.0.0.1" <<<"$O" && ok PASS "fork mode refuses a non-local RPC" || ok FAIL "fork guard"
grep -q "agent-8004 TBA" "$W/proof.json" && ok PASS "TBA entry written to the temp proof.json, not the repo's" || ok FAIL "proof"
[[ $(sha256sum "$ROOT/testnet/proof.json" "$ROOT/hedera/deployments/296-agent-inft.json" 2>/dev/null | md5sum) == "$REPO_SUM" ]] && ok PASS "repo untouched (proof.json and the real receipt, if any, byte for byte)" || ok FAIL "repo touched"
echo "agent spent on the fork: $(python3 -c "print(($AB - $(cast balance $ME --rpc-url $F))/1e18)") HBAR-equivalent (fork gas price)"
echo "$pass passed, $fail failed"; exit $((fail > 0))
