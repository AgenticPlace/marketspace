# markets/: the agent page

A static page that shows each AgenticPlace agent: its ENS name and records, its ERC-8004 identity, its balances, its books on a Hedera Consensus Service topic, the project's contracts, and the crossings of the Drawbridge. It is the ENS track's required live demo link and the visible half of the Hedera ledger.

**Where it is served.** The agent's ENS record `agent-endpoint[web]` points at `https://agenticplace.pythai.net/markets/`. As of 2026-12-05 the page has not been uploaded (ROADMAP 3.4); the upload is an operator step, described at the end of this file. Every link the page makes to its own files (`style.css`, `app.js`, `config.json`) and to its parent (`../`) is relative, so it works unchanged in any folder, for example `/markets/` or `/marketspace/markets/`. The page carries no canonical URL for the same reason.

Each AgenticPlace agent is an ENS name, an iNFT_7857 token, an ERC-8004 agentId on Hedera testnet and an ERC-6551 account. The page reads all of it **live, in the visitor's browser**. `config.json` holds only names, ids and addresses. Any address there that begins with `TODO` is shown as **not yet deployed**, and the page never guesses.

Zero dependencies, no build step, no CDN, no webfonts, no telemetry. `app.js` is a classic script (an IIFE), not `type="module"`, because Chromium refuses module scripts from `file://`.

| File | What it is |
|---|---|
| `index.html` | Semantic page: agents, contracts, crossings, lookup form, how it works, trademark statement |
| `app.js` | Readers (ENS, mirror node, JSON-RPC), a hand-written keccak-256 for namehash and event topics, rendering with `textContent` only |
| `style.css` | Light and dark themes via `prefers-color-scheme`, focus rings, at least 4.5:1 text contrast |
| `config.json` | Networks, ENS namespace, contract addresses, agents, bridges. The only file to edit |
| `test/markets.test.cjs` | Offline tests: the config against the deployment records, the ledger lines, and the whole page rendered into a small test document |

## What is true today (2026-12-05, read on chain through the page's own readers)

- `agenticplace.eth` and `agent-8004.agenticplace.eth` are registered on Sepolia. The agent's name resolves to `0x8004…C9F0`, carries `agent-context` and the three `agent-endpoint[…]` records, and its ENSIP-25 record for ERC-8004 agentId 222 on Hedera testnet is `1`.
- All 21 Hedera testnet and Base Sepolia addresses in `config.json` have code. They are the ones recorded in `testnet/proof.json`; the bridge stack is the second deployment in `bridge/drawbridge/deployments/testnet.json`.
- The Drawbridge has one crossing from each chain, both landed and confirmed. It is not deployed on 0G Galileo: the page finds no code there and says so.
- The agent's topic `0.0.11711903` holds three lines: one `spend` (fees) and two `defi.swap`. There is no `earn` line yet, so the page shows earned 0.
- The Uniswap v4 hook (`uniswap/hook`) is not deployed on any network, so there is no hook pool to show. Its row in the contracts table says "not yet deployed".

## What it reads
| Source | Endpoint (from `config.json`) | What it reads |
|---|---|---|
| ENS on Sepolia | `https://ethereum-sepolia-rpc.publicnode.com` | `eth_call` to the Universal Resolver proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`: `resolve(dnsEncode(name), addr(node))` and `resolve(…, text(node, key))` for `agent-context`, `agent-endpoint[mcp\|a2a\|web]` (ENSIP-26). When the agent has an ERC-8004 id it also reads `agent-registration[<ERC-7930 registry>][<agentId>]` (ENSIP-25) |
| Hedera mirror node | `https://testnet.mirrornode.hedera.com/api/v1` | `/accounts/{id}` gives the balance in tinybars. `/topics/{id}` checks that the topic exists and reads its memo and submit key. `/topics/{id}/messages?order=desc&limit=100` pages through up to `ledger.maxMessages`. `/transactions/{id}` gives a payment's consensus timestamp for its HashScan link |
| Hedera JSON-RPC | `https://testnet.hashio.io/api` | `eth_getCode` for every configured contract. ERC-8004 IdentityRegistry `ownerOf`, `tokenURI`, `getAgentWallet`. iNFT_7857 `ownerOf`, `getAgentId`. Drawbridge events and views |
| Base Sepolia JSON-RPC | `https://base-sepolia-rpc.publicnode.com` | `eth_getCode` for the Base contracts. Drawbridge events and views |
| 0G Galileo JSON-RPC | `https://evmrpc-testnet.0g.ai` | `eth_getCode` at the Drawbridge address, which is empty today |

All five endpoints answered with `access-control-allow-origin: *` when they were checked on 2026-12-05. The page sends them read-only requests and nothing else.

