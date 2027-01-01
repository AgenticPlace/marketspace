# The bridge's contracts

Eight contracts on each chain, at the same eight addresses on both. Each page below shows the whole Solidity source, with the description kept beside it: every function, event and refusal.

| Contract | Its job | Source |
|---|---|---|
| **PAI** | the token. It keeps a ledger for each bridge that may make it, with a daily limit, so one faulty bridge can cost only its own allowance | [pai.sol](src-bridge-pai.html) |
| **Drawbridge** | takes PAI on this chain, sends the message, and makes PAI when a verified message arrives | [drawbridge.sol](src-bridge-drawbridge.html) |
| **Nuntius** | the messenger: numbers each message, and hands an arriving one to the Drawbridge only after the verifier agrees | [nuntius.sol](src-bridge-nuntius.html) |
| **PAIVerifier** | checks the two benches' signatures on a message | [verifier.sol](src-bridge-verifier.html) |
| **CreditWell** | USDC in, PAI out, one for one, and back | [credit_well.sol](src-bridge-creditwell.html) |
| **Troll** | the toll of a crossing, and the moat | [troll.sol](src-bridge-troll.html) |
| **Treasury** | holds what the bridge earns, for the owner | [treasury.sol](src-bridge-treasury.html) |
| **swapPAI** | ETH or another token to PAI and back, through USDC | [swap_pai.sol](src-bridge-swap.html) |

## On Hedera

Hedera's tokens are made by its own token service, so three contracts differ there:

| Contract | Its job | Source |
|---|---|---|
| **hbarPAI** | PAI on Hedera, in front of the token service. It has 6 decimals there, because Hedera's amounts are 63-bit | [hbar_pai.sol](src-bridge-hedera-hbar-pai.html) |
| **HederaWell** | the well on Hedera | [hedera_well.sol](src-bridge-hedera-hedera-well.html) |
| **HederaSwap** | HBAR to PAI and back | [hedera_swap.sol](src-bridge-hedera-hedera-swap.html) |

## What they are built from

Small shared parts: [owned](src-bridge-base-owned.html), [governed](src-bridge-base-governed.html), [limits](src-bridge-base-limits.html), [phi](src-bridge-base-phi.html), [coin](src-bridge-base-coin.html), [token](src-bridge-base-token.html), [span ledger](src-bridge-base-span-ledger.html), and [Breaker](src-bridge-breaker.html).

## How a forged message fails

A delivery needs signatures from both benches over the same message: its number, its lane, its sender and its contents. A message for another chain, another Drawbridge, an old number or a changed amount gives another hash, and the signatures do not fit. Each case is refused with its own named error.

## Checking the bytes

The launch refuses any contract whose bytecode is not the one pinned in the repository's record. Solidity 0.8.26, Apache-2.0. The source shown here was copied from the PAIbridge repository at the commit named in [the list of sources](sources.md).
