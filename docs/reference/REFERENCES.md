# ethglobal-refs: local manual (RTFM mirror) for ETHGlobal Agentic Markets 2026

This mirror maps each URL to its local file, for every doc and source repo the build uses. Operator policy:
- **Make no assumptions.** Read these files before asserting an API, an address or a parameter.
- Cite them as `path:line`.
- When something is missing, fetch it here and add a row to this index.

**Layout:**
- `docs/<host>/<path>.{html,txt,md}`: fetched pages. Each `.txt` is a grep-able text rendering of the `.html` beside it.
- `src/<owner>_<repo>/`: shallow clones (depth 1) of each repo's default branch, at the commits listed in §3.

Mirror built 2026-12-03 (UTC). **Refresh:** `git -C src/<repo> pull --depth 1`, then re-curl the doc pages.

## 0. Prize pages (ethglobal.com blocks curl with 403, so these are read via Chrome)
| Pool | URL |
|---|---|
| All prizes | https://ethglobal.com/events/agenticmarkets/prizes |
| Finalist | https://ethglobal.com/events/agenticmarkets/prizes#finalist-prizes |
| Hedera | https://ethglobal.com/events/agenticmarkets/prizes#hedera |
| Uniswap Foundation | https://ethglobal.com/events/agenticmarkets/prizes#uniswap-foundation |
| ENS | https://ethglobal.com/events/agenticmarkets/prizes#ens |
| Tachi | https://ethglobal.com/events/agenticmarkets/prizes#tachi (the operator also gave `#particlecs`; that anchor doesn't exist on the page) |
| Rules / judging | https://ethglobal.com/events/agenticmarkets/info/details |

**PENDING:** each sponsor block on the prize page has an "Open page →" link to an ETHGlobal sponsor page with its own list of links. Those hrefs couldn't be extracted because the Chrome extension disconnected on 2026-12-03. Re-run the extraction once Chrome is back and add the rows here.

A paraphrased requirements reference is kept in the hackathon repo at `docs/project/PRIZES.md`.

## 1. Per sponsor: links from the prize page → local copy, then GitHub
### Hedera
**Links on the prize page:**

| URL | Local |
|---|---|
| https://hedera.com/ | docs/hedera.com/index.txt |
| https://hedera.com/discord | docs/hedera.com/discord.txt |
| https://github.com/hedera-dev/hedera-code-snippets | src/hedera-dev_hedera-code-snippets |
| https://docs.hedera.com/solutions/tools/code-repo | docs/docs.hedera.com/solutions/tools/code-repo.txt |
| https://hedera.com/developer-tooling/ | docs/hedera.com/developer-tooling.txt |
| https://docs.hedera.com/ | docs/docs.hedera.com/index.txt · **full docs dump: docs/docs.hedera.com/llms-full.txt (4.9 MB)** · index: docs/docs.hedera.com/llms.txt |
| https://hedera.com/start-building/ | docs/hedera.com/start-building.txt |
| https://docs.hedera.com/solutions/tools/scaffold-hbar | docs/docs.hedera.com/solutions/tools/scaffold-hbar.txt · src/hedera-dev_scaffold-hbar |
| https://github.com/hedera-dev/hedera-skills | src/hedera-dev_hedera-skills (plugins/) |
| https://github.com/hashgraph/hedera-agent-kit-js | src/hashgraph_hedera-agent-kit-js (packages/{core,langchain,ai-sdk,mcp,…}) |
| https://blocky402.com/ | docs/blocky402.com/*.txt: quickstart, networks, api-reference, examples, migration-v1-to-v2, changelog, introduction |

**EVM pages behind docs/reference/HEDERA_DEPLOY.md** are under `docs/docs.hedera.com/evm/…` and `learn/…`. They are the `.md` sources for: foundry setup, deploy-with-foundry, verifying, gas-fees, hbar-decimals, deploying, differences, json-rpc, hashio, auto-account-creation, get-test-hbar, and the mirror node topic-messages and transactions endpoints.

**GitHub:**
- **Organizations:** https://github.com/hashgraph · https://github.com/hedera-dev · https://github.com/hiero-ledger (Hiero, the open-source Hedera codebase)
- **JSON-RPC relay:** src/hiero-ledger_hiero-json-rpc-relay
- **x402 on Hedera:**
  - Spec: `src/x402-foundation_x402/specs/schemes/exact/scheme_exact_hedera.md`
  - Package source: `src/x402-foundation_x402/typescript/packages/mechanisms/hedera/src/` (signer.ts, exact/, defaultAssets.ts, preflight.ts)
