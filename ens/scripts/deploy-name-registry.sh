#!/usr/bin/env bash
# deploy-name-registry.sh: prints, and with --send sends, the deployment of NameRegistry
# (ens/contracts/src/name_registry.sol) for bankon.eth through the Create3d factory, on any EVM chain where the factory
# is. Then prints the calls that open it. The address is the same on every chain: it depends only on the factory, the
# deploying account and the salt.
#
#   ens/scripts/deploy-name-registry.sh                         dry run on Ethereum: reads the chain, sends nothing
#   RPC=https://base-rpc.publicnode.com ens/scripts/deploy-name-registry.sh      dry run on another chain
#   ens/scripts/deploy-name-registry.sh --send <signer...>      deploys; the signer flags go to `cast send` unchanged,
#                                                               for example  --ledger   or   --account <keystore name>
#   TOKEN=0x...          take payment in that ERC-20 instead of the chain's coin (the default is the coin)
#   RATE=none             prices in the coin itself, with no rate contract
#   DEPLOYER=0x...        the account that will sign (default: bankon.eth's address). A different account gives a
#                         different address, on every chain.
#
# Never put a private key on the command line. This script takes none.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
RPC=${RPC:-${MAINNET_RPC:-https://ethereum-rpc.publicnode.com}}
FACTORY=0xa5A2581d564248801cc5e06DbB764c99c170320A
FACTORY_HASH=0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7   # contracts/create3d/README.md
BANKON=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
DEPLOYER=${DEPLOYER:-$BANKON}
OWNER=${OWNER:-$BANKON}
PAYEE=${PAYEE:-$BANKON}
SALT_TEXT=${SALT_TEXT:-bankon.names.11wof0o}
PARENT_NAME=bankon.eth
MANIFEST=$HERE/../../deploy/name-registry.json            # the defaults below are read from it
CHAIN=$(cast chain-id --rpc-url "$RPC")
# Price currency and prices by length (1-3, 4, 5, 6, 7, 8, 9, 10, 11 or more characters). The currency (the chain's coin,
# or one ERC-20 given as TOKEN=0x...) is fixed for good at deployment. The default is the chain's coin. Where the
# manifest has a rate contract for the chain (Ethereum, Hedera testnet), the default prices are the name desk's table in
# dollars (ens/NAME_DESK.md: 100 down to 1) and the buyer pays in the coin at the rate: no token is used. Elsewhere the
# default prices are placeholders in the coin: set your own. RATE=none prices in the coin with no rate contract.
TOKEN=${TOKEN:-0x0000000000000000000000000000000000000000}
RATE_ADDR= RATE_NAME= RATE_SALT= RATE_INIT= UNIT=
if [[ $TOKEN == 0x0000000000000000000000000000000000000000 && ${RATE:-} != none && $(jq -r --arg c "$CHAIN" '.defaults.byChain[$c].rate.contract // empty' "$MANIFEST") != "" ]]; then
  D=$(jq -c --arg c "$CHAIN" '.defaults.byChain[$c]' "$MANIFEST"); UNIT=$(jq -r .unit <<<"$D"); RATE_NAME=$(jq -r .rate.contract <<<"$D")
  PRICES=${PRICES:-$(jq -r '. as $d | "[" + ([$d.prices[] | (tonumber * pow(10; $d.unitDecimals) | floor | tostring)] | join(",")) + "]"' <<<"$D")}
  (cd "$HERE/../contracts" && FOUNDRY_PROFILE=allchain forge build --offline >/dev/null)
  RCODE=$(jq -r .bytecode.object "$HERE/../contracts/out-allchain/$([[ $RATE_NAME == CoinRate ]] && echo coin_rate || echo hbar_rate).sol/$RATE_NAME.json")
  if [[ $RATE_NAME == CoinRate ]]; then RARGS=$(cast abi-encode 'c(address,bool,uint8,uint8,uint256)' "$(jq -r .rate.feed <<<"$D")" "$(jq -r .rate.coinPerUnit <<<"$D")" "$(jq -r .unitDecimals <<<"$D")" "$(jq -r .rate.coinDecimals <<<"$D")" "$(jq -r .rate.maxAge <<<"$D")")
  else RARGS=$(cast abi-encode 'c(uint8)' "$(jq -r .unitDecimals <<<"$D")"); fi
  RATE_INIT=$RCODE${RARGS:2}; RATE_SALT=$(cast keccak "$(jq -r .rate.salt <<<"$D")")
  RATE_ADDR=$(cast call --rpc-url "$RPC" "$FACTORY" 'addressOf(address,bytes32)(address)' "$DEPLOYER" "$RATE_SALT")
fi
PRICES=${PRICES:-[40000000000000000,20000000000000000,8000000000000000,4000000000000000,2000000000000000,1600000000000000,1200000000000000,800000000000000,400000000000000]}
RESERVED=${RESERVED:-[$(jq -r '.defaults.reserved | join(",")' "$MANIFEST")]}
WRAPPER=0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401          # ENSv1 Name Wrapper, Ethereum only
OLD_RESOLVER=0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63     # the resolver bankon.eth uses today, Ethereum only
PARENT=$(cast namehash "$PARENT_NAME")
SALT=$(cast keccak "$SALT_TEXT")
[[ $(cast keccak "$(cast code --rpc-url "$RPC" "$FACTORY")") == "$FACTORY_HASH" ]] || { echo "error: the Create3d factory is not at $FACTORY on chain $CHAIN. Place it first (contracts/create3d/README.md)." >&2; exit 1; }
(cd "$HERE/../contracts" && FOUNDRY_PROFILE=allchain forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out-allchain/name_registry.sol/NameRegistry.json")
INIT=$CODE$(cast abi-encode 'c(bytes32,string,address,address)' "$PARENT" "$PARENT_NAME" "$TOKEN" "$OWNER" | cut -c3-)
NR=$(cast call --rpc-url "$RPC" "$FACTORY" 'addressOf(address,bytes32)(address)' "$DEPLOYER" "$SALT")
USED=$(cast call --rpc-url "$RPC" "$FACTORY" 'isDeployed(address,bytes32)(bool)' "$DEPLOYER" "$SALT")
echo "chain $CHAIN, block $(cast block-number --rpc-url "$RPC")"
echo "factory:   Create3d $FACTORY (code hash matches)"
echo "deployer:  $DEPLOYER    salt: \"$SALT_TEXT\" = $SALT"
echo "address:   $NR    $([[ $USED == true ]] && echo 'ALREADY DEPLOYED on this chain' || echo 'free on this chain')"
echo "owner:     $OWNER    payee: $PAYEE    paid in: $([[ $TOKEN == 0x0000000000000000000000000000000000000000 ]] && echo "the chain's coin${UNIT:+, priced in $UNIT}" || echo "token $TOKEN")"
echo "gas price now: $(cast gas-price --rpc-url "$RPC") wei; the deployment used 3,717,822 gas on the Ethereum fork"
DEPLOY=$(cast calldata 'deploy(bytes32,bytes)' "$SALT" "$INIT")
if [[ $USED == true ]]; then echo; echo "Nothing to deploy here."
elif [[ ${1:-} == --send ]]; then
  shift; [[ $# -gt 0 ]] || { echo "error: give the signer flags after --send, for example --ledger" >&2; exit 1; }
  rc=$(cast send --rpc-url "$RPC" --json "$@" "$FACTORY" "$DEPLOY")
  [[ $(cast code --rpc-url "$RPC" "$NR") != 0x ]] || { echo "error: no code at $NR after $(jq -r .transactionHash <<<"$rc"). Was the signer $DEPLOYER?" >&2; exit 1; }
  echo "deployed: NameRegistry at $NR in $(jq -r .transactionHash <<<"$rc")"
else
  echo; echo "DRY RUN. To deploy, signing as $DEPLOYER:  $0 --send --ledger   (or --account <keystore name>)"
  echo "0. deploy    to $FACTORY (Create3d)   deploy(salt, creation code): ${#DEPLOY} hex characters of data"
fi
echo; echo "Then the owner ($OWNER) signs these on chain $CHAIN, in order. Each can be undone with the same call:"
if [[ -n $RATE_ADDR ]]; then
  echo "   Names are priced in $UNIT and paid for in the chain's coin, through the rate contract $RATE_NAME at $RATE_ADDR"
  [[ $(cast code --rpc-url "$RPC" "$RATE_ADDR") == 0x ]] && echo "0b. rate      to $FACTORY (Create3d)   $(cast calldata 'deploy(bytes32,bytes)' "$RATE_SALT" "$RATE_INIT" | cut -c1-74)... (${#RATE_INIT} hex characters; signed by $DEPLOYER; rerun with RATE_CALLDATA=1 for all of it)"
  [[ -n ${RATE_CALLDATA:-} ]] && cast calldata 'deploy(bytes32,bytes)' "$RATE_SALT" "$RATE_INIT"
  echo "0c. rate     to $NR   $(cast calldata 'setRate(address)' "$RATE_ADDR")   (before the prices: they are in $UNIT)"
fi
echo "1. prices    to $NR   $(cast calldata 'setPrices(uint256[9])' "$PRICES")"
echo "2. payee     to $NR   $(cast calldata 'setPayee(address)' "$PAYEE")"
echo "3. reserved  to $NR   $(cast calldata 'reserve(string[],bool)' "$RESERVED" true)"
if [[ $CHAIN == 1 ]]; then
  HOLDER=$(cast call --rpc-url "$RPC" "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")
  echo "4. parent    to $NR   $(cast calldata 'setParentResolver(address)' "$OLD_RESOLVER")"
  echo "             (so bankon.eth's own address and records keep answering once ENS points here)"
  echo "5. open      to $NR   $(cast calldata 'setOpen(bool)' true)"
  echo; echo "Last, on Ethereum only, the wallet where the wrapped name sits ($HOLDER) signs one call on the Name Wrapper."
  echo "bankon.eth resolves to $(cast resolve-name --rpc-url "$RPC" "$PARENT_NAME"); that address cannot sign this one today."
  echo "6. ENS       to $WRAPPER   $(cast calldata 'setResolver(bytes32,address)' "$PARENT" "$NR")"
  echo "   undo:     to $WRAPPER   $(cast calldata 'setResolver(bytes32,address)' "$PARENT" "$OLD_RESOLVER")"
  echo "   Until step 6 the names exist in the registry but ENS does not resolve them. Do step 4 before step 6."
else
  echo "4. open      to $NR   $(cast calldata 'setOpen(bool)' true)   (see deploy/OVERLORD_HANDOFF.md before opening sales off Ethereum)"
fi
echo; echo "On Ethereum, put the address in www/name-mint.json (the bankon.eth entry, \"address\") and upload that file: the Names page then mints."
