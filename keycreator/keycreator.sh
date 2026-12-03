#!/usr/bin/env bash
# keycreator.sh: grind a vanity signer and seal it into the vault in one step.
#
#   keycreator/keycreator.sh <name> [--starts-with HEX] [--ends-with HEX]
#   e.g. keycreator/keycreator.sh agent-8004 --starts-with 8004 --ends-with 777
#
# Vault defaults to ../bankon-vault (override with VAULT=...). The key is never printed.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
VAULT=${VAULT:-$HERE/../bankon-vault}
NAME=$1; shift
"$HERE/grind.sh" "$VAULT" "$@"
"$HERE/seal.sh" "$VAULT/grind.json" "$VAULT" "$NAME"
