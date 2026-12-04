# markets/: the live agent page

Served at **https://agenticplace.pythai.net/markets/** (Hostinger shared hosting, static files only). It is the ENS track's required live demo link and the visible half of the Hedera ledger.

Each AgenticPlace agent is an ENS name, an iNFT_7857 token, an ERC-8004 agentId on Hedera testnet and an ERC-6551 account. The page reads all of it **live, in the visitor's browser**. `config.json` holds only names, ids and addresses. Any value there that begins with `TODO` is shown as **not yet deployed**, and the page never guesses.

Zero dependencies, no build step, no CDN, no webfonts, no telemetry. `app.js` is a classic script (an IIFE, the same pattern as `listings/`), not `type="module"`, because Chromium refuses module scripts from `file://`.

| File | What it is |
|---|---|
| `index.html` | Semantic page: agents, contracts, lookup form, how it works, trademark statement |
| `app.js` | Readers (ENS, mirror node, Hashio), a hand-written keccak-256 for namehash, rendering with `textContent` only |
| `style.css` | Light and dark themes via `prefers-color-scheme`, focus rings, ≥4.5:1 text contrast |
| `config.json` | Networks, ENS namespace, contract addresses, agents. The only file to edit |

## What it reads
| Source | Endpoint (from `config.json`) | What it reads |
|---|---|---|
| ENS on Sepolia | `https://ethereum-sepolia-rpc.publicnode.com` (CORS `*`) | `eth_call` to the Universal Resolver proxy `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe`: `resolve(dnsEncode(name), addr(node))` and `resolve(…, text(node, key))` for `agent-context`, `agent-endpoint[mcp\|a2a\|web]` (ENSIP-26). When the agent has an ERC-8004 id it also reads `agent-registration[<ERC-7930 registry>][<agentId>]` (ENSIP-25) |
| Hedera mirror node | `https://testnet.mirrornode.hedera.com/api/v1` (CORS `*`) | `/accounts/{id}` gives the balance in tinybars. `/topics/{id}` checks that the topic exists and reads its memo and submit key. `/topics/{id}/messages?order=desc&limit=100` pages through up to `ledger.maxMessages` |
| Hedera JSON-RPC | `https://testnet.hashio.io/api` (CORS `*`) | `eth_getCode` for every configured contract. ERC-8004 IdentityRegistry `ownerOf`, `tokenURI`, `getAgentWallet`. iNFT_7857 `ownerOf`, `getAgentId` |
| Links | `https://hashscan.io/testnet/{account,contract,transaction,topic}/…` · `https://sepolia.etherscan.io/address/…` | Every account, contract, payment tx and HCS submit tx is a link |

**Where the Universal Resolver address comes from:**
- The address is the `UpgradableUniversalResolverProxy` in the Sepolia (ENSv2) table of docs.ens.domains/learn/deployments (mirror: `~/ethglobal-refs/docs/docs.ens.domains/learn/deployments.txt`), and also `ensdomains/contracts-v2/contracts/deployments/sepolia/UpgradableUniversalResolverProxy.json`.
- It was checked read-only on 2026-12-02. `cast code` returns code, and its EIP-1967 slot points at `ManagedUniversalResolverProxy 0x6d80F217…`, which is also listed in the docs.
- The proxy is used because the docs and the two deployment artifacts name three different `UniversalResolverV2` implementations (`0x24e1…`, `0x2f8a…`, `0x85ed…`), while the proxy address is the same everywhere.

**Four answers, never collapsed:** a value; *not set* (the chain says so); an error with its reason (for example "not registered: the Universal Resolver found no resolver", decoded from `ResolverNotFound(bytes)`); or *unreachable* (no node answered, which is not a verdict).

**Normalisation:** names are lower-cased and NFC-normalised. Full ENSIP-15 needs large tables, so a non-ASCII name is flagged on the card rather than silently trusted.

## The ledger line format (what the agent must write to HCS)
One HCS message per line of the books, UTF-8 JSON:
```json
{"kind":"earn","amount":"250000000","counterparty":"0.0.12345","tx":"0.0.12345@1765000000.123456789","thot":"0x…32-byte commitment…"}
```
- **`kind`:** `earn`, `spend` or `bridge`. A `bridge` line moves the agent's own money between chains (Base USDC → hbarPAI on Hedera), so it is counted apart, as neither revenue nor cost.
- **`asset`:** `0.0.0` (HBAR, the default when absent) or `eip155:84532/0x036C…CF7e` (Base Sepolia USDC). Lines in any other asset are listed but never totalled.
- **`amount`:** whole smallest units, as a decimal string (or a safe integer). For HBAR that is tinybars (1 ℏ is 10⁸ tinybars); for USDC it is 6-decimal units. HBAR and USDC are totalled separately.
- **`rail`:** `hedera` or `base`. Base payment hashes are linked to the Base Sepolia explorer.
- **`resource`:** what was sold or bought. `hedera:fees` marks the agent's own batched Hedera fees.
- **`counterparty`:** a `0.0.N` id or a `0x` address.
- **`tx`:** the payment's transaction id, in `@` or `-` form. It is linked as `hashscan.io/testnet/transaction/0.0.N-sss-nnn`.
- **`thot`:** the THOT memory commitment.
- **Aliases accepted:** `txId` and `thotCommitment`.