**Explorer links.** HashScan names its pages `contract`, `account`, `token`, `topic` and `transaction`; the EVM explorers use `address` and `tx`. HashScan opens a transaction by its consensus timestamp or its hash, not by its transaction id. So:
- An HCS message links to `hashscan.io/testnet/transaction/<the message's consensus timestamp>`.
- A payment's transaction id (`0.0.N@sss.nnn`) is first looked up on the mirror node, and the link uses the consensus timestamp it returns. If the mirror node does not return the transaction, the id is shown as text with no link.
- A Base payment hash links to the Base Sepolia explorer, and so does a Base counterparty.

**Where the Universal Resolver address comes from:**
- The address is the `UpgradableUniversalResolverProxy` in the Sepolia (ENSv2) table of docs.ens.domains/learn/deployments (mirror: `~/ethglobal-refs/docs/docs.ens.domains/learn/deployments.txt`), and also `ensdomains/contracts-v2/contracts/deployments/sepolia/UpgradableUniversalResolverProxy.json`.
- It was checked read-only on 2026-12-02. `cast code` returns code, and its EIP-1967 slot points at `ManagedUniversalResolverProxy 0x6d80F217…`, which is also listed in the docs.
- The proxy is used because the docs and the two deployment artifacts name three different `UniversalResolverV2` implementations (`0x24e1…`, `0x2f8a…`, `0x85ed…`), while the proxy address is the same everywhere.

**Four answers, never collapsed:** a value; *not set* (the chain says so); an error with its reason (for example "not registered: the Universal Resolver found no resolver", decoded from `ResolverNotFound(bytes)`); or *unreachable* (no node answered, which is not a verdict).

**Normalisation:** names are lower-cased and NFC-normalised. Full ENSIP-15 needs large tables, so a non-ASCII name is flagged on the card rather than silently trusted.

## The ledger line format (what the agent writes to HCS)
One HCS message per line of the books, UTF-8 JSON. A money line looks like this:
```json
{"kind":"earn","amount":"250000000","counterparty":"0.0.12345","tx":"0.0.12345@1765000000.123456789","thot":"0x…32-byte commitment…"}
```
- **`kind`:**
  - `earn` and `spend` are revenue and cost. They are the only lines added to the totals.
  - `test` is a payment from one of the builder's own accounts. An `earn` line whose counterparty is in `builderAccounts` is shown as `test` too, whatever it says.
  - `fund` is the owner topping the agent up from an allowance. It is counted apart.
  - `bridge` moves the agent's own money between chains (Base USDC to hbarPAI on Hedera). It is counted apart, as neither revenue nor cost.
  - `defi.swap` is the agent changing its own hbarPAI into HBAR on the SaucerSwap pool. It carries `amountIn` (hbarPAI, 6-decimal units), `minOut` (the least HBAR the swap could pay, in tinybars), `transactionId` and `reason`, and no `amount`. It is counted apart.
  - `defi.decision` or `decision` records a verdict with its `action` and `reason`. It moves no money.
- **`asset`:** `0.0.0` (HBAR, the default when absent) or `eip155:84532/0x036C…CF7e` (Base Sepolia USDC). Lines in any other asset are listed but never totalled.
- **`amount`:** whole smallest units, as a decimal string (or a safe integer). For HBAR that is tinybars (1 ℏ is 10⁸ tinybars); for USDC it is 6-decimal units. HBAR and USDC are totalled separately.
- **`rail`:** `hedera` or `base`.
- **`resource`:** what was sold or bought. `hedera:fees` marks the agent's own batched Hedera fees.
- **`counterparty`:** a `0.0.N` id or a `0x` address.
- **`tx`:** the payment's Hedera transaction id, in `@` or `-` form, or a Base transaction hash.
- **`thot`:** the THOT memory commitment.
- **Aliases accepted:** `txId` and `thotCommitment`.

Anything else is listed as "not a ledger line" and not counted. Totals are shown only when there is at least one valid line.

