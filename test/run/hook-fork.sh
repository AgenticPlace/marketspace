#!/usr/bin/env bash
# hook-fork.sh: the Uniswap v4 hook path rehearsed end to end on a local anvil fork of Sepolia or Unichain Sepolia, against the official
# PoolManager there. agent-8004 is impersonated (--unlocked): no key is loaded, no Sepolia transaction is signed.
# Forge writes its broadcast files to a temp dir (FOUNDRY_BROADCAST), so nothing that looks like a real receipt
# lands in the repo. Steps: a rehearsal-only stand-in for iNFT_7857 (not on Sepolia yet), DeployAgentHolderFeeHook
# (router + CREATE2-mined hook), CreatePool (test tokens, dynamic-fee pool, liquidity), then a swap as a non-holder
# (base fee) and, after the stand-in NFT is minted to the agent, as a holder (holder fee). The fee is read from
# the PoolManager's own Swap event. Port 8551 (never 8546-8548); stops only the anvil it started.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); H=$ROOT/uniswap/hook; PORT=${FORK_PORT:-8551}; F=http://127.0.0.1:$PORT
case $PORT in 8546|8547|8548) echo "port $PORT belongs to a long-running anvil"; exit 1;; esac
W=$(mktemp -d /tmp/ap-hook-XXXX); AN=
trap '[[ -n $AN ]] && kill $AN 2>/dev/null; rm -rf "$W"' EXIT
pass=0; fail=0
ok() { if [[ $1 == PASS ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; printf "%-5s %s\n" "$1" "$2"; }
# HOOK_CHAIN=sepolia (default) or unichain-sepolia. Addresses: uniswap/hook/README.md (v4-periphery broadcast logs).
case ${HOOK_CHAIN:-sepolia} in
  sepolia)          CID=11155111; LIVE=${LIVE_RPC:-https://ethereum-sepolia-rpc.publicnode.com}
                    PM=0xE03A1074c86CFeDd5C142C4F04F1a1536e203543; SV=0xE1Dd9c3fA50EDB962E442f60DfBc432e24537E4C;;
  unichain-sepolia) CID=1301; LIVE=${LIVE_RPC:-https://sepolia.unichain.org}
                    PM=0x00B036B58a818B1BC34d502D3fE730Db729e62AC; SV=0xc199F1072a74D4e905ABa1A84d9a45E2546B6222;;
  *) echo "HOOK_CHAIN must be sepolia or unichain-sepolia"; exit 1;;
esac
ME=0x80040C8C06B886654bCc48fFf648514b7A2dC9F0
REPO_SUM=$(cd "$ROOT" && { git status --porcelain --ignored -- uniswap testnet; ls -R uniswap/hook/broadcast 2>/dev/null; } | md5sum)

anvil --fork-url "$LIVE" --port $PORT --chain-id $CID --silent & AN=$!
for i in $(seq 1 60); do cast chain-id --rpc-url $F >/dev/null 2>&1 && break; sleep 0.5; done
cast rpc anvil_impersonateAccount "$ME" --rpc-url $F >/dev/null
echo "fork of ${HOOK_CHAIN:-sepolia} ($CID) at block $(cast block-number --rpc-url $F), agent $ME ($(cast balance $ME --ether --rpc-url $F) ETH)"
[[ $(cast code $PM --rpc-url $F | wc -c) -gt 40000 ]] && ok PASS "official v4 PoolManager has code on the fork" || ok FAIL "PoolManager code"

BAL0=$(cast balance $ME --rpc-url $F)
export FOUNDRY_BROADCAST=$W/broadcast FOUNDRY_CACHE_PATH=$W/cache
FS=(--rpc-url $F --unlocked --sender $ME --broadcast --slow)
cd "$H"
INFT=$(forge create script/rehearsal/RehearsalNFT.sol:RehearsalNFT --rpc-url $F --unlocked --from $ME --broadcast 2>&1 | awk '/Deployed to:/{print $3}')
[[ -n $INFT ]] && ok PASS "rehearsal stand-in NFT at $INFT (fork only)" || { ok FAIL "stand-in NFT"; echo "$pass passed, $fail failed"; exit 1; }

INFT=$INFT forge script script/DeployAgentHolderFeeHook.s.sol "${FS[@]}" > "$W/deploy.out" 2>&1
ROUTER=$(awk '/HolderSwapRouter /{print $2}' "$W/deploy.out" | tail -1); HOOK=$(awk '/AgentHolderFeeHook0x|AgentHolderFeeHook /{print $NF}' "$W/deploy.out" | tail -1)
[[ $HOOK =~ ^0x[0-9a-fA-F]{40}$ && $ROUTER =~ ^0x[0-9a-fA-F]{40}$ ]] && ok PASS "deploy: router $ROUTER, hook $HOOK" || { ok FAIL "deploy"; tail -20 "$W/deploy.out"; echo "$pass passed, $fail failed"; exit 1; }
FLAGS=$(python3 -c "print(hex(int('$HOOK',16) & 0x3fff))")
# v4-core src/libraries/Hooks.sol:30,38: AFTER_INITIALIZE = 1<<12, BEFORE_SWAP = 1<<7
[[ $FLAGS == 0x1080 ]] && ok PASS "hook address carries exactly AFTER_INITIALIZE|BEFORE_SWAP ($FLAGS)" || ok FAIL "hook flags $FLAGS"
[[ $(cast call $HOOK 'poolManager()(address)' --rpc-url $F) == "$PM" ]] && ok PASS "hook.poolManager() = official PoolManager" || ok FAIL "hook manager"
[[ $(cast call $HOOK 'isTrustedRouter(address)(bool)' $ROUTER --rpc-url $F) == true ]] && ok PASS "router is the hook's trusted router" || ok FAIL "trusted router"

HOOK=$HOOK ROUTER=$ROUTER forge script script/PoolAndSwap.s.sol:CreatePool "${FS[@]}" > "$W/pool.out" 2>&1
T0=$(awk '/token0 /{print $2}' "$W/pool.out" | tail -1); T1=$(awk '/token1 /{print $2}' "$W/pool.out" | tail -1)
POOLID=$(grep -A1 '^ *PoolId' "$W/pool.out" | tail -1 | tr -d ' ')
[[ -n $T0 && -n $T1 && $POOLID =~ ^0x[0-9a-f]{64}$ ]] && ok PASS "pool created: $POOLID (aUSD/aPAI, dynamic fee, spacing 60)" || { ok FAIL "pool"; tail -20 "$W/pool.out"; echo "$pass passed, $fail failed"; exit 1; }
LIQ=$(cast call $SV 'getLiquidity(bytes32)(uint128)' $POOLID --rpc-url $F | awk '{print $1}')
[[ $LIQ != 0 ]] && ok PASS "StateView.getLiquidity = $LIQ" || ok FAIL "no liquidity"

true
# The fee the PoolManager actually charged: last field of Swap(id, sender, amount0, amount1, sqrtPriceX96, liquidity, tick, fee).
swapfee() {
  local tx; tx=$(python3 -c "import json,glob;r=json.load(open(sorted(glob.glob('$W/broadcast/PoolAndSwap.s.sol/$CID/run-latest.json'))[0]));print(r['receipts'][-1]['transactionHash'])")
  cast receipt $tx --json --rpc-url $F | python3 -c "
import json,sys
t='$(cast keccak 'Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)')'
for l in json.load(sys.stdin)['logs']:
    if l['topics'][0]==t and l['topics'][1].lower()=='${POOLID}'.lower(): print(int(l['data'][2:][-64:],16))"
}
HOOK=$HOOK ROUTER=$ROUTER TOKEN0=$T0 TOKEN1=$T1 forge script script/PoolAndSwap.s.sol:Swap "${FS[@]}" > "$W/swap1.out" 2>&1
F1=$(swapfee); O1=$(awk '/amountOut/{print $2}' "$W/swap1.out" | tail -1)
[[ $F1 == 1618 ]] && ok PASS "swap as non-holder: PoolManager charged 1618 pips (0.1618%), out $O1" || { ok FAIL "non-holder fee: '$F1'"; tail -15 "$W/swap1.out"; }

