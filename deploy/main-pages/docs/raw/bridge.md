# The PAI bridge

PAIbridge carries PAI between Base and Hedera. **It is not on a mainnet.** It has run on the test networks since 2026-12-28, and the mainnet launch waits for the OVERLORD's signature.

| | Test networks | Mainnet |
|---|---|---|
| Chains | Base Sepolia and Hedera Testnet | Base and Hedera |
| State | **live**, stage beta1 | **not deployed**; alpha1 when it launches |
| Money | test money | real USDC, under small limits |
| Page | [watcher.pythai.net](https://watcher.pythai.net) | the same, once launched |

## The crossing is the proof

The proof of PAIbridge is a crossing: PAI that leaves one chain, arrives on the other, and leaves the books equal on both. Nothing else is claimed for it.

**Base and Hedera are the two chains because the first crossing was made between them.** On 2026-12-04, on the test networks:

| | Out | Back |
|---|---|---|
| Direction | Base Sepolia to Hedera Testnet | Hedera Testnet to Base Sepolia |
| Amount | 1 PAI on Base became 1 PAI on Hedera (hbarPAI) | 1 hbarPAI became 1 PAI on Base |
| Sent | [burned on Base](https://sepolia.basescan.org/tx/0x211cb4ff394bed6bcf6fe71e5a16efc28776bc7456f4ce7e09c4493ad51ced97) | [burned on Hedera](https://hashscan.io/testnet/transaction/0xf7f318258973ae889af29934cbe40af78a6c30ec6f1b1f6d6b04280cb15ac494) |
| Arrived | [minted on Hedera](https://hashscan.io/testnet/transaction/0x0f0ccd708721d36b965a45cf28d3b7ae6bbb8b459fe0d63e5fd993b80a9c9830) | [minted on Base](https://sepolia.basescan.org/tx/0x4d861c6a2661d4bc3232583067bd5323d59f364ad3a7764f64576517d69365d0) |

That PAI began as 1 USDC deposited on Base and ended as 1 USDC redeemed there. The first bridge carried its messages over LayerZero; it is kept in [the test network book](testnet.md). PAIbridge today carries them over its own messenger, between the same two chains, and repeated the proof on 2026-12-28 with six crossings, three each way.

A mainnet launch is the same proof with real money: the first crossing there, under the limits below.

## What it does

1. You pay USDC into the **well** and receive PAI, one for one. You can always turn PAI back into USDC there.
2. The **Drawbridge** takes your PAI on one chain and sends a message.
3. Two benches of **watchers**, on two separate machines, each sign what they saw on the first chain.
4. The **verifier** on the other chain checks both benches' signatures.
5. PAI is made for you there. If it cannot be delivered, it is refunded where you started.

The messenger between the chains, **Nuntius**, is our own. No outside company signs anything.

## The contracts

| Contract | What it does | Address | Source |
|---|---|---|---|
| Treasury | holds what the bridge earns, for the owner | `0x3eAf09F5CdB74350Ed580c1d3B47bDd2B21E6fc3`, **not deployed**; on the test networks: [0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB](https://sepolia.basescan.org/address/0xB27EeF21E6EED366A0b3226A60A888a536Bf50EB) | [read it](src-bridge-treasury.html) |
| Troll | the toll: the fee of a crossing, and the moat | `0x97047A1ff98aE5D08d837F744d6173E059C6E5B4`, **not deployed**; on the test networks: [0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e](https://sepolia.basescan.org/address/0xBE78c4302d8D5FcEE9cF67E47773E26635C1B32e) | [read it](src-bridge-troll.html) |
| PAI | the token, with a ledger and a daily limit for each bridge that may make it | `0xa3b5CD8A96673f91dd983B05AFCE553871f87847`, **not deployed**; on the test networks: [0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC](https://sepolia.basescan.org/address/0x9B5f53A22c31A755a88e66BBA991D3F8826fC1DC) | [read it](src-bridge-pai.html) |
| Drawbridge | the bridge: takes PAI on one chain and has it made on the other | `0xDEc3a55110f0Db386F5b0df211fF8d7683aB5da3`, **not deployed**; on the test networks: [0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C](https://sepolia.basescan.org/address/0xAe7693Cb7133465d8d7429b7b55749E7E133dF3C) | [read it](src-bridge-drawbridge.html) |
| CreditWell | USDC in, PAI out, one for one, and back | `0xdb4a16a00d33CcFAc766De1ABA1382D6867e5AfA`, **not deployed**; on the test networks: [0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90](https://sepolia.basescan.org/address/0x9FF3e3cddEA2198fd46f5956ff9B82E13811BD90) | [read it](src-bridge-creditwell.html) |
| PAIVerifier | checks the watchers' signatures on a message, two benches | `0xf01D8aaB4cca6333DEF38aD933dEB5a7c1E1952F`, **not deployed**; on the test networks: [0x534e6284Bb56da0aECaa524951D8370ACcF579aF](https://sepolia.basescan.org/address/0x534e6284Bb56da0aECaa524951D8370ACcF579aF) | [read it](src-bridge-verifier.html) |
| Nuntius | our own messenger between the two chains | `0x43Af11E40E156B0A2BcFD36557c8300D2D0F4139`, **not deployed**; on the test networks: [0x588e0cfB54E5C1a1aFe07d28329AF6391452395C](https://sepolia.basescan.org/address/0x588e0cfB54E5C1a1aFe07d28329AF6391452395C) | [read it](src-bridge-nuntius.html) |
| swapPAI | ETH or another token to PAI and back, through USDC | `0xaa3DBC6a9BE1f19685BDe911391f8b1FF99EBb32`, **not deployed**; on the test networks: [0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b](https://sepolia.basescan.org/address/0x3eD2568f2677dFf026d72D62cEdAf1F1e28Cf78b) | [read it](src-bridge-swap.html) |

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
