#!/usr/bin/env bash
# Fork rehearsal of bloxchain/DESIGN.md on a LOCAL anvil fork of Sepolia (port 8553).
# Starts its own anvil, kills only that PID, runs bloxchain/rehearse.ts against it, checks that
# bloxchain/ ens/ testnet/ are untouched, and tees a sanitized log (~ for $HOME).
# No real key is used: EIP-712 signers are anvil test keys; real addresses are impersonated on the fork.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
PORT=8553
RPC=http://127.0.0.1:$PORT
FORK_URL=https://ethereum-sepolia-rpc.publicnode.com
LOG_DIR=$ROOT/test/logs/$(date -u +%F)   # the day of this run, so an earlier day's record is never overwritten
LOG=$LOG_DIR/bloxchain-fork.log
ANVIL_LOG=$(mktemp -t bloxchain-anvil.XXXXXX.log)
mkdir -p "$LOG_DIR"

case $PORT in 8546|8547|8548) echo "refusing reserved port $PORT" >&2; exit 2;; esac
if ss -ltn 2>/dev/null | grep -q "127.0.0.1:$PORT "; then echo "port $PORT already in use; not touching it" >&2; exit 2; fi

sanitize() { sed -e "s#$HOME#~#g"; }

ANVIL_PID=
cleanup() { [[ -n $ANVIL_PID ]] && kill "$ANVIL_PID" 2>/dev/null || true; rm -f "$ANVIL_LOG"; }
trap cleanup EXIT
trap 'cleanup; exit 130' INT TERM

{
  echo "# bloxchain fork rehearsal $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# anvil: $(anvil --version | head -1)"
  echo "# fork: Sepolia via publicnode, chain-id 11155111, gas-limit 200000000, port $PORT"
} | tee "$LOG"

before=$( cd "$ROOT" && { git status --porcelain -- bloxchain ens testnet; git diff -- bloxchain ens testnet; git ls-files -o --exclude-standard -- bloxchain ens testnet | xargs -r sha256sum; } | sha256sum )

anvil --port "$PORT" --host 127.0.0.1 --fork-url "$FORK_URL" --chain-id 11155111 \
  --gas-limit 200000000 --auto-impersonate --silent >"$ANVIL_LOG" 2>&1 &
ANVIL_PID=$!
for _ in $(seq 1 60); do
  cast chain-id --rpc-url "$RPC" >/dev/null 2>&1 && break
  kill -0 "$ANVIL_PID" 2>/dev/null || { echo "anvil exited" | tee -a "$LOG"; sanitize <"$ANVIL_LOG" | tee -a "$LOG"; exit 1; }
  sleep 0.5
done
echo "# anvil pid $ANVIL_PID up, fork block $(cast block-number --rpc-url "$RPC")" | tee -a "$LOG"

set +e
(cd "$ROOT/bloxchain" && RPC_URL=$RPC npx --no-install tsx rehearse.ts) 2>&1 | sanitize | tee -a "$LOG"
rc=${PIPESTATUS[0]}
set -e

after=$( cd "$ROOT" && { git status --porcelain -- bloxchain ens testnet; git diff -- bloxchain ens testnet; git ls-files -o --exclude-standard -- bloxchain ens testnet | xargs -r sha256sum; } | sha256sum )
if [[ $before == "$after" ]]; then
  echo "PASS repo untouched (status, diff and untracked-file hashes of bloxchain/ ens/ testnet/ unchanged)" | tee -a "$LOG"
else
  echo "FAIL repo changed during the run:" | tee -a "$LOG"
  diff <(echo "$before") <(echo "$after") | sanitize | tee -a "$LOG"
  rc=1
fi
echo "# exit $rc" | tee -a "$LOG"
exit "$rc"