cast send $INFT 'mint(address)' $ME --rpc-url $F --unlocked --from $ME >/dev/null
[[ $(cast call $HOOK 'isHolder(address)(bool)' $ME --rpc-url $F) == true ]] && ok PASS "after mint, hook.isHolder(agent) = true" || ok FAIL "isHolder"
HOOK=$HOOK ROUTER=$ROUTER TOKEN0=$T0 TOKEN1=$T1 forge script script/PoolAndSwap.s.sol:Swap "${FS[@]}" > "$W/swap2.out" 2>&1
F2=$(swapfee); O2=$(awk '/amountOut/{print $2}' "$W/swap2.out" | tail -1)
[[ $F2 == 618 ]] && ok PASS "swap as holder: PoolManager charged 618 pips (0.0618%), out $O2" || { ok FAIL "holder fee: '$F2'"; tail -15 "$W/swap2.out"; }

echo "gas spent by agent-8004 on the fork (deploy + pool + 2 swaps + stand-in): $(python3 -c "print(($BAL0 - $(cast balance $ME --rpc-url $F))/1e18)") ETH"
cd "$ROOT"
[[ $(cd "$ROOT" && { git status --porcelain --ignored -- uniswap testnet; ls -R uniswap/hook/broadcast 2>/dev/null; } | md5sum) == "$REPO_SUM" ]] && ok PASS "repo untouched (no broadcast/ receipts, proof.json unchanged)" || ok FAIL "repo changed"
echo "$pass passed, $fail failed"
[[ $fail == 0 ]]
