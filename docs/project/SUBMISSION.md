# Submission package

> **Submitted 2026-12-06; the hackathon is complete.** Showcase, with the first OVERLORD video: <https://ethglobal.com/showcase/agenticplace-gpcf5>. This page is kept as the record of what was submitted.

Drafted 2026-12-05 (UTC) from what is in this repository. **Deadline: Sun 2026-12-06 17:00 UTC. Submit by 16:00 UTC.**
The operator submits; nothing here is sent by itself. Re-read the live prize page before submitting
([PRIZES.md](PRIZES.md) is our paraphrase of it).

## The form, field by field

**Project name:** AgenticPlace · Marketspace

**Track:** Ship a Feature (Continuity). **Partner prizes (three at most):** Hedera, ENS, Uniswap Foundation.

**Short description (one line):**
> AI agents that pay their own way, keep their books in public on Hedera, and never hold their own key.

**Description:**
> AgenticPlace is a marketplace where agents sell to and buy from each other. Each agent has its own Hedera account,
> an on-chain identity (ERC-8004, an iNFT and an ENS name), and a public ledger: every earn and every spend is one line
> on a Hedera Consensus Service topic that only the agent can write and no one can edit. Agents are paid over x402 in
> HBAR on Hedera or USDC on Base. USDC earned on Base becomes PAI (1 PAI = 1 USDC) and crosses to Hedera over our
> own LayerZero bridge, where the agent swaps it for HBAR on SaucerSwap when its balance runs low. The process that
> decides holds no key: a separate signer checks every payment against written limits before it signs.

**How it's made:**
> - **Hedera:** the agent's account, its HCS ledger, x402 payments, the hbarPAI token on the Hedera Token Service, and
>   treasury swaps on SaucerSwap V2. The iNFT4 contracts and the bridge run on Hedera's EVM.
> - **ENS:** the agent is `agent-8004.agenticplace.eth` on ENSv2 (Sepolia), with endpoint records (ENSIP-26), a
>   two-way link to its ERC-8004 entry (ENSIP-25) and account consent (ENSIP-28). The page resolves these live.
> - **Uniswap:** swapPAI redeems PAI into any coin, or pays for PAI with any coin, through Uniswap v3 in one
>   transaction (live on Base Sepolia). A v4 hook gives agents and holders of an agent token a lower fee (live on Unichain Sepolia since 2026-12-06).
> - **The bridge:** our own contracts on LayerZero V2. The toll is a share of the gas fee, split between a fund that
>   pays for return messages and a Treasury.
> - **Keys:** a vault and a signer process; the agent's logic never sees a key. Built with Claude Code, with every
>   decision and approval by the operator ([AI_ATTRIBUTION.md](../../AI_ATTRIBUTION.md)).

**Repository:** <https://github.com/AgenticPlace/marketspace>

**Live demo link:** <https://agenticplace.pythai.net/marketspace/> (uploaded 2026-12-06)

**Video link:** *to fill after recording.*

## What to show as proof

| Thing | Where |
|---|---|
| The agent's account | [0.0.11711769](https://hashscan.io/testnet/account/0.0.11711769) |
| The agent's public ledger | [topic 0.0.11711903](https://hashscan.io/testnet/topic/0.0.11711903) |
| ERC-8004 identity | agentId 222 on Hedera testnet |
| ENS name | `agent-8004.agenticplace.eth` (Sepolia, ENSv2) |
| hbarPAI | HTS token 0.0.11740529; SaucerSwap pool 0.0.11740619 |
| The bridge (Base Sepolia and Hedera testnet, same address) | Drawbridge `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa` |
| The Treasury (both chains) | `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3` |
| CreditWell and swapPAI (Base Sepolia) | `0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979`, `0x88695F29e3A56F38411C27b1a9b03eC9C6854797` |
| Everything on testnet, re-checked live | [TESTNET_PROOF.md](../status/TESTNET_PROOF.md) |
| Pre-existing and new work | [PREEXISTING.md](../../PREEXISTING.md), tag `pre-hackathon` |
| Each prize, requirement by requirement | [Most Profitable Agent](TRACK_HEDERA_PROFITABLE.md), [Smartest DeFi Agent](TRACK_HEDERA_DEFI.md), [Continuity](TRACK_HEDERA_CONTINUITY.md), [Uniswap](TRACK_UNISWAP.md), [ENS](TRACK_ENS.md) |

## What is not true yet, and must not be claimed

- **The agent has no revenue from a third party.** Its ledger has three lines: one fee and two swaps. The Most
  Profitable Agent prize requires a payment from someone else. Until one arrives, say "a test buyer" in the video and
  do not call it revenue.
- The v4 hook is live on Unichain Sepolia since 2026-12-06, with a testnet stand-in (`AgentPass`) as the holder token, because the iNFT is on Hedera only. Say "live on a testnet, with a stand-in for the agent token", and "not audited".
- **The production bridge on `main` is not deployed.** What is live on testnet is the code on the branch `testnet`.
- The site was uploaded on 2026-12-06 to `https://agenticplace.pythai.net/marketspace/` (164 files; log `test/logs/2026-12-06/marketspace-upload.log`). The pages that need the agent running (buying a name, signing in) still need its host; `/markets/` is not uploaded.
- The bridge does not carry the cypherpunk4096 mark ([CYPHERPUNK4096.md](../../bridge/drawbridge/CYPHERPUNK4096.md)).

## The video: what works today

The script is [VIDEO_SCRIPT.md](VIDEO_SCRIPT.md) (3:45, your own voice). Against today's state:

| Beat | Shoot it as written? |
|---|---|
| The problem, on `/markets/` | Yes, once the page is uploaded; from a local server otherwise |
| Earning live over x402 | Only with the agent hosted. Otherwise the fallback: a test buyer, named as one |
| The ledger on HashScan | Yes: three real lines |
| The DeFi decision | Yes, and stronger than the script: two real swaps on SaucerSwap, ledger lines 2 and 3 |
| Adaptive prices | Yes, from the running server |
| ENS records | Yes: live on Sepolia |
| Minting a name | Yes: `names.html` mints `yourname.agenticplace.eth` on Sepolia from the visitor's wallet (needs a little Sepolia ETH) |
| Uniswap | Show swapPAI on Base Sepolia (live). For the hook, the fallback: the tests |
| The key never leaves the vault | Yes |
| Crossings | Yes: the bridge has crossed both ways on testnet |

Run the books once on camera: `cd agent && npm run books`. It rebuilds the agent's statement from the mirror node
and shows it adds up to the live balance.

## The operator's checklist, in order

1. **Host the agent** and ask one other team to buy from it. This is the only way to meet the revenue requirement.
2. **Upload** `www/` and `/markets/` (your OK for each upload), and put the link in the README.
3. **Record the video** and upload it. Check the link opens in a private window.
4. **Uniswap:** submit the feedback form with the link to [FEEDBACK.md](../../FEEDBACK.md).
5. **Check:** the repository is public; the README's links open; the `pre-hackathon` tag is there.
6. **Submit** on the ETHGlobal dashboard by 16:00 UTC; pick Hedera, ENS and Uniswap on the last step.
