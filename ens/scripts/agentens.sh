#!/usr/bin/env bash
# agentens.sh: ENSv2 agent names on Sepolia, with ENSIP-25/26/28/31 records, built from JSON.
#
#   RPC=https://ethereum-sepolia-rpc.publicnode.com NAME=agenticplace.eth AGENT=agent-8004 \
#     ens/scripts/agentens.sh <command> [--sender ADDR] [--simulate] \
#                                       [--broadcast --keystore PATH --password-file PATH --sender ADDR]
#
# Commands
#   check     read-only: discover and verify the ENSv2 contracts, availability, price, predicted addresses
#   parent    register NAME: deploy its resolver + subname UserRegistry, approve, commit, wait, register, setParent
#   agent     create AGENT.NAME: deploy the agent's own resolver with all records, register the subname, delegate keys
#   records   rewrite the records on the agent's resolver (one multicall)
#   delegate  grantSetterRoles for the keys in .delegate (one multicall)
#   consent   write the ENSIP-28 EIP-712 Consent typed data per account; with --keystore, sign it locally
#   verify    read every record back through the Universal Resolver and check the encodings and proofs
#   prune     unregister AGENT from the parent's UserRegistry
#
# Safety
#   DRY-RUN is the default: every step prints its target, calldata and the matching `cast send` line,
#   and nothing is sent. Transactions are sent only with --broadcast AND --keystore AND --password-file
#   AND --sender. There is no private-key flag and no private key is read from the environment.
#   --simulate eth_calls each step from --sender (later steps revert until earlier ones are mined).
#
# Inputs (no record value lives in this file)
#   RPC      Sepolia JSON-RPC URL (required)
#   NAME     parent name, e.g. agenticplace.eth (required)
#   AGENT    agent label, e.g. agent-8004 (required for agent/records/delegate/consent/verify/prune)
#   RECORDS  agent JSON (default: ens/agents/$AGENT.json)
#   CONFIG   protocol addresses (default: ens/config/sepolia.json)
#   STATE    where commit secrets are kept (default: ens/state, git-ignored)
set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
ENSDIR=$(cd "$HERE/.." && pwd)
CONFIG=${CONFIG:-$ENSDIR/config/sepolia.json}
STATE=${STATE:-$ENSDIR/state}
ZERO=0x0000000000000000000000000000000000000000

die()  { echo "error: $*" >&2; exit 1; }
warn() { echo "warning: $*" >&2; }
note() { echo "   # $*"; }
need() { command -v "$1" >/dev/null || die "$1 not found"; }
need cast; need jq; need xxd

# ---------------------------------------------------------------- arguments
CMD=${1:-}; [[ -n $CMD ]] || { sed -n '2,30p' "$0"; exit 1; }; shift
BROADCAST=0 SIMULATE=0 KEYSTORE="" PWFILE="" SENDER="" MINT_MOCK=0
while (($#)); do
  case $1 in
    --broadcast)     BROADCAST=1 ;;
    --simulate)      SIMULATE=1 ;;
    --keystore)      KEYSTORE=${2:?}; shift ;;
    --password-file) PWFILE=${2:?}; shift ;;
    --sender)        SENDER=${2:?}; shift ;;
    --mint-mock)     MINT_MOCK=1 ;;
    --private-key|--mnemonic|--interactive) die "$1 is not accepted; use --keystore and --password-file" ;;
    *) die "unknown flag $1" ;;
  esac; shift
done
[[ -z ${PRIVATE_KEY:-}${ETH_PRIVATE_KEY:-} ]] || die "a private key is set in the environment; unset it (keystores only)"
if ((BROADCAST)); then
  [[ -n $KEYSTORE && -n $PWFILE && -n $SENDER ]] || die "--broadcast needs --keystore, --password-file and --sender"
  [[ -r $KEYSTORE && -r $PWFILE ]] || die "keystore or password file not readable"
  KS_ADDR=$(cast wallet address --keystore "$KEYSTORE" --password-file "$PWFILE")
  [[ ${KS_ADDR,,} == "${SENDER,,}" ]] || die "keystore address $KS_ADDR is not --sender $SENDER"
fi
[[ -z $SENDER ]] || SENDER=$(cast to-check-sum-address "$SENDER")

: "${RPC:?set RPC to a Sepolia JSON-RPC URL}"
: "${NAME:?set NAME to the parent name, e.g. agenticplace.eth}"
[[ -r $CONFIG ]] || die "config $CONFIG not found"

cfg() { jq -er "$1" "$CONFIG" 2>/dev/null || die "config: $1 missing"; }
call() { cast call --rpc-url "$RPC" "$@"; }
first() { awk '{print $1; exit}'; }   # strip cast's " [1.2e3]" annotations

