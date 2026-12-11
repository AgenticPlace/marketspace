#!/usr/bin/env bash
# rehearse-suite.sh: the whole iNFT4 suite on local copies of the four live chains, as bankon.eth. New work, 2026-12-09.
#
#   script/rehearse-suite.sh                 all four chains (from contracts/inft4; a long run: four forks, twice)
#   CHAINS="8453 1" script/rehearse-suite.sh only these
#   REPLAY_ONLY=1 script/rehearse-suite.sh   keep the deploy runs already made; do pass 2 only
#
# Two passes per chain, each on a fresh copy:
#   1. DeployINFT4.s.sol runs as bankon.eth (the node signs for it; no key is used). Its transactions are kept in
#      deployments/mainnet-rehearsal/<chain>.json. Where the Create3d factory is absent it is placed first, by the
#      same transaction the page offers.
#   2. deploy/publish_inft.py turns those into the page's list, and deploy/replay_bridge.py sends that list in order,
#      checking each step. Then the suite is used: an agency is created and paid for, the caps refuse what they
#      should, a token moves, a THOT root is issued and attached, THOT anchors a memory.
#
# Nothing is sent to a real network. What is real: each chain's state, the Create3d factory where it exists, our
# contracts and the transactions. What is not rehearsed here: a sealed mint and a clone, which need the
# kairos-oracle's signature (covered by the unit tests and by the Hedera testnet proofs).
# The run's receipt is written under deployments/mainnet-rehearsal/, never under deployments/<chain>/: a chain's own
# folder is for what really happened there.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
CFG=config/mainnet.json; OUT=deployments/mainnet-rehearsal; mkdir -p "$OUT"
j() { python3 -c "import json,sys;d=json.load(open('$CFG'));print(eval(sys.argv[1]))" "$1"; }
OV=$(j "d['overlord']"); C3=$(j "d['factory']"); C3HASH=$(j "d['factoryCodeHash']"); ORACLE=$(j "d['oracle']")
NICK=0x4e59b44847b379578588920cA78FbF26c0B4956C
CHAINS=${CHAINS:-$(j "' '.join(map(str,d['order']))")}
PORT=${PORT:-8590}; R=http://127.0.0.1:$PORT
T=0x7070707070707070707070707070707070707071; U=0x7070707070707070707070707070707070707072   # two outsiders
W=$(mktemp -d); PASS=0; FAIL=0; A=
ok() { PASS=$((PASS + 1)); echo "ok   $*"; }; bad() { FAIL=$((FAIL + 1)); echo "FAIL $*"; }
is() { if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: got $2, wanted $3"; fi; }
lc() { tr 'A-F' 'a-f'; }
tx() { cast send "$@" --unlocked --rpc-url $R --json >"$W/last.json"; python3 -c "import sys,json;d=json.load(open('$W/last.json'));assert d['status'] in('0x1',1),str(d)[:300];print(int(d['gasUsed'],16))"; }
# refused: the node would not take it, or it was mined and reverted (with a gas limit given, cast sends without a dry run)
refused() { if cast send "$@" --unlocked --rpc-url $R --json >"$W/try.json" 2>/dev/null && [ "$(python3 -c "import json;print(json.load(open('$W/try.json'))['status'] in ('0x1',1))")" = True ]; then echo sent; else echo refused; fi; }
num() { cut -d' ' -f1; }
cast() { if [ "$1" = call ] || [ "$1" = balance ] || [ "$1" = code ]; then local i; for i in 1 2 3 4 5; do command cast "$@" && return 0; sleep 4; done; return 1; else command cast "$@"; fi; }
fork() { # fork <chainId>: a fresh copy of the chain, bankon.eth and the outsiders funded
  [ -z "$A" ] || { kill $A 2>/dev/null || true; wait $A 2>/dev/null || true; }
  anvil --fork-url "$(j "d['chains']['$1']['rpc']")" --port "$PORT" --chain-id "$1" --auto-impersonate --silent --timeout 120000 --retries 10 & A=$!
  for _ in $(seq 1 90); do command cast chain-id --rpc-url $R >/dev/null 2>&1 && break; sleep 1; done
  is "chain $1: the copy answers with chain id $1" "$(command cast chain-id --rpc-url $R)" "$1"
  for a in $OV $T $U; do cast rpc anvil_setBalance $a 0x21E19E0C9BAB2400000 --rpc-url $R >/dev/null; done   # 10,000 coins
}
trap '[ -z "$A" ] || kill $A 2>/dev/null; rm -rf "$W"' EXIT
forge build >/dev/null
C3INIT=$(python3 -c "import json;print(json.load(open('../artifacts/create3d/Create3d.json'))['bytecode'])")
python3 - "$OUT/measured.json" <<'PY'
import json, sys, os, datetime
p = sys.argv[1]; d = json.load(open(p)) if os.path.exists(p) else {}
d["date"] = datetime.date.today().isoformat(); d.setdefault("chains", {}); json.dump(d, open(p, "w"), indent=1)
PY

for CID in $CHAINS; do
  NAME=$(j "d['chains']['$CID']['name']")
  if [ -n "${REPLAY_ONLY:-}" ] && [ -f "$OUT/$CID.json" ]; then echo "== $NAME ($CID), pass 1 skipped (REPLAY_ONLY): using the kept run"; continue; fi
  echo "== $NAME ($CID), pass 1: the deploy run as bankon.eth"
  fork "$CID"
  HAD=$(cast code $C3 --rpc-url $R); C3GAS=0
  if [ "$HAD" = 0x ]; then
    C3GAS=$(tx $NICK "$(cast keccak deltaverse.create3d.v1)${C3INIT:2}" --from $OV --gas-limit 2000000)
    echo "     the Create3d factory was absent here: placed for $C3GAS gas"
  fi
  is "$NAME: the factory's code is the canonical Create3d" "$(cast keccak "$(cast code $C3 --rpc-url $R)")" "$C3HASH"
  eval "$(python3 - "$CID" <<'PY'
import json, sys
d = json.load(open("config/mainnet.json")); c = sys.argv[1]; L = d["launch"][c]; s = d["salts"]
env = {"EXPECTED_CHAIN_ID": c, "OVERLORD": d["overlord"], "FEE_RECIPIENT": d["overlord"], "ORACLE": d["oracle"],
       "TOKEN_NAME": d["token"]["name"], "TOKEN_SYMBOL": d["token"]["symbol"], "THOT_NAME": d["thot"]["name"], "THOT_SYMBOL": d["thot"]["symbol"],
       "ROYALTY_FEE_BPS": d["token"]["royaltyBps"], "CLONE_FEE_WEI": d["token"]["cloneFeeWei"],
       "SEAT_GAS_UNITS": L["seatGasUnits"], "CREATION_GAS_UNITS": L["creationGasUnits"], "GAS_PRICE_FLOOR_WEI": L["gasPriceFloorWei"],
       "AGENCIES_PER_DAY": L["agenciesPerDay"], "SEAT_CAP": L["seatCap"], "DEFER_AGENCY_MINTER": 1, "RECEIPT_STAGE": "fork-rehearsal",
       "INFT_SALT": s["iNFT_7857"], "THOT_SALT": s["THOT_v1"], "AGENCY_SALT": s["Agency"],
       "ERC6551_REGISTRY_SALT": s["ERC6551Registry"], "INFT_ACCOUNT_SALT": s["iNFTAccount"], "EVOLUTION_SALT": s["iNFTEvolution"],
       "DNFT_EVOLUTION_SALT": s["dNFTEvolution"], "ATTRIBUTES_SALT": s["iNFTAttributes"], "COMMITMENT_REGISTRY_SALT": s["THOTCommitmentRegistry"]}
for k, v in env.items():
    if str(v) != "": print(f"export {k}='{v}'")
PY
)"
  HADDIR=0; [ -d "deployments/$CID" ] && HADDIR=1
  unset DEPLOYER_PRIVATE_KEY
  if forge script script/DeployINFT4.s.sol --rpc-url $R --broadcast --unlocked --sender $OV --slow >"$W/run-$CID.log" 2>&1; then
    ok "$NAME: the deploy run finished, all eight stages"
  else bad "$NAME: the deploy run failed"; tail -25 "$W/run-$CID.log"; continue; fi
  grep -E "^\s*stage [0-9]" "$W/run-$CID.log" | sed 's/^ */     /' | cut -c1-150 | head -60
  cp "broadcast/DeployINFT4.s.sol/$CID/run-latest.json" "$OUT/$CID.json"
  mv "deployments/$CID/fork-rehearsal.json" "$OUT/$CID.receipt.json"; [ "$HADDIR" = 1 ] || rmdir "deployments/$CID"
  python3 - "$OUT" "$CID" "$C3GAS" "$(cast gas-price --rpc-url $R)" <<'PY'
