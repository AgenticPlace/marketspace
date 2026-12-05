# The bridge against the cypherpunk4096 standard

Standard: <https://github.com/cypherpunk4096/standard> (`STANDARD.md`, `technical.md`), read 2026-12-05.
Compliance is all-or-nothing, so this is a gap list and not a score. **The bridge does not carry the mark today.**

Two versions are compared:
- **Live:** the contracts on Base Sepolia and Hedera testnet, the code on `main` ([deployments](deployments/README.md)).
- **Production:** the branch `bridge-production`, which is not deployed. The next deployment comes from it.

| Commitment | Live | Production branch |
|---|---|---|
| I. Determinism as identity | Met | Met |
| II. Zero dependencies | **Not met** | Met for the contracts; **not met for the pages** |
| III. Verification over trust | Met, except the build input is not in the repo | Applies at deployment |
| IV. Precision without approximation | Met | Met |
| V. Quantum compliance | **Not met** | Met |
| Patterns not accepted | **Three present** | **Two present until the owner gives its powers up** |

## I. Determinism as identity: met

Every contract is deployed through the CREATE3 factory Create3d (`0xa5A2581d564248801cc5e06DbB764c99c170320A`) with a
fixed label, so its address is a function of the factory, the deployer and the label, and is the same on every chain.
The addresses are computed and checked before anything is sent (`script/DeployDrawbridge.s.sol`). The labels are in
`deployments/testnet.json`. Base Sepolia and Hedera testnet hold the same six addresses.

## II. Zero dependencies

**Live: not met.** The contracts import LayerZero's application contracts and OpenZeppelin from `node_modules` (npm) and
solmate from a git submodule.

**Production: met for the contracts.** Nothing under `src/` imports anything outside `src/`. What the libraries did is
written out in four files, each short enough to read in one sitting:

| File | Replaces | What it is |
|---|---|---|
| `src/base/lz.sol` | LayerZero `OApp`, `OAppOptionsType3`, `OptionsBuilder` | Send, receive, peers, the lanes' minimum options, timelocked settings |
| `src/base/owned.sol` | OpenZeppelin `Ownable`, `Ownable2Step` | One owner, changed by offer and acceptance |
| `src/base/token.sol` | solmate `ERC20` | A plain ERC-20 with no `permit` |
| `src/base/coin.sol` | solmate `SafeTransferLib` | Sending coin and moving tokens, every failure a revert |

The check anyone can run, with the network cut:

```
cd bridge/drawbridge && FOUNDRY_PROFILE=permanent forge build --offline
```

That profile has no library paths and no remappings, so it compiles only if `src/` stands alone. It does (13 files).
The tests still use forge-std and LayerZero's mock endpoint; they are tools, not part of what is deployed.

**Not met for the pages.** Every page that talks to a chain loads `viem` from `esm.sh`, and one loads WalletConnect from
it. The standard does not accept code fetched from another host in a shipped surface. Closing this means serving a
vendored copy from our own origin.

**What stays outside, by nature:** the LayerZero endpoint and its verifiers, Hedera's token service, USDC and the
Uniswap router are contracts on the chains, called at run time. They are in the trust path and are named as such in
[AUDIT.md](AUDIT.md); they are not source dependencies.

## III. Verification over trust

**Live: met on the chain.** All ten contracts are exact matches, runtime and creation, on Sourcify, which is what
Blockscout and HashScan show as verified. Compiler and settings are in `deployments/testnet.json`.
**Gap:** the standard-JSON build input is held by Sourcify and is not published in this repository.

**Production:** to be met at deployment: verify each contract, and commit its standard-JSON input beside the record.

In these documents "verified" means that match and nothing else. The audit is called an audit.

## IV. Precision without approximation: met

- All amounts are integers at full width. PAI has 18 decimals; hbarPAI has Hedera's 6, and an amount that does not
  divide exactly by 10^12 is refused, never rounded.
- The toll is `callFee × 1.161803398874989485`, floored to the unit. The Treasury's share is what is left after the
  moat's share, so no unit is lost. Both rules are stated in `src/troll.sol`.
- Tested: every unit of a toll is in the moat, in the Treasury or returned, for any input (`test/Troll.t.sol`); the
  backing is exact across any mix of crossings (`test/Drawbridge.hardening.t.sol`); and on the live chains the well's
  USDC equals basePAI plus hbarPAI to the unit.

## V. Quantum compliance

**Live: not met.** The PAI token inherits solmate's `permit(owner, spender, value, deadline, v, r, s)`: a fixed
secp256k1 signature check with no way to change scheme.

**Production: met.**
- The contracts check no signature. `Token` has no `permit`; every right is a `msg.sender` check, so a smart account or
  a multisig acts exactly as a wallet does.
- The one place signatures decide anything is LayerZero's verifiers, which decide which messages are real. They can be
  replaced without moving any PAI, and only behind a public delay: the owner proposes a settings call
  (`proposeConfig`), it waits `LANE_DELAY`, and anyone then applies it (`applyConfig`). The bridge has no LayerZero
  delegate and no function that could name one.
- Stated plainly: LayerZero's verifiers sign with secp256k1 today. The bridge can move to others when they exist; it
  is not quantum-resistant now.

## Patterns the standard does not accept

| Pattern | Live | Production |
|---|---|---|
| Upgradeable proxies, `delegatecall` upgrades | None | None |
| Package-manager code in a permanent unit | **Present** | None |
| `(v, r, s)`-only signatures | **Present** (`permit`) | None |
| Code from a CDN in a shipped surface | **Present** (pages) | **Present** (pages) |
| Admin keys, owner backdoors | **Present:** an owner that can add lanes and raise limits after a delay, and name a LayerZero delegate at once | **Present until given up:** each power can be renounced for good (`renounce`), and all of them with `renounceOwnership` |
| Pausable exits | **Present:** the owner or the guardian can freeze a lane for good; a chain with no well then has no exit | **Present** until every chain has its own well, so that a frozen lane stops crossings and not redemption |
| Hardcoded gas | 150,000 for an answer, fixed | A default only: each lane's minimum for answers can be set |
| `tx.origin`, `SELFDESTRUCT` | None | None |
| Unverified bytecode | None | To be verified at deployment |
| Analytics, trackers | None | None |
| Per-chain addresses | None | None |
| Floating point or lossy storage | None | None |

The Treasury's OVERLORD is not an admin over anyone's funds: it can take out the fees paid in and nothing else, and it
cannot stop a crossing.

## What is left before the mark can be claimed

1. Deploy from `bridge-production`, verify every contract, and commit each standard-JSON input.
2. Serve `viem` and WalletConnect from our own origin.
3. Put a well on every chain, so a frozen lane cannot block redemption.
4. Pin each lane's LayerZero libraries and verifiers, then give up the owner's powers that are no longer needed, and
   say which remain.
5. State the claim with the addresses, the labels, the build inputs, the tests and the settings route, as
   `technical.md` asks.