# ---------------------------------------------------------------- encodings
# DNS wire format, as PermissionedResolver setters and the Universal Resolver take names.
dns_encode() {
  local out="" l; local -a parts; IFS=. read -ra parts <<<"$1"
  for l in "${parts[@]}"; do
    [[ $l =~ ^[a-z0-9-]+$ ]] || die "label '$l' is not plain lowercase ASCII; normalize it (ENSIP-15) first"
    ((${#l} <= 63)) || die "label '$l' is longer than 63 bytes"
    out+=$(printf '%02x' "${#l}")$(printf '%s' "$l" | xxd -p | tr -d '\n')
  done
  echo "0x${out}00"
}
lower() { tr 'A-F' 'a-f' <<<"$1"; }
# ERC-7930 interoperable address, version 1, EVM (CAIP-2 eip155) chain type 0x0000:
#   0x0001 | 0000 | len(chainRef) | chainRef (big-endian, minimal) | len(addr) | addr
# Matches ENSIP-25 (25.md:65-68) and ENSIP-31 (31.md:85-87) examples; see `agentens.sh selftest`.
erc7930() {
  local cid=$1 addr=${2:-} ref
  ref=$(printf '%x' "$cid"); ((${#ref} % 2)) && ref=0$ref
  if [[ -z $addr || $addr == null ]]; then
    echo "0x00010000$(printf '%02x' $((${#ref} / 2)))${ref}00"
  else
    addr=$(lower "${addr#0x}"); ((${#addr} == 40)) || die "bad address $2"
    echo "0x00010000$(printf '%02x' $((${#ref} / 2)))${ref}14${addr}"
  fi
}
is_todo() { [[ -z $1 || $1 == null || $1 == TODO* ]]; }
lt() { local a=$1 b=$2; if ((${#a} != ${#b})); then ((${#a} < ${#b})); else [[ $a < $b ]]; fi; }   # decimal uint256 a < b
hexlen() { local h=${1#0x}; echo $((${#h} / 2)); }

# CREATE2 address of a VerifiableFactory proxy (docs: ensv2 Verifiable Factory, "Computing Addresses Off-chain").
predict_proxy() { # factory proxyLogic deployer salt
  local outer init ih h logic
  outer=$(cast keccak "$(cast abi-encode 'f(address,uint256)' "$3" "$4")")
  logic=$(lower "${2#0x}")
  init=0x3d604d80600a3d3981f3363d3d373d3d3d363d73${logic}5af43d82803e903d91602b57fd5bf3${outer#0x}
  ih=$(cast keccak "$init")
  h=$(cast keccak "0xff$(lower "${1#0x}")${outer#0x}${ih#0x}")
  cast to-check-sum-address "0x${h:26}"
}
resolver_salt() { cast keccak "$(cast abi-encode 'f(bytes32,address,uint256)' "$(cast keccak OwnedResolver)" "$1" "$2")"; }
# Agent resolvers get their own salt domain. With "OwnedResolver" for both, an operator that is also the agent's signer
# (agent-8004 on Sepolia, 2026-12-03) predicted the SAME address for the parent's and the agent's resolver, and the
# second deployProxy would have failed. "AgentResolver" can never meet a parent's "OwnedResolver" salt.
agent_resolver_salt() { cast keccak "$(cast abi-encode 'f(bytes32,address,uint256)' "$(cast keccak AgentResolver)" "$1" "$2")"; }
registry_salt() { cast keccak "$(cast abi-encode 'f(bytes32,bytes32,uint256)' "$(cast keccak UserRegistry)" "$1" "$2")"; }
has_code() { local c; c=$(cast code --rpc-url "$RPC" "$1"); [[ $c != 0x && -n $c ]]; }

# ---------------------------------------------------------------- steps
STEP=0
step() { # description to calldata
  local desc=$1 to=$2 data=$3 out
  STEP=$((STEP + 1))
  echo "── step $STEP: $desc"
  echo "   to:       $to"
  echo "   calldata: $data"
  echo "   cast send $to $data --rpc-url \"\$RPC\" --keystore <KEYSTORE> --password-file <PASSWORD_FILE> --from ${SENDER:-<SENDER>}"
  if ((SIMULATE)) && [[ -n $SENDER ]] && ! has_code "$to"; then
    note "simulate: skipped, $to has no code yet (deployed by an earlier step)"
  elif ((SIMULATE)) && [[ -n $SENDER ]]; then
    if out=$(cast call --rpc-url "$RPC" --from "$SENDER" "$to" "$data" 2>&1); then note "simulate: ok"
    else note "simulate: reverts ($(head -c 300 <<<"$out" | tr '\n' ' ')) — expected if an earlier step is not mined yet"; fi
  fi
  if ((BROADCAST)); then
    # A load-balanced public RPC can hand out a stale nonce right after a receipt ("nonce too low", seen 2026-12-03).
    # Every step waits for its receipt, so a nonce error means nothing was sent: wait and retry, at most 3 times.
    local try err ef; ef=$(mktemp)
    for try in 1 2 3; do
      if out=$(cast send --rpc-url "$RPC" --keystore "$KEYSTORE" --password-file "$PWFILE" --from "$SENDER" --json "$to" "$data" 2>"$ef"); then rm -f "$ef"; break; fi
      err=$(cat "$ef")
      grep -qiE "nonce too low|replacement transaction underpriced" <<<"$err" && ((try < 3)) || { rm -f "$ef"; die "step $STEP: $err"; }
      note "nonce not caught up on the RPC yet (try $try), retrying in 6s"; sleep 6
    done
    local st h; st=$(jq -r .status <<<"$out"); h=$(jq -r .transactionHash <<<"$out")
    mkdir -p "$STATE"; echo "$(date -u +%FT%TZ) $CMD step$STEP $h $st $desc" >>"$STATE/txlog"
    [[ $st == 0x1 || $st == 1 ]] || die "step $STEP failed: tx $h status $st"
    note "sent: $h (status $st)"
  fi
}

# ---------------------------------------------------------------- discovery + checks
UR=$(cfg .universalResolver); REGISTRAR=$(cfg .ethRegistrar); FACTORY=$(cfg .verifiableFactory)
RES_IMPL=$(cfg .permissionedResolverImpl); REG_IMPL=$(cfg .userRegistryImpl); TOKEN=$(cfg .paymentToken)
DURATION=$(cfg .registration.durationSeconds); REFERRER=$(cfg .registration.referrer)
OP_ROLES=$(cfg .operatorRoleBitmap); RES_V=$(cfg .resolverSaltVersion); REG_V=$(cfg .registrySaltVersion)

CHAIN=$(cast chain-id --rpc-url "$RPC")
[[ $CHAIN == "$(cfg .chainId)" ]] || die "RPC chain id $CHAIN != config chainId $(cfg .chainId)"

[[ $NAME == *.eth && $NAME != *.*.eth ]] || die "NAME must be a second-level .eth name (got $NAME)"
PLABEL=${NAME%.eth}
PDNS=$(dns_encode "$NAME"); PNODE=$(cast namehash "$NAME"); PLABELID=$(cast keccak "$PLABEL")

discover() {
  local impl
  impl=$(call "$UR" 'implementation()(address)')                  # UR proxy -> managed proxy
  ROOT=$(call "$impl" 'ROOT_REGISTRY()(address)')
  ETHREG=$(call "$ROOT" 'getSubregistry(string)(address)' eth)
  local er; er=$(call "$REGISTRAR" 'ETH_REGISTRY()(address)')
  [[ $(lower "$er") == "$(lower "$ETHREG")" ]] \
    || die "ETHRegistrar.ETH_REGISTRY() is not the .eth registry found from the Universal Resolver"
  [[ $(call "$ETHREG" 'hasRoles(uint256,uint256,address)(bool)' 0 1 "$REGISTRAR") == true ]] \
    || die "ETHRegistrar lacks ROLE_REGISTRAR on the .eth registry"
  [[ $(call "$REGISTRAR" 'supportsInterface(bytes4)(bool)' 0xc1401b80) == true ]] || die "not an IETHRegistrar"
  ORACLE=$(call "$REGISTRAR" 'rentPriceOracle()(address)')
  [[ $(call "$ORACLE" 'isPaymentToken(address)(bool)' "$TOKEN") == true ]] || die "payment token not accepted by the oracle"
  PROXY_LOGIC=$(call "$FACTORY" 'proxyLogic()(address)')
  has_code "$RES_IMPL" || die "no code at PermissionedResolverImpl"; has_code "$REG_IMPL" || die "no code at UserRegistryImpl"
  MIN_AGE=$(call "$REGISTRAR" 'MIN_COMMITMENT_AGE()(uint64)' | first)
  MAX_AGE=$(call "$REGISTRAR" 'MAX_COMMITMENT_AGE()(uint64)' | first)
  MIN_DUR=$(call "$REGISTRAR" 'MIN_REGISTER_DURATION()(uint64)' | first)
  ((DURATION >= MIN_DUR)) || die "durationSeconds $DURATION < MIN_REGISTER_DURATION $MIN_DUR"
}

parent_addresses() {
  [[ -n $SENDER ]] || die "--sender is needed (even in dry-run): CREATE2 addresses depend on the deployer"
  PRES=$(predict_proxy "$FACTORY" "$PROXY_LOGIC" "$SENDER" "$(resolver_salt "$SENDER" "$RES_V")")
  PREG=$(predict_proxy "$FACTORY" "$PROXY_LOGIC" "$SENDER" "$(registry_salt "$PNODE" "$REG_V")")
}

# ---------------------------------------------------------------- agent JSON
load_agent() {
  : "${AGENT:?set AGENT to the agent label}"
  RECORDS=${RECORDS:-$ENSDIR/agents/$AGENT.json}
  [[ -r $RECORDS ]] || die "records file $RECORDS not found"
  [[ $(jq -r .label "$RECORDS") == "$AGENT" ]] || die "$RECORDS .label is not $AGENT"
  FULL=$AGENT.$NAME; ADNS=$(dns_encode "$FULL"); ANODE=$(cast namehash "$FULL"); ALABELID=$(cast keccak "$AGENT")
  OWNER=$(jq -r .owner "$RECORDS"); SIGNER=$(jq -r .signer "$RECORDS"); TOKROLES=$(jq -r .tokenRoleBitmap "$RECORDS")
}

# Emits one setter calldata per line for every non-TODO record in the agent JSON.
build_record_calls() {
  local k v f cid reg aid key enc list sigs ct addr chains n pref
  # ENSIP-26 agent-context
  f=$(jq -r '.contextFile // empty' "$RECORDS")
  if [[ -n $f ]]; then
    [[ $f == /* ]] || f=$(dirname "$RECORDS")/$f
    [[ -r $f ]] || die "contextFile $f not found"
    cast calldata 'setText(bytes,string,string)' "$ADNS" agent-context "$(cat "$f")"
  fi
  # ENSIP-26 agent-endpoint[<protocol>]
  while IFS=$'\t' read -r k v; do
    [[ -z $k ]] && continue
    if is_todo "$v"; then warn "skipping agent-endpoint[$k]: $v"; continue; fi
    [[ $v =~ ^(https?|ipfs):// ]] || die "agent-endpoint[$k] must be a URL (ENSIP-26): $v"
    cast calldata 'setText(bytes,string,string)' "$ADNS" "agent-endpoint[$k]" "$v"
  done < <(jq -r '.endpoints // {} | to_entries[] | [.key, .value] | @tsv' "$RECORDS")
  # ENSIP-25 agent-registration[<ERC-7930 registry>][<agentId>] = "1"
  while IFS=$'\t' read -r cid reg aid; do
    [[ -z $cid ]] && continue
    if is_todo "$aid" || is_todo "$reg"; then warn "skipping agent-registration on chain $cid: agentId/registry not known yet"; continue; fi
    [[ $aid != *[\[\]]* ]] || die "agentId must not contain [ or ] (ENSIP-25)"
    key="agent-registration[$(erc7930 "$cid" "$reg")][$aid]"
    cast calldata 'setText(bytes,string,string)' "$ADNS" "$key" 1
  done < <(jq -r '.registrations // [] | .[] | [(.chainId|tostring), .registry, (.agentId|tostring)] | @tsv' "$RECORDS")
  # ENSIP-9 address records
  while IFS=$'\t' read -r ct addr; do
    [[ -z $ct ]] && continue
    if is_todo "$addr"; then warn "skipping address record coinType $ct"; continue; fi
    cast calldata 'setAddress(bytes,uint256,bytes)' "$ADNS" "$ct" "$(lower "$addr")"
  done < <(jq -r '.addresses // [] | .[] | [(.coinType|tostring), .address] | @tsv' "$RECORDS")
  # ENSIP-28 accounts[<chain-id>] + accounts[<chain-id>][<account>] (+ accounts-chains)
  chains=()
  for cid in $(jq -r '[.accounts // [] | .[].chainId] | unique | .[]' "$RECORDS"); do
    list=() sigs=()
    while IFS=$'\t' read -r addr v f; do
      if is_todo "$addr" || is_todo "$v" || is_todo "$f"; then warn "skipping account on chain $cid ($addr): address/expiresAt/signature not ready"; continue; fi
      ((v > 0)) || die "expiresAt must be non-zero (ENSIP-28)"
      ((v > $(date +%s) && v <= $(date +%s) + 63072000)) || die "expiresAt $v must be in the future and at most 2 years ahead (ENSIP-28)"
      [[ $(hexlen "$f") -gt 0 ]] || die "empty signature for $addr"
      list+=("$addr")
      cast calldata 'setData(bytes,string,bytes)' "$ADNS" "accounts[$cid][0x$(lower "${addr#0x}")]" "$(cast abi-encode 'f(uint256,bytes)' "$v" "$f")"
    done < <(jq -r --argjson c "$cid" '.accounts[] | select(.chainId == $c) | [.address, (.expiresAt|tostring), .signature] | @tsv' "$RECORDS")
    ((${#list[@]})) || continue
    chains+=("$cid")
    enc=0x; for addr in "${list[@]}"; do enc+=$(printf '%064s' "$(lower "${addr#0x}")" | tr ' ' 0); done
    cast calldata 'setData(bytes,string,bytes)' "$ADNS" "accounts[$cid]" "$enc"
  done
  if ((${#chains[@]})) && [[ $(jq -r '.publishAccountChains // false' "$RECORDS") == true ]]; then
    enc=0x; for cid in "${chains[@]}"; do enc+=$(printf '%064x' "$cid"); done
    cast calldata 'setData(bytes,string,bytes)' "$ADNS" accounts-chains "$enc"
  fi
  # ENSIP-31 payment-preference = E1 || E2 || ... (ERC-7930 entries)
  n=$(jq -r '.paymentPreference // [] | length' "$RECORDS")
  if ((n)); then
    pref=0x
    while IFS=$'\t' read -r cid addr; do
      if [[ $addr != null ]] && is_todo "$addr"; then die "paymentPreference token on chain $cid is TODO; remove the entry or fill it"; fi
      enc=$(erc7930 "$cid" "$addr"); pref+=${enc#0x}
    done < <(jq -r '.paymentPreference[] | [(.chainId|tostring), (.token // "null")] | @tsv' "$RECORDS")
    cast calldata 'setData(bytes,string,bytes)' "$ADNS" payment-preference "$pref"
  fi
}

build_delegate_calls() {
  local k
  for k in $(jq -r '.delegate.text // [] | .[] | @base64' "$RECORDS"); do
    k=$(base64 -d <<<"$k")
    cast calldata 'grantSetterRoles(bytes,address)' "$(cast calldata 'setText(bytes,string,string)' "$ADNS" "$k" "")" "$SIGNER"
  done
  for k in $(jq -r '.delegate.data // [] | .[] | @base64' "$RECORDS"); do
    k=$(base64 -d <<<"$k")
    cast calldata 'grantSetterRoles(bytes,address)' "$(cast calldata 'setData(bytes,string,bytes)' "$ADNS" "$k" 0x)" "$SIGNER"
  done
}

as_array() { local IFS=,; echo "[$*]"; }

# The parent's subname registry: the on-chain pointer if NAME is registered, else the predicted address.
parent_registry() {
  PREG_ONCHAIN=$(call "$ETHREG" 'getSubregistry(string)(address)' "$PLABEL")
  if [[ $PREG_ONCHAIN != "$ZERO" ]]; then
    [[ -z ${PREG:-} || $(lower "$PREG") == "$(lower "$PREG_ONCHAIN")" ]] || warn "on-chain subregistry $PREG_ONCHAIN differs from predicted $PREG; using the on-chain one"
    PREG=$PREG_ONCHAIN
  elif [[ -z ${PREG:-} ]]; then
    parent_addresses
  fi
}

# The agent's resolver: the on-chain pointer if the subname exists, else the predicted CREATE2 address.
agent_resolver() {
  local onchain=$ZERO
  has_code "$PREG" && onchain=$(call "$PREG" 'getResolver(string)(address)' "$AGENT" 2>/dev/null || echo "$ZERO")
  if [[ $onchain != "$ZERO" ]]; then ARES=$onchain; return; fi
  is_todo "$SIGNER" && die "$RECORDS .signer is TODO: the agent resolver address is salted by the signer"
  [[ -n $SENDER ]] || die "--sender is needed (even in dry-run): CREATE2 addresses depend on the deployer"
  ARES=$(predict_proxy "$FACTORY" "$PROXY_LOGIC" "$SENDER" "$(agent_resolver_salt "$SIGNER" "$RES_V")")
  [[ $(lower "$ARES") != $(lower "$(predict_proxy "$FACTORY" "$PROXY_LOGIC" "$SENDER" "$(resolver_salt "$SENDER" "$RES_V")")") ]] \
    || die "the agent resolver would land on the parent resolver's address $ARES: change resolverSaltVersion"
}
collect() { # fn -> fills array CALLS; aborts if fn failed
  local out; out=$("$1") || exit 1
  CALLS=(); [[ -n $out ]] && mapfile -t CALLS <<<"$out"; return 0
}

# ================================================================ commands
cmd_check() {
  discover
  echo "chain            $CHAIN"
  echo "UniversalResolver $UR -> RootRegistry $ROOT -> .eth registry $ETHREG"
  echo "ETHRegistrar     $REGISTRAR (ROLE_REGISTRAR on .eth: yes)  oracle $ORACLE"
  echo "commit age       min ${MIN_AGE}s max ${MAX_AGE}s   min duration ${MIN_DUR}s"
  echo "VerifiableFactory $FACTORY proxyLogic $PROXY_LOGIC"
  local avail; avail=$(call "$REGISTRAR" 'isAvailable(string)(bool)' "$PLABEL")
  echo "$NAME available: $avail   owner: $(call "$ETHREG" 'findOwner(string)(address)' "$PLABEL")"
  if [[ $avail == true ]]; then
    local p; p=$(call "$REGISTRAR" 'getRegisterPrice(string,uint64,address)(uint256,uint256)' "$PLABEL" "$DURATION" "$TOKEN" | awk '{print $1}' | paste -sd' ')
    echo "price ($DURATION s, token $TOKEN, $(call "$TOKEN" 'decimals()(uint8)') decimals): base+premium = $p"
  else
    echo "expiry: $(call "$ETHREG" 'getExpiry(uint256)(uint64)' "$PLABELID" | first)"
  fi
  if [[ -n $SENDER ]]; then
    parent_addresses
    echo "parent resolver (predicted)  $PRES deployed=$(has_code "$PRES" && echo yes || echo no)"
    echo "parent registry (predicted)  $PREG deployed=$(has_code "$PREG" && echo yes || echo no)"
  fi
}

cmd_parent() {
  discover; parent_addresses
  echo "# register $NAME on ENSv2 Sepolia (label '$PLABEL'), operator $SENDER"
  echo "# parent resolver $PRES  subname registry $PREG"
  local avail owner
  avail=$(call "$REGISTRAR" 'isAvailable(string)(bool)' "$PLABEL")
  owner=$(call "$ETHREG" 'findOwner(string)(address)' "$PLABEL")

  if has_code "$PRES"; then note "parent resolver already deployed"; else
    step "deploy $NAME's PermissionedResolver (salt OwnedResolver/$SENDER/v$RES_V)" "$FACTORY" \
      "$(cast calldata 'deployProxy(address,uint256,bytes)' "$RES_IMPL" "$(resolver_salt "$SENDER" "$RES_V")" \
        "$(cast calldata 'initialize((address,uint256)[],bytes[])' "[($SENDER,$OP_ROLES)]" '[]')")"
  fi
  if has_code "$PREG"; then note "subname UserRegistry already deployed"; else
    step "deploy the UserRegistry for subnames of $NAME (salt UserRegistry/namehash/v$REG_V)" "$FACTORY" \
      "$(cast calldata 'deployProxy(address,uint256,bytes)' "$REG_IMPL" "$(registry_salt "$PNODE" "$REG_V")" \
        "$(cast calldata 'initialize((address,uint256)[])' "[($SENDER,$OP_ROLES)]")")"
  fi

  if [[ $(lower "$owner") == "$(lower "$SENDER")" ]]; then
    note "$NAME is already registered to $SENDER"
  else
    [[ $avail == true ]] || die "$NAME is not available (owner $owner)"
    local price base prem secret commitment onchain at now
    price=$(call "$REGISTRAR" 'getRegisterPrice(string,uint64,address)(uint256,uint256)' "$PLABEL" "$DURATION" "$TOKEN" | awk '{print $1}')
    base=$(sed -n 1p <<<"$price"); prem=$(sed -n 2p <<<"$price"); price=$((base + prem))
    note "price read on-chain: base $base + premium $prem = $price (token units)"
    if ((MINT_MOCK)); then
      local bal; bal=$(call "$TOKEN" 'balanceOf(address)(uint256)' "$SENDER" | first)
      if lt "$bal" "$price"; then step "mint $price MockUSDC to $SENDER (testnet mock, open mint)" "$TOKEN" "$(cast calldata 'mint(address,uint256)' "$SENDER" "$price")"; fi
    fi
    local allow; allow=$(call "$TOKEN" 'allowance(address,address)(uint256)' "$SENDER" "$REGISTRAR" | first)
    if lt "$allow" "$price"; then
      step "approve the ETHRegistrar for $price" "$TOKEN" "$(cast calldata 'approve(address,uint256)' "$REGISTRAR" "$price")"
    fi

    ((BROADCAST)) && { mkdir -p "$STATE"; chmod 700 "$STATE"; }
    local sf=$STATE/$NAME.commit.json
    if [[ -f $sf ]]; then secret=$(jq -r .secret "$sf"); note "reusing secret from $sf"
    else
      secret=0x$(openssl rand -hex 32)
      if ((BROADCAST)); then (umask 077; jq -n --arg s "$secret" --arg n "$NAME" --arg o "$SENDER" '{name:$n, owner:$o, secret:$s}' >"$sf"); fi
    fi
    ((BROADCAST)) || note "dry-run secret is ephemeral; --broadcast stores it in $sf (0600)"
    commitment=$(cast keccak "$(cast abi-encode 'f(string,address,bytes32,address,address,uint64,bytes32)' \
      "$PLABEL" "$SENDER" "$secret" "$PREG" "$PRES" "$DURATION" "$REFERRER")")
    onchain=$(call "$REGISTRAR" 'makeCommitment(string,address,bytes32,address,address,uint64,bytes32)(bytes32)' \
      "$PLABEL" "$SENDER" "$secret" "$PREG" "$PRES" "$DURATION" "$REFERRER")
    [[ $commitment == "$onchain" ]] || die "local commitment $commitment != registrar.makeCommitment $onchain"
    note "commitment $commitment (matches registrar.makeCommitment)"

    at=$(call "$REGISTRAR" 'commitmentAt(bytes32)(uint64)' "$commitment" | first); now=$(date +%s)
    if ((at > 0 && now < at + MAX_AGE)); then note "commitment already on-chain at $at"
    else step "commit (registration step 1 of 2)" "$REGISTRAR" "$(cast calldata 'commit(bytes32)' "$commitment")"; at=$now; fi
    if ((BROADCAST)); then
      at=$(call "$REGISTRAR" 'commitmentAt(bytes32)(uint64)' "$commitment" | first)
      local wait=$((at + MIN_AGE + 15 - $(date +%s)))
      ((wait > 0)) && { note "waiting ${wait}s for MIN_COMMITMENT_AGE"; sleep "$wait"; }
    else
      note "wait at least MIN_COMMITMENT_AGE = ${MIN_AGE}s (and less than ${MAX_AGE}s) before the next step"
    fi
    step "register $NAME to $SENDER for ${DURATION}s, subregistry $PREG, resolver $PRES" "$REGISTRAR" \
      "$(cast calldata 'register(string,address,bytes32,address,address,uint64,address,bytes32)' \
        "$PLABEL" "$SENDER" "$secret" "$PREG" "$PRES" "$DURATION" "$TOKEN" "$REFERRER")"
  fi

  # Make the UserRegistry canonical for NAME (LibResolution.findCanonicalName walks getParent()).
  local par=""; has_code "$PREG" && par=$(call "$PREG" 'getParent()(address,string)' 2>/dev/null | head -1 || true)
  if [[ -n $par && $(lower "$par") == "$(lower "$ETHREG")" ]]; then note "UserRegistry parent already set"; else
    step "UserRegistry.setParent(.eth registry, '$PLABEL')" "$PREG" "$(cast calldata 'setParent(address,string)' "$ETHREG" "$PLABEL")"
  fi
}

subname_expiry() {
  local e; e=$(call "$ETHREG" 'getExpiry(uint256)(uint64)' "$PLABELID" | first)
  if ((e == 0)); then
    e=$(($(date +%s) + DURATION)); warn "$NAME is not registered yet; dry-run uses now+durationSeconds ($e) as the subname expiry"
  fi
  echo "$e"
}

cmd_agent() {
  discover; parent_addresses; parent_registry; load_agent; agent_resolver
  is_todo "$OWNER" && die "$RECORDS .owner is TODO"
  echo "# create $FULL: resolver $ARES (deployer $SENDER, salt AgentResolver/$SIGNER/v$RES_V), registry $PREG"
  collect build_record_calls; local calls=("${CALLS[@]}")
  note "${#calls[@]} record setters go into the resolver's initialize() (no role checks while initializing)"
  if has_code "$ARES"; then note "agent resolver already deployed; use 'records' to update it"; else
    step "deploy $FULL's PermissionedResolver with its records" "$FACTORY" \
      "$(cast calldata 'deployProxy(address,uint256,bytes)' "$RES_IMPL" "$(agent_resolver_salt "$SIGNER" "$RES_V")" \
        "$(cast calldata 'initialize((address,uint256)[],bytes[])' "[($SENDER,$OP_ROLES)]" "$(as_array "${calls[@]}")")")"
  fi
  local cur=""; has_code "$PREG" && cur=$(call "$PREG" 'findOwner(string)(address)' "$AGENT" 2>/dev/null || true)
  if [[ -n $cur && $cur != "$ZERO" ]]; then note "$FULL already registered to $cur"; else
    step "register '$AGENT' in $NAME's UserRegistry: owner $OWNER, resolver $ARES" "$PREG" \
      "$(cast calldata 'register(string,address,address,address,uint256,uint64)' "$AGENT" "$OWNER" "$ZERO" "$ARES" "$TOKROLES" "$(subname_expiry)")"
  fi
  cmd_delegate_steps
}

cmd_delegate_steps() {
  is_todo "$SIGNER" && { warn "signer is TODO: no setter roles delegated"; return; }
  collect build_delegate_calls; local d=("${CALLS[@]}")
  ((${#d[@]})) || { note "no keys to delegate"; return; }
  step "grantSetterRoles to the agent signer $SIGNER for ${#d[@]} key(s) (multicall)" "$ARES" \
    "$(cast calldata 'multicall(bytes[])' "$(as_array "${d[@]}")")"
}

cmd_records() {
  discover; parent_registry; load_agent; agent_resolver
  collect build_record_calls; local calls=("${CALLS[@]}")
  ((${#calls[@]})) || die "no records ready to write"
  step "write ${#calls[@]} record(s) on $FULL's resolver $ARES (multicall)" "$ARES" "$(cast calldata 'multicall(bytes[])' "$(as_array "${calls[@]}")")"
}

cmd_delegate() { discover; parent_registry; load_agent; agent_resolver; cmd_delegate_steps; }

consent_typed_data() { # domainChainId node accountChainId account expiresAt
  jq -n --argjson dc "$1" --arg node "$2" --argjson ac "$3" --arg acct "$4" --argjson exp "$5" '{
    types: {
      EIP712Domain: [{name:"name",type:"string"},{name:"version",type:"string"},{name:"chainId",type:"uint256"}],
      Consent: [{name:"node",type:"bytes32"},{name:"accountChainId",type:"uint256"},{name:"account",type:"address"},{name:"expiresAt",type:"uint256"}]
    },
    primaryType: "Consent",
    domain: {name:"ENS Name Owned Accounts", version:"1", chainId:$dc},
    message: {node:$node, accountChainId:$ac, account:$acct, expiresAt:$exp}
  }'
}

cmd_consent() {
  load_agent
  mkdir -p "$STATE"
  local cid addr exp f sig
  while IFS=$'\t' read -r cid addr exp; do
    if is_todo "$addr" || is_todo "$exp"; then warn "account on chain $cid: address/expiresAt TODO, skipped"; continue; fi
    f=$STATE/consent-$FULL-$cid-$(lower "${addr#0x}").json
    consent_typed_data "$CHAIN" "$ANODE" "$cid" "$addr" "$exp" >"$f"
    echo "typed data: $f"
    echo "   sign:  cast wallet sign --data --from-file $f --keystore <SIGNER_KEYSTORE> --password-file <PASSWORD_FILE>"
    note "EOA: the account itself signs. ERC-6551 TBA: the holder of the bound token signs (checked by the TBA's ERC-1271)."
    if [[ -n $KEYSTORE ]]; then
      [[ -n $PWFILE ]] || die "--keystore needs --password-file"
      sig=$(cast wallet sign --data --from-file "$f" --keystore "$KEYSTORE" --password-file "$PWFILE")
      echo "   signature: $sig"
      note "put it in $RECORDS .accounts[] (address $addr) as .signature, then run 'records'"
    fi
  done < <(jq -r '.accounts // [] | .[] | [(.chainId|tostring), .address, (.expiresAt|tostring)] | @tsv' "$RECORDS")
}

# read one record through the Universal Resolver; prints the raw ABI result
ur_resolve() { call "$UR" 'resolve(bytes,bytes)(bytes,address)' "$ADNS" "$1" 2>/dev/null | head -1 || true; }
ur_text() { local r; r=$(ur_resolve "$(cast calldata 'text(bytes32,string)' "$ANODE" "$1")"); [[ -z $r ]] || cast abi-decode 'f()(string)' "$r" || true; }
ur_data() { local r; r=$(ur_resolve "$(cast calldata 'data(bytes32,string)' "$ANODE" "$1")"); [[ -z $r ]] || cast abi-decode 'f()(bytes)' "$r" || true; }

verify_consent() { # accountChainId account expiresAt signature -> prints result
  local cid=$1 acct=$2 exp=$3 sig=$4 sh dg rpc code r s v rec
  sh=$(cast keccak "$(cast abi-encode 'f(bytes32,bytes32,uint256,address,uint256)' \
    "$(cast keccak 'Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)')" "$ANODE" "$cid" "$acct" "$exp")")
  local ds; ds=$(cast keccak "$(cast abi-encode 'f(bytes32,bytes32,bytes32,uint256)' \
    "$(cast keccak 'EIP712Domain(string name,string version,uint256 chainId)')" "$(cast keccak 'ENS Name Owned Accounts')" "$(cast keccak 1)" "$CHAIN")")
  dg=$(cast keccak "0x1901${ds#0x}${sh#0x}")
  rpc=$(jq -r --arg c "$cid" '.accountRpcs[$c] // empty' "$CONFIG")
  [[ -n $rpc ]] || { echo "unverified (no RPC for chain $cid in config .accountRpcs)"; return; }
  code=$(cast code --rpc-url "$rpc" "$acct")
  if [[ $code != 0x && -n $code ]]; then
    r=$(cast call --rpc-url "$rpc" "$acct" 'isValidSignature(bytes32,bytes)(bytes4)' "$dg" "$sig" 2>/dev/null || echo revert)
    [[ $r == 0x1626ba7e ]] && echo "valid (ERC-1271 on chain $cid)" || echo "INVALID (ERC-1271 returned $r)"
  else
    sig=${sig#0x}; ((${#sig} == 130)) || { echo "INVALID (not a 65-byte ECDSA signature)"; return; }
    r=${sig:0:64}; s=${sig:64:64}; v=$((16#${sig:128:2})); ((v < 27)) && v=$((v + 27))
    rec=$(call 0x0000000000000000000000000000000000000001 "0x${dg#0x}$(printf '%064x' "$v")$r$s")
    [[ $(lower "0x${rec:26}") == "$(lower "$acct")" ]] && echo "valid (ecrecover)" || echo "INVALID (recovered 0x${rec:26})"
  fi
}

cmd_verify() {
  discover; load_agent
  echo "# $FULL  node $ANODE"
  echo "resolver (UR.findResolver): $(call "$UR" 'findResolver(bytes)(address,bytes32,uint256)' "$ADNS" | head -1)"
  PREG=$(call "$ETHREG" 'getSubregistry(string)(address)' "$PLABEL")
  if [[ $PREG != "$ZERO" ]]; then echo "subname registry $PREG  owner of '$AGENT': $(call "$PREG" 'findOwner(string)(address)' "$AGENT")"
  else echo "$NAME has no subregistry on-chain (not registered yet?)"; fi
  local k v cid reg aid key d n i addr exp sig
  echo "agent-context: $(ur_text agent-context | head -c 200)"
  for k in $(jq -r '.endpoints // {} | keys[]' "$RECORDS"); do echo "agent-endpoint[$k]: $(ur_text "agent-endpoint[$k]")"; done
  while IFS=$'\t' read -r cid reg aid; do
    is_todo "$aid" && { echo "agent-registration (chain $cid): agentId TODO"; continue; }
    key="agent-registration[$(erc7930 "$cid" "$reg")][$aid]"; v=$(ur_text "$key")
    [[ -n $v && $v != '""' ]] && echo "ENSIP-25 $key = $v  -> verified" || echo "ENSIP-25 $key: empty -> NOT verified"
    note "the reverse leg: the ERC-8004 registration file for agentId $aid should list {\"name\":\"ENS\",\"endpoint\":\"$FULL\"}"
  done < <(jq -r '.registrations // [] | .[] | [(.chainId|tostring), .registry, (.agentId|tostring)] | @tsv' "$RECORDS")
  for cid in $(jq -r '[.accounts // [] | .[].chainId] | unique | .[]' "$RECORDS"); do
    d=$(ur_data "accounts[$cid]"); echo "accounts[$cid]: ${d:-<empty>}"
    [[ -z $d || $d == 0x ]] && continue
    n=$(($(hexlen "$d") / 32))
    for ((i = 0; i < n; i++)); do
      addr=0x${d:$((2 + i * 64 + 24)):40}
      v=$(ur_data "accounts[$cid][$(lower "$addr")]")
      if [[ -z $v || $v == 0x ]]; then echo "  $addr: no proof -> not verified"; continue; fi
      exp=$(cast abi-decode 'f()(uint256,bytes)' "$v" | sed -n 1p | first); sig=$(cast abi-decode 'f()(uint256,bytes)' "$v" | sed -n 2p)
      echo "  $addr: expiresAt $exp -> $(verify_consent "$cid" "$addr" "$exp" "$sig")"
    done
  done
  echo "accounts-chains: $(ur_data accounts-chains)"
  echo "payment-preference: $(ur_data payment-preference)"
  for k in $(jq -r '.addresses // [] | .[].coinType' "$RECORDS"); do echo "addr(coinType $k): $(ur_resolve "$(cast calldata 'addr(bytes32,uint256)' "$ANODE" $k)" | xargs -r cast abi-decode 'f()(bytes)' 2>/dev/null)"; done
}

cmd_prune() {
  discover; parent_registry; load_agent
  step "unregister '$AGENT' from $NAME's UserRegistry $PREG" "$PREG" "$(cast calldata 'unregister(uint256)' "$ALABELID")"
}

cmd_selftest() { # encodings against the spec examples; no RPC writes
  local e
  e=$(erc7930 1 0x8004A169FB4a3325136EB29fA0ceB6D2e539a432)
  [[ $e == 0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432 ]] && echo "ok ENSIP-25 example (25.md:68)" || die "ERC-7930 mismatch $e"
  e=$(erc7930 1 0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48)$(erc7930 8453 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913)$(erc7930 1)
  e=0x$(sed 's/0x//g' <<<"$e")
  [[ $e == 0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100 ]] \
    && echo "ok ENSIP-31 example (31.md:92)" || die "ENSIP-31 mismatch $e"
  [[ $(cast keccak 'Consent(bytes32 node,uint256 accountChainId,address account,uint256 expiresAt)') == 0x8dff32c14409d396587044aa7663b77f60b1d374ec13710f3f0acdc3a810a94d ]] \
    && echo "ok ENSIP-28 Consent type hash (28.md:95)" || die "Consent typehash mismatch"
  echo "HBAR on Hedera testnet (296): $(erc7930 296)   Hedera mainnet (295): $(erc7930 295)"
  echo "ERC-8004 IdentityRegistry on 296: $(erc7930 296 0x8004A818BFB912233c491871b3d84c89A494BD9e)"
  echo "dns($NAME) = $PDNS"
}

case $CMD in
  check) cmd_check ;; parent) cmd_parent ;; agent) cmd_agent ;; records) cmd_records ;;
  delegate) cmd_delegate ;; consent) cmd_consent ;; verify) cmd_verify ;; prune) cmd_prune ;;
  selftest) cmd_selftest ;;
  *) die "unknown command $CMD" ;;
esac
((BROADCAST)) || echo "# DRY-RUN: nothing was sent. Add --broadcast --keystore PATH --password-file PATH --sender ADDR to send."
