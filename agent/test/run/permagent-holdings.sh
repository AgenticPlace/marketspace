#!/bin/bash
# What an iNFT's account can hold, on a fork of Base. Sends nothing to a real chain.
B=http://127.0.0.1:8552; BK=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
R=0x655147068AB83b996183f597c2d68816c6A93E92; IMPL=0xa65511eb1e10D994FeE7E4cD4ecA34236709A707; INFT=0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88; EVO=0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6
tx(){ local f=$1; shift; cast send --rpc-url $B --unlocked --from $f "$@" --json 2>&1 | python3 -c "import sys,json
t=sys.stdin.read()
try: j=json.loads(t); print('ok' if j['status'] in ('0x1',1,'1') else 'revert', int(j['gasUsed'],16))
except Exception: print('revert')"; }
own(){ cast call $INFT 'ownerOf(uint256)(address)' $1 --rpc-url $B; }
cast rpc anvil_impersonateAccount $BK --rpc-url $B >/dev/null; cast rpc anvil_setBalance $BK 0x56BC75E2D63100000 --rpc-url $B >/dev/null
SALT=$(cast call $EVO 'ACCOUNT_SALT()(bytes32)' --rpc-url $B); for i in 1 2 3; do eval A$i=$(cast call $EVO 'accountOf(uint256)(address)' $i --rpc-url $B); tx $BK $R 'createAccount(address,bytes32,uint256,address,uint256)' $IMPL $SALT 8453 $INFT $i >/dev/null; done
X(){ cast calldata 'execute(address,uint256,bytes,uint8)' $1 0 $2 0; }
echo "accounts: #1 $A1  #2 $A2  #3 $A3"
echo "ETH into #1's account: $(tx $BK $A1 --value 1000000000000000)  balance $(cast balance $A1 --rpc-url $B)"
echo "iNFT #2 into #1's account (safe transfer): $(tx $BK $INFT 'safeTransferFrom(address,address,uint256)' $BK $A1 2)  holder of #2 now $(own 2)"
echo "#2's account answers to: $(cast call $A2 'owner()(address)' --rpc-url $B)"
echo "iNFT #3 into #2's account: $(tx $BK $INFT 'safeTransferFrom(address,address,uint256)' $BK $A2 3)  holder of #3 now $(own 3)"
OUT3=$(cast calldata 'safeTransferFrom(address,address,uint256)' $A2 $BK 3)
echo "bankon.eth moves #3 out through #1's account, then #2's: $(tx $BK $A1 'execute(address,uint256,bytes,uint8)' $A2 0 $(X $INFT $OUT3) 0)  holder of #3 now $(own 3)"
echo "bankon.eth moves #2 out of #1's account: $(tx $BK $A1 'execute(address,uint256,bytes,uint8)' $INFT 0 $(cast calldata 'safeTransferFrom(address,address,uint256)' $A1 $BK 2) 0)  holder of #2 now $(own 2)"
echo "-- a ring: #1 into #2's account, then #2 into #1's account"
echo "#2 into #1's account: $(tx $BK $INFT 'safeTransferFrom(address,address,uint256)' $BK $A1 2)"
echo "#1 into #2's account: $(tx $BK $INFT 'safeTransferFrom(address,address,uint256)' $BK $A2 1)  holders: #1 $(own 1)  #2 $(own 2)"
echo "bankon.eth tries to take #1 back through #1's account: $(tx $BK $A1 'execute(address,uint256,bytes,uint8)' $A2 0 $(X $INFT $(cast calldata 'safeTransferFrom(address,address,uint256)' $A2 $BK 1)) 0)"
echo "bankon.eth tries through #2's account: $(tx $BK $A2 'execute(address,uint256,bytes,uint8)' $INFT 0 $(cast calldata 'safeTransferFrom(address,address,uint256)' $A2 $BK 1) 0)"
