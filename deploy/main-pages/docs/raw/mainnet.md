# What is live, and where

Read from the chains on 2026-12-31. A row says **live** only when the address holds code today. `deploy/check_mainnet_map.py` asks the chains again, and [the map as data](suite/mainnet.json) is what it checks.

| Chain | What | Signed by | State |
|---|---|---|---|
| **Ethereum** | the prefix minter of mindx.eth: prefix.mindx.eth | mindx.eth | **live** since 2026-12-25, blocks 26707290 to 26707383; open and locked |
| **Base** | the agent contracts: iNFT, Agency, THOT, THlNK, dNFT and their companions | bankon.eth | **live**; 4 iNFTs minted when read |
| **Base and Hedera** | the PAI bridge | bankon.eth, when it signs | **not deployed**; live on the test networks since 2026-12-28 |
| **Hedera** | nothing of ours | | not deployed |
| **Solana, through ar.io** | bankon.ar.io, overlord.ar.io, spintrade.ar.io, deltaverse.ar.io | one Solflare wallet | owned; prefixes are minted from it |

Ethereum holds the names. Base holds the agents. They are two launches by two signers, and neither can act for the other. See [Who signs](signers.md).

## Ethereum: the prefix minter

| Contract | What it does | Address | Source |
|---|---|---|---|
| SovereignNames | the registrar: mints prefix.mindx.eth, holds the prices, makes a name sovereign | [0x6665a32C4E10131dB66f693CDF00fa01191b6666](https://etherscan.io/address/0x6665a32C4E10131dB66f693CDF00fa01191b6666) | [read it](src-sovereign-names.html) |
| UserRegistry (mindx.eth's) (**not ours**) | ENS's own registry code, holding every name under mindx.eth | [0x66600D1e6a6893C03026A7E232c5a949eE291666](https://etherscan.io/address/0x66600D1e6a6893C03026A7E232c5a949eE291666) | [read it](src-names-registry.html) |
| Keeper | made by SovereignNames; holds the one right to remove a bound name | [0x4ab8eD971A74827B925aF184c9C80Bf01b7B5639](https://etherscan.io/address/0x4ab8eD971A74827B925aF184c9C80Bf01b7B5639) | [read it](src-sovereign-names.html) |
| SignedMint | mints a name on mindx.eth's signature | [0xaD9c610CaFcFff07A34d176Ab9EA4453d93898dF](https://etherscan.io/address/0xaD9c610CaFcFff07A34d176Ab9EA4453d93898dF) | [read it](src-signed-mint.html) |

How it works, and every call: [The prefix minter](prefix-minter.md). What it stands on: [ENS underneath](ens-v2.md).

## Base: the agents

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

Contract by contract: [The contracts on Base](base.md).

## The PAI bridge: prepared, not deployed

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

The addresses for Base and Hedera are known in advance and were empty on both chains when read. See [The PAI bridge](bridge.md).

## The factory

| Contract | What it does | Address | Source |
|---|---|---|---|
| Create3d | places a contract at an address that follows from the signer and a salt only | [0xa5A2581d564248801cc5e06DbB764c99c170320A](https://etherscan.io/address/0xa5A2581d564248801cc5e06DbB764c99c170320A) | [read it](src-create3d.html) |

## Not deployed

- **A registry of our own for bankon.eth names.** Superseded on 2026-12-15, when mindx.eth became the prefix minter. See [bankon.eth today](bankon-eth.md).
- **The agent contracts on Ethereum, 0G and Hedera**, and the BANKON PYTHAI and MASTERMIND tokens. They wait in [the handoff](handoff.md).

None of our contracts has had an outside audit.
