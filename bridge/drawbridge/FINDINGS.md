# DrawbridgeV2: findings and fixes (new work, 2026-12-03)

Found by driving the imported contracts with LayerZero's own mock endpoints (`test/DrawbridgeV2.lz.t.sol`, `TestHelperOz5`). This was the first time DrawbridgeV2 had been compiled or run against an endpoint.

| # | Finding (pre-existing at `a26e000`) | Effect | Fix | Commit |
|---|---|---|---|---|
| 1 | Never compiled. With OZ 5, `OApp` doesn't pass `Ownable`'s constructor argument | build failure | `Ownable(_deployer)` in the constructor | `7c2ff57` |
| 2 | `OAppSender._payNative` requires `msg.value == nativeFee` exactly. `raise()` sends `lzFee + toll`, and `_ackBack` sends from inside `lzReceive`, where `msg.value` is 0 | **every `raise()` reverts `NotEnoughNative`, and no crossing could ever complete** | override `_payNative` to pay from the contract's balance. `raise()` can't spend ACK funds: if `msg.value < lzFee`, the subtraction underflows and reverts | this commit |
| 3 | `Troll.collect` returns `refund` as a number but keeps the ETH, outside the moat's accounting | `raise()` reverted paying a refund it never got. Even with that fixed, the excess would have been stranded in the Troll | the Troll sends the refund back to its caller. `Troll.t.sol` now asserts Troll balance == moat | this commit |
| 4 | The invariant suite is a scaffold (constant `true`, no actions; the handler inherited `Test`, so Foundry excluded it from fuzzing) | the closure guarantees were untested | replaced by `test/DrawbridgeV2.closure.t.sol`: a real handler (raise/deliver/warp/slam on LZ mock endpoints) plus an `afterInvariant` drain that proves complete closure. The scaffold was removed | this commit |
| 5 | `test_OnlyBridgeCollects` pranked an unfunded caller | a false failure | `vm.deal` | `9b21ebd` |
| 6 | The deploy scripts read a raw key (`vm.envUint("DEPLOYER_PK")`) | breaks the repo's keystore-only rule | to rewrite to `--keystore`/`--sender` | open |
| 8 | **`slam()` refunded on a timer alone.** A transit delivered in time whose CONFIRM arrived after `RECLAIM_DELAY` (executor delay, ACK gas or fees) let anyone slam: a refund on the source *and* a mint on the destination. The staleness bounce covers only late transits, not late CONFIRMs | **double payout** (found by the closure invariants, reproduced in `test_slam_afterDeliveredTransit_doesNotDoublePay`) | `slam(id, options)` now sends RECLAIM to the destination. A destination receipt per id (`landed`: minted or cancelled) answers CONFIRM if it minted, or cancels and BOUNCEs if not. A cancelled id can never mint later. A duplicate CONFIRM is ignored instead of reverting. Cost: one storage slot per crossing on the destination | this commit |
| 9 | The CONFIRM's hard-coded 50k gas ran out on a cold record delete | crossings hang until someone retries with more gas (no loss) | `ACK_GAS = 150_000`, built with `OptionsBuilder`; calibrate per chain | this commit |
| 7 | `RoyalT.CROWN` is `0x…dEaD`, a placeholder the README says to pin to bankon.eth before deploy | royalties would burn | pin before any deploy | open |

## Gas budget (measured on mocks; calibrate on testnet)
- TRANSIT delivery on the destination (mint + quote + `fundAck` + LZ send of the CONFIRM): **~520k gas** in `lzReceive`. Use an executor lzReceive option of at least 1M with mocks. Real message libraries are lighter: measure on Base Sepolia and Hedera testnet before setting enforced options.
- CONFIRM delivery on the source (close + delete): ~6k gas warm, but it ran out of gas inside 50k on a cold delete. `ACK_GAS` is now 150k.
- RECLAIM delivery on the destination: answers with an LZ send, so budget like a TRANSIT (~520k on mocks).

## Results
- `Troll.t.sol` 4/4.
- `DrawbridgeV2.lz.t.sol` 6/6: round trip, gas price above 0, reclaim refund, late CONFIRM paid exactly once, stale bounce, peer check.
- `DrawbridgeV2.closure.t.sol` 2/2 invariants: 48 runs × 24 calls, with a drain-and-close check after every run.

Log: `test/logs/2026-12-03/drawbridge-after-reclaim-fix.log`. Before the fixes: 1/5 (`drawbridge-lz-before-fix.log`).

**Changed semantics, for the record:** `slam` is now `slam(bytes32 id, bytes options) payable`, and the refund arrives with the BOUNCE, not in the same transaction.

