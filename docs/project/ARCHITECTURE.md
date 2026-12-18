# Architecture: AgenticPlace Agent Markets

Every claim here cites a file in this repo or in the RTFM mirror ([REFERENCES.md](../reference/REFERENCES.md)). Anything not yet verified is listed under **Open questions** and must be resolved by reading before it is built on.

## One agent = four bound identities
```
                ┌──────────────── ENS name  <agent>.agenticplace.eth (Sepolia) / <agent>.bankon.eth (mainnet)
                │   ENSIP-26 agent-context, agent-endpoint[mcp|a2a|web]
                │   ENSIP-25 agent-registration[<ERC-7930 Identity registry>][<agentId>] = "1"
                │   ENSIP-28 accounts[296] = abi.encode(TBA, runtime)  + EIP-712 consent proofs
                │   ENSIP-31 payment-preference = HBAR on Hedera
                ▼
 iNFT_7857 tokenId ──bindAgentId──► ERC-8004 agentId (IdentityRegistry, Hedera testnet 0x8004A818…)
        │  (inft4/src/iNFT_7857.sol:901)        (erc-8004 IdentityRegistryUpgradeable.sol:69 register(agentURI))
        │
        ├── THOT memories (THOT_v1 on Hedera testnet; THOT_v3 since 2026-12-15) — commitments attached with attachThotRoot (iNFT_7857.sol:365)
        │      sold / shared / rented on THOTRails (inft4/src/THOTRails.sol) → the agent's research product
        │
        └── ERC-6551 account (iNFTAccount, inft4/src/iNFTAccount.sol) = the agent's treasury on Hedera
               runtime key = MODULE, scoped per (target, selector) with expiry + HBAR allowance
               (setModulePermission :249, setModuleEthAllowance :262, executeFromModule :223)
               → out-of-policy actions revert: NotPermitted / EthAllowanceExceeded (:118-119)
```

## The money loop (Hedera)
1. **Earn.** The agent's HTTP service sells `/research` and `/signal` behind x402.
   - Uses the Blocky402 facilitator, network `hedera:testnet`, scheme `exact`, HBAR asset `0.0.0`.
   - Sources: `docs/blocky402.com/docs/quickstart.txt`; spec `x402-foundation_x402/specs/schemes/exact/scheme_exact_hedera.md`.
2. **Spend.**
   - The agent pays other agents' x402 endpoints for data and inference with `@x402/fetch` and `@x402/hedera`.
   - It pays its own inference bill from the same account.
3. **Books.** Every earn or spend line is a JSON message on one **HCS topic** for that agent.
   - Fields: tx id, counterparty, amount in tinybars, kind, THOT commitment hash.
   - Readable from the mirror node at `/api/v1/topics/{id}/messages` (docs/reference/HEDERA_DEPLOY.md §7).
4. **Adapt.** Prices rise or service pauses as the balance changes.
5. **DeFi decision** (Smartest DeFi Agent).
   - The agent decides on a SaucerSwap action through the BlockyDevs Agent Kit plugin (`blockydevs_hedera-agent-kit-saucer-swap-plugin`).
   - It executes via its module grant, and its reasoning goes to HCS.

## Uniswap
- A v4 hook built on OpenZeppelin `BaseHook` (`OpenZeppelin_uniswap-hooks/src/base/BaseHook.sol:37`) gives a fee discount to swappers who hold an AgenticPlace iNFT or THOT.
- The agent treasury sweeps earnings through that pool on an EVM testnet that has an official PoolManager.

## Deterministic deployment
- **Create3d** sits at canonical `0xa5A2581d564248801cc5e06DbB764c99c170320A` (artifact `contracts/artifacts/create3d/Create3d.json`).
- Nick's proxy is verified present on Hedera 295/296 and Sepolia, so the same salts give the same iNFT/THOT/registry addresses on each chain.
- **ERC-8004:**
  - Hedera testnet: use the official registry.
  - Hedera mainnet (absent there): deploy through Create3d.

