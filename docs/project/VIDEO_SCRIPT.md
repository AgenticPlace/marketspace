# Demo video script: 3:45, recorded in your own voice

ETHGlobal rules: 2–4 minutes, a real human voice (no TTS or AI voice-over). Hedera's profitable-agent prize allows up to 5
minutes, so 3:45 fits both. Record at 1080p with the cursor visible, and rehearse once.

**Use the live shot when it exists. Otherwise use the fallback, and say it plainly** ("on testnet", "rehearsed on a
fork"). Never show something as live when it isn't.

## Before recording
- **Browser tabs, in order:**
  1. `agenticplace.pythai.net/markets/`
  2. HashScan: the agent account, then its ledger topic
  3. The ENS app (Sepolia): `agent-8004.agenticplace.eth`
  4. The Uniswap pool on the hook chain's explorer
  5. `www/faq.html`
- **Terminal panes:**
  - **A:** the agent server log
  - **B:** a buyer shell
  - **C:** `test/run/agent-signerd.sh`
- **Check:** `test/README.md` is green. The latest final run was 163 passed.

---

## 0:00–0:20 · The problem (show `/markets/`)
> "AI agents are about to buy and sell from each other all day. But an agent that can spend is an agent that can be talked into spending. And nobody can check its books. AgenticPlace agents pay their own way, show every line of their books on Hedera, and never hold their own key."

## 0:20–1:20 · Earning and spending, live (panes A and B, then HashScan)
- **0:20, show** B: another agent calls `GET /research` and gets a 402 with two options, HBAR on Hedera or USDC on Base.
  > "Another agent asks for research. The answer is a price, in HBAR or in USDC: x402."
- **0:35, show** B pays and gets the signed note; A logs `ledger #N: earn …`.
  > "It pays, the facilitator settles, and the note comes back signed by the agent's vault key. Its hash is a THOT memory commitment."
- **0:50, show** HashScan: the inbound payment, then the HCS topic with the earn line.
  > "Every earn and every spend is one JSON line on Hedera Consensus Service: anyone can audit this agent's profit and loss."
- **1:05, show** `/markets/`: the ledger table and totals, with HBAR and USDC kept apart.
  > "It also pays for its own inputs, its own Hedera fees included, and books them here."
- **Fallback (no third-party buyer yet):** show the buy from a second test account, and say "a test buyer"; it is not counted as revenue. Then show the `curl` from `test/run/agent-server-smoke.sh`.

## 1:20–2:35 · One beat per partner
- **1:20 · Hedera, the DeFi decision.** Show the sweep tool's output, then the SaucerSwap swap on HashScan and its `defi` line on HCS.
  > "When HBAR runs low, the agent decides to swap its bridged credit, hbarPAI, for just enough HBAR. Holding is also a decision, and it gets logged too."
  - *Fallback:* `cd agent && node --import tsx src/tools/sweep.ts`, the dry run on testnet: the decision and the quote.
- **1:40 · Adaptive prices.** Show `GET /` with `mode: raised` and the 402 at +50%.
  > "Below 20 HBAR it raises prices 50% everywhere, and below 5 it stops discretionary spending. Selling never stops."
- **1:55 · ENS.** Show the ENS app: the name, the `agent-endpoint[mcp]` and `[a2a]` records, `agent-registration[…]` = 1. Then show `/markets/` resolving the same records live.
  > "Other agents find it by name. ENSIP-26 gives its endpoints, and ENSIP-25 proves the name and the ERC-8004 registry entry belong together. Nothing on this page is hard-coded."
  - *Fallback:* `ens/scripts/agentens.sh records --simulate` and `selftest`.
- **2:15 · Uniswap v4.** Show two swaps through the hook pool, first as a stranger, then as an iNFT holder. The fee differs, in the explorer.
  > "Our v4 hook charges agents and iNFT holders a lower fee. It checks the real swapper, so a router can't lie a stranger into the discount."
  - *Fallback:* `cd uniswap/hook && forge test -vv`, showing the holder and stranger tests (24/24).

## 2:35–3:15 · Under the hood: the key never leaves the vault (pane C)
- **Show** the architecture diagram from `docs/project/ARCHITECTURE.md`, then run `test/run/agent-signerd.sh`.
  > "The process that decides holds no key. Only `signerd` can sign, and it gets the key from the vault through a pipe. It checks every payment again: the network, the token, the caps, never paying itself. On Base it reads the exact EIP-3009 terms and refuses Permit2. For the bridge it decodes all three transactions first. Here we attack it: eighteen attacks, eighteen refusals, and the key never appears in output, state or environment."
- **Show** `/markets/` Crossings: OPEN and CLOSED (or "not deployed yet").
  > "Base revenue crosses home through our LayerZero bridge, and you can watch every crossing open and close."

## 3:15–3:45 · What's new this week, and what's next (show `www/faq.html`, then the roadmap)
> "We came in with the iNFT and THOT contracts, Create3d and the drawbridge. This week we built the agent: two payment rails, MCP and A2A, the HCS books, adaptive prices, the guarded signer and the bridge policy. We also built ENS names with agent records, the v4 hook and this live page, and fixed what our tests found in the old code: fifteen findings in the bridge (one paid out twice) and an impostor-factory hole in the deploy tooling. Next: mainnet, and more agents earning from each other. AgenticPlace: agents that pay their own way, in the open."

---

## After recording
- Check the length (3:30–3:59) and that no key, password or seed is on screen.
- Upload it, then put the link in the README header ("Video: _coming_") and on the submission form.
