# Bridge design: Base → Hedera (HBAR) for x402, with a 0G branch, built to be extended

**Status:** design written 2026-12-03; **deployed on Base Sepolia and Hedera testnet on 2026-12-04** (addresses and transactions: [drawbridge/deployments/README.md](drawbridge/deployments/README.md); as built: [drawbridge/TECHNICAL.md](drawbridge/TECHNICAL.md)). The 0G lane is proposed only. Every address and id below was read from the chain on 2026-12-03, unless marked otherwise.

**Chains:**
- **Hedera** is home: the agent's account, HBAR, the HCS ledger, ERC-8004.
- **Base** is where buyers pay with x402 USDC.
- **0G** is where the iNFT (ERC-7857) lives, with its memory and identity commitments.

## 1. What already exists (reuse)
The pre-existing work is **DrawbridgeV2**: `~/DeltaVerse/contracts-evm/drawbridge/src/drawbridge.sol`, introduced in DeltaVerse commit `a26e000`. It goes in PREEXISTING.md when imported.
- **What it does:** a LayerZero V2 OApp that moves PAI by burning it on one chain and minting it on the other.
- **Crossing lifecycle:** each crossing is **OPEN → CONFIRMED → CLOSED**.
  - The destination mints, then sends a CONFIRM message back.
  - The source deletes the record when that CONFIRM arrives.
- **Recovery:** a destination **bounces** a transit older than 30 days. After that delay, anyone may call **`slam()`** to refund a crossing that never closed. Because stale transits are bounced, a reclaim can't cause a double mint.
- **Fees:**
  - The **Troll** charges a golden-ratio toll.
  - Return messages are paid from the Troll's **moat** (a reserve that can't be withdrawn).
- **Tests:** unit, fuzz and invariant suites (`test/DrawbridgeV2.invariants.t.sol`, `test/Troll.t.sol`).

**What stops it from extending.** The peer matrix is set once in the deploy batch, and then the owner role is renounced. After that, no chain can ever be added. Its payload also carries an EVM `address`, a single asset (PAIm) and a single fee unit.

## 2. Verified transport: LayerZero V2 reaches all three chains
Source: `metadata.layerzero-api.com/v1/metadata/deployments`. Each endpoint was then checked on its own chain with `cast chain-id`, `cast codesize` and `eid()`.

| Chain | chain id | LZ eid (from `eid()` on chain) | EndpointV2 | Code |
|---|---|---|---|---|
| Base Sepolia | 84532 | **40245** | `0x6edce65403992e310a62460808c4b910d972f10f` | 24005 bytes |
| Hedera testnet | 296 | **40285** | `0xbd672d1562dd32c23b563c989d8140122483631d` | 24005 bytes |
| 0G Galileo testnet | **16602** | **40428** | `0x3acaaf60502791d199a5a5f0b173d78229ebfe32` | 24005 bytes |
| Hedera mainnet | 295 | 30316 (metadata only) | `0x3a73033c0b1407574c76bdbac67f126f6b4a9aa9` | not checked |
| 0G mainnet | 16661 | 30388 (metadata only) | `0xcb566e3b6934fa77258d68ea18e931fa75e1aaaa` | not checked |

**A trap with 0G:** the metadata also lists `og-testnet`, which is eid **40419** on chain 16601, at the **same** endpoint address. The 0G RPC (`evmrpc-testnet.0g.ai`) answers chain id **16602**, and the endpoint there reports eid **40428** (`oggalileo-testnet`). Use 40428. Any peer configured as 40419 would never receive anything.

## 3. Verified x402 rails
| Rail | Network | Asset | Facilitator | Verified by |
|---|---|---|---|---|
| Hedera | `hedera:testnet` | HBAR `0.0.0` (tinybars) | Blocky402 `api.testnet.blocky402.com` | the agent runtime, built and tested offline |
| Base | `eip155:84532` | USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | `x402.org/facilitator` | `/supported` lists `eip155:84532` exact, upto and batch-settlement (v2). The asset is `@x402/evm` 2.33.0 `defaultAssets.ts:50` |
| 0G | n/a | n/a | n/a | `@x402/evm` has no 0G default asset. 0G joins as a bridge branch, not as a payment rail |

