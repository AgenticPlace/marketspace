# The contracts on Base

Ten contracts, all deployed by bankon.eth at addresses fixed in advance. Read on 2026-12-31: every one holds code, the iNFT contract and the Agency are not paused, 4 iNFTs and 1 agency exist, and iNFT number 1 is held by bankon.eth.

| Contract | What it does | Address | Source |
|---|---|---|---|
| iNFT_7857 | the agent as a token (ERC-7857) | [0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88](https://basescan.org/address/0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88) | [read it](src-inft-7857.html) |
| Agency | mints an iNFT, or a team of them, for one fee | [0x77AE89c2042777Ad87917922Fb820d79f0619777](https://basescan.org/address/0x77AE89c2042777Ad87917922Fb820d79f0619777) | [read it](src-agency.html) |
| THOT_v3 | a memory: a fixed reference to data, with its author's royalty | [0x88877Da0d977536504375DC79c9b36b3465ab888](https://basescan.org/address/0x88877Da0d977536504375DC79c9b36b3465ab888) | [read it](src-thot-v3.html) |
| THlNK | THOTs collected and linked | [0x0c69c928b09d9E38c781Ea93f4825876aC35dA69](https://basescan.org/address/0x0c69c928b09d9E38c781Ea93f4825876aC35dA69) | [read it](src-thlnk.html) |
| THOTCommitmentRegistry | records THOT roots, and which are revoked | [0xC4096060960c3F44AD41ae2EAF04C9ded50D062F](https://basescan.org/address/0xC4096060960c3F44AD41ae2EAF04C9ded50D062F) | [read it](src-thotcommitmentregistry.html) |
| iNFTEvolution | each later version of an agent | [0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6](https://basescan.org/address/0xe7857743B0998523E0D327bFE9A4d08f9A0Db7D6) | [read it](src-inftevolution.html) |
| dNFTEvolution | the dNFT: those versions as one changing token | [0xd7857C2F393FE0cD100879e115C52F9997b30EAC](https://basescan.org/address/0xd7857C2F393FE0cD100879e115C52F9997b30EAC) | [read it](src-dnftevolution.html) |
| iNFTAttributes | an agent's named facts | [0xa78572B180EBD53B0e3A7Fc69c031827C3050e43](https://basescan.org/address/0xa78572B180EBD53B0e3A7Fc69c031827C3050e43) | [read it](src-inftattributes.html) |
| ERC6551Registry | opens an iNFT's own account | [0x655147068AB83b996183f597c2d68816c6A93E92](https://basescan.org/address/0x655147068AB83b996183f597c2d68816c6A93E92) | [read it](src-erc6551registry.html) |
| iNFTAccount | the code every such account runs | [0xa65511eb1e10D994FeE7E4cD4ecA34236709A707](https://basescan.org/address/0xa65511eb1e10D994FeE7E4cD4ecA34236709A707) | [read it](src-inftaccount.html) |
| ERC-8004 IdentityRegistry (**not ours**) | the public list of agents | [0x8004A169FB4a3325136EB29fA0ceB6D2e539a432](https://basescan.org/address/0x8004A169FB4a3325136EB29fA0ceB6D2e539a432) | not ours |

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