## Answered (with sources)
1. **Can a contract be the x402 `payTo` on Hedera?** **Yes.**
   - A crypto transfer to a contract's `0.0.x` account credits its balance without running `receive()`/`fallback()`: `~/ethglobal-refs/docs/docs.hedera.com/llms-full.txt:3815-3832`.
   - `payTo` is an account ID: `scheme_exact_hedera.md:94`.
   - **Decision:** earnings land directly in the agent's ERC-6551 account.
2. **Can a contract pay via x402?**
   - The spec defines `transferExecutor` for contract-held funds (`scheme_exact_hedera.md:20`, :215ff).
   - But Blocky402 marks it **experimental and unreleased**: an unreviewed x402 PR #4030, testnet only, and each executor must opt in (`docs/blocky402.com/docs/changelog.txt:39-53`).
   - **Decision:** don't build on it. Spending goes through the released `cryptoTransfer` path from the agent's ECDSA runtime account. That account draws a capped budget from the ERC-6551 account: a module grant on `(runtimeAccount, NO_SELECTOR=0x00000000)` plus an HBAR allowance (`iNFTAccount.sol:66-69`, `:231`, `:238-242`).
3. **Units:** allowances are compared against `msg.value`, which on Hedera is **tinybars** (`docs/reference/HEDERA_DEPLOY.md` §3). The runtime config must set allowances in tinybars. *(still to test on testnet)*
4. **ERC-6551 registry on Hedera:** the canonical `0x000000006551c19487814612e58FE06813775758` is **absent on 295 and 296** but present on Sepolia (checked on-chain 2026-12-03). **Decision:** deploy `inft4/src/ERC6551Registry.sol` through Create3d on Hedera. **Implemented 2026-12-03** as an opt-in stage of `DeployINFT4.s.sol`, set by `hedera/scripts/deploy-testnet.sh`; rehearsed on a Hedera testnet fork (testnet Registry `0xB326…b788`, iNFTAccount `0x9f8D…1678`).

5. **Contract sizes** (`forge build --sizes`, 2026-12-02): every deployable contract is under EIP-170.
   - **iNFT_7857** has a runtime of 24,076 B (500 B margin) and initcode of 27,568 B. That initcode is larger than Hedera's ~24 KB creation-transaction payload (HIP-1086, `docs/reference/HEDERA_DEPLOY.md` §5).
   - **Decision:** deploy it through Create3d, where the initcode is calldata of a contract call (128 KB cap).
   - Others: Agency 15,155 B, THOT_v2 10,684 B, iNFTAccount 10,237 B, ERC6551Registry 806 B.

## Deployment custody (operator decisions, 2026-12-02)
| Network | Signer | Salts | Roles end with |
|---|---|---|---|
| Hedera testnet | The agent keystore `agent-8004` (Claude's own key; `keycreator/`, `bankon-vault/`) | `agenticplace.hedera-testnet.*.v1` | bankon.eth (stage 6 handoff, stage 7 proof) |
| Mainnet | **bankon.eth**, signed by the operator; Claude never holds the key | The recorded vanity salts (`0x7857…`, `0x8887…`, `0x77AE…`) | bankon.eth (OVERLORD-direct) |

The oracle is always a separate signer (`0x0AC1E4f9…3cf1` on testnet). `DeployINFT4.s.sol` refuses an oracle that is the deployer or the OVERLORD.

## Still open (read before building)
6. **Uniswap v4 PoolManager testnet:** the per-chain v4 deployment page wasn't found in `docs/docs.uniswap.org/llms.txt`, which lists v2/v3 deployments. Fetch developers.uniswap.org's v4 deployments page into the mirror.
7. **ENS name on Sepolia:** read the ENSv2 ETHRegistrar `0xf633e7fc…` register ABI and price.
   - ENSv2 resolver delegation is **settled**: `grantSetterRoles`, with one resolver per agent (REFERENCES.md, ENS).

## Correction to docs/project/plan.md
The plan said spend caps would be "enforced by THOTRails or Agency". Reading the source shows otherwise:
- **THOTRails** sells, shares and rents THOT knowledge (`THOTRails.sol` header). It becomes the agent's *research product*.
- **The spend caps** live in `iNFTAccount` module grants and allowances (`iNFTAccount.sol:223-264`).
