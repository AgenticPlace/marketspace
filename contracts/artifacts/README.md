# artifacts

Published build output that must be used as it is and never rebuilt.

| file | what it is |
|---|---|
| [`create3d/Create3d.json`](create3d/Create3d.json) | the creation code and ABI of the Create3d factory, compiled with solc 0.8.24. Placing these exact bytes through the CREATE2 proxy at `0x4e59b44847b379578588920cA78FbF26c0B4956C` with the salt `keccak256("deltaverse.create3d.v1")` gives the factory address `0xa5A2581d564248801cc5e06DbB764c99c170320A` |

The file has three keys: `abi`, `bytecode` (1,189 bytes of creation code as a hex string) and `meta`
(name, suite, source, compiler).

**Do not replace this file with a fresh compile.** The factory address depends on every byte of the creation
code, including the compiler's metadata hash. A recompile of `../create3d/src/Create3d.sol` gives the same
code with a different metadata hash, and so a different address.

Who reads it:

- `../inft4/script/DeployOps.sol` reads `bytecode` to place the factory on a local chain, and refuses to go on
  if the bytes would not land at the canonical address;
- `../inft4/test/DeployGuards.t.sol`, `DeployTba.t.sol`, `hostile/C_DeployCeremony.t.sol` and
  `hostile/C_DepsAndChain.t.sol` place the factory from it in their fixtures;
- `../create3d/test/Create3dCanonical.t.sol` holds it to the canonical address, to the recorded runtime hash
  `0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7`, and to the source in `../create3d`.

Origin: DeltaVerse-inft4-final `deploy/artifacts/create3d`, commit `1e483d9`, imported before the event
(see `PREEXISTING.md` at the repository root).
