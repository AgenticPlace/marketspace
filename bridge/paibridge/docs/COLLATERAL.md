# What backs PAI when it is bought with HBAR or ETH

*Reviewed and agreed 2026-12-28. Read from the contracts, not from their plan. The decisions are at the end.*

## The short answer

**The concern is right, and it is the reason the exchange works as it does.** If PAI were issued against HBAR or ETH held at its market price, a fall in that price would leave PAI worth less than a dollar.

**PAI here does not carry that risk, because no HBAR or ETH is ever held as backing.** The coin is sold for USDC in the same transaction, and PAI is issued only against the USDC that arrived. If any step fails, the whole transaction is undone.

**One word needs care: "guarantee".** PAI is 1:1 with *USDC*, by code. It is 1:1 with the *dollar* only as long as USDC is. The price risk of HBAR and ETH is gone; the risk of USDC and its issuer, Circle, remains.

("Base" has no coin of its own. On Base the coin is ETH, so "BASE to PAI" is ETH to PAI.)

## What happens to the coin

Buying with 100 dollars' worth of HBAR (`HederaSwap.buy`; on Base, `swapPAI.payWith` does the same with ETH):

| Step | Where | Holder of the price risk |
|---|---|---|
| 1. The buyer sends HBAR | exchange contract | the buyer |
| 2. It is sold for USDC | SaucerSwap on Hedera, Uniswap on Base | from here, whoever bought the HBAR there |
| 3. The USDC goes into the well | the well | none: it holds USDC |
| 4. The well issues 1 PAI for each USDC that arrived | PAI | none |

Selling runs backwards: PAI is burned, the well pays 1 USDC for each, and that USDC buys HBAR or ETH at the price of the moment.

The exchange keeps nothing. After the test trades on 2026-12-28 it held 0 USDC and 0 coin on both chains.

## USDC on Base to PAI on Hedera, without any liquidity

This is how the first testnet bridge worked ([its record](../records/marketspace/TECHNICAL.md)), and the same mechanism carries this one:

| Step | What happens | Pool used |
|---|---|---|
| 1. `CreditWell.deposit` on Base | the well keeps the USDC and issues basePAI, 1 for 1 | none |
| 2. `Drawbridge.raise` | the basePAI is burned on Base | none |
| 3. Delivery on Hedera | the same amount is minted as hbarPAI | none |
| Back again | hbarPAI burned, basePAI minted, `redeem` burns that and pays the USDC | none |

Nobody has to provide funds on the far side, because PAI is made there and not taken from a stock. The page starts with USDC on Base for this reason.

**hbarPAI is not HBAR.** The bridge cannot make HBAR, so turning hbarPAI into HBAR always needs someone who holds HBAR and will sell it. In the first testnet that was a SaucerSwap pool of 2 hbarPAI and about 29 HBAR, seeded by the agent. Here `HederaSwap.sell` redeems hbarPAI for USDC at Hedera's well, then sells the USDC for HBAR in SaucerSwap's existing pool, so we provide no pool. It needs USDC in Hedera's well, and that is what the 100 USDC below is for.

## A PAI and ETH pool of our own on Base

It can be made: 50 PAI beside 50 dollars of ETH. But a pool does not mint PAI, and it is not what holds 1:1.

- **The well holds 1:1.** It issues and redeems 1 PAI for 1 USDC whatever any pool does.
- **A pool only changes who owns PAI that already exists.** Its price moves with every trade. Traders bring it back to a dollar by using the well: they deposit USDC when PAI is dear in the pool, and redeem when it is cheap. What they earn comes from whoever owns the pool.
- **The exchange already does what is wanted.** `swapPAI.payWith` sells ETH in Uniswap's existing pool and the well mints PAI for the USDC received; `redeemAs` does the reverse. Both are one transaction.

The cost of one trade, by calculation for a 50 + 50 pool with a 0.3% fee; quoted on the live chains on 2026-12-28 for the pools the exchange uses, before gas:

| Trade | Our own 50 + 50 pool | Through Base's USDC/ETH pool | Through Hedera's USDC/HBAR pool |
|---|---:|---:|---:|
| 1 dollar | 2.2% | about 0.05% | about 0.3% |
| 10 dollars | 16.9% | about 0.05% | about 0.3% |
| 50 dollars | 50.1% | about 0.05% | about 0.3% |

Whoever owns the pool also carries the price of ETH: if ETH doubles, the 100 dollars become about 141, where simply holding both would have made 150. A pool of our own makes sense later, for PAI to be found and traded on other exchanges.

## If HBAR falls 30% the next day

| | PAI issued against held HBAR | PAI as it is built |
|---|---|---|
| Bought with | 100 dollars of HBAR | 100 dollars of HBAR |
| PAI issued | 100 | about 100, less the pool's fee and slippage |
| Behind it the next day | HBAR worth 70 dollars | the same USDC as before |
| Backing per PAI | 0.70 dollars | 1 USDC |
| Who bore the fall | every holder of PAI | whoever holds the HBAR |

A buyer who later sells PAI back gets *more* HBAR than they paid in, since HBAR is cheaper. If HBAR had risen they would get less. That is their gain or loss, not PAI's.

## The rule that must always hold

    USDC in every well  ≥  PAI on every chain + PAI in flight

Read from both test networks on 2026-12-28:

