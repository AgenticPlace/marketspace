#!/usr/bin/env bash
# keycreator.sh: grind a vanity signer and seal it in one step.
#
#   keycreator/keycreator.sh <name> [--agent] [--from GRIND.json] [--starts-with HEX] [--ends-with HEX]
#   e.g. keycreator/keycreator.sh agent-8004 --agent --starts-with 8004 --ends-with 777
#
# Without --agent: the key is sealed into <vault>/keystore/<name>, and its password stays in <vault>/<name>.password (0600).
# With --agent:    the same keystore is made, and in addition the BANKON vault (vault/agentvault.py) receives
#                  <name>:pk and <name>:address (AES-256-GCM, so the vault's signing oracle can sign for this agent)
#                  and <name>:keystore_password. The password file is then shredded: no plaintext secret stays on disk.
#                  Sign with keycreator/with-password.sh <name> -- forge ... --password-file {PW} ...
# --from FILE:     skip grinding and seal an existing grind file (e.g. one ground earlier in the background).
#
# VAULT defaults to ../bankon-vault. The key is never printed.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
VAULT=${VAULT:-$HERE/../bankon-vault}
AV=("$HERE/../vault/.venv/bin/python" "$HERE/../vault/agentvault.py")
NAME=${1:?usage: keycreator.sh <name> [--agent] [--from FILE] [vanity args]}; shift
AGENT=0; FROM=; GRIND_ARGS=()
while (($#)); do
  case $1 in
    --agent) AGENT=1 ;;
    --from) FROM=$2; shift ;;
    *) GRIND_ARGS+=("$1") ;;
  esac; shift
done
[[ $NAME =~ ^[a-z0-9][a-z0-9-]{0,62}$ ]] || { echo "name must be lowercase a-z 0-9 - (max 63)" >&2; exit 2; }
if ((AGENT)); then
  [[ -x ${AV[0]} ]] || { echo "BANKON vault not installed: python3 -m venv vault/.venv && vault/.venv/bin/pip install -r vault/requirements.txt" >&2; exit 2; }
  export BANKON_VAULT_DIR=${BANKON_VAULT_DIR:-$VAULT/store} BANKON_DATA_DIR=${BANKON_DATA_DIR:-$VAULT/data}
  # Refuse up front, before grinding, if the vault already holds this agent.
  "${AV[@]}" address --agent "$NAME" > /dev/null 2>&1 && { echo "the BANKON vault already holds agent $NAME" >&2; exit 1; }
fi
if [[ -n $FROM ]]; then GRIND=$FROM; else "$HERE/grind.sh" "$VAULT" "${GRIND_ARGS[@]}"; GRIND="$VAULT/grind.json"; fi
((AGENT)) && "${AV[@]}" store-agent --agent "$NAME" --grind "$GRIND"     # before seal.sh shreds the grind file
"$HERE/seal.sh" "$GRIND" "$VAULT" "$NAME"
if ((AGENT)); then
  "${AV[@]}" store-password --agent "$NAME" --file "$VAULT/$NAME.password"
  "${AV[@]}" verify --agent "$NAME"
fi