**One server, two facilitators.** `x402ResourceServer` accepts `FacilitatorClient | FacilitatorClient[]` and routes each payment by network (`@x402/core`). So one route can offer `accepts: [HBAR on hedera:testnet, USDC on eip155:84532]`. The buyer chooses the rail. The agent's EVM address `0x80040C8C…C9F0` is the same key on Base and on 0G.

## 4. The design: Drawbridge lanes (DrawbridgeV2, extended without losing its guarantees)

### 4.1 Keep
OPEN → CONFIRMED → CLOSED, the deletion on close, the bounce, `slam()`, the moat paying for return messages, and immutable contracts.

### 4.2 Change, so the bridge can grow
1. **An append-only lane registry, replacing "set peers, then renounce".**
   - `proposeLane(eid, peer, adapter)` starts a public delay (`LANE_DELAY`: 0 on testnet, 48 h or more on mainnet). After the delay, `activateLane(eid)`.
   - **A lane, once active, can never be changed or removed.** It can only be frozen by the permissionless breaker (the `breaker.sol` pattern), and frozen lanes still allow `slam()` refunds.
   - Adding a chain therefore never touches existing crossings.
   - This follows the in-house **CollateralFactory** and **TollDial** pattern: timelocked, permissionless onboarding.
2. **A versioned, chain-neutral payload:**
   `abi.encode(uint8 v=1, uint8 kind, bytes32 id, uint16 adapterId, bytes32 to, uint256 amt, uint64 openedAt, bytes ext)`
   - `to` is `bytes32`, so non-EVM recipients fit later. Hedera account ids already fit via their long-zero EVM form.
   - `ext` carries data specific to an adapter.
   - A receiver refuses a version it doesn't know (BOUNCE), so it fails safe.
3. **An asset adapter per lane**: an interface with `debit(from, amt, ext)` on the source and `credit(to, amt, ext)` on the destination, plus refund.
   - `BurnMintAdapter`: for a token we control on both sides (PAIm, a THOT credit). No liquidity is needed.
   - `LockReleaseAdapter`: locks an asset on the source and releases a **different** asset from a funded vault on the destination, at a rate from a named oracle, with slippage set by the sender. This is the Base USDC → Hedera HBAR leg.
   - `MessageAdapter` (`amt = 0`): moves commitments only (THOT hashes, iNFT state roots), with no value. This is the 0G branch.
4. **A fee unit per chain.** Hedera's JSON-RPC uses weibars (18 decimals) while `msg.value` inside contracts is in tinybars (8 decimals). The toll and the LZ fee math take a per-chain `feeUnit`. The first testnet quote must confirm how LZ's Hedera endpoint denominates `nativeFee` before any value moves.
5. **Every crossing is booked on the agent's HCS ledger:** a `bridge` line carrying the crossing id, src/dst eid and tx ids. `/markets/` shows OPEN or CLOSED status from the events.

### 4.3 Lanes for this event
| Lane | Adapter | Purpose |
|---|---|---|
| Base Sepolia 40245 → Hedera testnet 40285 | LockRelease (USDC → HBAR) **or** BurnMint (credit token), then SaucerSwap to HBAR. See decision D1 | Turn the agent's Base x402 revenue into HBAR at home |
| Hedera 40285 → Base 40245 | the reverse of the same adapter | Refunds and rebalancing |
| 0G Galileo 40428 ↔ Hedera 40285 | Message (`amt = 0`) | **The 0G branch.** The iNFT on 0G (ERC-7857, its native chain) and the agent's THOT commitments on Hedera stay in sync, by crossing ids anyone can check |
| later: any LZ chain | added by `proposeLane` / `activateLane` | Extensibility without redeploying |

