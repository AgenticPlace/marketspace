# Bridge audit, 2026-12-05

An internal audit of the bridge as deployed on Base Sepolia and Hedera testnet on 2026-12-05
([deployments](deployments/README.md)). It is not an independent audit, and one is still needed before mainnet.

**Scope:** `src/drawbridge.sol`, `troll.sol`, `treasury.sol`, `pai.sol`, `hbar_pai.sol`, `credit_well.sol`, `swap_pai.sol`,
the deploy script, and the live configuration of both chains.

**Method:** a line-by-line read of each contract; Slither; the test suites (98 tests, 15 of them on forks of the live
chains); every fee event on both chains reconciled against the live balances; the live settings read from the chains;
Hedera's own documentation for the Hedera-specific behaviour.

**Result:** no way was found to take, mint or lose value. The Treasury collects exactly what the code says. Two settings
must change before a live network (findings 1 and 2). The contract code can save about 5% of a crossing's gas, which
needs a new deployment. The delivery gas each lane prepays is sized for the heaviest delivery, by decision (see Gas).

Record: `test/logs/2026-12-05/bridge-audit.log`.

## 1. The Treasury collects correctly

Every `TollTaken`, `PhiFee`, `Paid` and `AckFunded` event since deployment, summed and compared with the chain:

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Tolls taken | 1 | 1 |
| Tfee as a share of the gas fee | 16.180340% | 16.180339% |
| Treasury's share of the Tfee | 38.1966% | 38.1966% |
| To the Treasury from tolls | 158,992,580,990 wei | 4,992,202 tinybar |
| To the Treasury from swapPAI (2 calls) | 548,482,455,933 wei | none (no swapPAI on Hedera) |
| Sum of the Treasury's `Paid` events | 707,475,036,923 wei | 4,992,202 tinybar |
| `Treasury.received` | 707,475,036,923 wei | 4,992,202 tinybar |
| Treasury balance | 707,475,036,923 wei | 4,992,202 tinybar |
| Moat = seed + tolls − answers paid | 4,889,093,552,080,280 wei, equal | 1,874,252,345 tinybar, equal |
| Toll = moat part + Treasury part | equal, nothing lost | equal, nothing lost |

The four figures for the Treasury are the same number on each chain, and the Troll holds exactly its moat.

Tests:
- `test/Treasury.fork.t.sol` (new), on a fork of each live chain: the Troll is wired to this Treasury; a stranger
  cannot redeem, offer or accept; bankon.eth redeems; a payment from the Troll is counted; the right passes to another
  address only by offer and acceptance, after which bankon.eth is refused and the new holder redeems the rest.
- `test/Troll.t.sol` (two new fuzz tests): for any gas fee and any payment, every unit sent is in the moat, in the
  Treasury or returned; the Treasury's share is 38.2% of the Tfee to within one unit; a short payment moves nothing.
- `test/Treasury.t.sol`: 11 tests of redeem and the handover.

A crossing cannot be blocked through the Treasury: its `receive()` only counts and logs, has no owner check, and the
handover does not touch it.

On Hedera, bankon.eth is account `0.0.11711689` (10 HBAR). It has not signed a transaction there yet, so Hedera holds
no key for it; the first transaction it signs completes the account. `redeem` works from the same EVM wallet.

## 2. Findings

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | Medium, before mainnet | `LANE_DELAY` is 0 on testnet. With no delay, the owner's key alone can add a lane to a contract it controls and mint through it at once. | **Fixed in the deploy script:** it refuses a delay under one day on Ethereum, Base and Hedera mainnet. Testnet stays at 0. |
| 2 | Medium, before mainnet | The LayerZero settings are the defaults: one verifier (LayerZero Labs) on each side, and send and receive libraries that LayerZero can change. | Open. Before mainnet: pin both libraries and require at least two verifiers on each lane. The verifiers have to be chosen. |
| 3 | Low | The Drawbridge's owner changes in one step (`transferOwnership`), and can be renounced. A mistyped address loses the owner's powers for good. The Treasury already uses offer and acceptance. | Open. Use the same two steps in the next deployment. Until then, send ownership only to an address that has just acted. |
| 4 | Low | The moat does not refill itself: a crossing's toll goes to the moat where it starts, and the answer is paid by the moat where it lands. Crossings as small as 0.000001 PAI are allowed. Someone can empty a moat with small crossings, at a cost to them at least as large as what the moat loses. | By design, nothing is lost: with a dry moat `gate()` reports `UP:MOAT_DRY`, deliveries wait in LayerZero, and they complete when anyone sends coin to the Troll. Needs watching and topping up; a minimum crossing size belongs in the next deployment. |
| 5 | Low | Coin sent straight to the Drawbridge stays there: nothing can withdraw it, and no call can spend it. | Open. Both balances are 0. |
| 6 | Info | A frozen lane stays frozen for good, and an active lane's peer cannot be changed. Recovery is a new deployment. | By design. |
| 7 | Info | The inbound limit counts a crossing that then fails to mint and bounces. | No gain to an attacker: the same PAI already counted against the outbound limit on its own chain. |
| 8 | Info | On Hedera the Treasury has no token association slots and cannot associate, so it cannot hold HTS tokens. Only HBAR is ever paid to it. | By design. |
| 9 | Info | On Base the toll follows the gas price the caller pays, so a low bid pays a low toll. On Hedera `tx.gasprice` is set by the network and the caller cannot change it (Hedera docs, gas and fees). | By design. |

