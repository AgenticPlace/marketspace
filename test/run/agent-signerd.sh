#!/usr/bin/env bash
# agent-signerd.sh: start hedera-signerd under the vault (run-with-key) with a throwaway agent, offline, and attack it.
# No network, no transactions: the account id is given, and no ledger topic is configured.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); PY="$ROOT/vault/.venv/bin/python"
W=$(mktemp -d /tmp/ap-XXXX); chmod 700 "$W"; PID=
# Stop the vault wrapper AND its daemon: killing the wrapper alone left signerd running (found 2026-12-03, six strays).
trap '[[ -n $PID ]] && { pkill -P $PID 2>/dev/null; kill $PID 2>/dev/null; }; rm -rf "$W"' EXIT
export BANKON_VAULT_DIR=$W/store BANKON_DATA_DIR=$W/data
"$PY" - "$W/g.json" <<'PY'
import json,sys; from eth_account import Account
a=Account.create(); k=a.key.hex(); k=k if k.startswith("0x") else "0x"+k
json.dump({"wallets":[{"address":a.address,"private_key":k}]},open(sys.argv[1],"w"))
PY
"$PY" "$ROOT/vault/agentvault.py" store-agent --agent t1 --grind "$W/g.json" > /dev/null; rm -f "$W/g.json"
K=$("$PY" -c 'import sys;sys.path.insert(0,sys.argv[1]);import agentsign as a;v=a.open_unlocked_vault();print(v.retrieve("t1:pk")[2:]);v.lock()' "$ROOT/vault")
[[ ${#K} -eq 64 ]] || { echo "FAIL could not read the throwaway key back"; exit 1; }
# The repo policy, plus a test owner for allowance draws (policy.allowance.owner is empty in the repo: draws off).
python3 -c 'import json,sys;d=json.load(open(sys.argv[1]));d["allowance"]["owner"]="0.0.7007";json.dump(d,open(sys.argv[2],"w"))' "$ROOT/agent/policy.json" "$W/policy.json"
AGENT_POLICY=$W/policy.json SIGNERD_SOCKET=$W/h.sock AGENT_STATE=$W/state AGENT_ACCOUNT_ID=0.0.5005 \
  "$PY" "$ROOT/vault/agentvault.py" run-with-key --agent t1 -- node --import "$ROOT/agent/node_modules/tsx/dist/esm/index.mjs" "$ROOT/agent/src/signerd.ts" > "$W/out.txt" 2>&1 & PID=$!
for i in $(seq 1 60); do [[ -S $W/h.sock ]] && break; sleep 0.5; done
ok() { printf "%-5s %s\n" "$1" "$2"; }
[[ -S $W/h.sock ]] || { ok FAIL "daemon did not start"; cat "$W/out.txt"; exit 1; }
[[ $(stat -c %a "$W/h.sock") == 600 ]] && ok PASS "socket is owner-only (0600)" || ok FAIL "socket mode $(stat -c %a "$W/h.sock")"
C() { curl -s --unix-socket "$W/h.sock" "$@"; }
pr() { python3 -c 'import base64,json,sys;print(base64.b64encode(json.dumps({"x402Version":2,"resource":{"url":"https://shop.example/data"},"accepts":[{"scheme":"exact","network":sys.argv[3],"amount":sys.argv[1],"asset":"0.0.0","payTo":sys.argv[2],"maxTimeoutSeconds":180,"extra":{"feePayer":"0.0.7162784"}}]}).encode()).decode())' "$@"; }
C http://x/status | grep -q '"accountId":"0.0.5005"' && ok PASS "status reports the agent account" || ok FAIL "status"
R=$(C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pr 25000000 0.0.6006 hedera:testnet)\"}")
python3 - "$R" <<'PY' && ok PASS "in-policy payment signed (0.25 HBAR to 0.0.6006)" || ok FAIL "in-policy payment: $R"
import sys,json,base64; d=json.loads(sys.argv[1]); p=json.loads(base64.b64decode(d["paymentSignature"])); assert p["accepted"]["amount"]=="25000000"
PY
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pr 900000000 0.0.6006 hedera:testnet)\"}" | grep -q "per-payment" && ok PASS "over the per-payment cap: refused" || ok FAIL "over-cap payment"
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pr 1000 0.0.5005 hedera:testnet)\"}" | grep -q "denied" && ok PASS "paying itself: refused" || ok FAIL "self-payment"
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pr 1000 0.0.6006 hedera:mainnet)\"}" | grep -qi "network\|no.*scheme\|not.*support" && ok PASS "mainnet terms: refused" || ok FAIL "mainnet payment"
for i in 1 2 3 4 5; do C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pr 99000000 0.0.6006 hedera:testnet)\"}" > "$W/last.json"; done
grep -q "daily cap" "$W/last.json" && ok PASS "daily cap (5 HBAR) stops a burst of payments" || ok FAIL "daily cap: $(cat $W/last.json)"
# Base rail (USDC on Base Sepolia, EIP-3009), 2026-12-03
USDC=0x036CbD53842c5426634e7929541eC2318f3dCF7e; SELLER=0x1111111111111111111111111111111111111111
ME=$(C http://x/status | python3 -c 'import sys,json;print(json.load(sys.stdin)["evm"])')
pb() { python3 -c 'import base64,json,sys;x={"name":"USDC","version":"2"};x.update(json.loads(sys.argv[4]) if len(sys.argv)>4 else {});print(base64.b64encode(json.dumps({"x402Version":2,"resource":{"url":"https://shop.example/data"},"accepts":[{"scheme":"exact","network":"eip155:84532","amount":sys.argv[1],"asset":sys.argv[3],"payTo":sys.argv[2],"maxTimeoutSeconds":180,"extra":x}]}).encode()).decode())' "$@"; }
C http://x/status | grep -q '"base":{"network":"eip155:84532"' && ok PASS "status reports the Base rail and its caps" || ok FAIL "base status"
R=$(C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pb 50000 $SELLER $USDC)\"}")
python3 - "$R" "$ME" <<'PY' && ok PASS "Base: in-policy USDC payment signed as EIP-3009 from the agent" || ok FAIL "base payment: $R"
import sys,json,base64; d=json.loads(sys.argv[1]); p=json.loads(base64.b64decode(d["paymentSignature"])); a=p["payload"]["authorization"]
assert p["accepted"]["network"]=="eip155:84532" and a["value"]=="50000" and a["from"].lower()==sys.argv[2].lower() and d["accepted"]["network"]=="eip155:84532"
PY
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pb 250001 $SELLER $USDC)\"}" | grep -q "per-payment" && ok PASS "Base: over the per-payment cap: refused" || ok FAIL "base over-cap"
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pb 1000 $ME $USDC)\"}" | grep -q "denied" && ok PASS "Base: paying itself: refused" || ok FAIL "base self-payment"
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pb 1000 $SELLER 0x0000000000000000000000000000000000000bad)\"}" | grep -q "not allowed" && ok PASS "Base: another token: refused" || ok FAIL "base other asset"
C -X POST http://x/x402/pay -d "{\"paymentRequired\":\"$(pb 1000 $SELLER $USDC '{"assetTransferMethod":"permit2"}')\"}" | grep -q "refusing to sign PermitWitnessTransferFrom" && ok PASS "Base: a Permit2 signature request: refused" || ok FAIL "base permit2"
C -X POST http://x/bridge/raise -d '{"amountUsdc":"1000000"}' | grep -q "bridge disabled" && ok PASS "bridge: refused while policy.bridge is disabled (no deployed addresses)" || ok FAIL "bridge disabled"
C -X POST http://x/hcs/submit -d '{"line":{"kind":"earn"}}' | grep -q "no ledger topic" && ok PASS "ledger write without a configured topic: refused" || ok FAIL "hcs submit"
C -X POST http://x/nope -d '{}' | grep -q "not found" && ok PASS "unknown route: 404" || ok FAIL "unknown route"
grep -rqi -- "$K" "$W/out.txt" "$W/state" && ok FAIL "the key appears in daemon output or state" || ok PASS "the key appears nowhere in daemon output or state"
tr '\0' '\n' < /proc/$(pgrep -f "agent/src/signerd.ts" | tail -1)/environ 2>/dev/null | grep -qi -- "$K" && ok FAIL "key in the daemon's environment" || ok PASS "key not in the daemon's environment"
# Allowance draws: refused before any network call when over the per-draw cap, malformed or zero; status shows the budget.
C http://x/status | grep -q '"allowance":{"owner":"0.0.7007"' && ok PASS "status shows the owner's allowance budget" || ok FAIL "allowance status"
C -X POST http://x/allowance/draw -d '{"amountTinybar":"5000000001"}' | grep -q "exceeds the per-draw cap" && ok PASS "allowance draw over the per-draw cap: refused" || ok FAIL "allowance per-draw cap"
C -X POST http://x/allowance/draw -d '{"amountTinybar":"1.5"}' | grep -q "whole number" && ok PASS "allowance draw of a fraction: refused" || ok FAIL "allowance fraction"
C -X POST http://x/allowance/draw -d '{"amountTinybar":"0"}' | grep -q "must be positive" && ok PASS "allowance draw of zero: refused" || ok FAIL "allowance zero"
[[ ! -s $W/state/allowance.jsonl ]] && ok PASS "refused draws reserve nothing" || ok FAIL "a refused draw was recorded"
# Stopping the vault wrapper with a plain SIGTERM must stop the key-holding daemon too (no orphan keeps the key).
D=$(pgrep -P "$PID" -f "agent/src/signerd.ts" | head -1)
kill -TERM "$PID"; for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$D" 2>/dev/null || break; sleep 0.5; done
kill -0 "$D" 2>/dev/null && { ok FAIL "SIGTERM to the vault wrapper left signerd running (orphan holding the key)"; kill "$D"; } || ok PASS "SIGTERM to the vault wrapper stops signerd too"
PID=