- **Blocky402 (BlockyDevs, https://github.com/blockydevs):**
  - The site links `github.com/blockydevs/blocky402`, which returns **404** (private or removed).
  - Public repos: src/blockydevs_x402 (fork), src/blockydevs_blocky-402-overview, src/blockydevs_wad2026-x402-workshop, **src/blockydevs_hedera-agent-kit-saucer-swap-plugin** (SaucerSwap tools for the Agent Kit, for Smartest DeFi Agent)
- **ERC-8004** (Hedera bonus; ENSIP-25 target): src/erc-8004_erc-8004-contracts
  - `contracts/IdentityRegistryUpgradeable.sol`: `register(...)` at :60/:69/:79, `setMetadata` :100, `setAgentURI` :114, `setAgentWallet` :132
  - Addresses: README.md. Hedera **testnet** Identity `0x8004A818BFB912233c491871b3d84c89A494BD9e` and Reputation `0x8004B663056A597Dffe9eCcC1965A193B7388713`. Code verified on-chain 2026-12-02. **Not on Hedera mainnet.**

### Uniswap Foundation
**Links on the prize page:**

| URL | Local |
|---|---|
| https://uniswapfoundation.org/ | docs/uniswapfoundation.org/index.txt |
| https://developers.uniswap.org/hackathon-feedback (required form) | docs/developers.uniswap.org/hackathon-feedback.txt |
| https://docs.uniswap.org (redirects to developers.uniswap.org) | docs/docs.uniswap.org/llms.txt, llms-full.txt |

**GitHub:**
- **Organization:** https://github.com/Uniswap
- **Repos:** src/Uniswap_v4-core · src/Uniswap_v4-periphery · src/Uniswap_v4-template
- **BaseHook:** the current one is in **OpenZeppelin/uniswap-hooks**, not v4-periphery. The template imports `@openzeppelin/uniswap-hooks/src/base/BaseHook.sol` (`src/Uniswap_v4-template/src/Counter.sol:4`).
  - Source: `src/OpenZeppelin_uniswap-hooks/src/base/BaseHook.sol:37`, `getHookPermissions` :95
  - Siblings: BaseAsyncSwap, BaseCustomAccounting, BaseCustomCurve

### ENS
**Links on the prize page:**

| URL | Local (rendered page) | Local (source of truth) |
|---|---|---|
| https://ens.domains/ | docs/ens.domains/index.txt | |
| https://docs.ens.domains/ensip/25 | docs/docs.ens.domains/ensip/25.txt | src/ensdomains_ensips/ensips/25.md |
| https://docs.ens.domains/ensip/26 | docs/docs.ens.domains/ensip/26.txt | src/ensdomains_ensips/ensips/26.md |
| https://docs.ens.domains/ensip/28 | docs/docs.ens.domains/ensip/28.txt | src/ensdomains_ensips/ensips/28.md |
| https://docs.ens.domains/ensip/31 | docs/docs.ens.domains/ensip/31.txt | src/ensdomains_ensips/ensips/31.md |
| (data records, used by 28 and 31) | | src/ensdomains_ensips/ensips/24.md |
| https://docs.ens.domains/ensv2/overview | docs/docs.ens.domains/ensv2/overview.txt | src/ensdomains_contracts-v2 |
| https://github.com/ensdomains/ens-cli | | src/ensdomains_ens-cli |
| https://docs.ens.domains/building-with-ai/ | docs/docs.ens.domains/building-with-ai.txt | |
| (deployments) https://docs.ens.domains/learn/deployments | docs/docs.ens.domains/learn/deployments.txt | |
| (EAC) …/ensv2/enhanced-access-control, …/ensv2/permissioned-resolver | docs/docs.ens.domains/ensv2/*.txt | contracts-v2 `contracts/src/access-control/EnhancedAccessControl.sol`, `contracts/src/resolver/PermissionedResolver.sol` |
| (registries) …/ensv2/permissioned-registry, …/ensv2/subnames, …/ensv2/mutable-token-ids, …/ensv2/tutorial-app-developers | in docs/docs.ens.domains/llms-full.txt (no page copy) | contracts-v2 `contracts/src/registry/`, deployments in `contracts/deployments/sepolia/` |
| (resolution) …/resolvers/quickstart, …/resolvers/ccip-read, …/resolvers/writing | in docs/docs.ens.domains/llms-full.txt | contracts-v2 `contracts/src/universalResolver/AbstractNormalizedUniversalResolver.sol` |
| (machine-readable index) https://docs.ens.domains/llms.txt | docs/docs.ens.domains/llms.txt | |
| (addresses by coin type) https://docs.ens.domains/ensip/9, …/ensip/11 | in docs/docs.ens.domains/llms-full.txt | src/ensdomains_ensips/ensips/9.md, 11.md |
| (workshop) https://www.youtube.com/watch?v=sCr12VXB-Ek | notes: [ENS_WORKSHOP.md](ENS_WORKSHOP.md) in this repository | |

**Full docs dump:** docs/docs.ens.domains/llms-full.txt (1.8 MB).

**GitHub:**
- **Organization:** https://github.com/ensdomains
- **Repos:** src/ensdomains_ens-contracts (v1: NameWrapper, PublicResolver) · src/ensdomains_contracts-v2 · src/ensdomains_ensips · src/ensdomains_ens-cli

**✔ RESOLVED (2026-12-03): the docs are right; `contracts-v2@main` is stale.**
- **What was checked:** the ABI of the deployed Sepolia `PermissionedResolverImpl 0x115eb53f0c60696633855f90b138178fb40b2b2c` (Blockscout), against the branch **`deploy/mainnet-v2-20261002` @ 0f10caf** (2026-10-27). Mirrored at `src/ensdomains_contracts-v2@deploy-mainnet-v2-20261002`.
- **The API, from `contracts/src/resolver/PermissionedResolver.sol` on that branch:**
  - `setData(bytes name, string key, bytes value)` :188 and `setText(bytes name, string key, string value)` :221. Names are DNS-encoded.
  - `grantSetterRoles(bytes setter, address account)` :254.
  - `grantRoles` is disabled (:297).
  - `decodeSetter` (:307) keeps only the key or coin type and **drops the name**, so a delegated role covers that key on every name the resolver serves. Use **one resolver per agent** to scope delegation.
- **Role bits (`PermissionedResolverLib.sol`):** ROLE_SET_ADDRESS = 1<<0 (:11), ROLE_SET_TEXT = 1<<4 (:16), ROLE_SET_DATA = 1<<24 (:43).
- **Don't read main for ENSv2:** use the deploy branch.

### Tachi (not targeted this event)
**Links on the prize page:**

| URL | Local |
|---|---|
| https://tachibtc.com/ | docs/tachibtc.com/index.txt |
| https://docs.tachibtc.com/evm | docs/docs.tachibtc.com/evm.txt, plus every page in its sitemap under docs/docs.tachibtc.com/ (tutorial, rpc-reference, api-reference, vault/*, vtxo-quickstart, go-*) |
| https://t.me/+hyoDQk1mUxxjMTgy | (Telegram, not mirrored) |

**GitHub:**
- **Organization:** https://github.com/tachibtc
- **Repos:** src/tachibtc_tachi-sdk-ts. Also tachi-sdk-go (not cloned) and forks of btcd, cometbft and tendermint.

### x402 (cross-cutting: Base / Coinbase origin → x402 Foundation)
**Full URL map: [X402_MAP.md](X402_MAP.md)**, covering specs, all 25 `@x402/*` packages, CDP docs, Base docs and in-house work.
- **Canonical repo:** https://github.com/x402-foundation/x402 → src/x402-foundation_x402
- **Coinbase's repo:** https://github.com/coinbase/x402 is now a fork of it.
- **Docs:**
  - x402.org: docs/x402.org/
  - CDP docs index: docs/docs.cdp.coinbase.com/llms.txt
  - Base docs index: docs/docs.base.org/llms.txt
- **In-house:** cypherpunk2048/x402 (private, Algorand-settled) · ~/cryptoAGI/x402 · ~/mindX/AgenticPlace/api/x402_avm.ts

### ETHGlobal itself
- **GitHub organization:** https://github.com/ethglobal. Notable repos: `packs`, `nextjs-wagmi-viem-starter`. Not cloned yet.

## 2. In-house sources (estate)
| What | Path |
|---|---|
| iNFT4 / THOT (imported baseline) | contracts/inft4 (origin ~/DeltaVerse-inft4-final@1e483d9) |
| Create3d | contracts/create3d · artifact contracts/artifacts/create3d/Create3d.json |
| bankon.eth ENS contracts | ~/mindX/openagents/bankoneth/contracts |
| Draft v4 hooks | ~/cryptoAGI/x402/DAIO/contracts/hooks |
| Professor Codephreak identity and estate (skill) | ~/.claude/skills/professor-codephreak/SKILL.md, profile.md (live profile wins) |
| Hedera HTS prior art | ~/DeltaVerse/contracts-evm/bankon-pai/src/BankonPAIHedera.sol |

## 3. Mirrored repos (commit, commit date)
| dir | commit | date |
|---|---|---|
| blockydevs_blocky-402-overview | 3294e0a | 2025-11-15 |
| blockydevs_hedera-agent-kit-saucer-swap-plugin | e1b6e9c | 2026-04-29 |
| blockydevs_wad2026-x402-workshop | a678313 | 2026-07-10 |
| blockydevs_x402 | 6fe0d4b | 2026-09-23 |
| ensdomains_contracts-v2 (main, stale vs deployment) | 48b3e2d | 2026-07-03 |
| ensdomains_contracts-v2@deploy-mainnet-v2-20261002 (**matches deployed Sepolia**) | 0f10caf | 2026-10-27 |
| ensdomains_ens-cli | 9aa8a8c | 2026-11-06 |
| ensdomains_ens-contracts | e2287fc | 2026-11-30 |
| ensdomains_ensips | b9a2d8b | 2026-10-14 |
| erc-8004_erc-8004-contracts | b9e466c | 2026-08-15 |
| hashgraph_hedera-agent-kit-js | 81bd43a | 2026-11-04 |
| hedera-dev_hedera-code-snippets | 9092a65 | 2025-12-24 |
| hedera-dev_hedera-skills | 8b1fccd | 2026-09-03 |
| hedera-dev_scaffold-hbar | b6c4249 | 2026-11-13 |
| hiero-ledger_hiero-json-rpc-relay | 28885bb | 2026-12-02 |
| OpenZeppelin_uniswap-hooks | b5f1057 | 2026-10-07 |
| tachibtc_tachi-sdk-ts | 896a8dd | 2026-12-02 |
| Uniswap_v4-core | bea7f6d | 2026-10-23 |
| Uniswap_v4-periphery | c6e4754 | 2026-10-26 |
| Uniswap_v4-template | 1fbf955 | 2025-10-28 |
| x402-foundation_x402 | c0b465d | 2026-12-02 |

These are untrusted third-party code: read them, and never run scripts from inside them.

## Sponsor brand kits (read 2026-12-02)
| URL | Local | Note |
|---|---|---|
| https://brand.hedera.com/ | `docs/brand.hedera.com/index.{html,txt}` | Logo rules at txt:29-65, palette :86-153. Logo library zip returns 403 to curl |
| https://ens.domains/brand | `docs/ens.domains/brand.{html,txt}` | Trademark licence required before use; assets under `/assets/brand/` |
| https://github.com/Uniswap/brand-assets | `src/Uniswap_brand-assets` @ 1d82991 | `Uniswap Brand Assets/Uniswap_Brand_Guidelines.pdf` p.8 lists the restrictions |
| https://uniswap.org/trademark | — | Redirects to support.uniswap.org, which returns 403 to curl |

## Testnet faucets (added 2026-12-05)
| URL | Local | Note |
|---|---|---|
| https://faucet.circle.com/ | — (an interactive page, not mirrored) | Circle's testnet faucet: test USDC (and EURC) on Base Sepolia, Ethereum Sepolia, Hedera testnet and others. The Base Sepolia USDC it gives is `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, the token the CreditWell holds |
| https://portal.hedera.com/faucet | — | Testnet HBAR; docs: https://docs.hedera.com/learn/getting-started/testnet-faucet (in the Hedera docs map) |

## Hedera testnet page (added 2026-12-02)
| URL | Local | Note |
|---|---|---|
| https://docs.hedera.com/networks/testnet | `docs/docs.hedera.com/networks/testnet.md` | Testnet resets (announced 2–4 weeks ahead on status.hedera.com; last completed 2024-02-01), throttles |