**Create the topic with a submit key** (the agent's key). The page warns when a topic has none, because anyone could then write lines to it.

## Crossings
`config.json` lists the Drawbridge on each chain under `bridges` (Base Sepolia, LayerZero endpoint id 40245; Hedera testnet, 40285; 0G Galileo, 40428). For each one, the page:
- Checks there is code at the address. If there is none, it says so. The bridge on Base Sepolia and Hedera testnet is the second deployment, of 2026-12-05; `fromBlock` is the Drawbridge's deploy block on each chain.
- Reads `GateOpened`, `GateClosed`, `Slammed` and `ReclaimRequested` from `fromBlock`, or from the newest 200,000 blocks when `fromBlock` is older than that, in ranges of 20,000. Each range is its own request: Hashio refuses `eth_getLogs` inside a batch. On chains with two-second blocks, 200,000 blocks is between four and five days, so an older crossing leaves the list; set `maxChunks` on a bridge to read further back.
- Reads `crossings(id)` for each crossing with no closing event, and the destination's `landed(id)`.

| State | Meaning |
|---|---|
| **OPEN**, in flight | Burnt on the source, not yet confirmed |
| **OPEN**, late | Past `RECLAIM_DELAY` (30 days): anyone may call `slam()`, and the destination's answer closes it |
| **CLOSED**, landed | Minted on the destination and confirmed back (`GateClosed`) |
| **CLOSED**, refunded | The destination refused or cancelled it; refunded at the source (`Slammed`) |

Amounts are PAI in 18 decimals on every chain, as the Drawbridge records them. Base Sepolia is read through PublicNode, because `sepolia.base.org` limits `eth_getLogs` to 200 blocks.

## Tests
```sh
node --check markets/app.js
node --test markets/test/markets.test.cjs
```
The tests in this folder need nothing installed. They check that:
- every bridge address, deploy block and endpoint id in `config.json` equals `bridge/drawbridge/deployments/testnet.json`;
- every contract address is in `testnet/proof.json` and none is a superseded one;
- every local link in `index.html` is relative;
- a `defi.swap` line is read as a ledger line and never totalled;
- the whole page renders from `config.json` against recorded answers, with explorer links in the forms described above.

Two more test files live in `agent/test/` and need that folder's installed packages: `markets-crossings.test.ts` (crossing states, with logs encoded by viem the way the contract emits them) and `books.test.ts` (the builder list here equals the one in `agent/market.json`).

## Try it locally
```sh
cd markets
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/
# exercise every live reader through the lookup form, for example:
#   http://127.0.0.1:8765/?ens=agent-8004.agenticplace.eth&agentId=222&account=0.0.11711769&topic=0.0.11711903
```
From `file://` the browser will not let the page `fetch()` its own `config.json`, so the page offers a file picker for it. The remote reads all work from `file://`.

## Changing config.json
1. **Contracts.** Add or change a row only after the deployment is recorded in `testnet/proof.json`. A row on Hedera may carry `hederaToken` (`0.0.N`) to link to HashScan's token page. A row whose address begins with `TODO` is shown as "not yet deployed", with the rest of the text as the reason.
2. **Agents.** For each agent: `ens`, `agentId` (from `register(agentURI)`), `tokenId` (the iNFT_7857 token), `hederaAccount`, `ledgerTopic` and `tba` (the ERC-6551 account's EVM address).
3. **Bridges.** After a redeployment, set `address` and `fromBlock` from `bridge/drawbridge/deployments/testnet.json`.
4. **Validate:** run the two commands under Tests, then reload locally and check that no card shows "not yet deployed" except where intended.

## Upload checklist (the operator approves each upload; nothing here uploads by itself)
Target: `/home/u809365943/domains/agenticplace.pythai.net/public_html/markets/`, which is where the agent's ENS record points. Upload with hPanel File Manager, or with `~/mindX/AgenticPlace/live-sync/tools/hpanel.py` once the operator has said OK.

1. **Record local hashes:**
   ```sh
   cd markets && sha256sum index.html app.js style.css config.json | tee /tmp/markets.sha256
   ```
2. **Upload exactly those four files.** `README.md` and `test/` stay in the repository.
3. **Verify each live file byte for byte.** Every line must print `OK`:
   ```sh
   cd markets
   for f in index.html app.js style.css config.json; do
     live=$(curl -fsS "https://agenticplace.pythai.net/markets/$f?nocache=$(date +%s)" | sha256sum | cut -d' ' -f1)
     want=$(sha256sum "$f" | cut -d' ' -f1)
     [ "$live" = "$want" ] && echo "OK   $f $live" || echo "DIFF $f live=$live local=$want"
   done
   curl -fsSI https://agenticplace.pythai.net/markets/ | head -1    # expect 200
   ```
   - A `DIFF` usually means a CDN or cache copy. Purge the Hostinger cache for `/markets/` and re-check.
   - Never edit a file on the server; fix it locally and re-upload.
4. **Check in a real browser.** Open the live page and confirm:
   - The console has no errors.
   - Every row of the contracts table shows "code present", except the hook, which shows "not yet deployed".
   - The agent card shows the ENS records, the ENSIP-25 line as verified, both balances and the ledger lines.
   - Both deployed bridges list their crossings, and 0G says it is not deployed.
   - The lookup form works.

If the page is served from another folder instead, nothing in these four files changes; only the URLs in step 3 and the agent's `agent-endpoint[web]` record do.

## Branding
No sponsor logos on this page:
- ENS requires a trademark licence that has not been requested.
- Uniswap forbids combining its files with other graphics.
- The Hedera logo is allowed, but `BRANDING.md` keeps it in `hedera/README.md` only.

Sponsor names appear only as text, with the trademark statement from `BRANDING.md` in the footer. No sponsor colours are used.
