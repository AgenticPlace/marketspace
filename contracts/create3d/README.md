# Create3d

Create3d is the deterministic deploy factory this project deploys through. For a given deployer and salt it
gives one address, on every chain where the factory itself sits at the same address, and that address does
not depend on the bytecode of the contract being deployed or on its constructor arguments.

| | |
|---|---|
| source | [`src/Create3d.sol`](src/Create3d.sol), 85 lines, no imports |
| tests | [`test/Create3d.t.sol`](test/Create3d.t.sol) 7, [`test/Create3dCanonical.t.sol`](test/Create3dCanonical.t.sol) 13; 20 passing (2026-12-05) |
| published creation code | [`../artifacts/create3d/Create3d.json`](../artifacts/create3d/Create3d.json) |
| canonical address | `0xa5A2581d564248801cc5e06DbB764c99c170320A` |
| runtime code hash | `0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7` |
| origin | DeltaVerse `contracts-evm/create3d`, commit `5adc91d`, imported before the event (see `PREEXISTING.md`) |

## How the address is fixed

1. The factory deploys a fixed 16-byte proxy with CREATE2, at the salt `keccak256(deployer ++ salt)`.
2. The proxy deploys the real contract with CREATE. A CREATE address depends only on the creator and its
   nonce, and the proxy's nonce is 1.

So the final address is a function of the factory address, the deployer and the salt, and nothing else.
`addressOf(deployer, salt)` returns it before anything is deployed, and `isDeployed(deployer, salt)` says
whether it is occupied on this chain.

Because the salt is combined with `msg.sender`, another account that uses the same salt lands at a different
address. Nobody can take the address your salt predicts.

`deploy(salt, creationCode)` reverts with `AlreadyDeployed(address)` if the address is occupied, and with
`InitFailed()` if the constructor reverts or the creation code is empty. A failed deploy reverts as a whole:
any value sent comes back and the salt is still free. The factory keeps no ETH and has no owner.

## The published artifact, and why the source is not recompiled

The factory is at the same address on every chain because it was placed through the CREATE2 proxy at
`0x4e59b44847b379578588920cA78FbF26c0B4956C` with the salt `keccak256("deltaverse.create3d.v1")` and the
creation code in `../artifacts/create3d/Create3d.json`. That address depends on every byte of the creation
code, including the metadata hash the compiler appends. A fresh compile of `src/Create3d.sol` in this folder
produces the same code with a different metadata hash, and therefore a different factory address.

**Place the factory from the artifact only.** `Create3dCanonical.t.sol` holds both halves of this:

- the artifact lands at the canonical address and has the recorded runtime hash;
- the source compiled here equals the artifact's runtime byte for byte up to the metadata, and has the same
  length.

## Where it is live

Read on 2026-12-05 from Hedera testnet (chain 296, block 43,960,172) through the public RPC: the code at
`0xa5A2581d564248801cc5e06DbB764c99c170320A` is 1,160 bytes with the runtime hash above. The other chains are
recorded in `PREEXISTING.md` (Ethereum, Optimism, Polygon, Arbitrum, Base, placed before the event) and in
`docs/status/ROADMAP.md` (Base Sepolia, placed 2026-12-04). They were not re-read for this page.

## Running the tests

```bash
cd contracts/create3d
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/Create3d.t.sol"
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/Create3dCanonical.t.sol"
```

`foundry.toml` grants read access to `../artifacts/create3d` so the second file can read the published
creation code. forge-std is the copy in `../lib`.

## What the tests hold down

| statement | test |
|---|---|
| the address does not depend on constructor arguments or bytecode | `test_address_independent_of_ctor_args`, `test_address_independent_of_bytecode`, `test_SameFactoryAddress_sameTarget_whateverTheCode` |
| the address is CREATE2 of the fixed proxy, then CREATE at nonce 1 | `testFuzz_AddressOf_matchesTheStatedFormula` |
| the address depends on the factory address, the deployer and the salt | `test_AddressOf_dependsOnTheFactoryAddress`, `test_namespaced_by_deployer`, `test_AddressOf_differsBySalt` |
| the prediction does not depend on the chain id | `test_prediction_is_chain_independent` |
| another sender cannot occupy the address | `test_Deploy_anotherSenderCannotOccupyTheAddress` |
| a second deploy to the same address reverts | `test_redeploy_reverts` |
| a reverting constructor or empty code gives `InitFailed` | `test_Deploy_revertsInitFailed_whenTheConstructorReverts`, `test_Deploy_revertsInitFailed_onEmptyCreationCode` |
| a failed deploy keeps no value and does not spend the salt | `test_Deploy_failureKeepsNoValueAndDoesNotSpendTheSalt` |
| value reaches a payable constructor | `test_forwards_value` |
| `Deployed(deployer, salt, deployed)` is emitted | `test_Deploy_emitsDeployed` |
| the artifact is the canonical factory | `test_Artifact_landsAtTheCanonicalAddressThroughNicksProxy`, `test_Artifact_runtimeHasTheRecordedHash`, `test_Artifact_behavesAsTheSource` |
| the source is the artifact up to the metadata hash | `test_Source_isTheArtifactUpToTheMetadataHash` |

## What a deployer must know

- The deployed contract's constructor sees the proxy as `msg.sender`, not the deployer and not the factory.
  A contract that gives a role to `msg.sender` in its constructor gives it to the proxy, which can never act
  again. Pass the admin as a constructor argument. `contracts/inft4/script/DeployINFT4.s.sol` does this.
- The factory does not check what it deploys. One address on every chain means the same deployer and salt;
  it does not mean the same code. Check the code hash after deploying.
- A chain where the CREATE2 proxy at `0x4e59…956C` is absent cannot hold the factory at the canonical address.
