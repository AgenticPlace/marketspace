# lib-fork.sh: shared by the fork rehearsals. Sourced, not run.
# Needs: UPSTREAM (RPC to fork, read-only), PORT, CHAIN_ID, TOOL (agentens.sh), CONFIG.
ZERO=0x0000000000000000000000000000000000000000
FORK=http://127.0.0.1:$PORT
for t in anvil cast jq; do command -v $t >/dev/null || { echo "error: $t not found" >&2; exit 1; }; done
(exec 3<>"/dev/tcp/127.0.0.1/$PORT") 2>/dev/null && { echo "error: port $PORT is in use; set PORT" >&2; exit 1; }

TMP=$(mktemp -d)
anvil --fork-url "$UPSTREAM" --port "$PORT" --prune-history --silent &   # without it each run leaves up to 1.3 GB of history on disk
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null || true; rm -rf "$TMP"' EXIT
for _ in $(seq 1 60); do cast chain-id --rpc-url "$FORK" >/dev/null 2>&1 && break; sleep 0.5; done
[[ $(cast chain-id --rpc-url "$FORK") == "$CHAIN_ID" ]] || { echo "error: the fork did not start" >&2; exit 1; }
export RPC=$FORK STATE=$TMP/state
echo "# fork of chain $CHAIN_ID at block $(cast block-number --rpc-url "$FORK") on $FORK"

PASS=0 FAIL=0 GAS=0
ok()  { echo "ok   $*"; PASS=$((PASS + 1)); }
bad() { echo "FAIL $*"; FAIL=$((FAIL + 1)); }
expect() { # description actual expected
  if [[ ${2,,} == "${3,,}" ]]; then ok "$1"; else bad "$1: got '$2', expected '$3'"; fi
}
c() { cast call --rpc-url "$FORK" "$@"; }

impersonate() { local a; for a in "$@"; do
  cast rpc --rpc-url "$FORK" anvil_impersonateAccount "$a" >/dev/null
  cast rpc --rpc-url "$FORK" anvil_setBalance "$a" 0xde0b6b3a7640000 >/dev/null
done; }
finish() { echo; echo "$1: $PASS passed, $FAIL failed (local fork only; nothing was sent to a real network)"; ((FAIL == 0)); }

# Send the first step that a dry run prints, from `from`. Returns 1 when the dry run prints no step.
send_first() { # from command...
  local from=$1 out to data st; shift
  out=$("$TOOL" "$@" --sender "$from" 2>&1) || { echo "$out" >&2; bad "dry run failed: $*"; return 1; }
  to=$(sed -n 's/^   to:       //p' <<<"$out" | head -1)
  data=$(sed -n 's/^   calldata: //p' <<<"$out" | head -1)
  [[ -n $to ]] || return 1
  local rc g
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$to" "$data" 2>"$TMP/err") || true
  st=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); g=$(jq -r '.gasUsed // empty' <<<"$rc" 2>/dev/null || true)
  if [[ $st == 0x1 ]]; then
    g=$((g)); GAS=$((GAS + g))
    echo "     sent ($g gas): $(sed -n 's/^── //p' <<<"$out" | head -1 | cut -c1-110)"
  else bad "transaction failed ($(head -c 200 "$TMP/err" | tr '\n' ' ')): $(sed -n 's/^── //p' <<<"$out" | head -1)"; return 1; fi
}
# Repeat until the dry run has nothing left to do. Prints the number of transactions sent.
run_all() { local n=0; while send_first "$@"; do n=$((n + 1)); ((n < 8)) || break; done; SENT=$n; }
# Would this call succeed from `from`? Uses the first step of the dry run.
would_succeed() { # from command...
  local from=$1 out to data; shift
  out=$("$TOOL" "$@" --sender "$from" 2>/dev/null) || return 1
  to=$(sed -n 's/^   to:       //p' <<<"$out" | head -1); data=$(sed -n 's/^   calldata: //p' <<<"$out" | head -1)
  [[ -n $to ]] && cast call --rpc-url "$FORK" --from "$from" "$to" "$data" >/dev/null 2>&1
}
status_has() { local o; o=$("$TOOL" service-status --service "$SERVICE" 2>&1); grep -q "$1" <<<"$o"; }
text() { # full-name key
  local dns node r
  dns=$(python3 -c 'import sys; print("0x" + "".join("%02x" % len(l) + l.encode().hex() for l in sys.argv[1].split(".")) + "00")' "$1")
  node=$(cast namehash "$1")
  r=$(c "$UR" 'resolve(bytes,bytes)(bytes,address)' "$dns" "$(cast calldata 'text(bytes32,string)' "$node" "$2")" 2>/dev/null | head -1) || true
  [[ -z $r ]] || cast abi-decode 'f()(string)' "$r" | tr -d '"'
}