import json, sys
out, cid, c3, gp = sys.argv[1:]; m = json.load(open(f"{out}/measured.json")); run = json.load(open(f"{out}/{cid}.json"))
gas = sum(int(r["gasUsed"], 16) for r in run["receipts"])
m["chains"][cid] = {"create3dGas": int(c3), "deployGas": gas, "transactions": len(run["receipts"]), "gasPriceThen": int(gp)}
json.dump(m, open(f"{out}/measured.json", "w"), indent=1)
print(f"     {len(run['receipts'])} transactions, {gas:,} gas")
PY
done

[ "$FAIL" = 0 ] || { echo; echo "pass 1 failed ($FAIL): nothing is published or replayed"; exit 1; }
echo "== the page's list, written from those runs"
OUT="$W/inft.json" CHAINS="$CHAINS" python3 ../../deploy/publish_inft.py | sed 's/^/     /'
adr() { python3 -c "import json;print([c for c in json.load(open('$W/inft.json'))['chains'] if c['chainId']==$CID][0]['addresses']['$1'])"; }

for CID in $CHAINS; do
  NAME=$(j "d['chains']['$CID']['name']"); echo "== $NAME ($CID), pass 2: the page's list on a fresh copy, then the suite in use"
  [ -f "$OUT/$CID.json" ] || { bad "$NAME: no run to replay"; continue; }
  fork "$CID"
  python3 - "$W/inft.json" "$CID" "$W/one.json" <<'PY'