## Deploy scripts (2026-12-03)
| # | Finding (pre-existing) | Fix |
|---|---|---|
| 10 | `DeployDrawbridgeV2.s.sol` pinned the Troll to a bridge address predicted with **placeholder** constructor arguments (`pai = 0, troll = 0`). With CREATE2 the cycle can't be solved: the bridge's initcode contains the Troll's address and vice versa | `script/DeployDrawbridge.s.sol` uses Create3d: addresses depend only on (deployer, salt), so all are predicted first. It checks every immutable after deploying |
| 11 | Both scripts read a raw key (`vm.envUint("DEPLOYER_PK")`) | `vm.startBroadcast()` with the wallet from the command line; it refuses Foundry's default sender |
| 12 | "Renounce → zero privileged surface" left the endpoint delegate with the deployer (finding in the lane-registry commit) | the delegate follows the owner |

The new script also:
- refuses an endpoint whose `eid()` differs from the config (the 0G 40419 trap);
- refuses to bootstrap Create3d on a live chain, and pins its codehash;
- refuses mainnet without `ALLOW_MAINNET=1` and a pinned `CROWN`;
- is idempotent;
- proposes lanes to every other chain in `config/testnet.json`.

**Rehearsal:** anvil forked from Base Sepolia (block 66,786,000), using the real EndpointV2 (eid 40245), deploying as the agent address `0x80040C8C…C9F0`, impersonated.
- 7 transactions, all successful.
- The owner and the endpoint delegate are both the agent. The lanes to 40285 (Hedera) and 40428 (0G) are proposed.

Log: `test/logs/2026-12-03/drawbridge-deploy-rehearsal.log`.

Addresses for a real deploy from that key, the same on every chain once Create3d is placed (Create3d depends only on deployer + salt, never on constructor arguments):

| Contract | Address |
|---|---|
| RoyalT | `0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8` |
| Troll | `0x469c763A709082c775f0505F750b1A7591DC0d75` |
| PAIm (the credit token) | `0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3` |
| DrawbridgeV2 | `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39` |
| CreditWell | `0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d` |

## Credit token (D1 = b): PAIm, with CreditWell as its gate
- **Finding (pre-existing):** PAIm's gate was the Troll, which has no deposit path, so no PAI could ever be created.
- **The fix:** `src/credit_well.sol`. No owner and no fee. USDC (6 decimals) in, PAI (18 decimals) out, 1:1; redeem burns exact multiples of 1e12 only. Deployed with `usdc = 0` on Hedera and 0G, where it refuses deposits and PAI arrives only by bridge.
- **Tests:** `test/CreditWell.t.sol` 7/7, including deposit → bridge out → bridge back → redeem with the backing invariant (well USDC × 1e12 = supply on every chain + in flight) at every step, and 10k fuzz runs.
- **Rehearsal with real Base Sepolia USDC (FiatToken) on the fork:** deposit 20 → 20 PAI; redeem 5 → 5 USDC; the well holds 15 USDC for 15 PAI.
- **Safety check seen in practice:** re-running the script on a fork that held the old PAIm (gate = Troll) refused with `pai minters`.
- **All bridge suites: 28/28** (`test/logs/2026-12-03/drawbridge-all.log`).

## Naming (2026-12-03)
- `PAIm` now takes `(name, symbol)`; it used to be fixed at "PAI".
- **Symbols per chain:** `PAI` on Base, `gPAI` on 0G, `hPAI` on Hedera; xPAI is the intermediary (in-flight) form. See bridge/DESIGN.md, Naming.
- **Deploy check:** the script reads `paiSymbol` from the config and checks it.
- **Results:** all suites 29/29, including `test_symbols_prefixPerChain`. Re-rehearsed on the Base Sepolia fork: the symbol is `PAI`, and the addresses are unchanged.

## hPAI and two bridge fixes (2026-12-03)
| # | Finding | Fix |
|---|---|---|
| 13 | A destination `pai.mint` that reverted rolled back the whole `lzReceive`: the LayerZero message stayed stuck (retryable) and the crossing waited until the sender called `slam`. Harmless for PAIm, whose mint can't revert, but HTS mints can (code 184, recipient not associated) | `try pai.mint` → on failure, mark the crossing cancelled and send BOUNCE; the source refunds. Mutation-tested: the old code fails `test_unassociatedContractRecipient_bounces_thenWorksOnceAssociated` with `HTSFailed(transferToken, 184)` |
| 14 | `raise` accepted any amount. hPAI has 6 decimals, so an amount below 1e12 units couldn't land on Hedera | `require(amt % DUST_UNIT == 0, "DB/dust")` on every lane. The closure handler now picks whole multiples |
| 15 | scaffold-hbar's `int64(uint64(x))` cast pattern truncates silently | hPAI's `_units` checks `amt % 1e12 == 0` and `amt / 1e12 ≤ int64.max`, and reverts otherwise (`TooLarge`, tested at max+1) |

