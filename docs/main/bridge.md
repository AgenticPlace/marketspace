# The PAI bridge

PAIbridge carries PAI between Base and Hedera. **It is not on a mainnet.** It has run on the test networks since 2026-12-28, and the mainnet launch waits for the OVERLORD's signature.

| | Test networks | Mainnet |
|---|---|---|
| Chains | Base Sepolia and Hedera Testnet | Base and Hedera |
| State | **live**, stage beta1 | **not deployed**; alpha1 when it launches |
| Money | test money | real USDC, under small limits |
| Page | [watcher.pythai.net](https://watcher.pythai.net) | the same, once launched |

## What it does

1. You pay USDC into the **well** and receive PAI, one for one. You can always turn PAI back into USDC there.
2. The **Drawbridge** takes your PAI on one chain and sends a message.
3. Two benches of **watchers**, on two separate machines, each sign what they saw on the first chain.
4. The **verifier** on the other chain checks both benches' signatures.
5. PAI is made for you there. If it cannot be delivered, it is refunded where you started.

The messenger between the chains, **Nuntius**, is our own. No outside company signs anything.

## The contracts

<!-- map:bridge -->

Each one, from its source: [The bridge's contracts](bridge-contracts.md).

## The limits it launches with

| | |
|---|---|
| A crossing | at least 1 PAI |
| Each way, each day | 100 PAI |
| Signatures needed | 2 of 3 on each bench, and both benches |
| A new lane | waits a day before it opens |
| Backing | USDC only. 1 PAI is 1 USDC |

The limits are small because nobody outside has audited the contracts. They can be raised later, by the owner.

## Who can stop it

| | Can | Cannot |
|---|---|---|
| **The guardian** | stop deliveries, a lane or the issuing of new PAI, for up to 7 days at a time; lower a limit; cancel what the owner has proposed; close a lane for good | create, move, freeze or take anyone's PAI or USDC; raise or change anything |
| **The owner**, bankon.eth | propose limits, watchers, lanes and the guardian, each after a public day of waiting | move PAI you hold; silence the guardian |

Turning PAI back into USDC is never stopped by a pause. [The guardian's duties](rec-bridge-guardian.html).

## What the test networks showed

On 2026-12-28: 92 transactions, 91 succeeded and one reverted. Six crossings were delivered and settled. All 14 forged deliveries were refused, each with a named error. A crossing waited when one bench was switched off, and landed when it came back. [The whole run](rec-bridge-testnet-run.html).

Not tested on a public network: a crossing made from the page with a browser wallet, and a long run under load.

## What waits

Five things, when the handoff was asked on 2026-12-31: the six watchers' addresses, a guardian apart from the owner, the carrier's own address, enough HBAR in the owner's Hedera account, and 100 USDC for the well on Hedera. See [the handoff](handoff.md).

**No outside audit.** Records: [design](rec-bridge-design.html) · [what backs PAI](rec-bridge-collateral.html) · [out of every outside control](rec-bridge-independence.html) · [the verifier](rec-bridge-verifier.html)