import json, sys
d = json.load(open(sys.argv[1])); d["chains"] = [c for c in d["chains"] if str(c["chainId"]) == sys.argv[2]]; json.dump(d, open(sys.argv[3], "w"))
PY
  if python3 ../../deploy/replay_bridge.py "$W/one.json" "$CID=$R" --measure "$W/gas-$CID.json" | sed 's/^/   /'; [ "${PIPESTATUS[0]}" = 0 ]; then
    ok "$NAME: every step of the list went through and its check holds"
  else bad "$NAME: the list did not replay"; continue; fi
  NFT=$(adr iNFT_7857); THOT=$(adr THOT_v1); AG=$(adr Agency); REG=$(adr THOTCommitmentRegistry); ATTR=$(adr iNFTAttributes); EVO=$(adr iNFTEvolution)
  MINTER=$(cast call $NFT 'MINTER_ROLE()(bytes32)' --rpc-url $R); ADMIN=0x0000000000000000000000000000000000000000000000000000000000000000

  # custody, read back
  for c in $NFT $THOT $AG $REG; do is "$NAME: bankon.eth is the admin of ${c:0:8}" "$(cast call $c 'hasRole(bytes32,address)(bool)' $ADMIN $OV --rpc-url $R)" true; done
  is "$NAME: the oracle is the kairos-oracle" "$(cast call $NFT 'oracle()(address)' --rpc-url $R | lc)" "$(echo $ORACLE | lc)"
  is "$NAME: the iNFT reads the commitment registry" "$(cast call $NFT 'commitmentRegistry()(address)' --rpc-url $R | lc)" "$(echo $REG | lc)"
  is "$NAME: the Agency can mint (the list's last step opened it)" "$(cast call $NFT 'hasRole(bytes32,address)(bool)' $MINTER $AG --rpc-url $R)" true
  N=$(j "len(d['canonicalRoots'])")
  is "$NAME: bankon.eth holds the $N canonical tokens" "$(cast call $NFT 'balanceOf(address)(uint256)' $OV --rpc-url $R | num)" "$N"
  is "$NAME: a canonical root cannot be minted again" "$(cast call $NFT 'isRootUsed(bytes32)(bool)' "$(j "d['canonicalRoots'][0]['contentRoot']")" --rpc-url $R)" true
  is "$NAME: the attributes companion finds token 1's account" "$([ "$(cast call $ATTR 'accountOf(uint256)(address)' 1 --rpc-url $R)" != 0x0000000000000000000000000000000000000000 ] && echo yes)" yes

  # an agency, bought by an outsider at the chain's own gas price
  GP=$(cast gas-price --rpc-url $R); FLOOR=$(cast call $AG 'GAS_PRICE_FLOOR()(uint256)' --rpc-url $R | num)
  TOTAL=$(cast call $AG 'quote(uint256,address)(uint256,uint256,uint256,uint256)' 2 0x0000000000000000000000000000000000000000 --rpc-url $R --from $T --gas-price "$GP" | sed -n 4p | num)
  ZERO=$(cast call $AG 'quote(uint256,address)(uint256,uint256,uint256,uint256)' 2 0x0000000000000000000000000000000000000000 --rpc-url $R --from $T --gas-price 0 2>/dev/null | sed -n 4p | num || echo "?")
  echo "     an agency of two: $TOTAL wei at $GP wei per gas (the floor is $FLOOR; quoted at a gas price of nothing: $ZERO)"
  spec() { echo "($(cast keccak "rehearsal-$CID-$1"),ar://rehearsal-$1,0x0000000000000000000000000000000000000000000000000000000000000000,768,1,\"\",false,0x0000000000000000000000000000000000000000000000000000000000000000,0x,false)"; }
  SIG='createAgency((address,address,address,string),(bytes32,string,bytes32,uint256,uint8,string,bool,bytes32,bytes,bool)[])'
  P="($T,0x0000000000000000000000000000000000000000,0x0000000000000000000000000000000000000000,rehearsal)"
  F0=$(cast balance $OV --rpc-url $R)
  G=$(tx $AG "$SIG" "$P" "[$(spec a),$(spec b)]" --from $T --value "$TOTAL" --gas-price "$GP" --gas-limit 3000000)
  EGP=$(python3 -c "import json;print(int(json.load(open('$W/last.json'))['effectiveGasPrice'],16))")
  PAID=$(cast call $AG 'quote(uint256,address)(uint256,uint256,uint256,uint256)' 2 0x0000000000000000000000000000000000000000 --rpc-url $R --from $T --gas-price "$(python3 -c "print(max($EGP,$FLOOR))")" | sed -n 4p | num)
  echo "     createAgency (2 seats): $G gas, mined at $EGP wei per gas; the fee was priced at the higher of that and the floor: $PAID wei"
  is "$NAME: the outsider holds the agency" "$(cast call $AG 'ownerOf(uint256)(address)' 1 --rpc-url $R | lc)" "$T"
  is "$NAME: the Agency keeps its two agents until they are released" "$(cast call $NFT 'balanceOf(address)(uint256)' $AG --rpc-url $R | num)" 2
  is "$NAME: the fee reached bankon.eth, all of it, and the rest came back" "$(python3 -c "print($(cast balance $OV --rpc-url $R)-$F0)")" "$PAID"
  is "$NAME: the day's count is one" "$(cast call $AG 'agenciesOnDay(uint256)(uint256)' "$(( $(cast block latest -f timestamp --rpc-url $R) / 86400 ))" --rpc-url $R | num)" 1
  CAP=$(cast call $AG 'seatCap()(uint256)' --rpc-url $R | num); MANY=$(for i in $(seq 0 "$CAP"); do printf '%s,' "$(spec "m$i")"; done)
  is "$NAME: an agency over the seat cap ($CAP) is refused" "$(refused $AG "$SIG" "$P" "[${MANY%,}]" --from $T --value 1ether --gas-limit 9000000)" refused
  is "$NAME: an outsider cannot raise the caps" "$(refused $AG 'raiseLaunchCaps(uint256,uint256)' 1000 50 --from $T --gas-limit 200000)" refused
  is "$NAME: an outsider cannot mint" "$(refused $NFT 'mintOpenAgent(address,bytes32,string,bytes32,uint256,uint8,string)' $T "$(cast keccak squat)" ar://x 0x0000000000000000000000000000000000000000000000000000000000000000 768 1 '' --from $T --gas-limit 600000)" refused
  LAST=$(cast call $NFT 'balanceOf(address)(uint256)' $OV --rpc-url $R | num); TID=$((LAST + 2))
  tx $AG 'releaseAgent(uint256,uint256)' 1 $TID --from $T --gas-limit 400000 >/dev/null
  is "$NAME: a released agent is the outsider's" "$(cast call $NFT 'ownerOf(uint256)(address)' $TID --rpc-url $R | lc)" "$T"
  tx $NFT 'transferFrom(address,address,uint256)' $T $U $TID --from $T --gas-limit 400000 >/dev/null
  is "$NAME: an agent moves to a new holder" "$(cast call $NFT 'ownerOf(uint256)(address)' $TID --rpc-url $R | lc)" "$U"

  # audit B-2, on this chain's own registry: a root is issued, then attached to canonical token 1. The root is a
  # rehearsal fixture: the canonical manifests carry no THOT4096 vector root (their manifestMerkleRoot is not one).
  ROOT=$(cast keccak "rehearsal fixture: a THOT4096 vector root")
  tx $REG 'authorizeIssuer(address)' $OV --from $OV --gas-limit 200000 >/dev/null
  tx $REG 'issueTHOT4096(bytes32,bytes32,uint256,string,string)' "$ROOT" "$(cast keccak head)" 0 "$(j "d['canonicalRoots'][0]['storageURI']")" '' --from $OV --gas-limit 600000 >/dev/null
  tx $NFT 'attachThotRoot(uint256,bytes32)' 1 "$ROOT" --from $OV --gas-limit 300000 >/dev/null
  is "$NAME: token 1 carries its issued THOT root" "$(cast call $NFT 'thotRootOf(uint256)(bytes32)' 1 --rpc-url $R)" "$ROOT"
  is "$NAME: a root the registry never issued is refused" "$(refused $NFT 'attachThotRoot(uint256,bytes32)' 2 "$(cast keccak never)" --from $OV --gas-limit 300000)" refused

  # THOT anchors a memory once a pillar is named
  tx $THOT 'grantRole(bytes32,address)' "$(cast call $THOT 'PILLAR_ROLE()(bytes32)' --rpc-url $R)" $OV --from $OV --gas-limit 200000 >/dev/null
  tx $THOT 'commit(address,bytes32,bytes32,address,bytes32)' $OV "$(cast keccak memory)" "$(cast keccak chat)" $OV 0x0000000000000000000000000000000000000000000000000000000000000000 --from $OV --gas-limit 600000 >/dev/null
  is "$NAME: THOT anchored one memory" "$(cast call $THOT 'balanceOf(address)(uint256)' $OV --rpc-url $R | num)" 1

  python3 - "$OUT" "$CID" "$W/gas-$CID.json" "$G" "$TOTAL" "$GP" <<'PY'
import json, sys
out, cid, g, agency, total, gp = sys.argv[1:]; m = json.load(open(f"{out}/measured.json")); steps = json.load(open(g))[cid]
m["chains"][cid].update({"steps": steps, "listGas": sum(steps.values()), "createAgency2Gas": int(agency), "agencyOfTwoWei": int(total), "gasPriceAtAgency": int(gp)})
json.dump(m, open(f"{out}/measured.json", "w"), indent=1)
PY
done
echo; echo "iNFT4 suite rehearsal ($CHAINS): $PASS passed, $FAIL failed (local copies only; nothing was sent to a real network)"; [ "$FAIL" = 0 ]
