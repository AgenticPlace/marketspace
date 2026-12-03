#!/usr/bin/env bash
# agent-server-smoke.sh: start the real agent/src/server.ts against local fakes (no key, no network) and hit every door.
# The fake mirror reports 10 HBAR, under the 20 HBAR floor: every door must quote the raised (+50%) prices.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); W=$(mktemp -d /tmp/ap-smoke-XXXX); FP=; SP=
trap '[[ -n $SP ]] && kill $SP 2>/dev/null; [[ -n $FP ]] && kill $FP 2>/dev/null; rm -rf "$W"' EXIT
ok() { printf "%-5s %s\n" "$1" "$2"; }
node "$ROOT/test/run/fakes/agent-fakes.mjs" "$W/h.sock" & FP=$!; sleep 1
(cd "$ROOT/agent" && exec env SIGNERD_SOCKET=$W/h.sock SIGND_SOCKET=$W/none.sock FACILITATOR_URL=http://127.0.0.1:8499 HEDERA_MIRROR=http://127.0.0.1:8499 \
  PORT=8492 ADMIN_PORT=8493 PUBLIC_URL=https://agent.example node --import tsx src/server.ts > "$W/server.log" 2>&1) & SP=$!
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8492/ && break; sleep 0.5; done
J() { python3 -c "import sys,json;d=json.load(sys.stdin);print($1)"; }
[[ $(curl -s http://127.0.0.1:8492/ | J 'd["mode"]') == raised ]] && ok PASS "balance under the floor: raised mode" || ok FAIL "mode"
P=$(curl -s -D - -o /dev/null http://127.0.0.1:8492/signal | grep -i '^payment-required' | cut -d' ' -f2 | tr -d '\r' | base64 -d | J '[a["amount"] for a in d["accepts"]]')
[[ $P == "['7500000', '15000']" ]] && ok PASS "HTTP 402 lists both rails at the raised price" || ok FAIL "http 402: $P"
# x402 Bazaar (specs/extensions/bazaar.md): the 402 carries discovery info a cataloguing facilitator can list.
for R in signal research; do
  BZ=$(curl -s -D - -o /dev/null "http://127.0.0.1:8492/$R" | grep -i '^payment-required' | cut -d' ' -f2 | tr -d '\r' | base64 -d | J '[d["extensions"]["bazaar"]["info"]["input"]["method"], d["resource"].get("serviceName"), len(d["resource"].get("tags",[])), sorted(d["extensions"]["bazaar"]["info"]["input"].get("queryParams",{}).keys())]')
  [[ $R == signal && $BZ == "['GET', 'AgenticPlace agent-8004', 5, []]" || $R == research && $BZ == "['GET', 'AgenticPlace agent-8004', 5, ['q']]" ]] && ok PASS "402 for /$R carries extensions.bazaar, serviceName and 5 tags" || ok FAIL "bazaar /$R: $BZ"
done
U=$(curl -s -D "$W/ucp.h" http://127.0.0.1:8492/.well-known/ucp | J '[d["ucp"]["version"], sorted(b["transport"] for v in d["ucp"]["services"].values() for b in v), [h["config"]["network"] for v in d["ucp"]["payment_handlers"].values() for h in v]]')
CC=$(grep -i '^cache-control' "$W/ucp.h" | tr -d '\r' | cut -d' ' -f2-)
[[ $U == "['2026-08-25', ['a2a', 'mcp'], ['hedera:testnet', 'eip155:84532']]" && $CC == "public, max-age=60" ]] && ok PASS "UCP profile at /.well-known/ucp: v2026-08-25, mcp + a2a, both x402 rails, cacheable" || ok FAIL "ucp: $U / $CC"
C=$(curl -s http://127.0.0.1:8492/.well-known/agent-card.json | J 'd["supportedInterfaces"][0]["url"]+" "+d["capabilities"]["extensions"][0]["uri"]')
[[ $C == "https://agent.example/a2a https://github.com/google-a2a/a2a-x402/v0.1" ]] && ok PASS "A2A card: interface and x402 extension" || ok FAIL "card: $C"
R=$(curl -s http://127.0.0.1:8492/.well-known/agent-registration.json | J 'd["type"]')
[[ $R == "https://eips.ethereum.org/EIPS/eip-8004#registration-v1" ]] && ok PASS "ERC-8004 registration file served" || ok FAIL "registration: $R"
M=$(curl -s http://127.0.0.1:8492/mcp -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"research","arguments":{"q":"x"}}}' | J 'str(d["result"]["isError"])+" "+d["result"]["structuredContent"]["accepts"][0]["amount"]')
[[ $M == "True 30000000" ]] && ok PASS "MCP unpaid call returns x402 terms (raised)" || ok FAIL "mcp: $M"
A=$(curl -s http://127.0.0.1:8492/a2a -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"SendMessage","params":{"message":{"messageId":"m","role":"ROLE_USER","parts":[{"text":"signal"}]}}}' | J 'd["result"]["task"]["status"]["state"]')
[[ $A == TASK_STATE_INPUT_REQUIRED ]] && ok PASS "A2A SendMessage waits for payment" || ok FAIL "a2a: $A"
[[ $(curl -s -o /dev/null -w '%{http_code}' -X POST http://127.0.0.1:8493/buy -d '{"url":"http://127.0.0.1:8499/nothing"}') == 200 ]] && ok PASS "admin buy path runs (non-402 target passed through)" || ok FAIL "buy"