**hPAI** (`src/hpai_hedera.sol`):
- An HTS adapter behind the unchanged `IPAImBridge`, with no owner or admin key; only the bridge can call it. Its `init()` is one-shot and creates the token.
- hPAI is the token's treasury and holds both the supply and wipe keys. `burn` wipes, and the bridge only burns from `msg.sender`.
- Tested against `test/mocks/MockHTS.sol`, which is etched at 0x167.

**Results:**
- `test/HPAI.t.sol` 10/10, all suites 39/39.
- Script HTS path rehearsed: `test/logs/2026-12-03/hpai-deploy-rehearsal.log`.
- The first broadcast ran out of funds, because `htsInitValue` (10 HBAR = 10e18 in wire units) equalled the fork balance. After a top-up, the idempotent re-run completed.

## Hostile scenarios H11–H14 (2026-12-03)
`test/DrawbridgeV2.hostile.t.sol`: **17/17**. All suites **56/56** (`test/logs/2026-12-03/drawbridge-all-with-hostile.log`). No contract change was needed.

| # | Attack | Result |
|---|---|---|
| H11 | Spoofed peer. Covers a TRANSIT from a stranger, the real peer's address claimed from an eid with no lane, a direct `lzReceive` that skips the endpoint, and a forged CONFIRM or BOUNCE against an open crossing | All rejected by OApp's (eid, address) peer check and endpoint check. The crossing stays OPEN, nothing is minted or refunded |
| H12 | Replays. Covers a CONFIRM after close, a CONFIRM for an unknown id, a TRANSIT under a new nonce, a BOUNCE after refund, and a CONFIRM after refund | Exactly once holds: one mint, one refund, no second close, no `inFlight` underflow. Replays return without reverting, so a duplicate can't jam the LZ channel |
| H13 | The stale 0G eid 40419 | All three configs carry 40428. A raise to 40419 reverts `DB/lane-closed` with nothing burned. A packet claiming srcEid 40419 is rejected. The deploy script's `endpoint.eid()` check is modelled on the mock |
| H14 | Fee units (tinybar vs weibar) | The fee sent at 1/1e10 scale reverts and the burn rolls back. With `msg.value = 0`, the bridge's own balance (ACK funds) can't pay a user's fee. Overpaying returns everything above the LZ fee |

**Mutation check:**
- **Caught:** removing `if (landed[id] == LANDED_MINTED) return;` makes `test_H12_replayedTransit_mintsOnce` fail (200 PAI minted instead of 100).
- **Equivalent mutant:** removing the duplicate-CONFIRM guard (`if (c.gate != Gate.OPEN) return;`) breaks no test. A replayed CONFIRM finds a deleted record (amount 0), so `_close` subtracts 0 and deletes nothing new.
  - The guard is a backstop, not load-bearing. It stays in, because it documents intent and protects any future state where a CONFIRMED record outlives its transaction.

