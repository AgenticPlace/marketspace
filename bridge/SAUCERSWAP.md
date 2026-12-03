# SaucerSwap leg of D1(b): research (2026-12-03)

**Question:** after the bridge lands PAI credit on Hedera testnet, can the agent swap it to HBAR on SaucerSwap, and how?

**Answer:** yes, but not with today's PAI on Hedera.
- SaucerSwap pools move tokens only through the Hedera Token Service (HTS). Today's Hedera PAI (`PAIm`, the plain ERC-20 the bridge mints) cannot be pooled.
- On Hedera, PAI has to become an **HTS token**, **hPAI**, with **few decimals**, minted and burned for the bridge by an adapter contract. (Naming: [DESIGN.md](DESIGN.md#naming-pai-hpai-gpai-xpai).)
- We seed a PAI/HBAR V2 pool ourselves; the position fee is about $5 in testnet HBAR.

Everything below was read from SaucerSwap's docs, the Hedera docs, or the chain itself.

## Verified facts

### SaucerSwap testnet contracts
Source: docs.saucerswap.finance/developers/contracts.md. The mirror node shows each one live (`deleted: false`).

| Contract | Hedera ID | EVM address | Plugin `config.ts` agrees? |
|---|---|---|---|
| SaucerSwapV2Factory | 0.0.1197038 | `0x…1243ee` | — (the plugin lists the **V1** factory 0x26e7 as `factory`) |
| SaucerSwapV2SwapRouter | 0.0.1414040 | `0x…159398` | **no: the plugin has `0x000…000`** |
| SaucerSwapV2QuoterV2 | 0.0.1390002 | `0x…1535b2` | yes |
| SaucerSwapV2NonfungiblePositionManager | 0.0.1308184 | — | — |
| SaucerSwapV1Factory | 0.0.9959 | `0x…26e7` | yes (as `factory`) |
| SaucerSwapV1RouterV3 | 0.0.19264 | `0x…4b40` | — |
| WHBAR contract | 0.0.15057 | `0x…3ad1` | yes |
| WHBAR token | 0.0.15058 | — | used as "HBAR" in swap paths |

**Finding (BlockyDevs `hedera-agent-kit-saucer-swap-plugin` @ e1b6e9c):**
- Its testnet `router` is the zero address, and its `factory` points to V1, not V2.
- Its own comment says to look the addresses up in SaucerSwap's docs. Its testnet swap tool can't work as shipped.
- **Use the docs' IDs above, not the plugin's config.**

### Pools accept HTS tokens only
Source: the runtime bytecode from the mirror node `/api/v1/contracts/{id}`, searched for PUSH4 selectors.

| Bytecode | HTS `associateTokens` | HTS `transferToken` | HTS `createFungibleToken` | ERC-20 `transfer` / `transferFrom` |
|---|---|---|---|---|
| V2Factory (contains the pool code) | yes | yes | no | **no** |
| V1Factory | yes | yes | yes (HTS LP token) | **no** |
| V1RouterV3 | — | yes | — | **no** |

The docs agree: every swap and liquidity page says "HTS tokens", and "a spender allowance for the router is required … enforced at the native code layer". A plain ERC-20 has no HTS token ID, so the pool can neither associate it nor `transferToken` it.

### HTS amounts are `int64`
`IHederaTokenService.mintToken`, `burnToken`, `transferToken` and `wipeTokenAccount` all take `int64 amount`. `HederaToken.maxSupply` is `int64`, and `decimals` is `int32`. So any HTS supply is capped at 2⁶³−1 ≈ 9.22 × 10¹⁸ lowest units.

| Decimals | Largest possible supply |
|---|---|
| 18 (PAI's EVM decimals) | **≈ 9.22 PAI** — unusable |
| 8 | ≈ 92 billion |
| 6 (USDC's decimals) | ≈ 9.2 trillion |

**Trap seen in practice:** scaffold-hbar's `HtsTokenCreator.mintToken` casts with `int64(uint64(amount))` with no bounds check, which silently truncates. Our adapter must check the bound and revert.

### Recipients don't need a manual association
Source: docs.hedera.com, learn/core-concepts/accounts/auto-account-creation.

An EVM-alias account that has paid for one transaction gets `maxAutoAssociations = -1` (unlimited), so incoming HTS tokens associate automatically. The agent `0x8004…C9F0` becomes such an account after the faucet funds it and it pays its first transaction.

A contract recipient (an ERC-6551 account, for example) must associate itself, as `BankonPAIHedera.associate()` does.

### Fees and liquidity (testnet, read on chain via hashio)
- **V2 `mintFee()`:** 500,000,000 tinycents = **$5**, paid in HBAR at the mirror node exchange rate, for each position minted or increased.
- **V1 `pairCreateFee()`:** 20,000,000,000 tinycents = **$200**. Too expensive; use V2.
- **Existing pools:** the testnet REST API `test-api.saucerswap.finance/v2/pools` works without a key: 29 V2 pools, 16 against WHBAR.
  - A funded USDC/HBAR pool exists (0.0.9283328, fee 3000), but its USDC is SaucerSwap's test token **0.0.5449**. Our bridge can't deliver that, so it is no route for us.
  - **There is no hPAI pool. We create and seed it.**

### Swapping PAI for HBAR (docs: developers/v2/swap/swap-tokens-for-hbar.md)
The router is Uniswap-v3-shaped:
1. `exactInput({path, recipient: router, deadline, amountIn, amountOutMinimum})`, where the path is `hPAI ‖ fee(3 bytes) ‖ WHBAR`.
2. Then `unwrapWHBAR(amountOutMinimum, agent)`, batched in one `multicall`.
3. Before that, an HTS allowance on PAI for the router is required.
4. Quote first with QuoterV2 `quoteExactInput`, which costs no gas, and set `amountOutMinimum` from it to bound slippage.

## Design consequence: an HTS adapter for PAI on Hedera (hPAI)
The bridge is not the problem: DrawbridgeV2 already talks to PAI only through `IPAImBridge { mint(to, amt); burn(from, amt) }`. Only the Hedera side's token contract changes.

**hPAI, deployed on Hedera only:**
- **Token creation:** creates an HTS fungible token through 0x167 `createFungibleToken`. This is payable in HBAR and can't happen in the constructor under Create3d, so it gets a one-shot `init()`.
  - hPAI is the treasury and holds the supply and wipe keys. There is no admin key.
  - **6 decimals**, matching USDC and the CreditWell's 1e12 scale, so 1 PAI on Base = 1 PAI on Hedera.
- **`mint(to, amt18)`** (bridge only):
  - Requires `amt18 % 1e12 == 0` and `amt6 = amt18 / 1e12 ≤ int64.max`, checked, never a raw cast.
  - Mints to the treasury, then calls `transferToken(treasury → to)`.
- **`burn(from, amt18)`** (bridge only): `wipeTokenAccount(from, amt6)`.
  - Wipe is what keeps `raise` the same shape as on the EVM chains, where the bridge burns from `msg.sender`.
  - The bridge only ever calls burn with `from = msg.sender` (drawbridge.sol:159), so the wipe key can't be used against anyone else.
- **Every HTS response code other than SUCCESS (22) reverts.**
  - The bridge already handles a destination revert on TRANSIT: the crossing bounces and the source refunds. This is tested in the lanes suite as the frozen-lane bounce.
- **Bridge change:** `raise` refuses amounts that aren't multiples of 1e12 on every lane. That's a one-line guard, and the CreditWell already works in those units.
  - Then no TRANSIT ever reaches Hedera with dust, and the 0G / Base lanes behave the same.

**Backing stays exact:**
- Well USDC × 1e12 = PAI supply (Base) + gPAI supply (0G) + hPAI supply × 1e12 (Hedera) + xPAI (in flight).
- The CreditWell invariant test gets a third term.

**Testing:**
- anvil has no HTS precompile, so hPAI needs `hashgraph/hedera-forking` (the HTS emulation scaffold-hbar uses, via `htsSetup()`).
- That library needs **`ffi = true`**, meaning forge shells out to the mirror node.
- Options:
  - Enable `ffi` only in a separate `hedera` profile, with the library pinned by commit; or
  - Test hPAI against a mock 0x167 written by us (`vm.etch`), then rehearse it on Hedera testnet itself.
- 🔒 **The install and the `ffi` choice are the operator's decision.**

## The agent's swap, end to end (testnet)
1. **Base:** USDC from x402 goes into `CreditWell.deposit` and comes out as PAI. Then `DrawbridgeV2.raise(40285, agent, amt)`.
2. **Hedera:** the bridge calls `hPAI.mint`, and the agent (auto-associated) holds hPAI.
3. **Agent:**
   - Quotes the swap.
   - Checks its guardrails: the most it may swap per epoch, and the slippage bound from the quote.
   - Sets an HTS allowance on hPAI for the router, then runs `multicall[exactInput, unwrapWHBAR]` and receives HBAR.
   - Writes the decision and the receipt to HCS.
4. **One-time setup, by the operator, on testnet:**
   - Create the hPAI/WHBAR V2 pool (fee tier 3000) and mint the first position: $5 fee plus hPAI and HBAR liquidity.
   - **The seed sets the price.** On testnet the price is ours, and the README must say so.

## Open items
- 🔒 **Approve** `hashgraph/hedera-forking` and `ffi` in a separate profile, or the mock-precompile route.
- 🔒 **Fund** the agent's Hedera account. That is also what turns on auto-association.
- **Build** hPAI with its tests, plus the 1e12 guard in `raise` and the CreditWell invariant's third term.
- **Write** the deploy step for hPAI on Hedera. It needs an HBAR value for `createFungibleToken` (Hedera charges the HTS creation fee; read the current fee before sending).
- **Write** the pool setup script (V2 `createPool` + `mint` through the NonfungiblePositionManager; LP NFT 0.0.1310436 must be associated first).
- **Record** the plugin's zero-router finding for whichever feedback channel applies (BlockyDevs repo issue: outward, needs the operator's OK).

## Sources (retrieved 2026-12-03)
- docs.saucerswap.finance: `llms.txt`; developers/contracts.md; developers/overview.md; v2/swap/swap-tokens-for-hbar.md; v2/liquidity/new-liquidity-position.md and liquidity-position-fee.md; v1/liquidity/create-a-new-pool.md and pool-creation-fee.md; tutorials/erc20-wrapping.md; get-started/faq.md and bridged-assets.md; resources/troubleshooting.md.
- testnet.mirrornode.hedera.com `/api/v1/contracts/{0.0.1197038, 0.0.1414040, 0.0.1390002, 0.0.9959, 0.0.19264, 0.0.15057}`.
- testnet.hashio.io: `mintFee()` and `pairCreateFee()`.
- test-api.saucerswap.finance `/v2/pools` and `/tokens`.
- docs.hedera.com: define-a-token (SDK types); learn/core-concepts/accounts/auto-account-creation (local mirror).
- `~/ethglobal-refs/src/hedera-dev_hedera-code-snippets/multisig-sc-account/IHederaTokenService.sol` (int64 signatures).
- `~/ethglobal-refs/src/hedera-dev_scaffold-hbar/packages/foundry` (hedera-forking usage, the unchecked cast).
- `~/ethglobal-refs/src/blockydevs_hedera-agent-kit-saucer-swap-plugin` @ e1b6e9c (`src/config.ts`).
