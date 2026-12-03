#!/usr/bin/env bash
# inft4-each.sh: run iNFT4 test files one at a time (via-IR builds of the whole suite run out of memory on ~6 GB).
#
#   test/run/inft4-each.sh [glob ...]       default: test/*.t.sol   e.g. 'test/hostile/*.t.sol'
#
# Writes test/logs/<date>/inft4-<label>.log and prints one row per file: file | passed | failed | peak MB | seconds.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT/contracts/inft4"
DATE=$(date -u +%F); OUT="$ROOT/test/logs/$DATE"; mkdir -p "$OUT"
PATTERNS=("${@:-test/*.t.sol}"); LABEL=$(echo "${PATTERNS[*]}" | tr -c 'a-zA-Z0-9' '-' | sed 's/-\+/-/g; s/^-//; s/-$//')
LOG="$OUT/inft4-$LABEL.log"; : > "$LOG"
for f in $(ls ${PATTERNS[@]} | xargs wc -l | sort -n | awk '$2!="total"{print $2}'); do
  echo "=== $f" >> "$LOG"
  FOUNDRY_SPARSE_MODE=true /usr/bin/time -f "peak %M KB, %e s" forge test --match-path "$f" 2>&1 | sed "s#$HOME#~#g" >> "$LOG"
  r=$(grep "Suite result" "$LOG" | tail -1); last=$(tail -1 "$LOG")
  echo "$f | $(echo "$r" | grep -oE '[0-9]+ passed') | $(echo "$r" | grep -oE '[0-9]+ failed') | $last"
done
echo "log: $LOG"
