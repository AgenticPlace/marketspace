#!/usr/bin/env bash
# deploy-name-mint.sh: prints, and with --send sends, the deployment of NameMint (ens/contracts/src/name_mint.sol)
# for bankon.eth on Ethereum mainnet, then prints the four calls the HOLDER of bankon.eth signs to open it.
#
#   ens/scripts/deploy-name-mint.sh                      dry run: reads the chain, prints everything, sends nothing
#   ens/scripts/deploy-name-mint.sh --send <signer...>   deploys; the signer flags go to `cast send` unchanged,
#                                                        for example  --ledger   or   --account <keystore name>
#   TOKEN=0xA0b8...eB48 ens/scripts/deploy-name-mint.sh  a copy paid in USDC instead of ETH
#
# Any funded wallet can deploy: the contract has no owner and can do nothing until the holder approves it.
# Never put a private key on the command line. This script takes none.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
RPC=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com}
WRAPPER=0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401
REGISTRY=0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e
RESOLVER=0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63
TOKEN=${TOKEN:-0x0000000000000000000000000000000000000000}
PAYEE=${PAYEE:-0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169}
# price by length in wei (or in TOKEN's units): 1-3, 4, 5, 6, 7, 8, 9, 10, 11 or more characters
PRICES=${PRICES:-[40000000000000000,20000000000000000,8000000000000000,4000000000000000,2000000000000000,1600000000000000,1200000000000000,800000000000000,400000000000000]}
RESERVED=${RESERVED:-[www,admin,root,mail,api,app,ens,eth,bankon,support,help,security,official,wallet,overlord]}
PARENT=$(cast namehash bankon.eth)
[[ $(cast chain-id --rpc-url "$RPC") == 1 ]] || { echo "error: $RPC is not Ethereum mainnet" >&2; exit 1; }
HOLDER=$(cast call --rpc-url "$RPC" "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")
[[ $(cast call --rpc-url "$RPC" "$REGISTRY" 'owner(bytes32)(address)' "$PARENT") == "$WRAPPER" ]] || { echo "error: bankon.eth is not wrapped" >&2; exit 1; }
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out/name_mint.sol/NameMint.json")
ARGS=$(cast abi-encode 'c(address,address,address,bytes32,address)' "$WRAPPER" "$REGISTRY" "$RESOLVER" "$PARENT" "$TOKEN")
echo "bankon.eth resolves to $(cast resolve-name --rpc-url "$RPC" bankon.eth): that is its public address."
echo "The wrapped name itself (the token in the Name Wrapper) sits in wallet $HOLDER."
echo "The Name Wrapper lets only the wallet that holds the token open the mint. To use another wallet, move the name to it first."
echo "paid in: $([[ $TOKEN == 0x0000000000000000000000000000000000000000 ]] && echo ETH || echo "token $TOKEN")   payee: $PAYEE"
echo "gas price now: $(cast gas-price --rpc-url "$RPC") wei; the deployment used 1,448,617 gas on the fork"
if [[ ${1:-} == --send ]]; then
  shift; [[ $# -gt 0 ]] || { echo "error: give the signer flags after --send, for example --ledger" >&2; exit 1; }
  rc=$(cast send --rpc-url "$RPC" --json "$@" --create "$CODE${ARGS#0x}")
  NM=$(jq -r .contractAddress <<<"$rc"); echo "deployed: NameMint at $NM in $(jq -r .transactionHash <<<"$rc")"
else
  NM='<NameMint>'; echo; echo "DRY RUN. To deploy:  $0 --send --ledger   (or --account <keystore name>)"
  echo "deployment data: ${#CODE} hex characters of code + constructor ${ARGS}"
fi
echo; echo "Then the wallet that holds the name ($HOLDER) signs these, in order (each can be undone, see ens/NAME_MINT.md):"
echo "1. prices    to $NM   $(cast calldata 'setPrices(uint256[9])' "$PRICES")"
echo "2. payee     to $NM   $(cast calldata 'setPayee(address)' "$PAYEE")"
echo "3. reserved  to $NM   $(cast calldata 'reserve(string[],bool)' "$RESERVED" true)"
echo "4. approve   to $WRAPPER (the NameWrapper)   setApprovalForAll($NM, true)$([[ $NM == 0x* ]] && echo "   $(cast calldata 'setApprovalForAll(address,bool)' "$NM" true)")"
echo "5. open      to $NM   $(cast calldata 'setOpen(bool)' true)"
echo; echo "Last: put the address in www/name-mint.json (\"address\"), upload it, and the Names page mints."
