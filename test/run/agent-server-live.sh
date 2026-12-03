#!/usr/bin/env bash
# agent-server-live.sh: the real agent/src/server.ts against the LIVE Hedera testnet mirror node and the real x402
# facilitators, with a read-only stand-in signer (test/run/fakes/readonly-signerd.mjs): no key is loaded, nothing is
# paid, signed or booked. Checks every front door as a buyer would see it today.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); W=$(mktemp -d /tmp/ap-live-XXXX); FP=; SP=
trap '[[ -n $SP ]] && { pkill -P $SP 2>/dev/null; kill $SP 2>/dev/null; }; [[ -n $FP ]] && kill $FP 2>/dev/null; rm -rf "$W"' EXIT
pass=0; fail=0
ok() { if [[ $1 == PASS ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; printf "%-5s %s\n" "$1" "$2"; }
node "$ROOT/test/run/fakes/readonly-signerd.mjs" "$W/h.sock" & FP=$!; sleep 1
(cd "$ROOT/agent" && exec env SIGNERD_SOCKET=$W/h.sock SIGND_SOCKET=$W/none.sock PORT=8482 ADMIN_PORT=8483 \
  PUBLIC_URL=https://agents.agenticplace.pythai.net node --import tsx src/server.ts > "$W/server.log" 2>&1) & SP=$!
for i in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8482/ && break; sleep 0.5; done
J() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
echo "server: $(head -3 "$W/server.log" | tr '\n' ' ')"
H=$(curl -s http://127.0.0.1:8482/); echo "GET /  $H" | cut -c1-300
[[ $(echo "$H" | J 'd["mode"]') == normal ]] && ok PASS "live balance (mirror) above the floor: normal prices" || ok FAIL "mode: $H"
P=$(curl -s -D - -o /dev/null http://127.0.0.1:8482/signal | grep -i '^payment-required' | cut -d' ' -f2 | tr -d '\r' | base64 -d)
echo "402 terms: $(echo "$P" | J '[(a["network"],a["amount"],a["payTo"]) for a in d["accepts"]]')"
[[ $(echo "$P" | J '[a for a in d["accepts"] if a["network"]=="hedera:testnet"][0]["payTo"]') == 0.0.11711769 ]] && ok PASS "HTTP 402: HBAR rail pays agent-8004's account 0.0.11711769" || ok FAIL "402: $P"
[[ $(echo "$P" | J '[a for a in d["accepts"] if a["network"]=="hedera:testnet"][0]["amount"]') == 5000000 ]] && ok PASS "HTTP 402: signal at 0.05 HBAR (market.json)" || ok FAIL "price"
C=$(curl -s http://127.0.0.1:8482/.well-known/agent-card.json)
[[ $(echo "$C" | J 'd["supportedInterfaces"][0]["url"]') == https://agents.agenticplace.pythai.net/a2a ]] && ok PASS "A2A card on the planned host" || ok FAIL "card"
R=$(curl -s http://127.0.0.1:8482/.well-known/agent-registration.json)
[[ $(echo "$R" | J '[s["endpoint"] for s in d["services"] if s["name"]=="MCP"][0]') == https://agents.agenticplace.pythai.net/mcp ]] && ok PASS "ERC-8004 file served, MCP endpoint matches the on-chain file" || ok FAIL "registration"
T=$(curl -s http://127.0.0.1:8482/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | J '",".join(t["name"] for t in d["result"]["tools"])')
[[ $T == signal,research ]] && ok PASS "MCP tools/list: signal, research" || ok FAIL "mcp: $T"
A=$(curl -s http://127.0.0.1:8482/a2a -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"messageId":"m","role":"ROLE_USER","parts":[{"text":"signal"}]}}}' | J 'd["result"]["task"]["status"]["state"]')
[[ $A == TASK_STATE_INPUT_REQUIRED ]] && ok PASS "A2A SendMessage waits for payment" || ok FAIL "a2a: $A"
F=$(curl -s -o /dev/null -w '%{http_code}' -H 'payment-signature: bm90LWEtcGF5bWVudA==' http://127.0.0.1:8482/signal)
[[ $F == 402 || $F == 400 ]] && ok PASS "a forged payment header is not served the product (HTTP $F)" || ok FAIL "forged payment got $F"
grep -qi "error" "$W/server.log" && echo "server log errors: $(grep -i error "$W/server.log" | head -3 | cut -c1-200)"
echo "$pass passed, $fail failed"; exit $((fail > 0))