Checked and found sound:
- **Minting.** Only the well and the Drawbridge mint basePAI; only the Drawbridge mints hbarPAI. The hbarPAI token has
  a supply key and a wipe key, both held by the contract, and no admin, freeze, pause or fee key.
- **Backing.** The well holds 7,007,568 USDC units; basePAI supply 3.007568 plus hbarPAI supply 4 equals it exactly.
- **A crossing settles once.** `landed` is written once per crossing and never cleared; a late transit after a reclaim
  bounces; a second confirm or bounce finds no record and does nothing.
- **A delivery cannot be forced to bounce by starving it of gas.** Anyone may execute a verified delivery with any gas.
  If the mint runs out of gas, one 64th of the gas is left, and a bounce needs far more than that, so the whole call
  reverts and the message waits. This happened live at 1,000,000 gas and the retry at 2,000,000 delivered.
- **The moat cannot be spent by a caller.** `raise` and `slam` revert unless `msg.value` covers the LayerZero fee.
- **The owner is the LayerZero delegate** on both chains, and `transferOwnership` moves both in one call.
- **swapPAI** holds nothing between calls, has a reentrancy lock, and checks that the router spent its whole allowance.

### Slither

Run over `src/` with informational and optimisation detectors off. No finding is a defect in our code:

| Detector | Where | Verdict |
|---|---|---|
| reentrancy-eth | `hbarPAI.init` | The call is to Hedera's token service at `0x167`, which does not call back; `init` runs once. |
| reentrancy-no-eth | `Drawbridge._lzReceive`, `transferOwnership`, `renounceOwnership` | The calls are to the PAI token and the LayerZero endpoint, both fixed at deployment; neither calls back into the bridge. |
| reentrancy-benign, reentrancy-events | `raise`, `slam`, `_lzReceive`, the well, swapPAI | State is written before coin leaves; the callee is the PAI token, the Troll or LayerZero. |
| unused-return | `hbarPAI.mint` | The response code is checked; the unused values are the new supply and serial numbers. |
| incorrect-equality, timestamp | limits, lanes, crossings | Comparisons with zero and with delays of a day or more. |
| missing-zero-check | `setGuardian`, `offerOverlord` | Zero is a valid value in both: no guardian, and no offer. |
| shadowing-local | constructor `_owner` | Harmless. |
| msg-value-in-nonpayable, divide-before-multiply | LayerZero and its byte library | Not our code. |

## 3. Gas

What each live call used:

| Call | Gas used | Gas the lane prepays |
|---|---|---|
| `raise` on Base | 473,945 | |
| `raise` on Hedera | 463,712 | |
| Delivery on Hedera, recipient already holds hbarPAI | 361,577 (first deployment) | 1,500,000 |
| Delivery on Hedera, recipient's first hbarPAI | 1,090,006 | 1,500,000 |
| Delivery on Base | 338,088 | 700,000 |
| Confirmation arriving on Base | 85,668 | 150,000 |
| CreditWell `deposit` | 121,425 | |
| swapPAI `redeemAs` / `payWith` | 240,776 / 229,854 | |

- **Hedera charges for the gas used**, not for the limit (Hedera docs, gas and fees; measured: the Hedera `raise` was
  charged 89,496,416 tinybar = 463,712 gas × 193). A generous gas limit in the wallet costs nothing.
- **In the contracts, about 5% is available.** A crossing's record takes three storage slots and can take two: the
  `gate` field is redundant (a record that exists is open, and a confirmed one is deleted in the same call). That is
  about 22,100 gas of a 474,000-gas `raise`. It changes the `crossings()` reading and needs a new deployment, so it
  belongs with findings 3 and 4 in the next one. Nothing else in the contracts is worth changing: the rest of a
  `raise` is the LayerZero send and, on Hedera, the token service.
