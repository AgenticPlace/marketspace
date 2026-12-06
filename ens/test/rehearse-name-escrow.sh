#!/usr/bin/env bash
# rehearse-name-escrow.sh: the PAI escrow for subname requests (ens/contracts/src/name_escrow.sol) on a local anvil
# chain. A test token stands in for PAI. No fork, no RPC, no key: anvil's own unlocked accounts are used.
#
#   ens/test/rehearse-name-escrow.sh          PORT (default 8574)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
PORT=${PORT:-8574}; FORK=http://127.0.0.1:$PORT; ZERO=0x0000000000000000000000000000000000000000
for t in anvil cast jq forge; do command -v $t >/dev/null || { echo "error: $t not found" >&2; exit 1; }; done
(exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && { echo "error: port $PORT is in use; set PORT" >&2; exit 1; }
TMP=$(mktemp -d); anvil --port "$PORT" --silent & ANVIL=$!
trap 'kill $ANVIL 2>/dev/null || true; rm -rf "$TMP"' EXIT
for _ in $(seq 1 60); do cast chain-id --rpc-url "$FORK" >/dev/null 2>&1 && break; sleep 0.5; done
mapfile -t A < <(cast rpc --rpc-url "$FORK" eth_accounts | jq -r '.[]')
DEPLOYER=${A[0]} APPROVER=${A[1]} ALICE=${A[2]} BOB=${A[3]} OUTSIDER=${A[4]} NEWAPP=${A[5]} TREASURY=${A[6]} OWNER=0x00000000000000000000000000000000000B0B01

PASS=0 FAIL=0
ok()  { echo "ok   $*"; PASS=$((PASS + 1)); }
bad() { echo "FAIL $*"; FAIL=$((FAIL + 1)); }
expect() { if [[ ${2,,} == "${3,,}" ]]; then ok "$1"; else bad "$1: got '$2', expected '$3'"; fi; }
c() { cast call --rpc-url "$FORK" "$@" | awk '{print $1}'; }
tx() { local from=$1 rc; shift; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) )); }
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
deploy() { local name=$1 file=$2 args=${3:-0x} rc; rc=$(cast send --rpc-url "$FORK" --unlocked --from "$DEPLOYER" --json --create "$(jq -r .bytecode.object "$HERE/../contracts/out/$file/$name.json")${args#0x}"); jq -r .contractAddress <<<"$rc"; }
bal() { c "$PAI" 'balanceOf(address)(uint256)' "$1"; }
E=000000000000000000   # 18 decimals

(cd "$HERE/../contracts" && forge build --offline >/dev/null)
PAI=$(deploy TestToken test_token.sol)
ESC=$(deploy NameEscrow name_escrow.sol "$(cast abi-encode 'c(address,string,address,uint256[9])' "$PAI" bankon.eth "$APPROVER" "[100$E,50$E,20$E,10$E,5$E,4$E,3$E,2$E,1$E]")")
for a in "$ALICE" "$BOB"; do tx "$DEPLOYER" "$PAI" 'mint(address,uint256)' "$a" 1000$E; tx "$a" "$PAI" 'approve(address,uint256)' "$ESC" 1000$E; done

echo "## 1. prices, by length, for the lifetime of the parent"
expect "1 letter costs 100 PAI" "$(c "$ESC" 'price(string)(uint256)' a)" "100$E"
expect "3 letters cost 100 PAI" "$(c "$ESC" 'price(string)(uint256)' abc)" "100$E"
expect "4 letters cost 50 PAI" "$(c "$ESC" 'price(string)(uint256)' abcd)" "50$E"
expect "5 letters cost 20 PAI" "$(c "$ESC" 'price(string)(uint256)' abcde)" "20$E"
expect "6 letters cost 10 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdef)" "10$E"
expect "7 letters cost 5 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdefg)" "5$E"
expect "8 letters cost 4 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdefgh)" "4$E"
expect "9 letters cost 3 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdefghi)" "3$E"
expect "10 letters cost 2 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdefghij)" "2$E"
expect "11 letters cost 1 PAI" "$(c "$ESC" 'price(string)(uint256)' abcdefghijk)" "1$E"
expect "63 letters cost 1 PAI" "$(c "$ESC" 'price(string)(uint256)' "$(printf 'a%.0s' $(seq 63))")" "1$E"
for l in Abc a_b -ab ab- a.b ""; do cast call --rpc-url "$FORK" "$ESC" 'price(string)(uint256)' "$l" >/dev/null 2>&1 && bad "the label '$l' has a price" || ok "the label '$l' has no price"; done

echo; echo "## 2. a request is paid and pending"
tx "$ALICE" "$ESC" 'request(string,address)' alice "$OWNER"; sent "alice requests alice.bankon.eth"
expect "20 PAI left alice" "$(bal "$ALICE")" "980$E"
expect "the escrow holds 20 PAI" "$(bal "$ESC")" "20$E"
expect "one request is pending" "$(c "$ESC" 'pending()(uint256[])')" "[0]"
tx "$BOB" "$ESC" 'request(string,address)' alice "$BOB"; refused "a second request for a pending name is refused"
expect "bob paid nothing" "$(bal "$BOB")" "1000$E"
tx "$ALICE" "$ESC" 'request(string,address)' zed "$ZERO"; refused "the zero address cannot be the owner"
tx "$OUTSIDER" "$ESC" 'request(string,address)' poor "$OUTSIDER"; refused "a request without the PAI is refused"

