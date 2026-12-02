#!/usr/bin/env bash
# Hostile audit, angle C: the REAL DeployINFT4.s.sol ceremony on anvil, under hostility.
#
#   cd deploy/iNFT4 && bash test/hostile/anvil/C_ceremony.sh 2>&1 | tee test/hostile/anvil/C_ceremony.log
#
# LOCAL ONLY. anvil is started with --chain-id 8453 so the script's live-chain guards are ON (they key on
# chainid 31337/1337 only). Nothing here touches a live RPC. Every key is either a vm-made throwaway or a
# PUBLISHED test key (the point of scenario 2 is that a published key gets through).
#
# Scenarios (each prints PASS/FINDING lines; the log is the record):
#   1  hostile factory bootstrap + salt front-run before the ceremony     (probe)
#   2  C14  OVERLORD = hardhat account #10 passes the N-4 guard; its public key then pauses the suite
#   3  C13  ORACLE = deployer: receipt says deployer_holds_none, chain says the deployer is the oracle
#   4  C23  a dry run (no --broadcast) writes a receipt claiming handed-off custody for contracts that do not exist
#   5  C17  a repeated run is refused at stage 1 (cannot resume)
#   6  C24  a reorg that drops the handoff: the receipt still says handed-off, the deployer holds every role
set -u
cd "$(dirname "$0")/../../.."   # deploy/iNFT4
PORT=${PORT:-8645}
RPC=http://127.0.0.1:$PORT
NICK=0x4e59b44847b379578588920cA78FbF26c0B4956C
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A
# throwaway keys, made for this run (not anvil's, so the N-4 guard sees a "real" deployer)
DEPLOYER_PK=0x00000000000000000000000000000000000000000000000000000000c0ffee01
ORACLE_PK=0x00000000000000000000000000000000000000000000000000000000c0ffee02
HOSTILE_PK=0x00000000000000000000000000000000000000000000000000000000c0ffee03
# hardhat node account #10 of "test test ... junk": published, and NOT in DeployOps._isPublicTestAccount
HH10_PK=0xf214f2b2cd398c806f84e317254e0f0b801d0643303237d97a22a48e01628897
DEPLOYER=$(cast wallet address --private-key $DEPLOYER_PK)
ORACLE=$(cast wallet address --private-key $ORACLE_PK)
HOSTILE=$(cast wallet address --private-key $HOSTILE_PK)
HH10=$(cast wallet address --private-key $HH10_PK)
echo "deployer=$DEPLOYER oracle=$ORACLE hostile=$HOSTILE hardhat#10=$HH10"

ANVIL_PID=
start_anvil() {
  [ -n "$ANVIL_PID" ] && kill $ANVIL_PID 2>/dev/null && wait $ANVIL_PID 2>/dev/null
  anvil --chain-id 8453 --port $PORT --silent &
  ANVIL_PID=$!
  for _ in $(seq 50); do cast chain-id --rpc-url $RPC >/dev/null 2>&1 && break; sleep 0.2; done
  for a in $DEPLOYER $ORACLE $HOSTILE $HH10; do cast rpc --rpc-url $RPC anvil_setBalance $a 0x56BC75E2D63100000 >/dev/null; done
}
cleanup() { [ -n "$ANVIL_PID" ] && kill $ANVIL_PID 2>/dev/null; rm -f deployments/8453/hostile-C*.json; rmdir deployments/8453 2>/dev/null; true; }
trap cleanup EXIT

bootstrap_factory() { # from the HOSTILE account: anyone can, and it must not matter
  local init; init=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["bytecode"])' ../artifacts/create3d/Create3d.json)
  local salt; salt=$(cast keccak "deltaverse.create3d.v1")
  cast send --rpc-url $RPC --private-key $HOSTILE_PK $NICK "${salt}${init#0x}" >/dev/null
  [ "$(cast code --rpc-url $RPC $FACTORY | wc -c)" -gt 10 ] && echo "factory placed by a hostile account at $FACTORY"
}

run_ceremony() { # $1 = receipt stage; extra env from caller; $2 = extra forge flags
  DEPLOYER_PRIVATE_KEY=$DEPLOYER_PK EXPECTED_CHAIN_ID=8453 RECEIPT_STAGE=$1 \
  INFT_SALT=${INFT_SALT:-hostile.c.nft} THOT_SALT=${THOT_SALT:-hostile.c.thot} AGENCY_SALT=${AGENCY_SALT:-hostile.c.agency} \
    forge script script/DeployINFT4.s.sol --rpc-url $RPC ${2:---broadcast} 2>&1
}

