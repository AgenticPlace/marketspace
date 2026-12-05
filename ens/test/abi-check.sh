#!/usr/bin/env bash
# abi-check.sh: every function agentens.sh sends or reads must exist, with the same argument types, in the ABI of the
# contract deployed on Sepolia. The ABIs are the deployment artifacts of ensdomains/contracts-v2 at the branch whose
# bytecode matches Sepolia (ens/PLAN.md section 1), mirrored at $REFS. Offline: no RPC is used.
set -euo pipefail
REFS=${REFS:-$HOME/ethglobal-refs/src/ensdomains_contracts-v2@deploy-mainnet-v2-20261002/contracts/deployments/sepolia}
[[ -d $REFS ]] || { echo "skip: deployment artifacts not found at $REFS"; exit 0; }
command -v jq >/dev/null || { echo "error: jq not found" >&2; exit 1; }

# Canonical signatures of an artifact's functions, tuples expanded.
sigs() {
  jq -r 'def ty: if (.type | startswith("tuple")) then "(" + ([.components[] | ty] | join(",")) + ")" + (.type | ltrimstr("tuple")) else .type end;
         .abi[] | select(.type == "function") | .name + "(" + ([.inputs[] | ty] | join(",")) + ")"' "$REFS/$1.json"
}

fail=0 n=0
want() { # artifact signature
  if sigs "$1" | grep -qxF "$2"; then echo "ok $1: $2"; n=$((n + 1)); else echo "MISSING $1: $2"; fail=1; fi
}

want VerifiableFactory        'deployProxy(address,uint256,bytes)'
want VerifiableFactory        'proxyLogic()'
want PermissionedResolverImpl 'initialize((address,uint256)[],bytes[])'
want PermissionedResolverImpl 'setText(bytes,string,string)'
want PermissionedResolverImpl 'setData(bytes,string,bytes)'
want PermissionedResolverImpl 'setAddress(bytes,uint256,bytes)'
want PermissionedResolverImpl 'grantSetterRoles(bytes,address)'
want PermissionedResolverImpl 'multicall(bytes[])'
want PermissionedResolverImpl 'decodeSetter(bytes)'
want PermissionedResolverImpl 'roles(uint256,address)'
want UserRegistryImpl         'initialize((address,uint256)[])'
want UserRegistryImpl         'register(string,address,address,address,uint256,uint64)'
want UserRegistryImpl         'unregister(uint256)'
want UserRegistryImpl         'setParent(address,string)'
want UserRegistryImpl         'getParent()'
want UserRegistryImpl         'getResolver(string)'
want UserRegistryImpl         'findOwner(string)'
want UserRegistryImpl         'grantRootRoles(uint256,address)'
want UserRegistryImpl         'revokeRootRoles(uint256,address)'
want UserRegistryImpl         'hasRootRoles(uint256,address)'
want ETHRegistry              'getSubregistry(string)'
want ETHRegistry              'getResolver(string)'
want ETHRegistry              'findOwner(string)'
want ETHRegistry              'getExpiry(uint256)'
want ETHRegistry              'hasRoles(uint256,uint256,address)'
want ETHRegistry              'setSubregistry(uint256,address)'
want ETHRegistry              'setResolver(uint256,address)'
want ETHRegistrar             'isAvailable(string)'
want ETHRegistrar             'getRegisterPrice(string,uint64,address)'
want ETHRegistrar             'makeCommitment(string,address,bytes32,address,address,uint64,bytes32)'
want ETHRegistrar             'commitmentAt(bytes32)'
want ETHRegistrar             'commit(bytes32)'
want ETHRegistrar             'register(string,address,bytes32,address,address,uint64,address,bytes32)'
want ETHRegistrar             'rentPriceOracle()'
want ETHRegistrar             'ETH_REGISTRY()'
want UniversalResolverV2      'resolve(bytes,bytes)'
want UniversalResolverV2      'findResolver(bytes)'
want UniversalResolverV2      'ROOT_REGISTRY()'
want UpgradableUniversalResolverProxy 'implementation()'
want RootRegistry             'getSubregistry(string)'
want UnlockedMigrationController 'ETH_REGISTRY()'
want UnlockedMigrationController 'NAME_WRAPPER()'
want MockUSDC                 'mint(address,uint256)'
want MockUSDC                 'approve(address,uint256)'

# Every signature in a `cast calldata` of the script must be one of those checked above.
script=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/scripts/agentens.sh
checked=$(grep -oE "^want +[A-Za-z0-9]+ +'[^']+'" "${BASH_SOURCE[0]}" | sed -E "s/^want +[A-Za-z0-9]+ +'([^']+)'/\1/" | sort -u)
# The three record getters are not functions of the resolver: they are the ENSIP-5, ENSIP-24 and ENSIP-9 profile
# calls that `verify` passes as the data argument of UniversalResolver.resolve(name, data).
# safeTransferFrom is the ENSv1 NameWrapper's ERC-1155 transfer, which is not part of the ENSv2 artifacts.
profiles=$'text(bytes32,string)\ndata(bytes32,string)\naddr(bytes32,uint256)\nsafeTransferFrom(address,address,uint256,uint256,bytes)'
while read -r s; do
  grep -qxF "$s" <<<"$profiles" && continue
  grep -qxF "$s" <<<"$checked" || { echo "UNCHECKED in agentens.sh: $s"; fail=1; }
done < <(grep -oE "cast calldata '[^']+'" "$script" | sed -E "s/cast calldata '([^']+)'/\1/" | sort -u)

((fail == 0)) || { echo "abi-check: FAILED"; exit 1; }
echo "abi-check: $n signatures match the deployed ABIs"