tx "$BOB" "$ESC" 'requestFor(string,address,address)' giftee-eleven "$OWNER" "$ALICE"; sent "bob pays for a request on alice's behalf"
tx "$BOB" "$ESC" 'withdraw(uint256)' 1; refused "the one who paid on another's behalf cannot withdraw it"
tx "$APPROVER" "$ESC" 'reject(uint256)' 1; sent "the approver rejects it"
expect "the refund went to alice, the named requester" "$(bal "$ALICE")" "981$E"
expect "bob is 1 PAI down" "$(bal "$BOB")" "999$E"
tx "$ALICE" "$PAI" 'transfer(address,uint256)' "$BOB" 1$E

echo; echo "## 3. only the approver decides"
tx "$OUTSIDER" "$ESC" 'accept(uint256)' 0; refused "an outsider cannot accept"
tx "$ALICE" "$ESC" 'accept(uint256)' 0; refused "the requester cannot accept their own request"
tx "$DEPLOYER" "$ESC" 'reject(uint256)' 0; refused "the deployer cannot reject"
tx "$ALICE" "$ESC" 'withdraw(uint256)' 0; refused "the requester cannot withdraw before the wait is over"

echo; echo "## 4. accept: the payee is paid"
tx "$APPROVER" "$ESC" 'accept(uint256)' 0; sent "the approver accepts"
expect "the approver, as payee, received 20 PAI" "$(bal "$APPROVER")" "20$E"
expect "the escrow holds nothing" "$(bal "$ESC")" "0"
expect "nothing is pending" "$(c "$ESC" 'pending()(uint256[])')" "[]"
tx "$APPROVER" "$ESC" 'accept(uint256)' 0; refused "a request cannot be accepted twice"
tx "$APPROVER" "$ESC" 'reject(uint256)' 0; refused "an accepted request cannot be rejected"
tx "$BOB" "$ESC" 'request(string,address)' alice "$BOB"; refused "a sold name cannot be requested again"

echo; echo "## 5. reject: the requester is refunded in full"
tx "$BOB" "$ESC" 'request(string,address)' bob "$BOB"; sent "bob requests bob.bankon.eth (3 letters)"
expect "100 PAI left bob" "$(bal "$BOB")" "900$E"
tx "$APPROVER" "$ESC" 'reject(uint256)' 2; sent "the approver rejects"
expect "bob has all 1000 PAI again" "$(bal "$BOB")" "1000$E"
expect "the approver received nothing more" "$(bal "$APPROVER")" "20$E"
tx "$APPROVER" "$ESC" 'accept(uint256)' 2; refused "a rejected request cannot be accepted"
tx "$ALICE" "$ESC" 'request(string,address)' bob "$ALICE"; sent "a rejected name can be requested again"

echo; echo "## 6. no decision: the requester takes the payment back after 7 days"
tx "$OUTSIDER" "$ESC" 'withdraw(uint256)' 3; refused "nobody else can withdraw it"
cast rpc --rpc-url "$FORK" evm_increaseTime 604801 >/dev/null; cast rpc --rpc-url "$FORK" evm_mine >/dev/null
tx "$OUTSIDER" "$ESC" 'withdraw(uint256)' 3; refused "still nobody else, after the wait"
tx "$ALICE" "$ESC" 'withdraw(uint256)' 3; sent "the requester withdraws after the wait"
expect "alice has her 100 PAI back" "$(bal "$ALICE")" "980$E"
tx "$APPROVER" "$ESC" 'accept(uint256)' 3; refused "a withdrawn request cannot be accepted"

echo; echo "## 7. the payee and the approver role"
tx "$OUTSIDER" "$ESC" 'setPayee(address)' "$OUTSIDER"; refused "an outsider cannot change the payee"
tx "$APPROVER" "$ESC" 'setPayee(address)' "$TREASURY"; sent "the approver sets another payee"
tx "$ALICE" "$ESC" 'request(string,address)' abcd "$OWNER"; tx "$APPROVER" "$ESC" 'accept(uint256)' 4; sent "a 4-letter name is accepted"
expect "the new payee received 50 PAI" "$(bal "$TREASURY")" "50$E"
tx "$OUTSIDER" "$ESC" 'offerApprover(address)' "$OUTSIDER"; refused "an outsider cannot offer the approver role"
tx "$APPROVER" "$ESC" 'offerApprover(address)' "$NEWAPP"; sent "the approver offers the role"
tx "$OUTSIDER" "$ESC" 'acceptApprover()'; refused "only the offered address can take it"
expect "the approver is unchanged until the offer is taken" "$(c "$ESC" 'approver()(address)')" "$APPROVER"
tx "$NEWAPP" "$ESC" 'acceptApprover()'; sent "the offered address takes the role"
tx "$ALICE" "$ESC" 'request(string,address)' longname-eleven "$OWNER"
tx "$APPROVER" "$ESC" 'accept(uint256)' 5; refused "the old approver can no longer decide"
tx "$NEWAPP" "$ESC" 'reject(uint256)' 5; sent "the new approver decides"
expect "the escrow holds nothing at the end" "$(bal "$ESC")" "0"
n=$(jq -r '[.abi[] | select(.type=="function" and .stateMutability=="nonpayable") | .name] | sort | join(",")' "$HERE/../contracts/out/name_escrow.sol/NameEscrow.json")
expect "the contract's only state-changing functions" "$n" "accept,acceptApprover,offerApprover,reject,request,requestFor,setPayee,withdraw"

echo; echo "rehearse-name-escrow: $PASS passed, $FAIL failed (local chain only)"; ((FAIL == 0))
