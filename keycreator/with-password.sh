#!/usr/bin/env bash
# with-password.sh: run one command with an agent's keystore password taken from the BANKON vault.
#
#   keycreator/with-password.sh <name> -- <command ...{PW}...>
#   e.g. keycreator/with-password.sh agent-8004 -- cast wallet address --keystore bankon-vault/keystore/agent-8004 --password-file {PW}
#
# The password is written to a fresh 0600 file in a 0700 temp dir, {PW} in the command is replaced by that path,
# and the file is shredded when the command exits, whether it succeeds or not. The password is never printed.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
VAULT=${VAULT:-$HERE/../bankon-vault}
export BANKON_VAULT_DIR=${BANKON_VAULT_DIR:-$VAULT/store} BANKON_DATA_DIR=${BANKON_DATA_DIR:-$VAULT/data}
NAME=${1:?usage: with-password.sh <name> -- command}; shift; [[ ${1:-} == -- ]] && shift
D=$(mktemp -d); chmod 700 "$D"; trap 'shred -u "$D/pw" 2>/dev/null; rmdir "$D"' EXIT
"$HERE/../vault/.venv/bin/python" "$HERE/../vault/agentvault.py" password-to --agent "$NAME" --out "$D/pw"
args=(); for a in "$@"; do args+=("${a//\{PW\}/$D/pw}"); done
"${args[@]}"