## Hedera docs review: hPAI against HTS tokens, the drawbridge against Hedera accounts and the EVM (2026-12-03)
The operator asked for hPAI to meet [Tokens](https://docs.hedera.com/learn/core-concepts/tokens/index), and for the drawbridge to be checked against [Smart contracts](https://docs.hedera.com/learn/core-concepts/services/smart-contracts), [Accounts and keys (EVM differences)](https://docs.hedera.com/evm/differences/accounts-and-keys) and [Accounts](https://docs.hedera.com/learn/core-concepts/accounts/index). Every page and child page was read on 2026-12-03; the map is in `drafts/hedera-docs-map.md` (local).

**hPAI against the token docs** (`src/hpai_hedera.sol`)

| Rule (docs) | hPAI | Status |
|---|---|---|
| Name, symbol: UTF-8, no NUL, at most 100 characters | "PYTHAI hPAI (Hedera)", "hPAI". Now checked in the constructor (1–100 bytes, no NUL) so a bad value fails at deploy, not inside the payable `init()` | ✅ **fixed** (`BadText`, test added) |
| Decimals fixed at creation | 6, so the int64 supply bound is ~9.2e12 hPAI (18 would cap it at ~9.22) | ✅ |
| Supply type INFINITE by default; maxSupply only with FINITE | INFINITE, maxSupply 0; every amount checked against int64 before the call, never cast raw | ✅ |
| Treasury receives mints; the treasury and auto-renew account must sign | Both are hPAI itself. A `contractId` key means the calling contract "is authorized as if it had signed" on the child HTS transaction (system-contracts) | ✅ by the docs; **proved only by the real `init()` on testnet** (the rehearsal uses a mock 0x167) |
| Auto-renew period 2,592,000–8,000,001 s; rent is not enforced today | 7,776,000 s (90 days) | ✅ |
| Memo | 54 bytes ("PAI on Hedera; bridge-minted (AgenticPlace drawbridge)"); Hedera memos are capped at 100 bytes | ✅ |
| No admin key ⇒ immutable | No admin key: nothing about the token can be changed, and nobody can delete it | ✅ intended |
| KYC, freeze and pause keys; freezeDefault | None; freezeDefault false. No one can freeze, pause or gate holders | ✅ intended |
| Supply key mints/burns; wipe key removes tokens from accounts | Both held by hPAI, used only by DrawbridgeV2: mint on a landed crossing, wipe only from `msg.sender` of `raise()`. HashScan will show a wipe key: the README must say what it is for | ✅ (disclose) |
| Custom fees (≤10; fee schedule key) | None, so transfers and SaucerSwap pools carry no hidden fee | ✅ |
| Metadata / metadata key (HIP-646) | None. The docs call metadata "particularly important for NFTs"; nothing requires it for a fungible token | ✅ not needed |
| Recipients must be associated; maxAutoAssociations 0 = manual only, -1 = unlimited (default for auto-created and hollow accounts) | A mint that HTS refuses (unassociated, no free slot, receiverSigRequired) is caught and the crossing **bounces** to a refund (`test_unassociatedContractRecipient_bounces_thenWorksOnceAssociated`). The test comment said only contracts need this; corrected to "any account with no free slot" | ✅ (comment fixed) |

**The drawbridge against Hedera accounts and the EVM** (`src/drawbridge.sol`, `src/troll.sol`)

| # | Hedera difference (docs) | Effect on the drawbridge | Status |
|---|---|---|---|
| 16 | Two address forms per account: long-zero (from the account number) and the ECDSA alias; EVM transactions use the account's main address | All authority is `msg.sender` (raise burns from it; a bounce refunds `c.from`, recorded from the same `msg.sender`). No signature is verified on chain, so ED25519, ECDSA and contract accounts work alike | ✅ sound |
| 17 | `ecrecover` cannot verify ED25519, key lists or threshold keys; an alias outlives a key rotation; HIP-632 `isAuthorized(Raw)` checks the current key | The drawbridge uses no `ecrecover`. **login333 did**: on Hedera's EVM (296) an old key could still recover the alias after a rotation. Fixed: the evm module now checks the recovered key against the account's current key on the mirror node (`agent/src/login333-modules/evm.ts`, test "after a rotation the old key is refused") | ✅ **fixed in login333** |
| 18 | Value to an EVM address with no account creates a hollow account (unlimited auto-association; can receive, cannot send until its ECDSA key signs once); the sender pays creation | A crossing to such an address either mints into a new hollow account (the owner completes it with the key) or HTS refuses and it bounces. Either way nothing is lost. The extra creation gas is the executor's: keep `lzReceiveGas` calibrated on Hedera | ✅ (calibrate gas) |
| 19 | `to` = address(0) can never receive | `raise` now refuses it (`DB/to-zero`) before fees are spent | ✅ **fixed** |
| 20 | HBAR inside the EVM is tinybars (8 dp); JSON-RPC values are weibars (18 dp); `tx.gasprice` is tinybars/gas | All on-chain arithmetic (LZ quote, `msg.value`, toll from `tx.gasprice`) stays in one unit per chain (H14). **Off-chain:** a fee read with `eth_call quote()` on Hedera is tinybars and must be ×1e10 before it is sent as `value` over JSON-RPC. The agent raises only from Base (policy.json chainId 84532), so it is not exposed; any Hedera-side client must convert | ✅ on chain; ⚠ rule for Hedera clients |
| 21 | A native CryptoTransfer of HBAR to a contract does **not** run `receive()` | LZ refunds and the moat's ACK funding are EVM calls, so they work. HBAR sent to Troll by a native transfer would not enter `moat` and could not be spent or withdrawn. **Fund the moat only with a contract call** (runbook), never a wallet's plain HBAR send | ⚠ runbook rule |
| 22 | Gas: no minimum charge (HIP-1249), unused gas refunded; 15M gas per transaction; HTS calls cost USD fee × 1e6 gas × 1.2 | ACK_GAS 150,000 and the mint stay far below 15M; no change | ✅ |
| 23 | A bounce refunds with `pai.mint(c.from, …)` outside a try | If the source is Hedera and `c.from` has since dissociated hPAI, the refund reverts and LayerZero stores the message: it can be retried once the account re-associates. Funds are not lost; the stuck case is documented | ✅ by design (retryable) |

**Proven on testnet since (2026-12-04):** `init()` created HTS token 0.0.11725983, and crossings landed (findings 30–33). *As written on 2026-12-03, still to prove on testnet (needs the deploy OK):* hPAI `init()` creating the token with the contract as treasury and auto-renew account; one crossing into an account with free auto-association slots and one into an address with no account (hollow creation through the HTS system contract is not documented as supported; if it is refused, the crossing must bounce).

### 24. Gas (2026-12-03, on the operator's request "ensure gas optimization")
- What this review added costs almost nothing: `raise`'s `to != address(0)` check is about 20 gas per call, and hPAI's name/symbol check runs once at deploy.
- The real cost lever is the destination gas each crossing buys from LayerZero, because the executor charges for gas *requested*. Measured on the mocks: forward delivery (mint + ACK send) peaks around 637k, against `lzReceiveGas` 1,000,000 in `agent/policy.json` (57% headroom). The ACK (CONFIRM, cold delete) costs about 76–90k against `ACK_GAS` 150,000.
- Not lowered yet. The mocks do not price Hedera's token service; on Hedera, a mint plus a possible auto-association costs gas derived from USD fees. Rule: measure one real crossing on Hedera testnet, then set `lzReceiveGas` to the measured figure ×1.25. A delivery that runs out of gas is retryable, not lost, but it stalls the crossing until someone retries it.
- Full figures: `test/logs/2026-12-03/hedera-docs-review.log`.

### 25. raise() runs out of gas with any default gas estimate (2026-12-04, found by the Drawbridge page on a Base Sepolia fork)
- `eth_estimateGas` runs at gas price 0. There `callFee` is 0, so the Troll's toll is 0 and `collect` skips its RoyalT transfer: the estimate comes out about 25k gas short. With a real gas price that transfer runs and `raise` reverts **OutOfGas inside Troll.collect** (fork tx: limit 439,743, all used).
- Every wallet and the agent's signer estimate this way, so the first real crossing would have failed and burned its gas.
- Fixed in both clients: estimate *at the live gas price*, then +30% and +50,000 (`agent/src/bridge.ts` `bridgeGas`, used by `signerd`; `www/drawbridge/drawbridge-cross.js`). After the fix the fork crossing opened (2.5 PAI to 0.0.11711769 through the real Base Sepolia LayerZero endpoint).

### 26. Public RPC log limits (2026-12-04)
- sepolia.base.org answers `eth_getLogs` for **200 blocks at most** ("eth_getLogs is limited to a 200 range"). The Drawbridge page asked for 4,000, so its crossing list could never fill on Base.
- Fixed: 200-block chunks (the last ~50 minutes), crossings opened in the browser remembered locally, and any crossing readable by id (`crossings(id)`).

### 27. Hardening for a hostile environment (2026-12-04, on the operator's request: "exceeding industry standard assuming a hostile environment")
Measured against what mature bridges do (LayerZero OFT best practice and its RateLimiter, Chainlink CCIP's rate limits and pause), DrawbridgeV2 had no value limits, no enforced destination gas, an owner-only brake, and LayerZero's default verifier set taken implicitly. Added in `src/drawbridge.sol`:
- **Value limits per lane, both directions**, a linearly decaying window (the RateLimiter's shape). **Default-deny:** a lane with limit 0 carries no value. Outbound over the limit: `raise` reverts before anything is spent. **Inbound over the limit: the transit bounces and the source refunds** (LayerZero's RateLimiter limits outbound only; an inbound revert would leave a message stuck). This caps what a single compromised verifier or a key leak on one side can mint per window.
- **Asymmetric changes:** tightening (lower limits, freeze) is instant; loosening waits `LANE_DELAY`, like a new lane, and is then applied by anyone (`applyLimits`).
- **Guardian:** a second key that may freeze a lane and lower its limits, nothing else (cannot loosen, add lanes, appoint, or set options).
- **Enforced minimum destination gas** (`OAppOptionsType3`): the owner's per-destination minimum is combined with the caller's options on every `raise` and `slam`, so no caller can underfund delivery and stall a crossing.
- **The deploy script** sets limits (testnet 1,000 PAI a day each way), enforced gas per destination (`transitGas`, `reclaimGas` in `config/*.json`) and the guardian (`BRIDGE_GUARDIAN`) at deploy.
- **Verifiers (read on chain 2026-12-04, EndpointV2.getConfig type 2):** Base→Hedera defaults to 2 confirmations and 1 required DVN (LayerZero Labs `0xe1a1…b2d6` on Base, `0xEc7E…E14D` on Hedera); Hedera→Base to 1 confirmation, the same single DVN. LayerZero's metadata lists **only one DVN on Hedera testnet**, so two independent verifiers are impossible there today. Plan: pin the libraries and ULN config explicitly (no silent default changes), and require ≥2 DVNs on mainnet where Hedera has more providers. Until then the inbound limit bounds the damage of a single bad verifier to one window's limit.
- Tests: `test/DrawbridgeV2.hardening.t.sol`, 8/8 including a fuzz that value is conserved and nothing stays in flight under any inbound limit.

### 28. The bridge's owner is the HITL governed account (operator's decision, 2026-12-04)
- `DeployDrawbridge.s.sol` configures everything as the deployer (lanes, limits, enforced gas, guardian), then calls `transferOwnership(BRIDGE_OWNER)`, which also moves the LayerZero endpoint delegate (drawbridge.sol `transferOwnership`). It refuses an owner with no code on that chain. A re-run after the handover only verifies.
- **Base Sepolia:** Bloxchain's factory is there (same-address catalog), and agent-8004's account lands at the **same address as on Sepolia, `0x2B18…cBa2`**. The mint takes 16,156,001 gas; Base Sepolia caps a transaction at 2^24 = 16,777,216, so it fits.
- **Hedera testnet:** no Bloxchain factory, so the owner there is **bankon.eth** directly (operator, 2026-12-04). A wallet owner must be named explicitly (`BRIDGE_OWNER_IS_EOA=1`), so a mistyped contract address can't slip through.
- **Guardian on every chain: bankon.eth** (operator, 2026-12-04).
- Split of powers: the owner (slow, human-approved, timelocked) changes rules and loosens limits; the guardian (a separate key) can only brake, at once. A 24-hour timelock on a brake would be useless, which is why the guardian exists.
- Rehearsed on a Base Sepolia fork: `test/logs/2026-12-04/drawbridge-hitl-owner-fork.log`.

### 29. The moat decides whether the drawbridge is down: a computed bridge state (2026-12-04, on the operator's question "how the moat can be conceptualized programmatically… drawbridge up vs drawbridge down")
- **Finding:** a crossing completes only when the *destination* sends a CONFIRM (or BOUNCE), paid from the *destination's* moat. Traffic in one direction fills the source moat (tolls) and drains the far one. With the far moat dry, `Troll.fundAck` reverts `TROLL/moat-dry`, the delivery reverts and waits in LayerZero; value is safe (burned and in flight) but the crossing stalls until the moat is deepened. A fresh deploy starts with an empty moat, so the bridge starts in that state.
- **Fix:** read-only views `ackFee(eid)`, `ackCapacity(eid)` (return fares the moat can pay) and `gate(eid)` → `(down, reason, canSend, returnFares)` with reasons `DOWN`, `UP:NO_LANE`, `UP:FROZEN`, `UP:NO_LIMIT`, `UP:WINDOW_FULL`, `UP:MOAT_DRY`. A crossing A→B is DOWN only if `A.gate(B).down && B.ackCapacity(A) > 0`. The page shows it per lane and refuses to raise while UP (`UP:FAR_MOAT_DRY`); the agent's signer refuses the same way. The deploy seeds each moat (`moatSeed`).
- **Tests:** `test_gate_readsEveryReasonTheBridgeIsUp`, `test_moat_dryFarSide_crossingWaits_valueSafe_thenCompletesWhenRefilled` (hardening suite, 10/10).
- **Designed next:** each TRANSIT carries its own return fare (LZ lzReceive value / native drop to the far Troll); the destination piggybacks its `ackCapacity` on every CONFIRM so the source enforces the far half on chain. See TECHNICAL.md §5.

### 30. The testnet deploy (2026-12-04, on the operator's "deploy the bridge")
- **Deployed:** Base Sepolia and Hedera testnet at the predicted Create3d addresses; Create3d bootstrapped on Base Sepolia first (canonical runtime). Lanes Base ↔ Hedera active; both drawbridges DOWN. Record: `deployments/README.md`.
- **HTS can't be simulated by Foundry:** `HPAI.init()` inside `forge script` dies in the local EVM (`InvalidFEOpcode` at 0x167). Fix: `HTS_INIT_SEPARATE=1` stops the script before `init()`, `init()` goes out with cast, a re-run wires the rest (done steps are skipped).
- **Token creation costs more than budgeted:** `init()` with 10 HBAR reverted with HTS rc 9 `INSUFFICIENT_TX_FEE` (the fee is about $1; testnet rate 4.90 ¢/HBAR, so about 20.4 HBAR). 35 HBAR worked; 10.68 HBAR stayed in the adapter (auto-renew). `config/testnet.json` `htsInitValue` is now 35 HBAR.
- **Verification:** Foundry 0.3.0's Sourcify client uses the retired v1 API; submitted through Sourcify's v2 API instead: 9/9 exact matches. Blockscout's keyless API rate-limits; a retry every 90 s verified all five Base contracts.
- **An operator-side mistake, caught by the contract:** the first live raise was sent with LayerZero options typed by hand (a 17-byte gas field). The executor's quote reverted, so the whole transaction reverted and nothing was burned. Options are now always built in code (`lzReceiveOptions`), and a send is refused when its gas estimate fails.
- **Live:** one crossing each way, delivered in 47 s, closed in 16 s (Base) and 94 s (Hedera); backing exact afterwards (`test/logs/2026-12-04/drawbridge-live-crossings.log`).

## 31. Gas per hop, the cost the page showed, and the moat's economics (2026-12-04)
Operator: "calculate the amount of gas used in the bridge hops ... include the trollfee in the overall calculation of the gas cost and display that cost in the UI". Calculator `www/drawbridge/gascost.js` (receipts only), test `agent/test/gascost.test.ts` 4/4 on the live receipts, table `TECHNICAL.md` §14, log `test/logs/2026-12-04/drawbridge-crossing-costs.log`.
- **Receipts are enough.** Gas used × effective price (+ Base's `l1Fee`) is the gas cost (Hedera: equal to the mirror node's `charged_tx_fee` to the tinybar). `ExecutorFeePaid` + Σ `DVNFeePaid` equals the value the bridge sent the endpoint. `TollTaken` gives the Troll fee and its split; `AckFunded` in the delivery gives the return fee paid by the moat. Events inside Hedera's EVM are tinybars (× 1e10 to the wire unit).
- **The page under-quoted the LayerZero fee (fixed).** It quoted the caller's options alone, but `raise` (and `slam`) pay for `combineOptions` = the owner's enforced minimum *plus* the caller's options: quoted 0.000151 ETH, paid 0.000195 ETH. The padded toll budget covered the gap, so nothing failed, but the displayed fee was wrong. The page now quotes the combined options; on the fork the quote and the payment then matched to the wei.
- **Delivery needs more than the enforced minimum on Hedera.** The Base → Hedera delivery used 1,099,793 gas, above the enforced 1,000,000; it worked because the caller's 1,000,000 is added on top (2,000,000 paid for). A caller who sends no extra gas would leave Hedera deliveries short. Next version: raise the enforced minimum for Hedera, or have the page and the signer keep adding the extra (they do today).
- **The moat doesn't refill itself.** The return message is paid by the *destination's* moat; the Troll fee goes to the *source's* moat and is sized on source gas. Measured: a Base raise put 0.0000029 ETH into Base's moat; a confirmation to Base took 0.00011374 ETH from it (2.5 %). Hedera: 0.805 HBAR in, 2.146 HBAR out (37.5 %). Today the seeded moats carry it (43 and 9 fares, shown on the page); a dry moat sets the gate UP and the page stops sending, and an in-flight delivery reverts at `fundAck` and waits in LayerZero for a retry, so nothing is lost. Sizing the toll on the destination's return fare is a contract change for the next version.
- **Fix applied (no contract change) for Hedera → Base:** the crossing prepays Base's return fare with a LayerZero native drop to Base's Troll (page and signer; guard test). **Base → Hedera can't:** the executor caps drops into Hedera at 0.01 HBAR (`Executor_NativeAmountExceedsCap`, read from a live quote), against a 2.15 HBAR fare, so the Hedera moat is topped up by hand. TECHNICAL.md §14.
- **Enforced delivery gas into Hedera raised to 1,400,000** (operator's OK; tx 0xdcebef03214063677b9b146856666c045dc3d292ffb426eeb9978d722c258354), so a crossing needs no caller-added gas; the page's Standard speed now sends none (LayerZero fee 0.000195 → 0.000169 ETH).
- **Gas-speed tip compounding (caught on a fork before shipping):** multiplying `eth_maxPriorityFeePerGas` fed our own last tip back (4 → 16 → 64 gwei). Tiers now use `eth_feeHistory` percentiles over 10 blocks, the floor when blocks are under the 50 % target, and a ceiling (TECHNICAL.md §14, Gas settings).
- **The page's Troll-fee wording said 1.618×; the multiplier is 1.1618× (troll.sol:17).** The numbers were right, the text wrong; corrected.
- **Dates:** the deploy, the crossings and this work happened on 2026-12-04 UTC; the earlier docs and log folder said 2026-12-05 by mistake and were corrected.

## 32. TPS hammer, the gas.station, and LayerZero's share of the cost (2026-12-04)
- **A storm raises the toll; a fixed `value` then reverts.** In the first 10,000-raise run (anvil, Base-shaped 120M-gas blocks), back-to-back full blocks raised the base fee 12.5 % a block (EIP-1559). The toll is `(gas + 42,000) × tx.gasprice × 1.1618`, so from block 9 on, raises sent with a fixed 0.001 ETH reverted `TollUnpaid` (`0x026df100`; first one traced with `cast run`: `collect{value: 8.31e14}` against callFee 7.31e14). Nothing was lost (whole tx reverted, nothing burned). **Clients must budget the toll at maxFeePerGas**, which the page already does (`quote`: toll at `fees.maxFee` = 2 × base fee + tip, padded); the agent sends its 0.02 ETH cap (covers up to ≈ 23 gwei); both are refunded the rest in the same transaction. The hammer now does the same. Log: `test/logs/2026-12-04/drawbridge-tps-tollunpaid.log`.
- **anvil 0.3.0 limits, not the bridge's:** several txs from one sender in one concurrent JSON-RPC batch lose a later nonce, and automine stalls under a sustained flood (8,856 valid txs left pending while it mined empty blocks). The hammer sends one tx per sender per batch and, in automine mode, waits for each batch (an `evm_mine` nudge, counted, if a batch is not mined within 1 s).
- **The gas.station** (`www/drawbridge/gasstation.js`, TECHNICAL §14) compares recent deliveries with the enforced delivery gas and adds the difference automatically when deliveries outgrow it. The Hedera mirror refuses `topic0` filters without a timestamp range ("Cannot search topics without a valid timestamp range"), so it reads the newest 100 logs and filters them itself.
- **LayerZero's share, from the receipts** (`script/lz-evidence.mjs`, TECHNICAL §15): about 95 % of every LayerZero fee is the executor prepaying destination gas; the DVN (LayerZero Labs) is flat per message. LayerZero was 96 % of the Base → Hedera crossing's cost and 57 % of the Hedera → Base one, so the enforced delivery gas is the main lever on price.
- **A sustained storm prices out the tail.** In Base-shaped blocks, 47 full blocks in a row took the base fee from 0.68 to 95.7 gwei (141×). After 5,308 of 10,000 slams it passed the hammer's 100 gwei cap, and the rest dropped out of the pool. Those crossings stay open and reclaimable (a slam only requests a reclaim), so a retry completes them. Clients and agents should resubmit with a fee cap that follows the base fee. Ceiling measured: 293 raises or 442 slams per 120M-gas block, i.e. 1,465 or 2,210 per second on Base Sepolia (≈ 490 or 735 per second on Base mainnet's 40M blocks). `docs/status/TPS.md`.

## 33. Second live round, the prepaid return fare, and the governed Base bridge (2026-12-04)
- **Prepaid return fare, live:** Hedera → Base with a native drop of the far fare + 10 % to Base's Troll. The executor sends the drop in its own transaction ([`0xaf81…86ed`](https://base-sepolia.blockscout.com/tx/0xaf81dd5143292f4968528ecf7ff76b68e7f50b067213f5899b6a76e1c04e86ed)) before delivering; Base's moat reconciles to the wei and keeps the margin. Cost to the sender: +2.9 HBAR (6.7932 vs 3.9001).
- **Delivery gas into Hedera is not constant:** 1,099,793 for the first delivery, 361,577 for the next (likely a one-time cost of the recipient's first hbarPAI). The enforced 1.4M covers the first; measure a fresh recipient before lowering it.
- **Bloxchain on Base:** the guard and role batches were split into 8 meta-transactions of ≤ 5 actions to stay under Base's 16.78M per-transaction cap; each used only 1.2M–3.6M (18.3M in all), so fewer, larger batches would fit. Rehearsed on a fork first (15/15), including a timelocked Drawbridge call through the account and the post-handover end state.
- **SDK notes:** `readInnerOutcomes` reports terminal statuses only; a timelocked request is read back with `txIdFromReceipt` + `getTransaction`. `getTransaction` is role-gated (`NoPermission` for a caller without a role); read it as K or the owner.
- **Hedera mirror:** `/contracts/{a}/results/logs` refuses `topic0` without a timestamp range (also in FINDINGS 32).

