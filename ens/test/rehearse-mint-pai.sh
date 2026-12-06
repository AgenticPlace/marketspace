#!/usr/bin/env bash
# rehearse-mint-pai.sh: mintPAI and NameEscrow on a local anvil fork of Base Sepolia, against the live CreditWell,
# swapPAI, PAI, Circle's test USDC and the Uniswap v3 USDC/WETH pool. Nothing is sent to Base Sepolia; no key is used.
#
#   ens/test/rehearse-mint-pai.sh        BASE_SEPOLIA_RPC (default https://sepolia.base.org), PORT (default 8576)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=true CONFIG=none UPSTREAM=${BASE_SEPOLIA_RPC:-https://sepolia.base.org} CHAIN_ID=84532 PORT=${PORT:-8576}
. "$HERE/lib-fork.sh"
D=$HERE/../../bridge/drawbridge/deployments/testnet.json
WELL=$(jq -r '.chains["84532"].contracts.CreditWell.address' "$D"); SWAP=$(jq -r '.chains["84532"].contracts.swapPAI.address' "$D")
USDC=$(jq -r '.chains["84532"].usdc' "$D"); PAI=$(c "$WELL" 'pai()(address)')
WETH=0x4200000000000000000000000000000000000006
PATHIN=$(cast concat-hex "$WETH" 0x000bb8 "$USDC")   # WETH -(0.3%)-> USDC
APPROVER=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 DEPLOYER=0x00000000000000000000000000000000000D3910
BUYER=0x00000000000000000000000000000000000B0B01 OWNER=0x00000000000000000000000000000000000B0B02
impersonate "$APPROVER" "$DEPLOYER" "$BUYER"
cast rpc --rpc-url "$FORK" anvil_setBalance "$BUYER" 0x8ac7230489e80000 >/dev/null   # 10 ETH
E=000000000000000000
tx() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); }
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 200 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
deploy() { local rc; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$DEPLOYER" --json --create "$(jq -r .bytecode.object "$HERE/../contracts/out/$2/$1.json")${3#0x}"); jq -r .contractAddress <<<"$rc"; }
bal() { c "$1" 'balanceOf(address)(uint256)' "$2" | awk '{print $1}'; }
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
ESC=$(deploy NameEscrow name_escrow.sol "$(cast abi-encode 'c(address,string,address,uint256[9])' "$PAI" bankon.eth "$APPROVER" "[100$E,50$E,20$E,10$E,5$E,4$E,3$E,2$E,1$E]")")
MINT=$(deploy mintPAI mint_pai.sol "$(cast abi-encode 'c(address,address,address)' "$ESC" "$WELL" "$SWAP")")
echo "# NameEscrow $ESC, mintPAI $MINT; live CreditWell $WELL, swapPAI $SWAP, PAI $PAI, USDC $USDC"
expect "mintPAI reads PAI from the live CreditWell" "$(c "$MINT" 'PAI()(address)')" "$PAI"
expect "a 4-letter name is quoted at 50 PAI and 50 USDC" "$(c "$MINT" 'quote(string)(uint256,uint256)' abcd | awk '{print $1}' | paste -sd, )" "50$E,50000000"

echo; echo "## 1. pay in the chain's coin: ETH -> USDC on Uniswap -> PAI at the CreditWell -> escrow"
tx "$BUYER" "$MINT" 'payWithCoin(string,address,bytes,uint256,uint256)' zebra-77-long "$OWNER" "$PATHIN" 1000000000 9999999999 --value 0.001ether; refused "too little ETH for the price is refused, and nothing is taken"
B0=$(cast balance --rpc-url "$FORK" "$BUYER")
tx "$BUYER" "$MINT" 'payWithCoin(string,address,bytes,uint256,uint256)' zebra-77-long "$OWNER" "$PATHIN" 5000000000000000 9999999999 --value 0.006ether; sent "0.005 ETH pays for zebra-77-long.bankon.eth (1 PAI)"
expect "the escrow holds exactly the price, 1 PAI" "$(bal "$PAI" "$ESC")" "1$E"
CH=$(bal "$PAI" "$BUYER"); [[ $CH != 0 ]] && ok "the PAI over the price came back to the buyer: $(cast from-wei "$CH") PAI" || bad "no change came back"
expect "mintPAI keeps no PAI" "$(bal "$PAI" "$MINT")" "0"
expect "mintPAI keeps no USDC" "$(bal "$USDC" "$MINT")" "0"
expect "mintPAI keeps no ETH" "$(cast balance --rpc-url "$FORK" "$MINT")" "0"
expect "the request is pending" "$(c "$ESC" 'pending()(uint256[])')" "[0]"
expect "the buyer, not mintPAI, is the one refunded" "$(c "$ESC" 'get(uint256)((address,address,uint256,uint64,uint8,string))' 0 | tr -d '()' | cut -d, -f1)" "$BUYER"

echo; echo "## 2. pay in USDC, 1:1"
SLOT=$(cast index address "$BUYER" 9); cast rpc --rpc-url "$FORK" anvil_setStorageAt "$USDC" "$SLOT" "$(cast to-uint256 200000000)" >/dev/null
expect "the buyer holds 200 test USDC on the fork" "$(bal "$USDC" "$BUYER")" "200000000"
tx "$BUYER" "$MINT" 'payWithUSDC(string,address)' abcd "$OWNER"; refused "without an allowance nothing is taken"
tx "$BUYER" "$USDC" 'approve(address,uint256)' "$MINT" 50000000; tx "$BUYER" "$MINT" 'payWithUSDC(string,address)' abcd "$OWNER"; sent "50 USDC pays for abcd.bankon.eth"
expect "50 USDC left the buyer" "$(bal "$USDC" "$BUYER")" "150000000"
expect "the escrow holds 51 PAI" "$(bal "$PAI" "$ESC")" "51$E"

echo; echo "## 3. rejected: the buyer is refunded in PAI, and PAI is USDC again at the CreditWell"
tx "$APPROVER" "$ESC" 'reject(uint256)' 1; sent "the approver rejects abcd"
P1=$(bal "$PAI" "$BUYER"); expect "the buyer got the 50 PAI" "$(python3 -c "print($P1-$CH)")" "50$E"
tx "$BUYER" "$PAI" 'approve(address,uint256)' "$WELL" 50$E; tx "$BUYER" "$WELL" 'redeem(uint256,address)' 50$E "$BUYER"; sent "the buyer redeems 50 PAI at the CreditWell"
expect "the buyer has all 200 USDC again" "$(bal "$USDC" "$BUYER")" "200000000"

echo; echo "## 4. pay in PAI, and accept"
tx "$BUYER" "$USDC" 'approve(address,uint256)' "$WELL" 20000000; tx "$BUYER" "$WELL" 'deposit(uint256,address)' 20000000 "$BUYER"
tx "$BUYER" "$PAI" 'approve(address,uint256)' "$MINT" 20$E; tx "$BUYER" "$MINT" 'payWithPAI(string,address)' abcde "$OWNER"; sent "20 PAI pays for abcde.bankon.eth"
A0=$(bal "$PAI" "$APPROVER")
tx "$APPROVER" "$ESC" 'accept(uint256)' 2; sent "the approver accepts abcde"
tx "$APPROVER" "$ESC" 'accept(uint256)' 0; sent "the approver accepts zebra-77-long"
expect "bankon.eth's wallet received 21 PAI" "$(python3 -c "print($(bal "$PAI" "$APPROVER")-$A0)")" "21$E"
expect "the escrow holds nothing" "$(bal "$PAI" "$ESC")" "0"
tx "$BUYER" "$MINT" 'payWithPAI(string,address)' abcde "$OWNER"; refused "a sold name cannot be paid for again"
n=$(jq -r '[.abi[] | select(.type=="function" and (.stateMutability=="nonpayable" or .stateMutability=="payable")) | .name] | sort | join(",")' "$HERE/../contracts/out/mint_pai.sol/mintPAI.json")
expect "mintPAI's only state-changing functions" "$n" "payWithCoin,payWithPAI,payWithToken,payWithUSDC"
finish rehearse-mint-pai
