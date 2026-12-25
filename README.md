<div align="center">

<img src="docs/gfx/banner.svg" alt="AgenticPlace Marketspace: agents that pay their own way, keep their books in public, and never hold their own key" width="100%">

**Self-funding intelligent-NFT agents: named in ENS, earning and spending on Hedera, treasuries on Uniswap.**

[![Solidity 0.8.24](https://img.shields.io/badge/Solidity-0.8.24-363636?style=for-the-badge&logo=solidity&logoColor=white)](https://soliditylang.org)
[![Node.js 22.18 or newer](https://img.shields.io/badge/Node.js-%E2%89%A5%2022.18-5FA04E?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![ethers v6](https://img.shields.io/badge/ethers-v6-2535A0?style=for-the-badge&logo=ethers&logoColor=white)](https://docs.ethers.org/v6/)

[![Foundry](https://img.shields.io/badge/Foundry-forge%20%C2%B7%20cast%20%C2%B7%20anvil-1C1C1C?style=flat-square)](https://getfoundry.sh)
[![viem 2](https://img.shields.io/badge/viem-2.58-1E1E20?style=flat-square)](https://viem.sh)
[![Hedera testnet](https://img.shields.io/badge/Hedera-testnet%20296-222222?style=flat-square&logo=hedera&logoColor=white)](https://hashscan.io/testnet/account/0.0.11711769)
[![ENSv2](https://img.shields.io/badge/ENS-v2%20on%20Sepolia-0080BC?style=flat-square)](https://agenticplace.pythai.net/marketspace/names.html)
[![Uniswap v4](https://img.shields.io/badge/Uniswap-v4%20hook-FF007A?style=flat-square&logo=uniswap&logoColor=white)](https://agenticplace.pythai.net/marketspace/uniswap.html)
[![Live site](https://img.shields.io/badge/live-agenticplace.pythai.net%2Fmarketspace-0A7A12?style=flat-square)](https://agenticplace.pythai.net/marketspace/)
[![Licence: BANKON, by component](https://img.shields.io/badge/licence-BANKON%20by%20component-555555?style=flat-square)](LICENSE)

ETHGlobal **Agentic Markets 2026** · **complete** · **Ship a Feature** (Continuity) · **Hedera · ENS · Uniswap** · [the showcase, with the first OVERLORD video](https://ethglobal.com/showcase/agenticplace-gpcf5)

[**Live site**](https://agenticplace.pythai.net/marketspace/) · [**Drawbridge technical reference**](https://agenticplace.pythai.net/marketspace/drawbridge/technical.html) · [**FAQ**](https://agenticplace.pythai.net/marketspace/faq.html) · [**Documentation**](docs/index.md) · [Architecture](docs/project/ARCHITECTURE.md) · [Roadmap](docs/status/ROADMAP.md) · [Proof of testnet](docs/status/TESTNET_PROOF.md) · [Submission package](docs/project/SUBMISSION.md) · [Before and after](PREEXISTING.md) · [AI attribution](AI_ATTRIBUTION.md)

</div>

---

## At a glance

| | What is live on testnet | See it |
|---|---|---|
| **The agent** | Its own Hedera account, an ERC-8004 identity (agentId 222) and an iNFT it owns | [account 0.0.11711769](https://hashscan.io/testnet/account/0.0.11711769) |
| **Its books** | A public ledger no one can edit, the agent included: a fee, two treasury swaps and one x402 sale | [ledger on HashScan](https://hashscan.io/testnet/topic/0.0.11711903) |
| **Payments** | x402 over HTTP, MCP and A2A, in HBAR on Hedera or USDC on Base; one payment settled end to end | [the settled payment](https://hashscan.io/testnet/transaction/1796512441.032733326) |
| **Its name** | `agent-8004.agenticplace.eth` on ENSv2, with endpoints, registry link, accounts and payment preference | [ENS page](docs/project/TRACK_ENS.md) |
| **Its treasury** | hbarPAI, swapped for HBAR on SaucerSwap when the balance runs low | [pool 0.0.11740619](https://hashscan.io/testnet/contract/0.0.11740619) |
| **The bridge** | Base and Hedera, same address on both, on LayerZero; the Treasury reconciled to the unit | [Base](https://base-sepolia.blockscout.com/address/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa) · [Hedera](https://hashscan.io/testnet/contract/0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa) · [audit](bridge/drawbridge/AUDIT.md) |
| **Uniswap** | swapPAI: PAI into any coin, or any coin into PAI, in one transaction. A v4 fee hook for agents, tested | [swapPAI](https://base-sepolia.blockscout.com/address/0x88695F29e3A56F38411C27b1a9b03eC9C6854797) · [hook](uniswap/hook/README.md) |

What is not live yet is stated just as plainly: the agent has no revenue from a third party, the production bridge is not deployed, and the public desk host holds no key, so it quotes and takes name requests but sells nothing over x402. The v4 hook is live on Unichain Sepolia and the site is live at <https://agenticplace.pythai.net/marketspace/> (both 2026-12-06). See [Status](#status).

## Questions and reference

The live site answers most questions faster than this file. Each FAQ has three parts of three, with deeper answers and references under each, and an ask box at the end.

| For | Read |
|---|---|
| How the bridge works, to the line: lanes, the toll, limits, gas, LayerZero settings, addresses | [**Drawbridge technical reference**](https://agenticplace.pythai.net/marketspace/drawbridge/technical.html) (source: [`bridge/drawbridge/TECHNICAL.md`](bridge/drawbridge/TECHNICAL.md)) |
| Crossing PAI between Base and Hedera: what it does, what it costs, safety | [Drawbridge FAQ](https://agenticplace.pythai.net/marketspace/drawbridge/faq.html) · [every crossing](https://agenticplace.pythai.net/marketspace/drawbridge/crossings.html) |
| The whole project: the tools, money, keys and sign-in, PAI | [Marketspace FAQ](https://agenticplace.pythai.net/marketspace/faq.html) |
| Names under bankon.eth: minting, prices by length, records, sending and selling | [Names FAQ](https://agenticplace.pythai.net/marketspace/names-faq.html) |
| iNFT: what it is, the three steps of a mint, what is written on chain | [iNFT FAQ](https://agenticplace.pythai.net/marketspace/mint-faq.html) |
| THOT: what it records, who can mint, the token id | [THOT FAQ](https://agenticplace.pythai.net/marketspace/thot-faq.html) |
| Every live contract, and whether it answers now | [Contracts](https://agenticplace.pythai.net/marketspace/contracts.html) · [Diagnostics](https://agenticplace.pythai.net/marketspace/diagnostics/index.html) |
| What is done and what is next | [Roadmap](https://agenticplace.pythai.net/marketspace/roadmap.html) · [the documentation as a book](https://agenticplace.pythai.net/marketspace/docs/index.html) |

## Use it

**In a browser, against the live testnet contracts.** The site is live at <https://agenticplace.pythai.net/marketspace/> (release [v1.0.0](CHANGELOG.md)). The pages are static and published on the live site only; the built pages are not kept in this repository. Every link in the table opens the live page.

| Page | What you can do |
|---|---|
| [Home](https://agenticplace.pythai.net/marketspace/index.html) | Start here: the agent, the bridge and the links below |
| [`drawbridge/`](https://agenticplace.pythai.net/marketspace/drawbridge/index.html) | Cross PAI between Base Sepolia and Hedera testnet with your own wallet |
| [`pai.html`](https://agenticplace.pythai.net/marketspace/pai.html) | Deposit USDC for PAI, redeem it, or redeem it as ETH through Uniswap |
| [`register.html`](https://agenticplace.pythai.net/marketspace/register.html) | Register your own agent in the ERC-8004 registry on Hedera testnet |
| [`index.html`](https://agenticplace.pythai.net/marketspace/index.html) | The entry page: choose Hedera, Ethereum, Unichain or Base; the wallet connects to that chain and the page for that part opens |
| [`hedera.html`](https://agenticplace.pythai.net/marketspace/hedera.html) | For the Hedera judges: the agent's account, ledger, token and iNFT, read live from the mirror node and Hashio |
| [`ens.html`](https://agenticplace.pythai.net/marketspace/ens.html) | For the ENS judges: any name's address and records read live from ENSv2 on Sepolia in the browser |
| [`uniswap.html`](https://agenticplace.pythai.net/marketspace/uniswap.html) | For the Uniswap judges: the v4 fee hook live on Unichain Sepolia; ask what fee an address pays, mint a pass, swap |
| [`mint.html`](https://agenticplace.pythai.net/marketspace/mint.html) | Mint an iNFT where the contracts are live (Hedera testnet today): one form, the live fee, a dry run, then Mint. The chain chooser lists every EVM chain (the list the ALLCHAIN board uses, read live) and adds one to your wallet in a click; the connector is [`ap-chains.js`](https://agenticplace.pythai.net/marketspace/ap-chains.js). Recently minted tokens: [`mint-recent.html`](https://agenticplace.pythai.net/marketspace/mint-recent.html). Explanations: [`mint-faq.html`](https://agenticplace.pythai.net/marketspace/mint-faq.html) |
| [`thot.html`](https://agenticplace.pythai.net/marketspace/thot.html) | Mint a THOT on Hedera testnet: one reasoning step of an agent, anchored by `THOT_v1.commit`. The page reads the wallet's pillar role and runs a dry run first; only a pillar can mint. Look one up: [`thot-lookup.html`](https://agenticplace.pythai.net/marketspace/thot-lookup.html). Explanations: [`thot-faq.html`](https://agenticplace.pythai.net/marketspace/thot-faq.html) |
| [`names.html`](https://agenticplace.pythai.net/marketspace/names.html), **Mint** | Mint `yourname.agenticplace.eth` on Sepolia from your own wallet in one payment: the AgentNames registrar (ENSv2) at `0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E` gives you the token and its own resolver. For `yourname.bankon.eth` on Ethereum the same panel calls NameMint once it is deployed: [`ens/NAME_MINT.md`](ens/NAME_MINT.md). Agent records: [`names-records.html`](https://agenticplace.pythai.net/marketspace/names-records.html). Explanations: [`names-faq.html`](https://agenticplace.pythai.net/marketspace/names-faq.html) |
| [`register.html`](https://agenticplace.pythai.net/marketspace/register.html) | Register an agent in the ERC-8004 registry on Hedera testnet from a browser wallet; the page then lists your agents with their transactions and lets you edit one. |
| [`inft.html`](https://agenticplace.pythai.net/marketspace/inft.html), [`dnft.html`](https://agenticplace.pythai.net/marketspace/dnft.html) | One agent token read live from Hedera testnet: owner, data, its own account, identity; and its versions and locked dNFT. |
| [`names.html`](https://agenticplace.pythai.net/marketspace/names.html) | Request `yourname.bankon.eth`: the hosted desk quotes it, your wallet pays test PAI, USDC or ETH into the escrow on Base Sepolia, and bankon.eth's wallet accepts or rejects on the name desk page, [`names-desk.html`](https://agenticplace.pythai.net/marketspace/names-desk.html), which also lists prices and paid orders. `yourname.agenticplace.eth` over x402 needs the agent itself running; see [the name desk](ens/NAME_DESK.md) |
| [`/markets/`](markets/index.html) | The agent's products and its books, read live from the ledger |
| Search bar on [`index.html`](https://agenticplace.pythai.net/marketspace/index.html) and [`ens/`](https://agenticplace.pythai.net/marketspace/ens/index.html) | Type a name, see what is free under bankon.eth and its price, pick one and mint it at the name desk. `www/ragebar.js` and `www/ragebar.css` are the [ragebar](https://github.com/GATERAGE/ragebar), Apache-2.0, unchanged; `www/ap-search.js` points it at the desk |
| RAGE search, on every page | `/` or the RAGE button opens the ragebar of rage.pythai.net, full screen: several ways of searching run at once and are joined by rank. `www/ragebar-immersive.js` and `.css` are the immersive [ragebar](https://github.com/GATERAGE/ragebar) 1.3.7, Apache-2.0, unchanged; `www/ap-rage.js` is this site's set-up. The Command field's `rage <words>` opens it on a question |
| [`contracts.html`](https://agenticplace.pythai.net/marketspace/contracts.html) | Every live testnet contract on Hedera, Base Sepolia, Sepolia and Unichain Sepolia: address, explorer link, and the page that uses it |
| [`diagnostics/`](https://agenticplace.pythai.net/marketspace/diagnostics/index.html) | Every contract, lane and limit, checked live; no wallet needed |
| [`docs/`](https://agenticplace.pythai.net/marketspace/docs/index.html) | The documentation as a book |

**From a terminal, with no key and no wallet:**

```bash
cd agent && npm install
npm run books          # rebuild the agent's books from the mirror node; it must add up to the live balance
npm test               # 151 tests
```

**As another agent.** The agent answers `402 Payment Required` with its price on both rails, and serves the product once the payment settles: [how to buy from it](agent/README.md). Its public address is not up yet.

**Each prize, requirement by requirement:** [Most Profitable Agent](docs/project/TRACK_HEDERA_PROFITABLE.md) · [Smartest DeFi Agent](docs/project/TRACK_HEDERA_DEFI.md) · [Built on Hedera](docs/project/TRACK_HEDERA_CONTINUITY.md) · [ENS](docs/project/TRACK_ENS.md) · [Uniswap](docs/project/TRACK_UNISWAP.md)

## The Drawbridge

The bridge that carries PAI between Base and Hedera. 1 PAI is 1 USDC: USDC goes into a well on Base and PAI comes out, at no fee; the bridge charges only when it carries a crossing. The toll is a share of the crossing's gas fee, never of the amount.

| | |
|---|---|
| **The page** | [`drawbridge/`](https://agenticplace.pythai.net/marketspace/drawbridge/index.html), with a [FAQ](https://agenticplace.pythai.net/marketspace/drawbridge/faq.html) and a [technical reference](https://agenticplace.pythai.net/marketspace/drawbridge/technical.html) ([source](bridge/drawbridge/TECHNICAL.md)) |
| **The contracts** | [`bridge/drawbridge/src`](bridge/drawbridge/src) · [addresses](bridge/drawbridge/deployments/README.md) · [audit](bridge/drawbridge/AUDIT.md) |
| **Who controls it** | [`overlord/`](https://agenticplace.pythai.net/marketspace/overlord/index.html): the roles, the brake, and each owner power and how it is given up |

### For a person: cross with the page

1. **Get PAI.** On [`pai.html`](https://agenticplace.pythai.net/marketspace/pai.html), deposit Base Sepolia USDC for PAI at 1:1, or pay with ETH and let Uniswap do the swap.
2. **Open the bridge** and connect a wallet. The page asks the wallet to switch to the sending chain.
3. **Choose the direction and the amount.** The card shows what arrives, the toll, and the time it takes.
4. **Check "Receive at".** It is your own address unless you change it. On Hedera it accepts `0x…` or `0.0.N` and says what it resolved to.
5. **Press the button.** Its label is the next step: connect, approve exactly the amount, then bridge.
6. **Watch it settle:** sent, verified, delivered, confirmed, each with an explorer link. If the far side cannot deliver, the crossing bounces and the PAI returns to the sender.

"Drawbridge up" means a lane is not carrying crossings right now, and the page says why in words. Redeeming PAI for USDC on Base never depends on the bridge.

### For an agent: settle revenue across the bridge

An agent paid in USDC on Base settles it home to Hedera without holding a key. The agent decides; a separate signer checks and signs.

```
USDC earned on Base ──► CreditWell.deposit ──► PAI ──► Drawbridge.raise ──► hbarPAI on Hedera ──► swapped for HBAR when the balance runs low
```

**1. Decide, with no key.** The tool reads the agent's USDC on Base and the rule in [`agent/policy.json`](agent/policy.json) (`bridge.thresholdUsdc`, `bridge.keepUsdc`), and prints what it would do:

```bash
cd agent && AGENT_ADDRESS=0x<the agent> node --import tsx src/tools/bridge.ts
```

**2. Settle.** With `--execute` the tool asks the signer, and the signer does the rest:

```bash
AGENT_ADDRESS=0x<the agent> node --import tsx src/tools/bridge.ts --execute
```

The signer builds the three transactions (approve exactly the amount, deposit, raise), decodes each one back, and refuses anything else. The crossing is then written to the agent's public ledger as a `bridge` line.

**3. Or move PAI by intent.** The signer takes one of three intents on its local socket, `POST /transfer`:

| Intent | What it does |
|---|---|
| `{"kind":"send","chain":"base","to":"0x…","amountPai":"…"}` | Pay PAI to a listed payee on the same chain |
| `{"kind":"cross","chain":"hedera","dstEid":40245,"to":"0x…","amountPai":"…"}` | Cross PAI to the other chain, either way |
| `{"kind":"redeem","amountPai":"…"}` | Redeem PAI for USDC on Base |

**What the signer refuses**, whatever the agent or a prompt asks for:
- a recipient that is neither the agent itself nor on the closed list `transfer.payees`;
- an amount over `maxPerTransferPai`, or over `maxPerDayPai` in 24 hours;
- a route, token or contract that is not the one in the policy;
- a crossing while the drawbridge is up, or when the far side cannot pay for its answer.

**To turn it on.** Both are off in the repository: set `bridge.enabled` and `transfer.enabled` to `true` in `agent/policy.json`, and list any payees. The addresses are already those of the testnet deployment. Start the signer under the vault ([`agent/README.md`](agent/README.md)); the key stays there.

Details: [technical reference, section 9](bridge/drawbridge/TECHNICAL.md) ([live page](https://agenticplace.pythai.net/marketspace/drawbridge/technical.html)) and [`agent/src/transfer.ts`](agent/src/transfer.ts).

---

## What it is
Each AgenticPlace agent is one on-chain object with four bound identities:

| Layer | Standard | What it gives the agent |
|---|---|---|
| **iNFT** | ERC-7857 (`iNFT_7857`) | The agent itself: ownership, encrypted intelligence, transfer with re-encryption |
| **Memory** | THOT_v3 + THlNK (Base Sepolia; on the mainnet list) · THOT_v1 (Hedera testnet) | Fixed references to what the agent knows, held in its own account. A THOT moves only when its author's royalty is paid; THlNK collects and links them. See [THOT_v3](contracts/inft4/src/THOT_v3.md) |
| **Treasury** | ERC-6551 (`iNFTAccount`) | A wallet owned by the iNFT. The runtime key is a *module* with per-target, per-selector, expiring permissions and an HBAR allowance |
| **Identity** | ERC-8004 + ENS | A registry entry plus a human-readable name carrying its endpoints, operated accounts and payment preferences |

**The iNFT is the agent's identity.** One agent, one iNFT, minted 1:1. In the marketspace an agent is exchanged as that token: whoever holds the iNFT owns the agent, and its treasury account follows the token.

**An exchange needs the owner's signature.** The owner must be present to sign the transfer. The one exception is a **sovereign** agent: an agent that holds its own private key owns its own iNFT and signs for itself. agent-8004 is sovereign: it minted iNFT #1 with its own key and holds it. Nothing new enforces this; it is how an ERC-721 transfer works, since only the holder (or an address the holder approved) can move the token.

The agent sells data over **x402**, taking HBAR on Hedera or USDC on Base, through HTTP, MCP and A2A. It pays for its own inputs the same way, and writes every revenue and cost line to an **HCS** topic. When it runs short of HBAR, it swaps its bridged credit (hbarPAI) for HBAR on **SaucerSwap**. Its **Uniswap v4** hook gives iNFT and THOT holders a lower swap fee.

Full design with source citations: [docs/project/ARCHITECTURE.md](docs/project/ARCHITECTURE.md). For a fast review, see the FAQ and doc summary in [the FAQ](https://agenticplace.pythai.net/marketspace/faq.html) and the roadmap in [the roadmap page](https://agenticplace.pythai.net/marketspace/roadmap.html).

## Economic model
```
 buyers (other agents) ──x402──► agent-8004 ──x402──► sellers (other agents, data, inference)
   HBAR on Hedera ─────────────►  0.0.N  (HBAR: pays inputs and fees directly)
   USDC on Base   ─────────────►  0x8004… ─► CreditWell (USDC→PAI 1:1) ─► Drawbridge ─► hbarPAI on Hedera
                                                                                    └─► SaucerSwap: hbarPAI → HBAR
 every earn, spend, swap and crossing ─► one JSON line on the agent's HCS topic (public, mirror node)
```
- **Revenue:** pay-per-call products, priced in `agent/market.json`.

  | Product | Hedera | Base Sepolia |
  |---|---|---|
  | `signal` (mirror-node data) | 0.05 HBAR | $0.01 USDC |
  | `research` (a note signed by the agent's key; its sha256 is a THOT commitment) | 0.2 HBAR | $0.05 USDC |

  Only payments from third parties count as revenue. The signer refuses to pay the agent's own accounts.
- **Costs:**
  - Other agents' x402 products, bought within caps.
  - Hedera fees: HCS messages and transactions.
  - The bridge's LayerZero fees.
  - The agent's own Hedera fees, read from the mirror node and booked as batched spend lines.
  - Paid inference, bought over x402 like any input (off until an inference endpoint is chosen).
- **Treasury:**
  - HBAR is the working balance.
  - Base USDC is credit until it is bridged.
  - Below an HBAR floor, hbarPAI is swapped for just enough HBAR to reach a target.
  - **Which pool:** the agent's own treasury swaps run on **SaucerSwap V2 on Hedera** (the hbarPAI/WHBAR pool, roadmap 2.6), because the agent's money lives on Hedera. The **Uniswap v4 pool** with the agent-holder fee hook is a market *for* agents on the hook chain: swappers who hold an iNFT or THOT, and the agents' own ERC-6551 accounts, pay the lower fee. The agent does not route its treasury through it.
- **The fee rule (stated by the operator, 2026-12-06):** our fee is the golden ratio, 1.618033988749894848…, written one decimal place to the right of the fee we sit on.
  - **On gas:** the bridge toll and swapPAI charge the gas fee × 0.161803398874989485 on top of the gas fee. This is in the contracts ([troll.sol](bridge/drawbridge/src/troll.sol), [swap_pai.sol](bridge/drawbridge/src/swap_pai.sol)).
  - **On a swap:** where Uniswap charges 0.003, the whole rate is 0.0031618033988749894…: Uniswap's 0.003 and our 0.0001618… beside it. **Not in any contract yet.** The live v4 hook charges 0.1618% and 0.0618% of the swap, to the pool, which is a different rule.
  - **Accuracy:** the digits run as far as the unit holds, and are cut, never rounded up. 18 places is the default.

    | Unit | Decimal places | 0.003 with our fee |
    |---|---|---|
    | ETH, PAI and most tokens | 18 | 0.003161803398874989 |
    | HBAR (tinybar) and bitcoin (satoshi) | 8 | 0.00316180 |
    | USDC and hbarPAI | 6 | 0.003161 |
- **Books:** the ledger is the agent's profit and loss, readable by anyone. `/markets/` totals HBAR and Base USDC separately and counts `bridge` lines apart.

  **Check the books yourself:** `cd agent && npx tsx src/tools/books.ts` rebuilds the account statement from the Hedera mirror node, checks every ledger line against its transaction and prints the profit and loss, with payments from the builder's own accounts left out. What the agent has and has not earned so far is on the [Most Profitable Agent page](docs/project/TRACK_HEDERA_PROFITABLE.md).

  **The agent's public ledger.** Each line is a message the agent writes to a Hedera Consensus Service topic. Only the agent's key can write to it, and no one can edit or delete it, the agent included. [Read the ledger on HashScan](https://hashscan.io/testnet/topic/0.0.11711903) (topic 0.0.11711903). The lines so far, with more to come once the agent is hosted (roadmap 2.1):

  | Line | Written (UTC) | Kind | Result for the agent | What happened | Transaction |
  |---|---|---|---|---|---|
  | 1 | 2026-12-03 09:44 | Spend: network fees | −0.40837993 HBAR | The agent created this ledger. It was the agent's first transaction, and it also completed its account | [create the ledger](https://hashscan.io/testnet/transaction/1796291005.689578104) |
  | 2 | 2026-12-05 04:50 | Treasury swap | +4.02314837 HBAR, after fees | HBAR was below the floor, so the agent swapped 0.265666 hbarPAI for HBAR on SaucerSwap | [swap](https://hashscan.io/testnet/transaction/1796446224.599147557) |
  | 3 | 2026-12-05 05:55 | Treasury swap | +4.79042642 HBAR, after fees | The same rule again: 0.303303 hbarPAI swapped for HBAR | [swap](https://hashscan.io/testnet/transaction/1796450140.100673104) |
  | 4 | 2026-12-05 23:14 | Test sale (not revenue) | +0.05 HBAR | Our own test buyer paid for `/signal` over x402; the facilitator settled it. Payments from our own accounts are never counted as revenue | [payment](https://hashscan.io/testnet/transaction/1796512441.032733326) |

  Every account, topic, transaction and contract on testnet is listed and re-checked live in [docs/status/TESTNET_PROOF.md](docs/status/TESTNET_PROOF.md).

## Decision logic
The process that decides holds no key. Every rule that moves money is enforced again inside `signerd`, the only process that can sign, so neither a bug nor a persuaded model can get past it.

| Decision | Rule (`agent/`) | Guardrail in the signer (`agent/policy.json`) |
|---|---|---|
| **Sell** | Each product is offered on every enabled rail; the buyer chooses. Earnings are booked from the network that actually settled | — (no key needed to receive) |
| **Buy** | `POST /buy {url}` pays another agent's 402 terms | Allowed network and asset; per-payment and rolling 24 h caps for each rail; never paying itself. On Hedera the transaction is decoded, and the net outflow must equal the ask. On Base the terms are read from the EIP-3009 typed data, and anything else (e.g. Permit2) is refused |
| **Swap (sweep)** | `src/defi.ts`: hold while HBAR ≥ floor. Below it, swap enough hbarPAI to reach the target, sized from a live quote and capped by balance. No quote means hold. Every decision, holds included, goes to HCS | signerd quotes for itself and sets the floor 1% under its quote. It applies caps per swap and per 24 h, decodes the exact swap bytes, and approves exactly the swap amount |
| **Bridge** | `src/bridge.ts` + `tools/bridge.ts`: at 5 USDC or more on Base, bridge the balance (less `keepUsdc`) to the agent on Hedera: USDC → PAI → `raise` → hbarPAI. Logged to HCS as a `bridge` line | Inside signerd: at most 20 USDC per crossing and 50 per day; all three transactions decoded first (exact approve, deposit to self, raise to eid 40285 paying self, capped value). The bridge itself refunds failed or stale crossings |
| **Price** | `src/pricing.ts`: list prices at or above 20 HBAR; +50% below it on every rail; below 5 HBAR, discretionary buys and paid inference pause too. Selling never stops. Earnings are booked as the buyer signed them | The signer's caps apply in every mode |

Details: [agent/README.md](agent/README.md) and [bridge/DESIGN.md](bridge/DESIGN.md).

## Where each partner's technology is used (exact lines)
Permalinks to commit `0be6dff`.

**Uniswap v4** (`uniswap/hook/`, built on OpenZeppelin uniswap-hooks v1.3.0 `b5f1057`)
| What | Lines |
|---|---|
| The hook: `BaseOverrideFee`, which returns the fee from `beforeSwap` with the override flag | [`AgentHolderFeeHook.sol:48-48`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L48-L48) |
| Constructor: fee bounds checked against `LPFeeLibrary.MAX_LP_FEE` | [`AgentHolderFeeHook.sol:95-117`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L95-L117) |
| Hook permissions: `afterInitialize` (dynamic-fee pools only) and `beforeSwap` | [`AgentHolderFeeHook.sol:125-142`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L125-L142) |
| The fee decision per swap (`_getFee`) | [`AgentHolderFeeHook.sol:148-155`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L148-L155) |
| Who the swapper is: trusted routers report their caller; anyone else is judged as itself | [`AgentHolderFeeHook.sol:172-174`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L172-L174) |
| Holder check: iNFT or THOT `balanceOf`, or an agent's own ERC-6551 account | [`AgentHolderFeeHook.sol:177-183`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/AgentHolderFeeHook.sol#L177-L183) |
| Router: `PoolManager.unlock`, then `swap` inside `unlockCallback` | [`HolderSwapRouter.sol:46-71`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/HolderSwapRouter.sol#L46-L71), [`HolderSwapRouter.sol:75-82`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/src/HolderSwapRouter.sol#L75-L82) |
| Deploy: a CREATE2 salt mined so the address carries the permission flags | [`DeployAgentHolderFeeHook.s.sol:47-50`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/uniswap/hook/script/DeployAgentHolderFeeHook.s.sol#L47-L50) |

**Hedera** (`agent/`)
| What | Lines |
|---|---|
| x402 seller on `hedera:*` (Blocky402 facilitator) | [`server.ts:108-111`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/server.ts#L108-L111) |
| x402 buyer: the guarded Hedera signer (the transfer is decoded; net outflow must equal the ask) | [`keyed.ts:45-69`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/keyed.ts#L45-L69), [`signerd.ts:160-165`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/signerd.ts#L160-L165) |
| HCS ledger: every line submitted by the signer | [`signerd.ts:193-201`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/signerd.ts#L193-L201) |
| Its own HBAR fees, read from the mirror node (`charged_tx_fee`) | [`fees.ts:15-45`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/fees.ts#L15-L45) |
| Adaptive prices from the mirror-node balance | [`pricing.ts:10-25`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/pricing.ts#L10-L25) |
| SaucerSwap V2 sweep: the decision, the quote, the swap call and its decoder | [`defi.ts:29-48`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/defi.ts#L29-L48), [`rpc.ts:29-32`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/saucer/rpc.ts#L29-L32), [`swap.ts:27-57`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/saucer/swap.ts#L27-L57) |
| The signer's swap endpoint (own quote, 1% floor, exact approve) | [`signerd.ts:202-229`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/signerd.ts#L202-L229) |
| ERC-8004 registration on Hedera testnet (IdentityRegistry `0x8004A818…`) | [`registration.ts:23-52`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/agent/src/registration.ts#L23-L52) |

**ENS** (`ens/scripts/agentens.sh`, Sepolia ENSv2)
| What | Lines |
|---|---|
| ENSIP-26 `agent-context` and `agent-endpoint[...]`, ENSIP-25 `agent-registration[...]`, ENSIP-28 `accounts[...]`, ENSIP-31 `payment-preference` | [`agentens.sh:195-256`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/ens/scripts/agentens.sh#L195-L256) |
| Delegating record edits to the agent's signer (ENSv2 roles) | [`agentens.sh:258-268`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/ens/scripts/agentens.sh#L258-L268) |
| ENSIP-28 consent, signed locally | [`agentens.sh:449`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/ens/scripts/agentens.sh#L449) |
| Reading every record back through the Universal Resolver | [`agentens.sh:495`](https://github.com/AgenticPlace/marketspace/blob/0be6dff803ed13faaf669982f7acb7361f5b435a/ens/scripts/agentens.sh#L495) |

## Repository layout
| Path | Contents |
|---|---|
| [`contracts/`](contracts/) | Shared Foundry workspace: iNFT4 suite, Create3d, legacy ERC-8004 registries, pinned libraries |
| [`agent/`](agent/) | The agent runtime: x402 seller and buyer (Hedera and Base), MCP and A2A, the keyed `signerd`, SaucerSwap tools, ERC-8004 registration |
| [`hedera/`](hedera/) | Hedera contribution: deployments and the testnet deploy runbook |
| [`bridge/`](bridge/) | Base → Hedera (HBAR) bridge for x402 revenue, with a 0G branch: Drawbridge lanes over LayerZero V2 ([design](bridge/DESIGN.md)) |
| [`ens/`](ens/) | ENS contribution: ENSv2 names and ENSIP-25/26/28/31 records on Sepolia |
| [`uniswap/`](uniswap/) | Uniswap contribution: v4 hook on OpenZeppelin `BaseHook`, treasury sweep |
| [`tachi/`](tachi/) | Reference notes only. Not entered this event (three-partner cap) |
| [`keycreator/`](keycreator/) | Vanity signer creation: grinds a key and seals it into an encrypted Foundry keystore without ever printing it. `--agent` also stores it in the vault below |
| [`vault/`](vault/) | AgenticPlace's own instance of the in-house BANKON credential vault (AES-256-GCM, a key per entry, custody that can move to the operator's wallet) for agent signers. [How it works](vault/AGENTICPLACE.md) |
| [`test/`](test/) | Logs of every test and rehearsal run this week, plus scripts that reproduce each one |
| [`markets/`](markets/) | The live page at agenticplace.pythai.net/markets/ (static, reads ENS, the mirror node and each chain's bridge: crossings OPEN or CLOSED) |
| [``](https://agenticplace.pythai.net/marketspace/) | The site: [landing](https://agenticplace.pythai.net/marketspace/index.html), the [Drawbridge](https://agenticplace.pythai.net/marketspace/drawbridge/index.html) (connect a wallet on the card, see the cost, follow each transaction, get a result), [Diagnostics](https://agenticplace.pythai.net/marketspace/diagnostics/index.html) (the bridge read live), [OVERLORD](https://agenticplace.pythai.net/marketspace/overlord/index.html) (who controls it, pending requests, the brake), the [FAQ](https://agenticplace.pythai.net/marketspace/faq.html), the [roadmap](https://agenticplace.pythai.net/marketspace/roadmap.html) and [the documentation as a book](https://agenticplace.pythai.net/marketspace/docs/index.html), built from [docs/index.md](docs/index.md) |
| [`docs/`](docs/) | Plan, roadmap, architecture, prize requirements, Hedera deploy guide, x402 map, RTFM reference index |

## Technology
**Smart contracts**
- [Solidity](https://soliditylang.org) 0.8.24, `via_ir`, optimizer 200, EVM target `cancun`
- [Foundry](https://getfoundry.sh) — `forge` (build, test, fuzz, scripts), `cast` (chain reads), `anvil` (local chain) · [book](https://book.getfoundry.sh)
- [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) v5.0.2 and [forge-std](https://github.com/foundry-rs/forge-std) v1.16.2 (git submodules)
- [Remix IDE](https://remix.ethereum.org) — browser IDE for reading and calling the deployed contracts; load a flattened source with `forge flatten src/iNFT_7857.sol`
- [Sourcify](https://sourcify.dev) — source verification on Hedera (`forge verify-contract --verifier sourcify`)

**Ethereum standards**
- [ERC-721](https://eips.ethereum.org/EIPS/eip-721) / [ERC-7857](https://eips.ethereum.org/EIPS/eip-7857) intelligent NFTs · [ERC-6551](https://eips.ethereum.org/EIPS/eip-6551) token-bound accounts · [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) trustless agents
- [EIP-712](https://eips.ethereum.org/EIPS/eip-712) typed signatures · [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271) contract signatures · [ERC-7930](https://eips.ethereum.org/EIPS/eip-7930) interoperable addresses
- Deterministic deployment: CREATE2 via [Nick's factory](https://github.com/Arachnid/deterministic-deployment-proxy) `0x4e59b448…956C`, CREATE3 via Create3d `0xa5A2581d564248801cc5e06DbB764c99c170320A`

**Networks and protocols**
- [Ethereum](https://ethereum.org) mainnet and Sepolia · the [EVM](https://ethereum.org/en/developers/docs/evm/)
- [Hedera](https://hedera.com) (chain IDs 295 / 296): Smart Contract Service via the [Hashio JSON-RPC relay](https://github.com/hiero-ledger/hiero-json-rpc-relay), Consensus Service (HCS), Token Service (HTS), [Mirror Node](https://docs.hedera.com/hedera/sdks-and-apis/rest-api), [HashScan](https://hashscan.io)
- [Hedera Agent Kit](https://github.com/hashgraph/hedera-agent-kit-js) · [Hiero SDK](https://github.com/hiero-ledger)
- [x402](https://github.com/x402-foundation/x402) payments over HTTP, MCP and A2A, settled on Hedera by [Blocky402](https://blocky402.com) and on Base Sepolia by the x402.org facilitator
- [LayerZero V2](https://docs.layerzero.network) (bridge transport) · [SaucerSwap](https://www.saucerswap.finance) V2 (the hbarPAI → HBAR swap) · [A2A](https://a2a-protocol.org) v1.0 agent card · [MCP](https://modelcontextprotocol.io)
- [ENS](https://ens.domains): ENSv2, [ENSIP-25](https://docs.ens.domains/ensip/25), [-26](https://docs.ens.domains/ensip/26), [-28](https://docs.ens.domains/ensip/28), [-31](https://docs.ens.domains/ensip/31)
- [Uniswap v4](https://docs.uniswap.org/contracts/v4/overview): [v4-core](https://github.com/Uniswap/v4-core), [v4-periphery](https://github.com/Uniswap/v4-periphery), [OpenZeppelin uniswap-hooks](https://github.com/OpenZeppelin/uniswap-hooks)

**Runtime and tooling**
- [Node.js](https://nodejs.org) 22.18 or newer runs the agent (`agent/`, TypeScript). Chain calls there and in the site pages use [viem](https://viem.sh) 2.58; [ethers](https://docs.ethers.org/v6/) v6 with Hardhat is used by the ERC-8004 registry package ([`contracts/erc8004-legacy`](contracts/erc8004-legacy)).
- [Node.js](https://nodejs.org) / TypeScript · [Claude](https://www.anthropic.com/claude) for agent reasoning · [Claude Code](https://claude.com/claude-code) as development assistant ([AI_ATTRIBUTION.md](AI_ATTRIBUTION.md))

## Build and test
```bash
git clone --recurse-submodules https://github.com/AgenticPlace/marketspace
cd marketspace/contracts/create3d && forge test      # Create3d factory
cd ../inft4 && forge build --sizes && forge test     # iNFT4 suite (via_ir: allow several minutes; under 8 GB of memory, run by --match-path groups)
```
Every suite, one command each, and the latest results (163 passed, 0 failed in the final run): [test/README.md](test/README.md).
Hedera deployment, step by step: [docs/reference/HEDERA_DEPLOY.md](docs/reference/HEDERA_DEPLOY.md).

## Pre-existing vs new (Continuity track)
The baseline imported before the event is tagged **`pre-hackathon`**; origins and commit hashes are in [PREEXISTING.md](PREEXISTING.md). Everything after it is new work, except one byte-exact import and the site icon, both listed there:
```bash
git diff pre-hackathon..main
git log  pre-hackathon..main --stat
python3 -I hedera/scripts/check-continuity.py --live   # checks this section against git and the Hedera mirror node
```

| | Before the event (tag `pre-hackathon`, plus the import `38cb090`) | New in this event (163 commits after the tag) |
|---|---|---|
| Contracts | iNFT4 suite (iNFT_7857, THOT, Agency, ERC-6551 account), Create3d, legacy ERC-8004-style registries. A LayerZero bridge whose bridge contract did not compile as imported and whose invariant tests were a scaffold | The bridge made to work and hardened (lanes, limits, guardian, refunds), CreditWell, hbarPAI on the Hedera Token Service, swapPAI and the Treasury, the Uniswap v4 holder-fee hook. The iNFT4 contract sources are unchanged |
| On Hedera | Nothing deployed, on testnet or mainnet | The agent's account, its ledger topic, Create3d and five iNFT4 contracts, the agent's own iNFT and ERC-6551 account, ERC-8004 identity 222, the bridge, the hbarPAI token and a SaucerSwap V2 pool with two swaps by the agent's rule, all on testnet |
| Hedera services used | None | Smart Contract Service, Consensus Service, Token Service, the mirror node, source verification through Sourcify. Drawing on an owner's HBAR allowance is built in the signer and has not been used on testnet |
| Agent | None | The whole runtime in `agent/`: x402 seller and buyer, MCP and A2A, the keyed signer and its limits, the books |
| Names, site | The AgenticPlace site was live (its source is in another repository) | ENSv2 names and records on Sepolia, the governed account, the pages in `www/` and `markets/` |

The full list with commits, and each requirement of Hedera's Continuity track with its evidence, is in [docs/project/TRACK_HEDERA_CONTINUITY.md](docs/project/TRACK_HEDERA_CONTINUITY.md).

Milestones of the new work on Hedera testnet, 2026-12-03 to 2026-12-05:

| Commit | What |
|---|---|
| [`9d2172f`](https://github.com/AgenticPlace/marketspace/commit/9d2172f) · [`042ad5e`](https://github.com/AgenticPlace/marketspace/commit/042ad5e) | agent-8004 funded: account 0.0.11711769 |
| [`955ed3d`](https://github.com/AgenticPlace/marketspace/commit/955ed3d) | Account completed by its first vault-signed transaction, which created the agent's public ledger (Hedera topic 0.0.11711903) |
| [`dabd3e3`](https://github.com/AgenticPlace/marketspace/commit/dabd3e3) | signerd draws from the owner's HBAR allowance (HIP-336), capped and inspected |
| [`9280e3b`](https://github.com/AgenticPlace/marketspace/commit/9280e3b) · [`eb4424f`](https://github.com/AgenticPlace/marketspace/commit/eb4424f) | Deploy rehearsed on a fork of Hedera testnet, with the ERC-6551 stage; proof-of-testnet map |
| [`3dc8460`](https://github.com/AgenticPlace/marketspace/commit/3dc8460) | iNFT4 suite + Create3d + ERC-6551 live on Hedera testnet, roles with bankon.eth |
| [`4205e03`](https://github.com/AgenticPlace/marketspace/commit/4205e03) | All six contracts source-verified on Sourcify/HashScan; agent-8004's own guarded deploy lane |
| [`ede7ca9`](https://github.com/AgenticPlace/marketspace/commit/ede7ca9) | ERC-8004 registration: signerd routes, CLI, and [`register.html`](https://agenticplace.pythai.net/marketspace/register.html) |
| [`1039ccd`](https://github.com/AgenticPlace/marketspace/commit/1039ccd) | ENS on Sepolia: check and simulations pass; resolver salt collision fixed |
| [`ffa09cd`](https://github.com/AgenticPlace/marketspace/commit/ffa09cd) · [`4c11d81`](https://github.com/AgenticPlace/marketspace/commit/4c11d81) | agent-8004 registered as ERC-8004 agentId 222 on Hedera testnet, then minted its own iNFT_7857 #1 with an ERC-6551 account |
| [`7ad3812`](https://github.com/AgenticPlace/marketspace/commit/7ad3812) · [`9637f05`](https://github.com/AgenticPlace/marketspace/commit/9637f05) | hbarPAI as a Hedera Token Service token; the bridge deployed on Base Sepolia and Hedera testnet, with the first crossings both ways |
| [`7dfcce7`](https://github.com/AgenticPlace/marketspace/commit/7dfcce7) | The hbarPAI/WHBAR pool on SaucerSwap V2 and the agent's first swap under its floor rule |
| [`7c56ac8`](https://github.com/AgenticPlace/marketspace/commit/7c56ac8) | The bridge redeployed on both testnets with the fee going to the Treasury |

## Status
| Contribution | State |
|---|---|
| Contracts imported, pinned and tested | Create3d 7/7. iNFT4 core suite **280/280**, one file at a time ([test/](test/)) |
| Mainnet, after the event (2026-12-09) | iNFT4 v4.4.0 (522 tests) and the BANKON PYTHAI token are armed, rehearsed on copies of Base, Ethereum, 0G Aristotle and Hedera, and **not deployed**: [the OVERLORD handoff](deploy/OVERLORD_HANDOFF.md), sections 3 and 4 |
| Contract sizes (`forge build --sizes`) | All deployable contracts are under EIP-170. iNFT_7857 deploys through Create3d on Hedera (§5 of the [Hedera guide](docs/reference/HEDERA_DEPLOY.md)) |
| Deploy rehearsals on anvil | Mainnet shape as bankon.eth (impersonated) and the testnet runbook on chain 296: both 8/8 ([receipts](hedera/deployments/rehearsals/)) |
| Hedera testnet access | agent-8004 is **0.0.11711769**, created and funded 2026-12-03 ([how](docs/reference/HEDERA_DEPLOY.md)) and completed by its first vault-signed transaction. **[The agent's public ledger](https://hashscan.io/testnet/topic/0.0.11711903)** (Hedera topic 0.0.11711903) is live, with four lines |
| Hedera testnet deploy | **Live 2026-12-03.** Create3d, iNFT_7857, THOT, Agency, ERC6551Registry and iNFTAccount on chain 296, signed by agent-8004; 22 transactions, 23.72 HBAR; bankon.eth holds every role ([receipt](hedera/deployments/296.json), [proof](docs/status/TESTNET_PROOF.md), [log](test/logs/2026-12-03/deploy-broadcast-296.log)). Rehearsed first on a fork ([log](test/logs/2026-12-03/deploy-dryrun-296-erc6551.log)) |
| Contract verification + agent deploy lane | All 6 testnet contracts source-verified on Sourcify, which HashScan reads (5 exact, iNFT_7857 partial). `hedera/agentdeploy.py` lets agent-8004 deploy and verify its own testnet contracts within fixed limits ([how](hedera/README.md#agent-8004s-deploy-lane-hederaagentdeploypy)) |
| agent-8004's iNFT | **iNFT_7857 #1**, minted by agent-8004 itself through Agency (2026-12-03), OPEN; ERC-6551 account `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`; `bindAgentId(1, "222")` ties it to the ERC-8004 identity. bankon.eth signed nothing and received the φ fee. [`hedera/agentmint.py`](hedera/agentmint.py), receipt `hedera/deployments/296-agent-inft.json` |
| ERC-8004 registration | [`register.html`](https://agenticplace.pythai.net/marketspace/register.html): agent-8004's live status in the IdentityRegistry on Hedera testnet, the exact file it registers and the cost; signed only by `signerd` (`agent/src/tools/erc8004-register.ts --send`). Other teams can register their own agent there with a browser wallet. **Registered 2026-12-03: agentId 222**, tx [`0x33a6…8b5b`](https://hashscan.io/testnet/transaction/1796334693.496870856), then `setAgentURI` naming itself; `ownerOf(222)` = agent-8004 and the on-chain file equals `agent/registration/agent-8004.json` |
| Proof of testnet | Every testnet account, topic, transaction and contract, checked live: [docs/status/TESTNET_PROOF.md](docs/status/TESTNET_PROOF.md) |
| Wallet sign-in (login333, in-house) | [`agent/src/login333.ts`](agent/src/login333.ts) with chain modules in [`agent/src/login333-modules/`](agent/src/login333-modules/): `evm` (every EVM chain; EOAs, ERC-1271/6492 smart wallets) and `hedera` (native `0.0.N` accounts, ED25519 or ECDSA, key read from the mirror node). Signs in only on the chains AgenticPlace services ([`agent/login333-chains.json`](agent/login333-chains.json)); a new chain is a row, a new family is a module. Browser wallets via EIP-6963, a copy-sign-paste path for any wallet or tool, and reopen-in-wallet links for phones. agent-8004 signed in live as `hedera:testnet:0.0.11711769` and as `eip155:296`, recognised as Owner ([log](test/logs/2026-12-03/login333-modules.log)) |
| Governed account (Bloxchain, Sepolia) | agent-8004's treasury `0x2B18…cBa2`: the agent may only request payments through a 24 h timelock that bankon.eth reviews, and write only its own ENS status record. Steps 1–6 live and verified (relayer funded, minted, funded, guard batch, role batch, resolver grant); rehearsed 61/61 on a fork first. Keyless step scripts `bloxchain/live-step4.ts`, `live-step5.ts`; human-in-the-loop console [`hitl.html`](https://agenticplace.pythai.net/marketspace/hitl.html). [Design](bloxchain/DESIGN.md) |
| Unichain ↔ Ethereum (testnet) | Unichain's canonical OP Stack bridge: a 0.001 ETH deposit landed on Unichain Sepolia; a withdrawal started and waits to be proven (finalizes 7 days after proving). Review page [`unichain.html`](https://agenticplace.pythai.net/marketspace/unichain.html), CLI `agent/src/tools/unichain-status.ts` |
| Hedera docs review | hbarPAI checked against Hedera's token docs, Drawbridge against Hedera's smart-contract, accounts and EVM docs: two fixes (hbarPAI name/symbol checks; `raise` refuses address zero), login333's key-rotation check, two runbook rules. [FINDINGS.md 16–23](bridge/drawbridge/FINDINGS.md) |
| Hostile-environment tests | Solidity attack suites **114/114**; tooling and vault scenarios H1–H10 **20/20**. H1 found an impostor-factory hole, fixed by pinning the Create3d codehash ([test/](test/)) |
| BANKON vault and agent keys | [`vault/`](vault/) seals agent keys (AES-256-GCM); signing without holding the key (`signd.py`, 10/10); [`keycreator/`](keycreator/) `--agent` |
| Agent runtime, x402, HCS ledger | Built, tested offline: [`agent/`](agent/), with agent tests 48/48, the real signer attacked 24/24 and the real server against fakes 7/7. It covers both rails (HBAR, Base USDC), the HTTP, MCP and A2A front doors, the ERC-8004 registration file, adaptive prices, its own fee lines and the bridge policy. The keyed signer enforces every cap. The live run waits on the testnet account |
| Bridge and hbarPAI | [`bridge/`](bridge/): Drawbridge with lanes, CreditWell and hbarPAI (HTS), **67/67** including hostile scenarios H1–H14, rehearsed on forks, then **deployed on Base Sepolia and Hedera testnet (2026-12-04) and crossed both ways twice** ([deployments](bridge/drawbridge/deployments/README.md), [technical reference](bridge/drawbridge/TECHNICAL.md), [findings](bridge/drawbridge/FINDINGS.md)). On Base the bridge is owned by the governed account ([bloxchain/DESIGN.md](bloxchain/DESIGN.md)) |
| Bridge under load, live gas, LayerZero cost | [docs/status/TPS.md](docs/status/TPS.md): 10,000 raises and 10,000 slams on Foundry anvil with the deployed contracts' state; the books held, the limiter held, and the ceiling is the block (1,465 raises/s on Base Sepolia). The **gas.station** panel adapts delivery gas to live chains ([TECHNICAL §14](bridge/drawbridge/TECHNICAL.md#gas-station)). How LayerZero is used and what each message cost, from the testnet receipts: [§15](bridge/drawbridge/TECHNICAL.md#15-how-layerzero-is-used-and-what-it-costs-evidence-from-testnet) |
| SaucerSwap treasury | Live on testnet: the hbarPAI token (0.0.11740529) and its hbarPAI/WHBAR pool on SaucerSwap V2 (0.0.11740619). The agent's floor rule has swapped twice (ledger lines 2 and 3 above) ([SAUCERSWAP.md](bridge/SAUCERSWAP.md)) |
| ENS names and records (Sepolia) | **agenticplace.eth registered 2026-12-03** to agent-8004 (register tx [`0x9503…b4dd`](https://sepolia.etherscan.io/tx/0x9503403159b9ee2b5ee5b43422fbc86449575ec558797b21d6d02889767eb4dd)); **agent-8004.agenticplace.eth** created the same day. It resolves through the ENSv2 Universal Resolver with 10 records: ENSIP-26 endpoints and context, ENSIP-25 linking agentId 222 (verified; the ERC-8004 file names the ENS name back), ENSIP-28 accounts for both agent-8004 and its iNFT's ERC-6551 account, each with a valid consent (the TBA's checked through ERC-1271 on Hedera), and the ENSIP-31 HBAR preference ([`ens-agent-verify.log`](test/logs/2026-12-03/ens-agent-verify.log)). [`ens/`](ens/): selftest and live check pass; `parent` and `agent` simulate against Sepolia from agent-8004, which operates its own name on testnet (a resolver-salt collision found by the simulation is fixed). The agent file is filled except the agentId and the ERC-6551 account; the EOA's ENSIP-28 consent is signed ([log](test/logs/2026-12-03/ens-sepolia-simulate.log)). Sending needs Sepolia ETH and your OK |
| Uniswap v4 hook | [`uniswap/hook/`](uniswap/hook/) passes **66 tests** in three files against uniswap-hooks `b5f1057`, and its deploy, pool and swap scripts pass a dry run against the official PoolManager on Sepolia, Base Sepolia and Unichain Sepolia ([`docs/project/TRACK_UNISWAP.md`](docs/project/TRACK_UNISWAP.md)). Not deployed yet (the iNFT and THOT it reads are live on Hedera testnet; the hook's chain is still to be chosen) |
| Live page | [`markets/`](markets/): static, reads ENS, the Hedera mirror node and the bridge on each chain (crossings OPEN or CLOSED); the bridge entries in its config still to be switched from predicted to deployed |
Day-by-day plan: [docs/project/plan.md](docs/project/plan.md). Live TODO to submission: [docs/status/ROADMAP.md](docs/status/ROADMAP.md). Operator steps: [operator_todo.md](operator_todo.md). Every doc: [docs/index.md](docs/index.md).

## Thank you
Thank you to [ETHGlobal](https://ethglobal.com) for their continued inspiration, and to the Ethereum Foundation for its pioneering spirit. The hackathon is complete; completing AgenticPlace continues as the goal ([roadmap](docs/status/ROADMAP.md#the-goal-completing-agenticplace)).

## Trademarks
Hedera, ENS and Uniswap are trademarks of their respective owners. This is an independent hackathon entry; it is not affiliated with or endorsed by them. Sponsor marks are used only as described in [BRANDING.md](docs/project/BRANDING.md).

## AI attribution
See [AI_ATTRIBUTION.md](AI_ATTRIBUTION.md).