addr_from_receipt() { python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$1" "$2"; }
ADMIN=0x0000000000000000000000000000000000000000000000000000000000000000

echo; echo "=== 1  hostile factory bootstrap + salt front-run (probe) ==="
start_anvil
bootstrap_factory
SALT_NFT=$(cast keccak "hostile.c.nft")
FR=$(cast call --rpc-url $RPC $FACTORY "addressOf(address,bytes32)(address)" $HOSTILE $SALT_NFT)
OURS=$(cast call --rpc-url $RPC $FACTORY "addressOf(address,bytes32)(address)" $DEPLOYER $SALT_NFT)
cast send --rpc-url $RPC --private-key $HOSTILE_PK $FACTORY "deploy(bytes32,bytes)" $SALT_NFT 0x600a600c600039600a6000f3602a60005260206000f3 >/dev/null
echo "hostile copy of the salt landed at $FR; the deployer's address $OURS is still empty: $(cast code --rpc-url $RPC $OURS)"

echo; echo "=== 2  C14  OVERLORD = hardhat #10 (published key) on a non-local chain id ==="
OUT=$(OVERLORD=$HH10 ORACLE=$ORACLE run_ceremony hostile-C14)
echo "$OUT" | grep -E "stage (0|6|7|8)|Error|revert|STAND|ONCHAIN EXECUTION COMPLETE" | head -20
R=deployments/8453/hostile-C14.json
if [ -f $R ]; then
  NFT=$(addr_from_receipt $R iNFT_7857)
  echo "receipt custody: $(addr_from_receipt $R custody); allow_public_test_keys flag present: $(grep -c allow_public_test_keys $R)"
  cast send --rpc-url $RPC --private-key $HH10_PK $NFT "pause()" >/dev/null && \
  cast send --rpc-url $RPC --private-key $HH10_PK $NFT "grantRole(bytes32,address)" $ADMIN $HOSTILE >/dev/null
  echo "FINDING C14: anyone with the published hardhat #10 key paused the suite: paused()=$(cast call --rpc-url $RPC $NFT 'paused()(bool)'), hostile is admin: $(cast call --rpc-url $RPC $NFT 'hasRole(bytes32,address)(bool)' $ADMIN $HOSTILE)"
else
  echo "PROBE: refused (no receipt)"
fi

echo; echo "=== 3  C13  ORACLE = deployer: what the receipt says vs what the chain says ==="
start_anvil; bootstrap_factory
OUT=$(OVERLORD=$HOSTILE ORACLE=$DEPLOYER TREASURY=$DEPLOYER FEE_RECIPIENT=$DEPLOYER run_ceremony hostile-C13)
echo "$OUT" | grep -E "stage (6|7|8)|Error|revert" | head
R=deployments/8453/hostile-C13.json
NFT=$(addr_from_receipt $R iNFT_7857); AG=$(addr_from_receipt $R Agency)
echo "receipt: deployer_holds_none=$(addr_from_receipt $R deployer_holds_none) custody=$(addr_from_receipt $R custody)"
echo "chain:   oracle()=$(cast call --rpc-url $RPC $NFT 'oracle()(address)') treasury()=$(cast call --rpc-url $RPC $NFT 'treasury()(address)') feeRecipient()=$(cast call --rpc-url $RPC $AG 'feeRecipient()(address)')"
echo "chain:   deployer holds ORACLE_ROLE: $(cast call --rpc-url $RPC $NFT 'hasRole(bytes32,address)(bool)' $(cast keccak ORACLE_ROLE) $DEPLOYER)"
echo "FINDING C13 if the three addresses above equal deployer=$DEPLOYER"

echo; echo "=== 5  C17  the same run again: refused at stage 1, no resume path ==="
OUT=$(OVERLORD=$HOSTILE ORACLE=$DEPLOYER TREASURY=$DEPLOYER FEE_RECIPIENT=$DEPLOYER run_ceremony hostile-C17)
echo "$OUT" | grep -E "already occupied|Error" | head -3

echo; echo "=== 4  C23  dry run (no --broadcast): a receipt is written anyway ==="
start_anvil; bootstrap_factory
OUT=$(OVERLORD=$HOSTILE ORACLE=$ORACLE run_ceremony hostile-C23 " ")
R=deployments/8453/hostile-C23.json
if [ -f $R ]; then
  NFT=$(addr_from_receipt $R iNFT_7857)
  echo "receipt: handoff_done=$(addr_from_receipt $R handoff_done) deployer_holds_none=$(addr_from_receipt $R deployer_holds_none) iNFT_7857=$NFT"
  echo "chain:   code at iNFT_7857: '$(cast code --rpc-url $RPC $NFT)' (0x = nothing deployed)"
  echo "receipt broadcast=$(addr_from_receipt $R broadcast)  (since 2026-11-28 a dry run says broadcast=False)"
  echo "FINDING C23 (before 2026-11-28): a simulation wrote a custody receipt for contracts that do not exist"
fi

echo; echo "=== 6  C24  a reorg drops the handoff after the receipt was written ==="
start_anvil; bootstrap_factory
B0=$(cast block-number --rpc-url $RPC)
OUT=$(OVERLORD=$HOSTILE ORACLE=$ORACLE run_ceremony hostile-C24 "--broadcast --slow")
R=deployments/8453/hostile-C24.json
NFT=$(addr_from_receipt $R iNFT_7857)
B1=$(cast block-number --rpc-url $RPC)
echo "ceremony mined blocks $((B0+1))..$B1; receipt custody=$(addr_from_receipt $R custody)"
# stage 6 is the last 15 transactions: nft 4 grants + 4 renounces, thot 2 grants + 1 renounce (the deployer never held PILLAR), agency 2+2
if cast rpc --rpc-url $RPC anvil_reorg 15 '[]' >/dev/null 2>&1; then how=anvil_reorg; else
  # fallback: replay the chain up to the block before stage 6 on a fresh node is not possible without the txs,
  # so model the reorg with anvil_rollback if the node has it
  cast rpc --rpc-url $RPC anvil_rollback 15 >/dev/null 2>&1 && how=anvil_rollback || how=none
fi
echo "reorg method: $how; head now $(cast block-number --rpc-url $RPC)"
echo "chain after reorg: deployer admin=$(cast call --rpc-url $RPC $NFT 'hasRole(bytes32,address)(bool)' $ADMIN $DEPLOYER) overlord admin=$(cast call --rpc-url $RPC $NFT 'hasRole(bytes32,address)(bool)' $ADMIN $HOSTILE)"
echo "receipt still says: deployer_holds_none=$(addr_from_receipt $R deployer_holds_none)"
echo "receipt broadcast=$(addr_from_receipt $R broadcast) oracle=$(addr_from_receipt $R oracle) treasury=$(addr_from_receipt $R treasury) feeRecipient=$(addr_from_receipt $R feeRecipient)"
echo "done"
