#!/usr/bin/env bash
# grind.sh: grind a vanity EOA with Foundry's `cast wallet vanity`, keeping the key off the screen.
#
#   keycreator/grind.sh <vault-dir> [--starts-with HEX] [--ends-with HEX]
#
# Output goes to <vault-dir>/grind.json (mode 600). Stdout of cast, which contains the key, is discarded.
# Expected tries = 16^(hex characters in the pattern); about 110k keys/s on this 4-core machine:
#   5 chars ~10 s · 6 chars ~2.5 min · 7 chars ~40 min · 8 chars ~10 h (averages; luck varies).
set -euo pipefail
VAULT=$1; shift
mkdir -p "$VAULT"; chmod 700 "$VAULT"; umask 077
[[ -e "$VAULT/grind.json" ]] && { echo "$VAULT/grind.json exists: seal or remove it first" >&2; exit 1; }
nice -n 15 cast wallet vanity "$@" --save-path "$VAULT/grind.json" > /dev/null 2>&1
chmod 600 "$VAULT/grind.json"
python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));d=d.get("wallets",d) if isinstance(d,dict) else d;e=d[-1] if isinstance(d,list) else d;print("ground", e["address"])' "$VAULT/grind.json"
