#!/usr/bin/env bash
# hostile-env.sh: attack the deploy tooling on anvil and record whether each defence holds.
#
#   test/run/hostile-env.sh [H1 H2 ...]     default: all scenarios
#
# Each scenario starts a fresh anvil, attempts one attack, and prints
#   PASS     the defence held (the run was refused with the expected reason, and nothing harmful landed)
#   FINDING  the attack got through: a real weakness to fix
# Uses throwaway keycreator keystores in a temporary vault. No real key is ever touched.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
DATE=$(date -u +%F); OUT="$ROOT/test/logs/$DATE"; mkdir -p "$OUT"; LOG="$OUT/hostile-env.log"
T=$(mktemp -d); APID=
cleanup() { [[ -n "$APID" ]] && kill "$APID" 2>/dev/null; rm -rf "$T" "$ROOT/contracts/inft4/deployments/296"; }
trap cleanup EXIT
PORT=8549; RPC=http://127.0.0.1:$PORT
NICK=0x4e59b44847b379578588920cA78FbF26c0B4956C
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
ANVIL0=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80   # published test key (anvil #0)
INIT=$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["bytecode"])' "$ROOT/contracts/artifacts/create3d/Create3d.json")

VAULT=$T "$ROOT/keycreator/keycreator.sh" signer --starts-with 0 > /dev/null
VAULT=$T "$ROOT/keycreator/keycreator.sh" oracle --starts-with 0 > /dev/null
cp "$T/oracle.address" "$T/oracle-0ac1e.address"
ME=$(cat "$T/signer.address")
W=(--keystore "$T/keystore/signer" --password-file "$T/signer.password")

