# The contracts on Base

Ten contracts, all deployed by bankon.eth at addresses fixed in advance. Read on 2026-12-31: every one holds code, the iNFT contract and the Agency are not paused, 4 iNFTs and 1 agency exist, and iNFT number 1 is held by bankon.eth.

<!-- map:agents -->

## Which mint uses which

| You mint | The page calls | On |
|---|---|---|
| an iNFT | `quote`, then `createAgency`; then `releaseAgent` and `createAccount` | Agency, then ERC6551Registry |
| a listing | `register` | the ERC-8004 registry, **not ours** |
| a THOT | `anchor` | THOT_v3 |
| a dNFT | `evolve`, then `mint` | iNFTEvolution, then dNFTEvolution |

**Why the iNFT takes three confirmations.** The Agency mints the token and holds it for a moment; `releaseAgent` hands it to you; `createAccount` opens the token's own account. A mint stopped part way is offered again on [the page](https://agenticplace.pythai.net/marketspace/main/mint.html) under **Finish an earlier mint**.

## Who controls what

| Contract | Who has rights over it | What they can do |
|---|---|---|
| iNFT_7857 | bankon.eth | pause, name who may mint, set the oracle, the treasury and the royalty default |
| Agency | bankon.eth | pause, raise the launch caps (they only rise), change where the fee goes |
| THOT_v3 | bankon.eth | change who receives the platform's fee, name who may anchor for an author. It cannot stop or change a THOT |
| THOTCommitmentRegistry | bankon.eth | name who may revoke a root |
| THlNK | **nobody** | nothing |
| iNFTEvolution, dNFTEvolution, iNFTAttributes | **nobody** | nothing: they are tied to this iNFT and this THOT for good |
| ERC6551Registry, iNFTAccount | **nobody** | nothing |

Read on 2026-12-31: bankon.eth holds the admin role on the first four, and the other six have none.

## Fixed at deployment

- The Agency's gas figures and its fee floor. To change them is to deploy another Agency at another address.
- THOT's fee rule: the golden ratio fee on the gas of each paid move, on top of the price.
- A content root is used once, even if its token is later burned.

## The fee

The Agency's fee follows the gas price and goes to bankon.eth. `quote` gives it before you sign. The listing, the THOT and the dNFT cost gas only. See [What it costs](costs.md).

## Other chains

The same ten addresses are reserved for Ethereum, 0G and Hedera, and nothing is deployed there. See [the handoff](handoff.md).

**No outside audit.** The published source matches the deployed code: see [Contracts](contracts.md).
