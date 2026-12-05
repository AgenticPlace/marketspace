# Import record: DrawbridgeV2 (pre-existing)

- **Origin:** `~/DeltaVerse`, `contracts-evm/drawbridge`, at commit **`a26e000`** (2026-07-18). The later commit `a9f58ed`, which touched that path, only added `index.html` files.
- **Method:** `git archive a26e000` of 20 named files, so the bytes are exact. `PROVENANCE.sha256` lists every file's hash at import (its 21st line is the list's own entry, which cannot match itself). `IMPORT.md`, `.gitignore` and `PROVENANCE.sha256` are the only files added.
- **Left out:** the CDP stack (vat, abacus, four_bucks_oracle, collateral_factory), spring, toll_dial, canonical `pai.sol` (Arc), and their tests. The bridge doesn't import them.

## State at import, tested 2026-12-03
Log: `test/logs/2026-12-03/drawbridge-import-tests.log`.

**Dependencies:** forge-std and solmate are linked from the pinned uniswap-hooks clone; `lib/` is gitignored. LayerZero `devtools` (oapp-evm) is **not installed**, so `src/drawbridge.sol` and the deploy scripts cannot be compiled yet. The origin repo never had them installed either: no `lib/devtools`, no `out/`.

**Results:** run with `forge test --skip "*/drawbridge.sol" --skip "*.s.sol"`.

| Suite | Result | Reading |
|---|---|---|
| `Troll.t.sol` | 3 passed, **1 failed** | `testFuzz_GoldenSplit` (10k runs), `test_CollectSplitsAndRefunds` and `test_GoldenTollExample` pass. `test_OnlyBridgeCollects` fails because of a **test bug**: it pranks `0xBAD` with `{value: 1 ether}` and never funds it, so the call fails for lack of funds before reaching `onlyBridge`. |
| `DrawbridgeV2.invariants.t.sol` | 1 passed, **5 failed** ("No contracts to fuzz") | `BridgeHandler` is a **scaffold**, as its own NatSpec says: "SCAFFOLD … TODO(audit)". Every invariant returns a constant `true`, and the handler has no actions. **DrawbridgeV2's closure, exactly-once and conservation guarantees have not been tested yet.** Only `testFuzz_GoldenToll` (pure math) passes. |

## What's next (new work, separate commits)
1. Fix the `test_OnlyBridgeCollects` test bug (`vm.deal`).
2. Install LayerZero devtools pinned (needs the operator's OK), and compile DrawbridgeV2.
3. Replace the scaffold with a real handler: two DrawbridgeV2 instances on mock endpoints using the real eids (40245 / 40285 / 40428), a message queue, reordering, warps past `RECLAIM_DELAY`, and adversarial delivery. Then the invariants become real.
4. The deploy scripts read a raw key (`vm.envUint("DEPLOYER_PK")`, in DeployDrawbridgeV2.s.sol:30,32 and DeployTroll.s.sol:15). Before any use, rewrite them to `vm.startBroadcast()` with `--keystore`/`--sender` and the vault, as in the repo's other scripts.
5. Extend toward lanes (`bridge/DESIGN.md` §4).