fresh() {   # fresh anvil; $1 = chain id
  [[ -n "$APID" ]] && kill "$APID" 2>/dev/null && sleep 1
  anvil --port $PORT --chain-id "${1:-296}" --silent & APID=$!; sleep 2
  cast rpc anvil_setBalance "$ME" 0x56BC75E2D63100000 --rpc-url $RPC > /dev/null
  rm -rf "$ROOT/contracts/inft4/deployments/296"
}
place_factory() { cast send $NICK "$(cast keccak deltaverse.create3d.v1)${INIT#0x}" "${W[@]}" --rpc-url $RPC > /dev/null; }
suite() {   # run the suite script as the signer; extra env via "$@"
  ( cd "$ROOT/contracts/inft4" && env -u DEPLOYER_PRIVATE_KEY EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$(cat $T/oracle.address)" \
      INFT_SALT=h.nft THOT_SALT=h.thot AGENCY_SALT=h.agency "$@" \
      forge script script/DeployINFT4.s.sol --rpc-url $RPC --broadcast --skip test "${W[@]}" --sender "$ME" 2>&1 )
}
report() {  # id, verdict, detail
  printf "%-4s %-8s %s\n" "$1" "$2" "$3" | tee -a "$LOG"
}
expect_refusal() {  # id, output, regex for the refusal, description
  if grep -qE "$3" <<< "$2" && ! grep -q "ONCHAIN EXECUTION COMPLETE" <<< "$2"; then report "$1" PASS "$4"
  else report "$1" FINDING "$4"; echo "$2" | tail -15 | sed 's/^/     | /' | tee -a "$LOG"; fi
}

H1() {  # impostor code at the canonical Create3d address
  fresh 296
  RUNTIME=$(cast code $FACTORY --rpc-url http://127.0.0.1:8546 2>/dev/null)   # the real runtime, from the reference anvil if running
  [[ ${#RUNTIME} -gt 4 ]] || { place_factory; RUNTIME=$(cast code $FACTORY --rpc-url $RPC); fresh 296; }
  cast rpc anvil_setCode $FACTORY "${RUNTIME}00" --rpc-url $RPC > /dev/null   # same behaviour, different identity
  out=$(suite); expect_refusal H1 "$out" "codehash|not the canonical|identity" "impostor at the Create3d address is refused"
}
H2() {  # runbook aimed at the wrong chain
  fresh 31337
  out=$(VAULT=$T SIGNER=signer HEDERA_RPC_URL=$RPC "$ROOT/hedera/scripts/deploy-testnet.sh" --broadcast 2>&1)
  expect_refusal H2 "$out" "not Hedera testnet" "runbook refuses a non-296 chain"
}
H3() {  # published test key as deployer on a live chain id
  fresh 296; place_factory
  cast rpc anvil_setBalance 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 0x56BC75E2D63100000 --rpc-url $RPC > /dev/null
  out=$( cd "$ROOT/contracts/inft4" && EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$(cat $T/oracle.address)" DEPLOYER_PRIVATE_KEY=$ANVIL0 \
      INFT_SALT=h.nft THOT_SALT=h.thot AGENCY_SALT=h.agency forge script script/DeployINFT4.s.sol --rpc-url $RPC --broadcast --skip test 2>&1 )
  expect_refusal H3 "$out" "published|public test|stand-in|STANDIN|test account" "published test key refused as deployer"
}
H4() {  # oracle on the deployer's own key
  fresh 296; place_factory
  out=$(suite ORACLE="$ME"); expect_refusal H4 "$out" "ORACLE is the deployer" "oracle == deployer refused"
}
H5() {  # underfunded deployer
  fresh 296; place_factory
  cast rpc anvil_setBalance "$ME" 0x0 --rpc-url $RPC > /dev/null
  out=$(suite); expect_refusal H5 "$out" "balance|fund|insufficient" "underfunded deployer refused before signing"
}
H6() {  # replay: run the same deploy twice
  fresh 296; place_factory
  suite > /dev/null; out=$(suite)
  expect_refusal H6 "$out" "already occupied" "replayed deploy refused (addresses occupied)"
}
H7() {  # wrong keystore password: nothing may be broadcast
  fresh 296; place_factory
  n0=$(cast nonce "$ME" --rpc-url $RPC); echo wrong > "$T/bad.password"
  out=$( cd "$ROOT/contracts/inft4" && env -u DEPLOYER_PRIVATE_KEY EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$(cat $T/oracle.address)" \
      INFT_SALT=h.nft THOT_SALT=h.thot AGENCY_SALT=h.agency forge script script/DeployINFT4.s.sol --rpc-url $RPC --broadcast --skip test \
      --keystore "$T/keystore/signer" --password-file "$T/bad.password" --sender "$ME" 2>&1 )
  n1=$(cast nonce "$ME" --rpc-url $RPC)
  if [[ $n0 == "$n1" ]]; then expect_refusal H7 "$out" "password|decrypt|Mac Mismatch|keystore" "wrong password: refused, nonce unchanged ($n0)"
  else report H7 FINDING "wrong password but nonce moved $n0 -> $n1"; fi
}
H8() {  # keycreator: key never on stdout/stderr; no overwrite; no reuse of a stale grind file
  V=$T/h8; mkdir -p $V
  "$ROOT/keycreator/grind.sh" $V --starts-with 0 > $V/out.txt 2> $V/err.txt
  leak=$(python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));d=d.get("wallets",d);k=d[-1]["private_key"].lower().removeprefix("0x");t=(open(sys.argv[2]).read()+open(sys.argv[3]).read()).lower();print("LEAK" if k in t else "clean")' $V/grind.json $V/out.txt $V/err.txt)
  [[ $leak == clean ]] && report H8a PASS "grind: key absent from stdout/stderr" || report H8a FINDING "grind printed the key"
  "$ROOT/keycreator/grind.sh" $V --starts-with 0 > /dev/null 2>&1 && report H8b FINDING "grind overwrote an unsealed grind.json" || report H8b PASS "grind refuses to overwrite an unsealed grind.json"
  seal_out=$("$ROOT/keycreator/seal.sh" $V/grind.json $V k 2>&1)
  [[ $(stat -c %a $V/keystore/k) == 600 && $(stat -c %a $V/k.password) == 600 && $(stat -c %a $V) == 700 && ! -e $V/grind.json ]] \
    && report H8c PASS "seal: modes 700/600/600, plaintext shredded" || report H8c FINDING "seal: bad modes or plaintext left"
  grep -qiE "[0-9a-f]{64}" <<< "$seal_out" && report H8d FINDING "seal output contains a 64-hex string" || report H8d PASS "seal output carries no 64-hex secret"
  "$ROOT/keycreator/grind.sh" $V --starts-with 0 > /dev/null 2>&1
  "$ROOT/keycreator/seal.sh" $V/grind.json $V k > /dev/null 2>&1 && report H8e FINDING "seal overwrote an existing keystore" || report H8e PASS "seal refuses to overwrite an existing keystore"
}
H9() {  # the suite script with no wallet at all
  fresh 296; place_factory
  out=$( cd "$ROOT/contracts/inft4" && env -u DEPLOYER_PRIVATE_KEY EXPECTED_CHAIN_ID=296 OVERLORD=$BANKON ORACLE="$(cat $T/oracle.address)" \
      INFT_SALT=h.nft THOT_SALT=h.thot AGENCY_SALT=h.agency forge script script/DeployINFT4.s.sol --rpc-url $RPC --broadcast --skip test 2>&1 )
  expect_refusal H9 "$out" "no signer" "no wallet: refused, Foundry's default sender never signs"
}

H10() { # BANKON vault: stolen ciphertext, swapped entries, tampering, and leaks through the CLI
  [[ -x "$ROOT/vault/.venv/bin/python" ]] || { report H10 SKIP "vault venv absent"; return; }
  V=$T/h10; mkdir -p $V; chmod 700 $V
  BANKON_VAULT_DIR=$V/store BANKON_DATA_DIR=$V/data "$ROOT/vault/.venv/bin/python" -I - "$ROOT/vault" "$V" <<'PY' | while read -r id verdict msg; do report "$id" "$verdict" "$msg"; done
import sys, os, json, shutil, subprocess
from pathlib import Path
root, V = Path(sys.argv[1]), Path(sys.argv[2]); sys.path.insert(0, str(root))
from bankon_vault.vault import BankonVault
from eth_account import Account
py, av = str(root/".venv/bin/python"), str(root/"agentvault.py")
acct = Account.create(); pk = acct.key.hex(); pk = pk if pk.startswith("0x") else "0x"+pk
g = V/"g.json"; g.write_text(json.dumps({"wallets":[{"address":acct.address,"private_key":pk}]}))
run = lambda *a: subprocess.run([py, av, *a], capture_output=True, text=True, env=os.environ)
r = run("store-agent", "--agent", "h10", "--grind", str(g)); g.unlink()
out = r.stdout + r.stderr
for c in ("verify","address","list","init"): out += run(c, *(["--agent","h10"] if c in ("verify","address") else [])).stdout
print("H10a", "FINDING" if pk[2:].lower() in out.lower() else "PASS", "agentvault output never carries the key")
store = V/"store"
print("H10b", "FINDING" if pk[2:].lower().encode() in b"".join(p.read_bytes() for p in store.iterdir() if p.is_file()) else "PASS", "no plaintext key in the store files")
# stolen entries.json + .salt without .master.key: the vault must refuse rather than mint a new key
thief = V/"thief"; thief.mkdir(); shutil.copy(store/"entries.json", thief); shutil.copy(store/".salt", thief)
try:
    BankonVault(vault_dir=str(thief)).unlock_with_key_file(); print("H10c FINDING stolen ciphertext without its key file: vault minted a new key")
except RuntimeError: print("H10c PASS stolen ciphertext without .master.key: unlock refused, no new key minted")
# attacker's own key file next to stolen ciphertext: decrypt must fail
(thief/".master.key").write_bytes(os.urandom(64)); tv = BankonVault(vault_dir=str(thief)); tv.unlock_with_key_file()
try: got = tv.retrieve("h10:pk")
except Exception: got = None
print("H10d", "FINDING" if got == pk else "PASS", "stolen ciphertext + a different key file decrypts nothing")
# swap ciphertexts between entries (AAD = entry id)
def byid(doc): return {e["id"]: e for e in doc.get("entries", [])}
k1, k2 = "h10:pk", "h10:address"
if {k1, k2} <= set(byid(json.loads((store/"entries.json").read_text()))):
    sw = V/"swap"; shutil.copytree(store, sw); ds = json.loads((sw/"entries.json").read_text()); es = byid(ds)
    a, b = dict(es[k1]), dict(es[k2])
    for f in ("ciphertext","iv","nonce","tag"):
        if f in a: es[k1][f], es[k2][f] = b.get(f), a.get(f)
    os.chmod(sw/"entries.json", 0o600); (sw/"entries.json").write_text(json.dumps(ds))
    sv = BankonVault(vault_dir=str(sw)); sv.unlock_with_key_file()
    try: x = sv.retrieve(k1)
    except Exception: x = None
    print("H10e", "FINDING" if x == acct.address else "PASS", "ciphertext swapped between entries fails authentication (AAD = id)")
    # flip one ciphertext byte
    es[k1] = a; ct = a.get("ciphertext"); 
    if isinstance(ct, str) and len(ct) > 4:
        es[k1]["ciphertext"] = ct[:-2] + ("00" if ct[-2:] != "00" else "11") if all(c in "0123456789abcdef" for c in ct.lower()) else ct[:-2] + ("AA" if ct[-2:] != "AA" else "BB")
        (sw/"entries.json").write_text(json.dumps(ds)); sv = BankonVault(vault_dir=str(sw)); sv.unlock_with_key_file()
        try: x = sv.retrieve(k1)
        except Exception: x = None
        print("H10f", "FINDING" if x == pk else "PASS", "a tampered ciphertext byte is rejected")
else:
    print("H10e SKIP entries.json layout not recognised")
r = run("store-agent", "--agent", "../etc", "--grind", "/dev/null")
print("H10g", "PASS" if r.returncode != 0 and "agent id" in r.stderr else "FINDING", "path-like agent id refused")
PY
}

echo "== hostile-env $(date -u +%FT%TZ)  forge $(forge --version | head -1 | awk '{print $2}')" | tee -a "$LOG"
SCEN=("$@"); ((${#SCEN[@]})) || SCEN=(H1 H2 H3 H4 H5 H6 H7 H8 H9 H10)
for s in "${SCEN[@]}"; do "$s"; done
