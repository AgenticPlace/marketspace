#!/usr/bin/env bash
# seal.sh: seal a freshly ground key into an encrypted Foundry keystore, then destroy the plaintext.
#
#   keycreator/seal.sh <grind.json> <vault-dir> <name>
#
# Writes, all private to the owner:
#   <vault-dir>/keystore/<name>    Foundry/Web3 v3 keystore (scrypt + AES-128-CTR), mode 600
#   <vault-dir>/<name>.password    random 32-byte hex password, mode 600
#   <vault-dir>/<name>.address     the public address (not secret)
# Nothing secret is echoed or logged. The password reaches cast in its environment (CAST_UNSAFE_PASSWORD),
# which only the owner and root can read. The key reaches cast as the --private-key argument, because this
# cast has no other non-interactive way to take it: for the moment the import runs, the key is in that
# process's argument list, which every local user can read unless /proc is mounted with hidepid.
# Sign with:  --keystore <vault-dir>/keystore/<name> --password-file <vault-dir>/<name>.password
set -euo pipefail
GRIND=$1; VAULT=$2; NAME=$3
[[ $NAME =~ ^[a-z0-9][a-z0-9-]{0,62}$ ]] || { echo "name must be lowercase a-z 0-9 - (max 63), not starting with -" >&2; exit 2; }
KS="$VAULT/keystore"; mkdir -p "$KS"; chmod 700 "$VAULT" "$KS"
[[ -e "$KS/$NAME" ]] && { echo "refusing to overwrite $KS/$NAME" >&2; exit 1; }
umask 077
openssl rand -hex 32 > "$VAULT/$NAME.password"
WANT=$(python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));d=d.get("wallets",d) if isinstance(d,dict) else d;e=d[-1] if isinstance(d,list) else d;print(e["address"])' "$GRIND")
CAST_UNSAFE_PASSWORD="$(cat "$VAULT/$NAME.password")" cast wallet import "$NAME" --keystore-dir "$KS" \
  --private-key "$(python3 -I -c 'import json,sys;d=json.load(open(sys.argv[1]));d=d.get("wallets",d) if isinstance(d,dict) else d;e=d[-1] if isinstance(d,list) else d;print(e.get("private_key") or e.get("privateKey"))' "$GRIND")" > /dev/null
GOT=$(cast wallet address --keystore "$KS/$NAME" --password-file "$VAULT/$NAME.password")
[[ "${GOT,,}" == "${WANT,,}" ]] || { echo "keystore address $GOT != ground $WANT; grind file kept" >&2; exit 1; }
chmod 600 "$KS/$NAME" "$VAULT/$NAME.password"
echo "$GOT" > "$VAULT/$NAME.address"; chmod 644 "$VAULT/$NAME.address"
shred -u "$GRIND"
echo "sealed $GOT -> $KS/$NAME"