| | USDC in its well | PAI issued there |
|---|---:|---:|
| Base Sepolia | 205.153257 | 200.153257 |
| Hedera Testnet | 0.140246 | 5.140246 |
| **Together** | **205.293503** | **205.293503** |

`node ops/readback.mjs testnet` checks this. The well has no owner and no function that takes USDC out except `redeem`, which burns the same amount of PAI first. The rate is a constant, not a price feed, so there is no feed to manipulate.

## What can still go wrong

**1. USDC loses its dollar.** PAI follows it down. In March 2023 USDC traded near 0.87 dollars for about two days, when part of its reserves were in a failed bank. Nothing in PAI prevents that. Worse, deposits stay open: people could turn 0.87-dollar USDC into PAI and sell it to anyone who still takes PAI for a dollar.
*The brake that exists:* the owner or the guardian can pause the well as an issuer (`pauseSpan`, or `lowerSpan` to zero). That stops new PAI; redemption stays open. A pause lasts at most 7 days and can be renewed. *Who says when:* `ops/peg.mjs` compares four sources every 10 minutes and tells a person; no single source can raise or hide an alarm. It pauses nothing by itself.

**2. Circle freezes a well.** Its USDC cannot move, so redemption there fails and no PAI is burned. The PAI behind it has no backing it can reach until the freeze is lifted. No code of ours can prevent this.

**3. The USDC is on the other chain.** In the table above, Hedera has 5.14 PAI and 0.14 USDC. PAI is fully backed in total, but 5 of those PAI must cross back to Base before they can be redeemed. If the lane is closed, they wait. This is a delay, not a loss, unless the lane is closed for good.

**4. The bridge issues PAI that was never burned.** That would break the rule without any price moving. The defence is the two benches of watchers and the caps: at launch 100 PAI a day each way.

**5. A bad price at the pool.** A thin pool, or someone trading just ahead, can give the buyer less USDC. The buyer names the least they will accept, and the trade is undone below it. This can cost the buyer; it cannot weaken the backing, since PAI is issued only for USDC that arrived.

**6. The market price of PAI.** A pool elsewhere may trade PAI at 0.98. Whoever buys there and redeems for 1 USDC earns the difference, which pulls the price back. This works only where the well holds USDC.

## Would DAI, or several stablecoins, be safer?

It would spread the risk of one issuer, but no stablecoin is a guarantee, and DAI is not independent of USDC: part of its backing has been USDC, and it fell together with USDC in March 2023.

A mix at a fixed 1:1 also adds a danger of its own. If PAI can be issued for any of three coins and redeemed for any of them, then the day one falls to 0.90, people deposit that one and take out the good ones. PAI ends up backed by the worst coin. A second coin is therefore safe only with:

- a well of its own, with its own small daily limit and a total cap;
- deposits that stop by themselves when its price leaves a narrow band, which brings in a price feed and its risks;
- a clear rule for which coin a redeemer receives.

## Could HBAR or ETH ever back PAI directly?

Yes, but as a different product: each PAI is a loan against coin worth well over a dollar, and is closed out before the coin falls too far. At 150% backing, a fall of a third uses up the margin. It needs reliable prices, bidders who act during a crash, and a reserve for when they do not. That belongs to **makerPAI**, not to this bridge. The price baskets in `oracle/` are being built for it, and nothing in this bridge depends on them.

## Decided, 2026-12-28

1. **USDC only at launch.** A second stablecoin is considered after the outside audit, and only in its own capped well as above.
2. **We say "1 PAI is 1 USDC"**, never "guaranteed one dollar".
3. **A person is told when USDC slips.** Under 0.995 for 30 minutes: an alarm. Under 0.98 for 30 minutes: the alarm says to stop issuing, and
   `node ops/peg.mjs pause mainnet` prints the two transactions the guardian signs. Redeeming is never stopped. A pause ends by itself after 7 days unless signed again.
4. **Hedera's well starts with 100 USDC**, deposited by the owner for PAI that the owner then holds, so that people there can redeem without crossing first.
   It helps only while the owner keeps that PAI: redeeming it takes the USDC out again.
5. **PAI is never issued here against held HBAR or ETH.** That is for [makerPAI](https://github.com/PrivateMap/makerPAI), where these lessons are written up as `docs/collateral.md` (pull request 3) and set as a USDC-only launch (pull request 4). Both wait to be merged.

The pause was tried on both test networks: the well could issue nothing, and still paid ([the run](runs/2026-12-28-testnet-house.md)).

## Where to check it

| Claim | File |
|---|---|
| Coin is sold first, and PAI is issued only for USDC received | `core/swap_pai.sol` `payWith`, `spans/hedera/hedera_swap.sol` `buy` |
| 1:1, no owner, burn before paying out | `core/credit_well.sol` |
| Pausing stops issuing, never redeeming | `core/base/span_ledger.sol` `_enterMint`, `_enterBurn` |
| Backing holds for any order of deposits and redemptions | `testFuzz_depositRedeem_neverBreaksBacking` and `test_depositBridgeOutBridgeBackRedeem_staysFullyBacked` in `test/` |
| A frozen well burns nothing | `test_usdcFrozen_redeemRevertsWhole` |
| The price alarm, and what the guardian signs | `ops/peg.mjs`, `test/ops/peg.test.mjs`, `test/live/issuing.mjs` |
