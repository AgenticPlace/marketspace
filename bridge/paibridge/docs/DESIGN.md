# Design

Assume every other chain, every message and every key may turn hostile. Then ask what each could take.

## What a failure can cost

| What fails | The most it can take | Why |
|---|---|---|
| Another chain's Drawbridge, or its verifiers | What was sent there and not returned, plus that lane's allowance | Net cap per lane |
| One lane | Nothing from any other lane | Answers and records are bound to their own lane |
| One span (a whole bridge architecture) | What it destroyed plus its allowance, at its daily limit | Span ledger, kept by the token itself |
| A span added later | It can destroy only PAI it holds | It cannot touch anyone else's balance |
| One bench of watchers (one machine) | Nothing alone | A message needs a quorum of both benches. Stolen together: the lane's allowance, at its daily limit |
| The owner's key | Nothing for the length of the public delay | The guardian can cancel, or `lockdown()` and end the owner's powers for good |
| The guardian's key | No PAI. It can stop lanes for good and end the owner's powers | It only brakes. Redeeming is never limited. But PAI that came by bridge needs an open lane to go back to its USDC |
| Both keys, unseen for the whole delay | Everything in the wells | A new span or lane can then be added. Only watching prevents this |
| USDC's issuer freezing a well | That well's USDC | Out of our hands. Redemption reverts whole, so no PAI is burned for nothing |

Who the verifiers are, and how PAI leaves every outside controller: [INDEPENDENCE.md](INDEPENDENCE.md).

## The allowance

A lane may bring in what was confirmed to have left on it, plus its allowance.

- On **Base** it is 0. Base starts with the USDC, so nothing can return that was not sent.
- On **Hedera** it cannot be 0, because the first PAI to arrive there was never sent from there. The allowance is the ceiling on
  bridged PAI living on Hedera. The launch file says 500 PAI.

PAI minted at Hedera's own well can cross to Base only as far as PAI sent from Base makes room. Past that it bounces, so the
page must read `available()` on the destination first.

## The return fare

Whichever messenger carries the lane, the fare must cover **that messenger's** price for an answer. On local chains a fare set for another
messenger ran the moat dry and jammed a lane; `anvil/house.mjs` now checks it.

The destination must send an answer, and that costs its coin. The sender now pays for it: the crossing carries the fare, and
whoever delivers the message must bring it. The moat only covers a fare that has become too small.

On our own messenger the price is ours: (the gas a message asks + an overhead) × a price per gas, plus the coin handed over, each set per
lane in the chain file. On copies of mainnet, 2026-12-28: an answer from Hedera costs 0.75 HBAR and the fare from Base is 1.5; an answer from
Base costs 0.000055 ETH and the fare from Hedera is 0.00008. A whole crossing costs about 0.00021 ETH from Base and 4.5 HBAR from Hedera.
The carrier cannot forge or change a message. If it stops, messages wait, and anyone may deliver them with the watchers' signatures.

(Over LayerZero, its executor's floor of $3 a message made one answer from Hedera cost 64 HBAR, which is why that route had our own Porter.)

Prices move: `node ops/readback.mjs mainnet` says when a fare no longer covers its answer.

## Decimals and the price index

PAI counts in 18 decimals. Every other token is converted by its own `decimals()` (`oracle/baskets/Units.sol`), never by assumption:
USDC, USDT and PYUSD have 6; bitcoin has 8 (WBTC, cbBTC); DAI, USDS and FRAX have 18.

`oracle/baskets/PriceIndex.sol` gives the average dollar price of a basket of stablecoins in 18 decimals. It starts with USDC and DAI and grows by
proposal and delay. It says so when a feed is old, broken, or far from the others. Chainlink's feeds carry 8 decimals, so a price is known
to 0.00000001 dollars; the later digits come from averaging.

It is a reference only. PAI is minted and redeemed 1:1 with USDC, and no contract here moves money by a price. That keeps feeds out of
the list of things that can drain a well.

Where 18 decimals stop: a Hedera token's amounts are 63-bit, so with 18 decimals only 9.2 PAI could ever exist there. hbarPAI therefore has 6, and a
crossing moves whole multiples of 0.000001 PAI. On EVM chains, balances and transfers use all 18.

## Limits

A limit refills evenly over its window, so up to twice the limit can pass in a single window. "100 PAI a day" means at most 200
in the worst 24 hours. A limit counts what is **added**: a deposit that is redeemed again, or a crossing that is refunded, gives its room
back, so nobody can use up everyone's day for the price of the fees. Someone who holds enough PAI can still use up a lane by really
crossing it, back and forth. Crossings that were held up and arrive together can exceed the inbound limit; the later ones bounce and are
refunded.

## Stopping

| Move | Who | Effect |
|---|---|---|
| Pause a lane | owner, guardian | At most 7 days, renewable, ends by itself. Messages wait. Only the guardian can end it early |
| Halt the verifier | owner, guardian; any watcher for a day | The same for every lane at once: nothing is delivered, nothing is lost |
| Pause a span | owner, guardian | The token refuses new PAI from it. At most 7 days. For the Drawbridge that makes arrivals **bounce**, not wait, and holds refunds back until it ends |
| Freeze a lane | owner, guardian | For good. Arrivals bounce, answers still settle. PAI that came over it is cut off from its USDC: see Retiring a version in `security/THREATS.md` |
| Lower a limit or allowance | owner, guardian | At once |
| Cancel a proposal | owner, guardian | At once |
| Lockdown | guardian | Ends every owner power, for good |
| Add or loosen anything | owner, then anyone | After the public delay |
