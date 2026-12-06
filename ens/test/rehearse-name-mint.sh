#!/usr/bin/env bash
# rehearse-name-mint.sh: the public bankon.eth subname mint (ens/contracts/src/name_mint.sol), on a local anvil fork
# of Ethereum mainnet. Two copies are deployed: one paid in ETH, one paid in USDC.
#
#   ens/test/rehearse-name-mint.sh
#
# Nothing is sent to mainnet and no key is used. The holder of bankon.eth is impersonated on the fork to approve the
# contract and to set it up; plain accounts then mint by paying.
#
#   MAINNET_RPC  upstream to fork (default https://ethereum-rpc.publicnode.com), read-only
#   PORT         local anvil port (default 8574)
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
TOOL=$HERE/../scripts/agentens.sh
UPSTREAM=${MAINNET_RPC:-https://ethereum-rpc.publicnode.com} CHAIN_ID=1
PORT=${PORT:-8574}
CONFIG=$HERE/../config/mainnet.json
. "$HERE/lib-fork.sh"

WRAPPER=$(jq -r .v1.nameWrapper "$CONFIG")
REGISTRY=0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e
RESOLVER=0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63   # the ENSv1 Public Resolver bankon.eth already uses
USDC=$(jq -r .paymentToken "$CONFIG")
PARENT=$(cast namehash bankon.eth)
HOLDER=$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")
PAYEE=0x00000000000000000000000000000000000FA7EE
DEPLOYER=0x00000000000000000000000000000000000D3910
OUTSIDER=0x000000000000000000000000000000000000dEaD
BUYER=0x00000000000000000000000000000000000B0B01
BUYER2=0x00000000000000000000000000000000000B0B02
impersonate "$HOLDER" "$DEPLOYER" "$OUTSIDER" "$BUYER" "$BUYER2"
cast rpc --rpc-url "$FORK" anvil_setBalance "$PAYEE" 0x0 >/dev/null
echo "# bankon.eth: NameWrapper holder $HOLDER"

tx() { # from [--value v] to sig args...   -> sets ST (0x1 on success) and G (gas)
  local from=$1 rc; shift
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$from" --json "$@" 2>"$TMP/err") || true
  ST=$(jq -r '.status // empty' <<<"$rc" 2>/dev/null || true); G=$(( $(jq -r '.gasUsed // 0' <<<"$rc" 2>/dev/null || echo 0) ))
}
sent() { if [[ $ST == 0x1 ]]; then ok "$1 ($G gas)"; else bad "$1: $(head -c 160 "$TMP/err" | tr '\n' ' ')"; fi; }
refused() { if [[ $ST == 0x1 ]]; then bad "$1"; else ok "$1"; fi; }
# prices in wei by length: 1-3, 4, 5, 6, 7, 8, 9, 10, 11+
P_ETH='[40000000000000000,20000000000000000,8000000000000000,4000000000000000,2000000000000000,1600000000000000,1200000000000000,800000000000000,400000000000000]'
P_USDC='[100000000,50000000,20000000,10000000,5000000,4000000,3000000,2000000,1000000]'

echo; echo "## 1. deploy the ETH copy"
(cd "$HERE/../contracts" && forge build --offline >/dev/null)
CODE=$(jq -r .bytecode.object "$HERE/../contracts/out/name_mint.sol/NameMint.json")
deploy() { local a rc; a=$(cast abi-encode 'c(address,address,address,bytes32,address)' "$WRAPPER" "$REGISTRY" "$RESOLVER" "$PARENT" "$1")
  rc=$(cast send --rpc-url "$FORK" --unlocked --from "$DEPLOYER" --json --create "$CODE${a#0x}"); echo $(( $(jq -r .gasUsed <<<"$rc") )) >"$TMP/dg"; jq -r .contractAddress <<<"$rc"; }
NM=$(deploy "$ZERO"); echo "     NameMint (ETH) at $NM"
expect "the contract reads the holder of bankon.eth from the NameWrapper" "$(c "$NM" 'holder()(address)')" "$HOLDER"
expect "it starts closed" "$(c "$NM" 'open()(bool)')" "false"
expect "it starts with no payee" "$(c "$NM" 'payee()(address)')" "$ZERO"

echo; echo "## 2. before the holder acts, nothing works"
tx "$OUTSIDER" "$NM" 'setOpen(bool)' true; refused "an outsider cannot open it"
tx "$DEPLOYER" "$NM" 'setPayee(address)' "$DEPLOYER"; refused "the deployer cannot set the payee"
tx "$OUTSIDER" "$NM" 'setPrices(uint256[9])' "$P_ETH"; refused "an outsider cannot set prices"
tx "$OUTSIDER" "$NM" 'reserve(string[],bool)' '[alice]' true; refused "an outsider cannot reserve a label"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' alice01 "$BUYER"; refused "nobody mints while it is closed"
tx "$HOLDER" "$NM" 'setPrices(uint256[9])' "$P_ETH"; sent "the holder sets the nine prices"
tx "$HOLDER" "$NM" 'setPayee(address)' "$PAYEE"; sent "the holder sets the payee"
tx "$HOLDER" "$NM" 'reserve(string[],bool)' '[www,admin,root,bankon]' true; sent "the holder reserves four labels"
tx "$HOLDER" "$NM" 'setOpen(bool)' true; sent "the holder opens it"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' alice01 "$BUYER"; refused "open but not approved on the NameWrapper: the mint reverts"
expect "the buyer was not charged for the refused mint" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "0"

echo; echo "## 3. the holder approves the contract, and anyone mints by paying"
tx "$HOLDER" "$WRAPPER" 'setApprovalForAll(address,bool)' "$NM" true; sent "the holder approves the contract on the NameWrapper"
expect "the price of a 7-character name" "$(c "$NM" 'priceOf(string)(uint256)' alice01 | cut -d' ' -f1)" "2000000000000000"
expect "the price of a 3-character name" "$(c "$NM" 'priceOf(string)(uint256)' abc | cut -d' ' -f1)" "40000000000000000"
expect "the price of a 20-character name" "$(c "$NM" 'priceOf(string)(uint256)' abcdefghijklmnopqrst | cut -d' ' -f1)" "400000000000000"
expect "quote says alice01 can be minted" "$(c "$NM" 'quote(string)(bool,uint256,bool,bool,bool,bool)' alice01 | head -1)" "true"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' alice01 "$BUYER"; sent "a buyer mints alice01.bankon.eth for 0.002 ETH"; MINTGAS=$G
A=$(cast namehash alice01.bankon.eth)
expect "the buyer holds alice01.bankon.eth in the NameWrapper" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$A")" "$BUYER"
expect "alice01.bankon.eth resolves to the buyer" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$A")" "$BUYER"
expect "the Universal Resolver resolves it too" "$(cast resolve-name --rpc-url "$FORK" alice01.bankon.eth 2>/dev/null || echo failed)" "$BUYER"
expect "the payee received exactly the price" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "2000000000000000"
expect "the contract holds no ETH" "$(cast balance --rpc-url "$FORK" "$NM")" "0"
expect "the contract counts one mint" "$(c "$NM" 'minted()(uint256)')" "1"
tx "$BUYER2" --value 2000000000000000 "$NM" 'mint(string,address)' gift007 "$BUYER"; sent "a buyer can pay for a name owned by someone else"
expect "gift007.bankon.eth belongs to the named owner, not the payer" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$(cast namehash gift007.bankon.eth)")" "$BUYER"

echo; echo "## 4. what is refused"
tx "$BUYER2" --value 2000000000000000 "$NM" 'mint(string,address)' alice01 "$BUYER2"; refused "a minted name cannot be minted again or taken"
tx "$BUYER" --value 1999999999999999 "$NM" 'mint(string,address)' bob0001 "$BUYER"; refused "paying less than the price"
tx "$BUYER" --value 2000000000000001 "$NM" 'mint(string,address)' bob0001 "$BUYER"; refused "paying more than the price"
tx "$BUYER" --value 40000000000000000 "$NM" 'mint(string,address)' www "$BUYER"; refused "a reserved label"
tx "$BUYER" --value 20000000000000000 "$NM" 'mint(string,address)' root "$BUYER"; refused "another reserved label"
for l in Alice01 a_b0001 -ab0001 ab0001- a.b0001; do tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' "$l" "$BUYER"; refused "the label '$l'"; done
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' carol01 "$ZERO"; refused "the zero address as owner"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' carol01 "$USDC"; refused "an owner contract that cannot receive the name"
expect "after all refusals the payee has only the two payments" "$(cast balance --rpc-url "$FORK" "$PAYEE")" "4000000000000000"
expect "bankon.eth is still held by the same holder" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$PARENT")" "$HOLDER"
expect "bankon.eth still resolves to the same address" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$PARENT")" "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169"
n=$(jq -r '[.abi[] | select(.type=="function" and (.stateMutability=="nonpayable" or .stateMutability=="payable")) | .name] | sort | join(",")' "$HERE/../contracts/out/name_mint.sol/NameMint.json")
expect "the contract's only state-changing functions" "$n" "mint,reserve,setOpen,setPayee,setPrices"

echo; echo "## 5. the holder changes and stops it"
tx "$HOLDER" "$NM" 'reserve(string[],bool)' '[www]' false; sent "the holder releases www"
tx "$BUYER" --value 40000000000000000 "$NM" 'mint(string,address)' www "$BUYER"; sent "www can now be minted for the 3-character price"
tx "$HOLDER" "$NM" 'setOpen(bool)' false; sent "the holder closes it"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' dave001 "$BUYER"; refused "closed: nothing mints"
tx "$HOLDER" "$NM" 'setOpen(bool)' true; sent "the holder opens it again"
tx "$HOLDER" "$WRAPPER" 'setApprovalForAll(address,bool)' "$NM" false; sent "the holder revokes the approval on the NameWrapper"
tx "$BUYER" --value 2000000000000000 "$NM" 'mint(string,address)' dave001 "$BUYER"; refused "without the approval nothing mints"
expect "names already minted stay with their owners" "$(c "$WRAPPER" 'ownerOf(uint256)(address)' "$A")" "$BUYER"

echo; echo "## 6. the USDC copy"
NU=$(deploy "$USDC"); DG=$(cat "$TMP/dg"); echo "     NameMint (USDC) at $NU ($DG gas to deploy)"
tx "$HOLDER" "$NU" 'setPrices(uint256[9])' "$P_USDC"; sent "the holder sets the nine prices in USDC"
tx "$HOLDER" "$NU" 'setPayee(address)' "$PAYEE"; sent "the holder sets the payee"
tx "$HOLDER" "$NU" 'setOpen(bool)' true; sent "the holder opens it"
tx "$HOLDER" "$WRAPPER" 'setApprovalForAll(address,bool)' "$NU" true; sent "the holder approves the USDC copy"
HU=$(c "$USDC" 'balanceOf(address)(uint256)' "$HOLDER" | cut -d' ' -f1); echo "     the holder's own USDC pays in this part: $HU units"
tx "$HOLDER" "$NU" 'mint(string,address)' elevenchars "$BUYER2"; refused "no allowance: the mint reverts and nothing is minted"
expect "elevenchars is still free" "$(c "$NU" 'available(string)(bool)' elevenchars)" "true"
tx "$HOLDER" "$USDC" 'approve(address,uint256)' "$NU" 1000000; sent "the payer allows 1 USDC"
tx "$HOLDER" --value 1 "$NU" 'mint(string,address)' elevenchars "$BUYER2"; refused "sending ETH to the USDC copy"
tx "$HOLDER" "$NU" 'mint(string,address)' elevenchars "$BUYER2"; sent "an 11-character name is minted for 1 USDC"
expect "the payee received 1 USDC" "$(c "$USDC" 'balanceOf(address)(uint256)' "$PAYEE" | cut -d' ' -f1)" "1000000"
expect "the payer paid exactly 1 USDC" "$(( HU - $(c "$USDC" 'balanceOf(address)(uint256)' "$HOLDER" | cut -d' ' -f1) ))" "1000000"
expect "the contract holds no USDC" "$(c "$USDC" 'balanceOf(address)(uint256)' "$NU" | cut -d' ' -f1)" "0"
expect "elevenchars.bankon.eth resolves to its owner" "$(c "$RESOLVER" 'addr(bytes32)(address)' "$(cast namehash elevenchars.bankon.eth)")" "$BUYER2"
tx "$HOLDER" "$NU" 'mint(string,address)' twelvechars1 "$BUYER2"; refused "a second mint without a new allowance"

echo; echo "     gas: deploy $DG, one mint paid in ETH $MINTGAS"
finish rehearse-name-mint