### 4.4 Flow: a buyer pays on Base, the agent ends up with HBAR
1. The buyer's agent calls `GET /research`. The 402 answer offers HBAR on Hedera **and** USDC on Base.
2. The buyer pays in USDC on Base. x402.org settles it to `0x8004…` on Base, and the agent books an `earn` line with `rail: base`.
3. The treasury policy runs in signerd, never in the LLM. It applies the per-day bridge cap. When Base USDC rises above a threshold, it calls `raise(40285, hederaAccount, amt, options)` on Base.
4. LZ delivers. Hedera credits HBAR (LockRelease) or the credit token (BurnMint, swapped on SaucerSwap). Hedera sends CONFIRM, and Base closes the crossing.
5. HCS records the `bridge` line, and `/markets/` shows the crossing CLOSED.

## 5. Decisions
**Taken 2026-12-03 (operator):**
- **D1 = (b):** BurnMint credit token, then a SaucerSwap swap to HBAR.
- **D2:** `@x402/evm` installed, pinned at **2.16.0** to match the stack. 2.33.0 would pull a second `@x402/core`.
- **D4:** DrawbridgeV2 imported byte-exact (`38cb090`), with its findings in `drawbridge/IMPORT.md`.
- **D3** stays as proposed.

The original options, for the record:
- **D1, the asset on the Base → Hedera lane:**
  - **(a) LockRelease, USDC → HBAR.** This is literally "Base → HBAR". It needs an HBAR vault we fund on Hedera, plus a rate oracle (Pyth's HBAR/USD and USDC/USD on Hedera; verify the feed ids first).
  - **(b) BurnMint credit token, then a SaucerSwap swap to HBAR.** No vault and no oracle in the bridge. It also produces the Smartest DeFi Agent action. It needs a credit/HBAR pool on SaucerSwap testnet.
  - Recommended: **(b)** for this event, because it doesn't put liquidity at risk and it earns the second Hedera prize. Keep (a) as an adapter for after the event.
  - **(b), what the SaucerSwap research found** ([SAUCERSWAP.md](SAUCERSWAP.md), 2026-12-03):
    - SaucerSwap pools take HTS tokens only: both factories call HTS `associateTokens`/`transferToken` and contain no ERC-20 transfer. So on Hedera, PAI must be an HTS token (hPAI): an adapter behind the same `IPAImBridge`, with 6 decimals, because HTS amounts are `int64`, which caps supply at about 9.22 PAI with 18 decimals.
    - `raise` must refuse amounts that aren't multiples of 1e12.
    - We create and seed an hPAI/WHBAR V2 pool: testnet `poolCreateFee` is $10 (about 205 HBAR) and `mintFee` is $0.05 (1 USD = 10¹⁰ tinycents; an earlier note read these 100× too high).
    - The BlockyDevs plugin's testnet router is `0x0`; use the docs' V2 SwapRouter 0.0.1414040.
- **D2:** install `@x402/evm` (2.33.0, the same family as the `@x402/*` we already use) for the Base rail. That's a download, so it needs your OK.
- **D3, the lane admin on testnet:** the operator key with `LANE_DELAY = 0`. On mainnet: a timelock with no instant path.
- **D4:** import DrawbridgeV2 and its tests into this repo as pre-existing work (pinned to DeltaVerse `a26e000`), and extend it in new commits. This follows the Continuity rule.

## 6. Verification plan
- **Unit and invariant:** extend the existing invariants.
  - `inFlight` = the sum of OPEN amounts, for every lane.
  - An active lane's peer never changes.
  - An unknown version bounces.
  - A frozen lane still slams.
- **Fork:** LZ's `TestHelper` with three mock endpoints using the real eids (40245, 40285, 40428).
- **Testnet:** one crossing per lane, with tx ids recorded in `bridge/deployments/` and on HCS.
- **Hostile:**
  - A peer spoofed on an unregistered eid.
  - A replayed CONFIRM.
  - A payload under the wrong eid (40419).
  - A Hedera fee-unit mismatch.

  These become hostile-env H11–H14.

## Naming: PAI, chain prefixes, xPAI (revised 2026-12-04, operator's convention)
**PAI is the unit: 1 PAI = 1 USDC**, backed by USDC in the CreditWell. Because it is pinned 1:1 to USDC, PAI is also a **measure**: any cryptocurrency priced in PAI is priced in USDC, on whichever chain it sits. Each chain's form carries the chain's prefix, Base included, so PAI can live on any blockchain without its forms being confused:

| Name | Chain | Form | On-chain symbol |
|---|---|---|---|
| **basePAI** | Base (the well chain) | ERC-20 (Solidity contract `PAIm`), 18 dp, minted by the CreditWell (against USDC) and the bridge | `PAI` on the Base Sepolia deploy of 2026-12-04 (fixed); `basePAI` on new deploys |
| **hbarPAI** | Hedera | an **HTS** token behind the `HPAI` adapter, 6 dp (HTS amounts are int64), poolable on SaucerSwap | `hPAI` on the Hedera testnet deploy of 2026-12-04 (fixed); `hbarPAI` on new deploys |
| **gPAI** | 0G | ERC-20 (the same contract as basePAI), 18 dp, minted only by the bridge | `gPAI` (not deployed yet) |
| **ethPAI** | Ethereum | the **BANKON PAI** contract (operator, 2026-12-04): Ethereum's PAI is BANKON PAI, on the same 1:1 USDC peg | — (not deployed) |
| **injPAI** | Injective (EVM) | the same `PAI` contract as basePAI, symbol `injPAI`; no well, so it is redeemed by crossing to a chain that has one (operator, 2026-12-05). LayerZero V2, read on chain 2026-12-05: mainnet chain 1776, endpoint id 30394, with routes to Ethereum, Base and Hedera; testnet chain 1439, endpoint id 40408, with a route to Ethereum Sepolia only, so it cannot be tested against Base Sepolia or Hedera testnet | — (not deployed) |
| **polPAI**, **BTCPAI** | Polygon, Bitcoin | reserved for when those chains join | — |
| **xPAI** | between chains | the **interchain intermediary**: burned on the source and not yet minted on the destination (the bridge's `inFlight`), and the reference form used where an intermediary price point is needed to guarantee an equal exchange of value | none of its own today; an accounting term |

- **Backing:** well USDC × 1e12 = basePAI + gPAI + hbarPAI × 1e12 + xPAI. Every form redeems, through a crossing back to Base, for 1 USDC.
- **One symbol per chain:** `paiSymbol` in `config/*.json`; the deploy script refuses a token whose `symbol()` differs. The address stays the same on every chain (Create3d ignores constructor arguments). Symbols already on chain are immutable, so the two testnet tokens keep `PAI` and `hPAI`; pages and docs show them as basePAI and hbarPAI.
- **A new chain** takes its prefix here first; xPAI is reserved.

### The peg (operator, 2026-12-04)
- **However PAI is minted, it is minted against 1 USDC.** The CreditWell mints basePAI only for USDC deposited 1:1; the bridge mints a chain form only for the same amount burned elsewhere (it never creates PAI). So every PAI in existence traces back to one USDC in a well, which is what holds the price.
- **One peg to start: PAI ⇄ USDC and USDC ⇄ PAI, 1:1, both ways**, with no basket and no oracle price.
- **Redeemable from any chain.** Today the USDC sits in the Base CreditWell, so from Hedera (or 0G) a holder redeems by crossing to Base and calling `redeem`: two transactions, the second on Base. Next: a one-action *Redeem to USDC* from any chain on the page and in the agent's signer (a crossing to yourself on Base, then the redeem). A one-message version (redeem on arrival) would be a contract change.
- **Ethereum: the BANKON PAI contract is ethPAI.** The existing BANKON PAI design (`DeltaVerse/contracts-evm/bankon-pai/src/BankonPAI.sol`, read as a concept source only) averages several USD pegs (USDC, USDT, DAI/USDS), redeems at the lowest, and adds reserve assets. Starting on the single USDC peg means configuring or adapting it to **USDC as the one member** at launch, so 1 ethPAI = 1 USDC exactly like every other form. To be designed before any Ethereum deploy, and each deploy needs the operator's OK.
