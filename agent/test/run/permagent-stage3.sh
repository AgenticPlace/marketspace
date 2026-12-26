#!/bin/bash
# Stage 3 rehearsal on forks. Sends nothing to a real chain.
E1=http://127.0.0.1:8551; B1=http://127.0.0.1:8552
H=0x66604f48ef245f60C5E0cF8f94446cd6832f0666; BK=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
NAMES=0x6665a32C4E10131dB66f693CDF00fa01191b6666; REG=0x66600D1e6a6893C03026A7E232c5a949eE291666
R6551=0x655147068AB83b996183f597c2d68816c6A93E92; IMPL=0xa65511eb1e10D994FeE7E4cD4ecA34236709A707
INFT=0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88; EVO=0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6
ok(){ echo "  PASS  $1"; }; no(){ echo "  FAIL  $1"; }
imp(){ cast rpc anvil_impersonateAccount $2 --rpc-url $1 >/dev/null; cast rpc anvil_setBalance $2 0x56BC75E2D63100000 --rpc-url $1 >/dev/null; }
tx(){ local r=$1 f=$2; shift 2; cast send --rpc-url $r --unlocked --from $f "$@" --json 2>&1 | python3 -c "import sys,json
t=sys.stdin.read()
try: j=json.loads(t); print('ok' if j['status'] in ('0x1',1,'1') else 'revert', int(j['gasUsed'],16))
except Exception: print('revert', t.strip().splitlines()[-1][:150])"; }
ACC=$(cast call $EVO 'accountOf(uint256)(address)' 1 --rpc-url $B1); SALT=$(cast call $EVO 'ACCOUNT_SALT()(bytes32)' --rpc-url $B1)
echo "iNFT #1 account: $ACC"
echo "== Base: the account as the agent's wallet"
imp $B1 $BK
echo "  open account: $(tx $B1 $BK $R6551 'createAccount(address,bytes32,uint256,address,uint256)' $IMPL $SALT 8453 $INFT 1)"
[ "$(cast code $ACC --rpc-url $B1 | wc -c)" -gt 10 ] && ok "account exists at the predicted address" || no "account not created"
[ "$(cast call $ACC 'owner()(address)' --rpc-url $B1)" = "$BK" ] && ok "account answers to the iNFT's holder, bankon.eth" || no "owner is not bankon.eth"
cast rpc anvil_setBalance $ACC 0xDE0B6B3A7640000 --rpc-url $B1 >/dev/null
r=$(tx $B1 $BK $ACC 'execute(address,uint256,bytes,uint8)' 0x000000000000000000000000000000000000dEaD 1000 0x 0); [[ $r == ok* ]] && ok "holder acts through the account ($r)" || no "holder cannot act: $r"
r=$(tx $B1 0x92d7795EF1e654543b15a3945ABe9a6B620b4871 $ACC 'execute(address,uint256,bytes,uint8)' 0x000000000000000000000000000000000000dEaD 1000 0x 0 2>&1); imp $B1 0x92d7795EF1e654543b15a3945ABe9a6B620b4871; r=$(tx $B1 0x92d7795EF1e654543b15a3945ABe9a6B620b4871 $ACC 'execute(address,uint256,bytes,uint8)' 0x000000000000000000000000000000000000dEaD 1000 0x 0); [[ $r == revert* ]] && ok "a stranger cannot act through it" || no "stranger acted: $r"
r=$(tx $B1 $BK $INFT 'safeTransferFrom(address,address,uint256)' $BK $ACC 1); [[ $r == revert* ]] && ok "safe transfer of the iNFT into its own account is refused" || no "iNFT went into its own account (safe): $r"
SNAP=$(cast rpc evm_snapshot --rpc-url $B1 | tr -d '"')
r=$(tx $B1 $BK $INFT 'transferFrom(address,address,uint256)' $BK $ACC 1); if [[ $r == revert* ]]; then ok "plain transfer of the iNFT into its own account is refused"; else echo "  WARN  plain transferFrom put the iNFT into its own account ($r); owner now $(cast call $INFT 'ownerOf(uint256)(address)' 1 --rpc-url $B1)"; r2=$(tx $B1 $BK $ACC 'execute(address,uint256,bytes,uint8)' $INFT 0 $(cast calldata 'transferFrom(address,address,uint256)' $ACC $BK 1) 0); echo "        rescue attempt by the old holder: $r2"; fi
cast rpc evm_revert $SNAP --rpc-url $B1 >/dev/null
echo "== Ethereum: the name sent to that account address"
imp $E1 $H; imp $E1 $BK
echo "  code at the account address on Ethereum: $(( ($(cast code $ACC --rpc-url $E1 | wc -c)-3)/2 )) bytes"
r=$(tx $E1 $H $NAMES 'issue(string,address)' savante $ACC); echo "  issue savante.mindx.eth to the account: $r"
[ "$(cast call $REG 'findOwner(string)(address)' savante --rpc-url $E1)" = "$ACC" ] && ok "the name is now held at the account address" || no "name not at the account"
echo "  now suppose the suite is later launched on Ethereum at the same addresses:"
cast rpc anvil_setCode $R6551 $(cast code $R6551 --rpc-url $B1) --rpc-url $E1 >/dev/null; cast rpc anvil_setCode $IMPL $(cast code $IMPL --rpc-url $B1) --rpc-url $E1 >/dev/null; cast rpc anvil_setCode $INFT $(cast code $INFT --rpc-url $B1) --rpc-url $E1 >/dev/null
r=$(tx $E1 $BK $R6551 'createAccount(address,bytes32,uint256,address,uint256)' $IMPL $SALT 8453 $INFT 1); echo "  create the account on Ethereum: $r"
[ "$(cast code $ACC --rpc-url $E1 | wc -c)" -gt 10 ] && ok "the account appears at the same address on Ethereum" || no "no account at that address on Ethereum"
o=$(cast call $ACC 'owner()(address)' --rpc-url $E1); echo "  its owner() on Ethereum: $o"
TID=$(cast call $REG 'getTokenId(uint256)(uint256)' $(cast keccak savante) --rpc-url $E1 | cut -d' ' -f1)
r=$(tx $E1 $BK $ACC 'execute(address,uint256,bytes,uint8)' $REG 0 $(cast calldata 'safeTransferFrom(address,address,uint256,uint256,bytes)' $ACC $BK $TID 1 0x) 0)
[[ $r == revert* ]] && echo "  RESULT  bankon.eth cannot move the name out: it is stuck ($r)" || echo "  RESULT  bankon.eth moved the name out ($r)"
r=$(tx $E1 $H $REG 'safeTransferFrom(address,address,uint256,uint256,bytes)' $ACC $H $TID 1 0x); [[ $r == revert* ]] && echo "  RESULT  the holder of mindx.eth cannot take it back either" || echo "  NOTE    mindx.eth's holder could take it back ($r)"