Anything else is listed as "not a ledger line" and not counted. Totals are shown only when there is at least one valid line.

**Create the topic with a submit key** (the agent's key). The page warns when a topic has none, because anyone could then write lines to it.

## Crossings
`config.json` → `bridges` lists DrawbridgeV2 on each chain (Base Sepolia 40245, Hedera testnet 40285, 0G Galileo 40428). For each one, the page:
- Checks there is code at the address. If there is none, it says so. (The bridge is deployed on Base Sepolia and Hedera testnet since 2026-12-04.)
- Reads `GateOpened`, `GateClosed`, `Slammed` and `ReclaimRequested` from `fromBlock` (or the newest 200,000 blocks), in ranges of 20,000. Each range is its own request: Hashio refuses `eth_getLogs` inside a batch.
- Reads `crossings(id)` for each crossing with no closing event, and the destination's `landed(id)`.

| State | Meaning |
|---|---|
| **OPEN** · in flight | Burnt on the source, not yet confirmed |
| **OPEN** · late | Past `RECLAIM_DELAY` (30 days): anyone may call `slam()`, and the destination's answer closes it |
| **CLOSED** · landed | Minted on the destination and confirmed back (`GateClosed`) |
| **CLOSED** · refunded | The destination refused or cancelled it; refunded at the source (`Slammed`) |

Base Sepolia is read through PublicNode, because `sepolia.base.org` limits `eth_getLogs` to 200 blocks. Tests: `agent/test/markets-crossings.test.ts`, with logs encoded by viem the way the contract emits them.

## Test locally
```sh
cd markets
python3 -m http.server 8765 --bind 127.0.0.1
# open http://127.0.0.1:8765/
# exercise every live reader through the lookup form, e.g.:
#   http://127.0.0.1:8765/?ens=nick.eth&agentId=1&account=0.0.2&topic=0.0.9159304
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8765/config.json
node --check app.js
```
From `file://` the browser will not let the page `fetch()` its own `config.json`, so the page offers a file picker for it. The remote reads all work from `file://`, because every endpoint answers CORS `*`.

## Before going live: fill in config.json
1. **Contracts.** After the Hedera testnet deploy, copy the iNFT_7857, THOT, Agency, ERC6551Registry and iNFTAccount addresses from `hedera/deployments/296.json` into `contracts[].address`. Create3d's canonical address is already there, and its row turns from "no code" to "code present" once it is placed.
2. **Agents.** For each agent, set:
   - `ens`: `<agent>.agenticplace.eth`, once registered on Sepolia.
   - `agentId`: from `register(agentURI)`.
   - `tokenId`: the iNFT_7857 token.
   - `hederaAccount`: `0.0.N`.
   - `ledgerTopic`: `0.0.N`.
   - `tba`: the ERC-6551 account's EVM address.
3. **Validate:**
   - `python3 -c "import json;json.load(open('markets/config.json'))"`.
   - Reload locally and check that no card shows "not yet deployed" except where intended.

## Upload checklist (operator approves each upload; nothing here uploads by itself)
Target: `/home/u809365943/domains/agenticplace.pythai.net/public_html/markets/`. Upload with hPanel File Manager, or with `~/mindX/AgenticPlace/live-sync/tools/hpanel.py` once the operator has said OK.

1. **Record local hashes:**
   ```sh
   cd markets && sha256sum index.html app.js style.css config.json | tee /tmp/markets.sha256
   ```
2. **Upload exactly those four files.** `README.md` is optional and harmless.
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
4. **Check in a real browser.** Open https://agenticplace.pythai.net/markets/ and confirm:
   - The console has no errors.
   - The contracts table shows code results.
   - Each configured agent resolves.
   - The lookup form works.

## Branding
No sponsor logos on this page:
- ENS requires a trademark licence that has not been requested.
- Uniswap forbids combining its files with other graphics.
- The Hedera logo is allowed, but `BRANDING.md` keeps it in `hedera/README.md` only.

Sponsor names appear only as text, with the trademark statement from `BRANDING.md` in the footer. No sponsor colours are used.