- **The cost that matters is the delivery gas prepaid into Hedera.** LayerZero charges the sender for the gas a lane
  requires, used or not, and that is most of a crossing's LayerZero fee. The lane requires 1,500,000 so that a
  recipient's first hbarPAI always arrives; a recipient who already holds hbarPAI uses 361,577.
  - **Decided (operator, 2026-12-05): the gas limit is sized for the costly moment, not the usual one.** The lane
    keeps 1,500,000, which covers the heaviest delivery seen (1,090,006) with 38% to spare, so a delivery never
    waits for a retry. The alternative was to require 500,000 and have the page add gas for a first-time recipient;
    it would cut the fee of a repeat crossing by roughly two thirds, and it was turned down because a caller who
    skips the check gets a delivery that waits, as happened on 2026-12-05.
  - **What traffic changes is the price, not the amount of gas.** The page budgets the toll at the highest gas price
    the transaction can pay and gets the rest back; LayerZero's fee is quoted at the moment of the crossing; and
    Hedera's gas price is set by the network. The rule for the limit stays: the heaviest delivery seen × 1.25 or
    more, raised by the owner if deliveries grow (the gas.station panel reports it).
- **Base's 700,000 stays** for the same reason; lowering it would save less than a hundredth of a cent a crossing.
- **Hedera prices token-service calls in dollars** and converts to gas with a 20% surcharge (Hedera docs), so the
  1,090,006 figure does not move with the price of HBAR.

## 4. The owner, and what the owner can give up

Asked for by the operator on 2026-12-05: the production bridge has to be safe from its own owner, and the owner has to
be able to give up anything that could compromise it. The change is on the branch `bridge-production`
(`src/drawbridge.sol`, `test/Drawbridge.powers.t.sol`, 17 tests). **It is not deployed:** the live testnet bridge is the
code on `main`, where the owner can only give up everything at once.

What the owner can do, what it could do with it, and how it is given up:

| Power | The harm it could do | Given up with |
|---|---|---|
| Add a lane (`proposeLane`) | Name a contract it controls as a peer and mint through it, up to the lane's limit, after the delay | `renounce(POWER_LANES)` |
| Raise a limit (`setLimits`, `applyLimits`) | Widen how much a lane can mint per day | `renounce(POWER_LIMITS)`; limits can then only fall |
| LayerZero settings (libraries, verifiers) | Name a verifier it controls and forge a message that mints. **The most dangerous power.** On the branch it can no longer be done at once: a settings call is proposed, waits the lane delay in public, and the guardian can drop it | `renounce(POWER_VERIFIERS)`; the settings then stay as they are |
| Minimum delivery gas (`setEnforcedOptions`) | Set it too low, so deliveries fail until someone retries them. Nothing is taken | `renounce(POWER_OPTIONS)` |
| Name the guardian (`setGuardian`) | Remove the guardian, and with it the brake | `renounce(POWER_GUARDIAN)` |
| Everything | | `renounceOwnership()`: every power, and the delegate, in one call |

- A power given up is gone for every later owner, and there is no way to take it back.
- The brake stays whatever is given up: the owner or the guardian can still freeze a lane and lower its limits.
- The owner now changes in two steps (`transferOwnership`, then `acceptOwnership` by the new owner), which closes
  finding 3.
- **Found while doing this:** LayerZero's own `setDelegate` is owner-only and cannot be overridden, so on the live
  bridge the owner can name any address as delegate at any time, and a delegate changes the verifiers at once. The
  branch no longer inherits LayerZero's contracts: it has no delegate and no function that could name one.
- The branch imports nothing: LayerZero's, OpenZeppelin's and solmate's code is replaced by four short files under
  `src/base/` (see [CYPHERPUNK4096.md](CYPHERPUNK4096.md)). All 100 tests pass on it.

What the owner never could do, on either version: mint, move anyone's PAI or USDC, change a peer once a lane is
active, take coin from the moat or the Treasury, or pause the well.

**In what order to give powers up on mainnet:**
1. Pin the LayerZero libraries and verifiers on every lane (`proposeConfig`, then `applyConfig` after the delay), then
   decide whether to give up `POWER_VERIFIERS`: keeping it is what lets a verifier be replaced later, behind the delay. A lane left on LayerZero's
   defaults keeps following them afterwards, and no one could then change that.
2. Give up `POWER_GUARDIAN` once the guardian is the address that should hold the brake for good.
3. Give up `POWER_LANES` and `POWER_LIMITS` when no more chains are to be added to that bridge. Until then the lane
   delay is the protection: a new lane or a higher limit is public for at least a day before it can be used.
4. Keep `POWER_OPTIONS` unless delivery costs are settled: if a chain's gas costs rise and the minimum cannot be
   raised, every caller has to add the gas themselves.

**One risk the locks do not remove:** a freeze is for good, and the owner or the guardian can freeze any lane. Where a
chain has no well of its own, freezing its lane to Base leaves its PAI with no way to be redeemed. A well on each chain
removes that; until then the guardian's key is as sensitive as the owner's.

## 5. Before mainnet

1. An independent audit.
2. Findings 1 (done in the script) and 2 (verifiers and libraries).
3. One new deployment from the branch `bridge-production` (the owner's powers and the two-step owner change are done there), which should also carry finding 4 and the two-slot crossing record.
4. Hand the bridge to its owners: the governed account on Base, bankon.eth on Hedera.
5. A watch on both moats, with a top-up when `gate()` reports fewer than a set number of return fares.
