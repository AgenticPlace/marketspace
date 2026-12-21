# Drawbridge: full technical reference

The PAI bridge between **Base** and **Hedera** (and 0G): contracts, messages, state machine, fees and the moat, the drawbridge DOWN/UP state, limits and roles, the client page, the agent's programmable transfers, the deploy runbook and the tests. Current as of 2026-12-04. Every claim points at a file. Findings are numbered as in [FINDINGS.md](FINDINGS.md).

- Design rationale and decisions: [../DESIGN.md](../DESIGN.md)
- What the tests found and fixed: [FINDINGS.md](FINDINGS.md)
- Deterministic addresses and salts: [SALT_REGISTRY.md](SALT_REGISTRY.md)
- Imported (pre-existing) code and its provenance: [IMPORT.md](IMPORT.md), [PROVENANCE.sha256](PROVENANCE.sha256)

---

> **Redeployed 2026-12-05 (second deployment).** The addresses in this document are the second deployment's: [deployments/README.md](deployments/README.md).
> - **Names:** the contracts are `Drawbridge`, `PAI` (symbol `basePAI`) and `hbarPAI` (they were `DrawbridgeV2`, `PAIm`, `HPAI`).
> - **Tfee:** the troll fee is the toll's surcharge. 61.8% of it goes to the moat and 38.2% to the **Treasury**, which only the OVERLORD (bankon.eth) redeems from. The first deployment paid that share to RoyalT, which is an iNFT extension and is no longer in the bridge (`contracts/royalt/`).
> - **Comments** in every contract were rewritten to say what the code does; the logic of the bridge, the well and the tokens is unchanged, and the 81 tests pass.
> - **Owner:** on Base Sepolia the governed account `0x2B18…cBa2` since 2026-12-07 (`transferOwnership`, tx [`0x607c…0597`](https://base-sepolia.blockscout.com/tx/0x607c3c05441f38dcbe421ca1034b59ff1928c5e76aef5c106421137f512e0597); read from the chain 2026-12-07). On Hedera agent-8004 for now. Guardian bankon.eth on both. The figures in §4, §12 and §14 are this deployment's, checked against its contracts and receipts on 2026-12-07; the first deployment's measurements are kept under *History* in each section.
> - **Delivery gas to Hedera** is 1,500,000: a first transfer of hbarPAI to an account that never held it costs about 720,000 gas by itself.

## 1. What it is

A **burn-and-mint** bridge for one asset, **PAI**, carried over **LayerZero V2**. PAI is a USDC-backed credit: on Base, the CreditWell mints 1 PAI per 1 USDC deposited and redeems 1:1. A crossing **burns** PAI on the source and **mints** the same amount on the destination, then the destination **confirms** back so the source closes the crossing completely. No pool, no wrapped IOU, no admin mint: supply on every chain is created only by the CreditWell (against USDC) or by a verified crossing (against a burn).

**Naming (operator's convention, 2026-12-04):** PAI is the unit, 1 PAI = 1 USDC, and so a measure of any cryptocurrency's value in USDC. Each chain's form has the chain's prefix: **basePAI**, **hbarPAI**, **gPAI**, and reserved **ethPAI**, **polPAI**, **BTCPAI**. **xPAI** is the interchain intermediary (in flight, or the reference point that guarantees an equal exchange of value). The two testnet tokens deployed 2026-12-04 keep their fixed on-chain symbols `PAI` and `hPAI`. Full table: [../DESIGN.md](../DESIGN.md) "Naming".

| Chain | eid | PAI form | Decimals | Backing |
|---|---|---|---|---|
| Base Sepolia (84532) | 40245 | **basePAI** (ERC-20, on-chain symbol `PAI`; Solidity contract `PAI`) | 18 | the CreditWell holds the USDC |
| Hedera testnet (296) | 40285 | **hbarPAI** (an HTS token behind `hbarPAI`; on-chain symbol `hbarPAI`) | 6 | only by crossing |
| 0G Galileo (16602) | 40428 | **gPAI** (the same ERC-20 contract as basePAI) | 18 | only by crossing |

**Invariant (value conservation):** USDC in the CreditWell = PAI on Base + hbarPAI on Hedera (×1e12) + gPAI + PAI in flight. The price holds because every unit anywhere redeems, through a crossing back to Base, for 1 USDC. Fuzzed in `test/Drawbridge.hardening.t.sol` (`testFuzz_limits_conserveValue`) and `test/hbarPAI.t.sol` (`test_baseToHederaAndBack_staysFullyBacked` and its fuzz).

**Dust rule:** every amount is a whole multiple of 1e12 PAI units (6 decimals), because hbarPAI is an int64 HTS amount at 6 dp (`raise` reverts `DB/dust`; `hbarPAI._units` reverts `Dust`).

## 2. Contracts

| Contract | File | Role | Admin |
|---|---|---|---|
| `Drawbridge` | `src/drawbridge.sol` | the OApp: raise, receive, confirm, bounce, reclaim; lanes, limits, enforced options, gate views | owner (governed account), guardian (brake only) |
| `Troll` | `src/troll.sol` | the tollkeeper: takes the golden toll, keeps the **moat**, pays return messages | none (only the Drawbridge may call it) |
| `Treasury` | `src/treasury.sol` | holds 38.2% of each Tfee and swapPAI's φ fee; only the OVERLORD redeems, and can pass that right on in two steps (`offerOverlord`, `acceptOverlord`) | — |
| `PAI` (the contract behind basePAI and gPAI) | `src/pai.sol` | basePAI / gPAI (solmate ERC-20, EIP-2612 permit); mint/burn only by its gate (CreditWell) and the Drawbridge | none |
| `CreditWell` | `src/credit_well.sol` | USDC ⇄ PAI 1:1 on Base; refuses on chains without USDC | none |
| `hbarPAI` | `src/hbar_pai.sol` | hbarPAI adapter: treasury and supply/wipe key of the HTS token; mint/burn only by the Drawbridge | none |

**Addresses (testnet, Create3d; deployer agent-8004, salts in SALT_REGISTRY.md):** Drawbridge `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa`, CreditWell `0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979`, PAI/hbarPAI `0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE`, Troll `0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0`, RoyalT `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3`. The same address on every chain: the peer of a lane is always the Drawbridge's own address. **Deployed 2026-12-04 on Base Sepolia and Hedera testnet**, source verified (exact match), every transaction in [deployments/](deployments/README.md) (§12).

**LayerZero endpoints:** Base Sepolia `0x6EDCE65403992e310A62460808c4b910D972f10f`, Hedera testnet `0xbD672D1562Dd32C23B563C989d8140122483631d`. Verifier defaults read on chain (FINDINGS 27): one required DVN (LayerZero Labs) each way; Hedera testnet lists only one DVN.

## 3. Messages and the crossing state machine

Payloads (`abi.encode`, first field the kind):

| Kind | Value | Payload | Sent by | Paid by |
|---|---|---|---|---|
| TRANSIT | 1 | `(1, id, to, amt, openedAt)` | source `raise` | the caller (LZ fee in `msg.value`) |
| CONFIRM | 2 | `(2, id)` | destination, after minting | **the destination's moat** |
| BOUNCE | 3 | `(3, id)` | destination, when it refuses | **the destination's moat** |
| RECLAIM | 4 | `(4, id)` | source `slam`, after 30 days | the caller |

**Source (raise, `drawbridge.sol` `raise`):** checks `amt > 0`, `to != 0`, dust, lane active and not frozen, outbound limit (`DB/rate-limit`); `id = keccak(chainid, this, ++nonce, sender, to, amt)`; **burns first**; records `Crossing{from,to,dstEid,amt,openedAt,OPEN}`; `inFlight += amt`; sends TRANSIT with `combineOptions(dst, TRANSIT, callerOptions)`; takes the toll; refunds the excess; emits `GateOpened`.

**Destination (`_lzReceive` TRANSIT):**
1. stale (older than `RECLAIM_DELAY` = 30 days), already cancelled, or lane frozen → mark cancelled, **BOUNCE**;
2. already minted → ignore (exactly-once);
3. over the **inbound limit** → mark cancelled, **BOUNCE** (`InboundLimited`);
4. `try pai.mint(to, amt)`: success → mark minted, **CONFIRM**; failure (e.g. an HTS rule refuses the recipient) → mark cancelled, **BOUNCE**.

**Source again:** CONFIRM → `Gate.CONFIRMED` → `_close` deletes the record and `inFlight -= amt` (`GateClosed`). BOUNCE → re-mints `amt` to `from`, deletes the record (`Slammed`). Duplicates are no-ops.

**Reclaim (`slam`):** after 30 days a still-OPEN crossing can be settled by anyone: RECLAIM goes to the destination, which answers CONFIRM if it minted (source closes) or cancels and BOUNCES if it never did (source refunds; a late transit then bounces too, by the staleness gate). So no crossing can stay open forever, and no crossing can pay out twice.

```
 raise ──► OPEN ──TRANSIT──► [dest] mint ok ──CONFIRM──► CONFIRMED ─► CLOSED (deleted)
             │                     │ refused / stale / over limit
             │                     └──────────BOUNCE──────► refunded to sender (deleted)
             └─ 30 days ─ slam ─RECLAIM─► [dest] minted? CONFIRM : cancel + BOUNCE
```

## 4. Fees, the toll and the moat

- **LayerZero fee:** quoted by the endpoint for the exact payload and options; paid in `msg.value`. On Hedera the quote and `msg.value` are **tinybars**, while JSON-RPC values and `eth_gasPrice` are **weibars** (×1e10). Clients convert (FINDINGS 20).
- **Golden toll (`Troll.collect`, troll.sol:53):** `toll = callFee + Tfee`. The **Tfee**, the troll fee, is the golden ratio's digits placed one decimal position to the right of callFee's first digit, to the coin's last unit (`base/phi.sol`, `Troll.tfeeOf`): a callFee of 0.002 has a Tfee of 0.0001618033988749…, and so has every callFee from 0.001 to 0.00999…. It is not a share of callFee. *(Source corrected 2026-12-20. The contracts live on the testnets were deployed before that and still take 16.18 % of callFee, `toll = callFee × 1.1618…`; they cannot be changed, only redeployed. Figures measured on them elsewhere in this document are under the old formula.)* The moat receives `callFee` plus 61.8 % of the Tfee (`PHI_INV_WAD`); the **Treasury** (`src/treasury.sol`) receives the rest, 38.2 % of the Tfee, computed as the remainder so no unit is lost. So of every toll, **94.68 % goes to the moat and 5.32 % to the Treasury**. Whatever was sent above the LayerZero fee and the toll is refunded in the same transaction.
- **What callFee is (drawbridge.sol:426):** `callFee = (gas measured inside raise, up to the toll + 42,000) × tx.gasprice`. It is not the transaction's whole gas: the 42,000 stands for what the call cannot measure of itself, and on the live raises it comes to about **90 % of the gas used** (428,759 counted of 473,945 used on Base; 418,526 of 463,712 on Hedera). So in practice **the toll is about 1.05 × the raise's own gas fee**, and it follows the gas price.
- **The moat (`Troll.moat`):** a native-token reserve whose **only outflow** is `fundAck`, which pays the LayerZero fee of a CONFIRM or BOUNCE. It can't be withdrawn by anyone. It fills from tolls and donations (an EVM call with value; on Hedera a native HBAR transfer would skip `receive()`, FINDINGS 21).
- **Gas:** `raise` used 473,945 (Base) and 463,712 (Hedera) on the live contracts, and 591,057 when sent through a smart account (623k–725k on mocks). Destination gas enforced, read from the chain 2026-12-07: **1,500,000 into Hedera**, **700,000 into Base**; return messages `ACK_GAS` 150,000 (no minimum is set for answers on either lane, so the constant applies). Clients estimate at the **live gas price** (+30% +50,000): an estimate at price 0 skips the toll and runs out of gas in `Troll.collect` (FINDINGS 25).

## 5. Drawbridge DOWN and UP: the moat as the bridge's integrity condition (FINDINGS 29)

**The insight.** A crossing completes only when the **destination** sends a return message, and that message is paid from the **destination's** moat. Value moving Base → Hedera fills Base's moat (the toll is taken on the source) but drains Hedera's (Hedera pays the CONFIRM). If the far moat is dry, `fundAck` reverts `TROLL/moat-dry`, the whole delivery reverts, and LayerZero keeps the message for retry. The value is **not lost** (burned on the source, recorded in flight, mintable once delivery succeeds), but the crossing **waits** until someone deepens the moat.

So "the bridge is up" has a precise, computable meaning:

> **Drawbridge DOWN** (the connection carries value end to end) ⇔ on the **source**: the lane is active, not frozen, has a value window with room, and its moat can answer crossings from the other side; **and** on the **destination**: its moat can pay at least one return message to the source.
> **Drawbridge UP** otherwise, with the reason.

Views (read-only, `drawbridge.sol`):

| View | Returns |
|---|---|
| `ackFee(eid)` | the LZ fee, in this chain's native unit, for one return message to `eid` |
| `ackCapacity(eid)` | `moat / ackFee(eid)`: how many return messages to `eid` this moat can pay now ("return fares") |
| `gate(eid)` | `(down, reason, canSend, returnFares)`; reason ∈ `DOWN`, `UP:NO_LANE`, `UP:FROZEN`, `UP:NO_LIMIT`, `UP:WINDOW_FULL`, `UP:MOAT_DRY` |

The full state for a crossing A → B is `A.gate(B).down && B.ackCapacity(A) > 0`; a client reads both chains. The page shows it per lane and refuses to raise while it's UP (`UP:FAR_MOAT_DRY` when the far side is the cause); the agent's signer refuses the same way. The state is **computed, not set**: it lowers itself when the window refills or the moat is deepened, with no admin action. It is the governance brakes (freeze, lower limits) plus a liquidity condition on the return channel.

**At deploy the moat is empty**, so a fresh bridge is UP (`UP:MOAT_DRY`) until seeded. The deploy script seeds it (`moatSeed` per chain in `config/*.json`: 0.005 ETH on Base, 20 HBAR on Hedera).

**Proven (`test/Drawbridge.hardening.t.sol`):**
- `test_gate_readsEveryReasonTheBridgeIsUp`: NO_LANE, NO_LIMIT (default-deny), DOWN, WINDOW_FULL after a full window, DOWN again as it refills, FROZEN.
- `test_moat_dryFarSide_crossingWaits_valueSafe_thenCompletesWhenRefilled`: with B's moat at 0, B reports `UP:MOAT_DRY`; a raise that ignores it burns on A, B's delivery reverts and mints nothing, value is conserved (in flight); a donation refills B, the gate goes DOWN, delivery and the CONFIRM complete, the crossing closes.

**Next steps, designed, not yet built:**
1. **Carry the return fare.** Each TRANSIT carries its own return fare with it (LayerZero `lzReceive` value option, or a native drop to the far Troll), so every crossing pays its round trip and the moat becomes a buffer for bounces, reclaims and fee spikes, not the main funding.
2. **Enforce the far half on chain.** Piggyback the destination's `ackCapacity` on every CONFIRM/BOUNCE, so the source learns the far moat over the same verified channel (no oracle) and refuses a raise when `openCrossings[eid] ≥ farCapacity[eid]`.

## 6. Limits, roles and enforced options (FINDINGS 27, 28)

- **Value limits, per lane, both directions** (`outLimits`, `inLimits`): a linearly decaying window, like LayerZero's RateLimiter. **Default-deny:** limit 0 carries nothing. Outbound over the limit: `raise` reverts before anything is spent. Inbound over the limit: the transit **bounces** and the source refunds (LayerZero's RateLimiter limits outbound only; an inbound revert would leave a message stuck). Testnet: 1,000 PAI per day each way per lane. `available(eid)` returns what can cross now.
- **Asymmetric changes:** `setLimits` applies at once when it tightens (or the lane is not yet active); loosening an active lane waits `LANE_DELAY` (`LimitsPending`, then anyone calls `applyLimits`). `lowerLimits` (owner or guardian) only lowers.
- **Lanes:** `proposeLane` (owner) → `activateLane` (anyone, after `LANE_DELAY`) → optionally `freezeLane` (owner or guardian; one way). An active lane can never be changed or removed; `setPeer` is disabled.
- **Enforced options** (`OAppOptionsType3`): the owner's minimum destination gas for TRANSIT and RECLAIM is combined into every `raise` and `slam`, so no caller can underfund delivery.
- **Roles (operator's decisions, 2026-12-04):**

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Owner (rules, loosening, lanes, delegate) | the HITL governed account `0x2B18…cBa2` (Bloxchain, timelocked, human-approved) | bankon.eth `0x10f7…D169` (no Bloxchain factory on Hedera) |
| Guardian (freeze, lower limits; nothing else) | bankon.eth | bankon.eth |

  `transferOwnership` also moves the LayerZero endpoint **delegate**, so verifier/library config follows the owner. Deploy: `BRIDGE_OWNER`, `BRIDGE_GUARDIAN`, and `BRIDGE_OWNER_IS_EOA=1` for a wallet owner (refused otherwise, so a mistyped contract address can't slip through).

## 7. Hedera specifics (FINDINGS 16–23)

- hbarPAI is an HTS token with **6 decimals**; `hbarPAI` holds the supply and wipe keys; `burn` wipes from `msg.sender` of `raise` only, so no approval is needed on Hedera.
- A recipient must have hbarPAI **associated** or a free auto-association slot; otherwise the mint fails and the crossing **bounces** back (no stuck message).
- Units: tinybars inside the EVM, weibars on JSON-RPC (×1e10). Gas limit 15M per transaction.
- `hbarPAI.init()` creates the token, payable in HBAR; anyone may call it once. **10 HBAR was too little** on testnet (HTS rc 9 `INSUFFICIENT_TX_FEE`; the fee is about $1 = 20.4 HBAR at the testnet rate): 35 HBAR worked, 10.68 HBAR stayed in the adapter for auto-renewal (FINDINGS 30). Foundry can't simulate the HTS system contract, so the deploy runs in two stages (`HTS_INIT_SEPARATE=1`, then `init()` with cast, then the script again).
- Fund the moat only with an EVM call (FINDINGS 21).

## 8. The client page: `www/drawbridge/`

Since 2026-12-04 the site is split by audience, with one header, footer and stylesheet (`www/ap-shell.js`, `www/ap.css`) on every page:

| Page | For | What is on it |
|---|---|---|
| `www/drawbridge/index.html` | someone crossing | the Bridge card alone, with popup notes and the activity log in a note (`drawbridge-cross.js`) |
| `www/drawbridge/crossings.html` | someone who crossed | balances and recent crossings of the connected wallet, and find a crossing by its id (the same script) |
| `www/diagnostics/index.html` | anyone checking | gas station (`gasstation.js`), lanes, contracts checked live, recent crossings (`drawbridge.js`), bridge and governance events (`governance.js`) |
| `www/overlord/index.html` | the operator | who controls the bridge and the handoff steps (`governance.js`), requests waiting for a decision, the guardian brake, the agent's limits, the open operator items (`overlord/overlord.js`) |

`faq.html` is the bridge FAQ and `technical.html` is this document, generated by `docs/review/build.py`. Every script looks its panels up and skips the ones a page does not have, so the same files serve all three pages.

**The Bridge card.** One raised card (up to 560 px wide) on its own surface, with two panes inside: *You send* is a recessed well, *You receive* is filled, and each has the amount on the left and one pill on the right holding the token and the chain. Then one button whose label is the state ("Connect wallet", "Enter an amount", "Fix the receive address", "Bridge 2 PAI to 0x12…ab on Hedera testnet"), one line with the drawbridge's state and the total cost, and *Cost, limits and speed* for the breakdown. Errors and results appear under the button in words; the raw log is under *Details*.

**Token colours.** A token's name is drawn in two colours: the chain's prefix in that chain's colour (base in Base blue `#0052FF`, hbar in Hedera's ultraviolet `#8259EF`, each lightened or darkened for contrast in the two themes), and PAI in the green of paper money. A small coin beside it has a green centre and a ring in the chain's colour. Only colours are used: no partner logo appears on the card (`docs/project/BRANDING.md`).

The same colours are applied to token names in the text of every page (the landing, the FAQs, Diagnostics, OVERLORD, the docs book and the roadmap) by `www/ap-shell.js`, which wraps the names as the page is drawn and as it changes; code, form controls, buttons and drawings are left alone.

**Open and closed.** The client pages say *Bridge open* or *Bridge closed: reason*, with the contract's reason in words. They are the contract's `down` and `up` (`gate()`); the technical pages keep those names.

**Redeem as ETH, pay with ETH (swapPAI).** `src/swap_pai.sol` stands beside the CreditWell and does not change it. `redeemAs` takes the caller's PAI, redeems it at the well for USDC at 1:1, swaps the USDC along a Uniswap v3 path (SwapRouter02 `exactInput`) and sends the result on, unwrapped to ETH if asked. `payWith` swaps a coin (or ETH) into USDC and deposits all of it for PAI. The caller gives the path, the least they accept and a deadline; the market sets the price, so there is no oracle; the caller pays the pool fee and price impact.
- **The φ fee.** Both calls are payable. At the end the contract measures the gas used, as `drawbridge.sol` does (`(g0 − gasleft() + 42,000) × tx.gasprice`), takes the φ fee on it, the golden ratio's digits one decimal position to the right of the gas fee's first digit (`base/phi.sol`; a gas fee of 0.002 pays 0.0001618033988749…; corrected in the source 2026-12-20, the swapPAI live on Base Sepolia still takes 16.18 % of the gas fee until it is redeployed), from the coin sent, sends all of it to the Treasury and returns the rest. Too little sent reverts with `SWAP/fee`. The fee is on gas, not on PAI, so the 1:1 holds.
- **The Treasury** (`src/treasury.sol`, operator 2026-12-05: "only OVERLORD can redeem from treasury"). Anyone may pay in (`received` counts it). Only the OVERLORD, bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, fixed at deployment, may call `redeem(to, amount)` or `redeemToken(token, to, amount)`; there is no setter and no transfer of that right. It replaces RoyalT for this fee because RoyalT pays out to a fixed `CROWN` (still the `0x…dEaD` placeholder) whenever anyone calls `render()`. The bridge's own toll still goes to the deployed RoyalT, which cannot be changed; for a new deployment `CROWN` can be this Treasury. A sender that forwards only 2,300 gas (`transfer`) cannot pay in, because paying in is counted. Address (Create3d, agent-8004, salt `agenticplace/drawbridge/treasury/v1`): `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3`. Tests: `test/Treasury.t.sol`, 7. Since the 2026-12-05 redeployment the Treasury also receives 38.2% of every Tfee from the Troll, exists on Hedera at the same address, and its redeem right can be passed on: the OVERLORD calls `offerOverlord(next)` (changeable or withdrawable until taken), and `next` itself calls `acceptOverlord()`. No one else can start, redirect or complete it, and the right cannot be given up (`test/Treasury.t.sol`, 11 tests including a fuzz).
- **Safety.** No owner, no setter; a reentrancy lock; plain ETH is refused unless it comes from unwrapping.
- **The page** (*Your balances and recent crossings*) quotes all four fee tiers through QuoterV2, uses the best, sets the least at 99.5% of the quote, and sends twice the expected φ fee (the rest comes back). It offers the option only when code is at the contract's address (Create3d, agent-8004, salt `agenticplace/drawbridge/swappai/v1`: `0x88695F29e3A56F38411C27b1a9b03eC9C6854797`); it is there now.
- **Live on Base Sepolia since 2026-12-05** (operator's OK "deploy"): Treasury `0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3` ([deploy](https://base-sepolia.blockscout.com/tx/0x981d7baea8d865792b14d374cf8ad659318cff2de5b39c84ced8ad1c431dbea2)), swapPAI `0x88695F29e3A56F38411C27b1a9b03eC9C6854797` ([deploy](https://base-sepolia.blockscout.com/tx/0xacb2512cbefa6c28960980d8082fc33fe3446e93ae90c1651ac4eeb4b1306cb1)), both through Create3d from agent-8004, source matched on Sourcify. Live test: [redeem 1 basePAI as ETH](https://base-sepolia.blockscout.com/tx/0xcf3581d3e9402887ba486ace45d236e0edd74fe6b660b1f41e1c89b54347a091) (1 USDC left the well, 277,479,464,406,809 wei arrived, exactly the quote; φ fee 254,730,310,736 wei to the Treasury) and [pay 0.0005 ETH](https://base-sepolia.blockscout.com/tx/0x948ef75fc56b009b94ba0693c59a8ba9321b489accb7bc3dfecbd8b84bc35c29) (2.008252 USDC bought and deposited, 2.008252 basePAI minted). After each the well's USDC equalled the PAI supply and swapPAI held nothing (`test/logs/2026-12-05/swap-pai-live.log`). Tests before that: `test/swapPAI.fork.t.sol`, 13 against the live Base Sepolia contracts on a fork, including that the well's USDC equals the PAI supply and the contract holds nothing after every call, that the fee lands in the Treasury and is counted there, and that the payer cannot take it back while the OVERLORD can; the page run is in `test/logs/2026-12-05/swap-pai.log`.
- **Uniswap v3 on Base Sepolia**, read on chain 2026-12-05: SwapRouter02 `0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4`, QuoterV2 `0xC5290058841028F1614F3A6F0F5816cAd0df5E27`, factory `0x4752ba5DBc23f44D87826276BF6Fd6b1C372aD24`; the USDC/WETH pools hold little, so prices there are not real-world prices.
- **Other PAI versions.** hbarPAI and gPAI reach the same exit by crossing to Base first; ethPAI would have its own swapPAI beside its well. While testing, a display fault was fixed: the redeem form in that panel was printed as `[object …]`.
- **Dollar value on Hedera.** The cost list shows the total in dollars on Hedera, from the exchange-rate system contract at `0x168` (the rate the network prices fees with; Hedera says it is not a live price oracle, and the page says it is a guide).

**Gas on arrival.** A switch under the two panes. Switched on, it opens the amount: *A few transactions* (0.0001 ETH), *Plenty* (0.0005 ETH) or a custom figure up to 0.01 ETH. The page adds a LayerZero executor native drop to the receive address to the crossing's options (the same option type as the prepaid return fare, FINDINGS 31), prices the crossing with and without it, and shows the difference as its own row in the cost list before anything is sent. It is offered **from Hedera to Base only**: into Hedera the executor delivers at most 0.01 HBAR in all, less than one transaction, and the switch says so instead of opening a field. Measured on testnet 2026-12-05: 0.0005, 0.002 and 0.01 ETH are accepted and combine with the return-fare drop; 0.05 ETH is refused (`Executor_NativeAmountExceedsCap`). Quotes are tested (`test/logs/2026-12-05/drawbridge-gas-on-arrival.log`); **a live crossing with gas on arrival has not been sent yet.** The idea comes from the operator's own THRUST bridge page.

**The PAI page.** `www/pai.html` is the one page that links to everything about PAI: whether it is deployed, every contract with its address, verified source and deploy transaction, the GitHub source files, the rules the code enforces, who controls what, and every document and proof. Four figures are read live when it opens (`www/pai.js`): basePAI supply, hbarPAI supply, USDC in the CreditWell, and whether they match.

**DRAWBRIDGE as its own product.** The bridge's pages (the bridge, its FAQ and this reference) carry the DRAWBRIDGE name in the header and footer and a short menu of their own (Bridge, How it works, Technical, Status), with one link back, *by AgenticPlace*. The bridge page has its own backdrop (a water tone, clearly darker or lighter than the card) and the card has a wider frame at the sides (26 px) and a 2 px edge. `www/ap-shell.js` does this for any page whose `data-page` starts with `bridge`. On every page the footer is short and sits at the bottom of the window when the page is shorter than the window.

**Alignment.** Everything in the bridge column sits on one vertical line, 32 px in from the card's edge (12 px card padding + 20 px pane padding): the heading, the connection row, the labels and amounts, the status line, the cost list, and the links and sections under the card. Inner corners are concentric with the card's (28 px outside, 16 px inside). Each pane has the same three rows (label, amount with the token pill, one small line), and vertical steps are 4, 8 and 12 px.

**The wallet's network.** Once connected, the top of the card shows the address and a pill with the network the wallet is on. The pill is a menu: choosing Base Sepolia or Hedera testnet asks the wallet to switch (`wallet_switchEthereumChain`, then `wallet_addEthereumChain` if the wallet does not know the chain) and sets the send side to it. Choosing a send chain in the pane asks the wallet to follow. When the wallet is on any other network than the send side, the pill turns amber, a line says which network it is on, and both that line's button and the main button read "Switch wallet to …"; nothing can be sent until they match. A declined switch is reported in the card. Checked in `test/logs/2026-12-05/drawbridge-network-pill.log`.

**The amount field** takes digits and one decimal point. A typed letter is refused; pasted text is reduced to its digits (a comma becomes the point).

**Search and sharing.** Every page carries a generated block of search and sharing tags, and the site has a sitemap, a web manifest and the DeltaVerse $ icon; see `www/drawbridge/README.md` and `docs/review/seo.py`.

**Sign in is separate.** The header's *CONNECT* button is login333 (sign in with a wallet) and is optional here. It carries a slow green sheen so it is noticed, and turns candle green on hover; the card's *Connect wallet* is all a crossing needs. A login333 server whose own domain is a loopback host answers pages on any loopback port and writes that page's host into the message (`agent/src/login333.ts`, tested in `agent/test/login333.test.ts`); a server on a public domain answers only its listed origins. If the server does not answer, the button says so in words. If the wallet refuses to sign because the site is not authorised for the account (error 4100), the page opens the wallet's account chooser and tries once more with the account it returns; if the wallet still refuses, the panel says to connect the site to that account in the wallet (`test/logs/2026-12-05/login333-unauthorized-account.log`).

**Connecting.** The card connects a wallet directly (EIP-6963 discovery, `window.ethereum` as the fallback, `eth_requestAccounts`); it needs no server and no sign-in, so any client with a wallet can use the bridge. It shows *Connected*, the address and whether the wallet is on the source network, and follows `accountsChanged` and `chainChanged`. A login333 session from the header is used when there is one.

**Cost before you commit.** With an amount entered, the card lists what is sent, what the recipient gets, network gas, the LayerZero fee, the bridge toll and the total, from the same quote the transaction uses. If the wallet's native balance is below the quoted value, the button says so and stays off.

**Progress and result.** Each step (approve, deposit, raise, delivery, confirmation) shows its explorer link as soon as its transaction hash is known, with LayerZero Scan for the message, and the card ends with *Completed* or *Failed* in words (a bounce is a failure that returns the PAI to the sender).

**The receive address.** The sender is the recipient by default. *Change* opens a field for a `0x…` address or, towards Hedera, an account `0.0.N` (resolved through the mirror node). It is checked as you type; a custom address that is empty or invalid disables the button, and the full address is shown before the wallet opens and written to the log. A recipient that cannot hold hbarPAI makes the crossing bounce back to the sender.

**OVERLORD layout.** A strip of six numbers first (who owns the account, handoff progress, requests waiting, time to the next release, lanes open and frozen, the timelock), then tables: requests waiting, the brake (one row per lane with its limits), roles, and the handoff steps with their transactions. The open-items list is fetched and shown only after a sign-in that login333 recognises as OVERLORD (rung 7 or above); everyone else gets a link to the public documents that hold the same items. That gate is the OVERLORD protocol: the list is not on the site. The page sends the login333 session to the agent server, which recognises the wallet again and answers `GET /login333/overlord/todo` only at the OVERLORD rung or above (`agent/src/login-wire.ts`, tested in `agent/test/overlord-gate.test.ts`). The site publishes neither the operator's to-do nor the roadmap's "Blocked on you" section; both remain in the source repository.

**OVERLORD actions.** Anyone can read the page; a button is enabled only for the wallet that holds the role, and the contracts enforce it regardless. Each action is simulated with `eth_call` first, and the exact call (network, to, data) is shown for other wallets: handoff step 6 (`transferOwnershipRequest`), approve and cancel of a governed request or of the handover, `lowerLimits` and `freezeLane`. Role-gated reads (`getPendingTransactions`, `getTransaction`) are made `from` the recovery address. Rehearsed on a fork: `test/run/overlord-fork.sh`, 25 checks (§11).

A keyless page (viem 2.58.8 pinned on esm.sh; the wallet signs; sign-in via login333). **"From"** picker: Base Sepolia or Hedera testnet (`?from=hedera`).

| Action | Base | Hedera |
|---|---|---|
| Balances | USDC, PAI, ETH | hbarPAI (via `hbarPAI.balanceAsPAI`), HBAR |
| Drawbridge state | per lane: DOWN/UP with reason, return fares here and there | same |
| Cross | approve (only if needed) → deposit (only the missing PAI) → raise; LZ fee quoted, toll budget refunded | raise only; fee in HBAR (quote ×1e10) |
| Send (same chain) | PAI or USDC `transfer` | hbarPAI `transfer` through the HTS token's ERC-20 facade |
| Redeem | PAI → USDC at the CreditWell | — (cross back to Base) |
| Your crossings / Find a crossing / Reclaim | last ~50 min of `GateOpened` (200-block log chunks, FINDINGS 26) + crossings remembered in the browser; lookup by id; reclaim after 30 days | same, on Hedera |

Every write is simulated with `eth_call` first, so a refusal is shown without spending gas. Local testing only: `?rpc=http://127.0.0.1:<port>&draw=…&well=…` (overrides accepted only with a local RPC).

<a id="9-programmable-transfers-for-agents-agentsrctransferts--signerd-post-transfer"></a>
## 9. Programmable transfers for agents

An agent states an **intent**. The signer turns it into one exact transaction, decodes that transaction back, checks it against policy, and only then signs. The agent process never holds a key. Code: `agent/src/transfer.ts` (the guard) and `agent/src/signerd.ts` (`POST /transfer`, the signer).

**State today:** built and tested, and **switched off** (`agent/policy.json` → `transfer.enabled` is `false`). It is wired to the testnet deployment only. Nothing here is on a mainnet.

### The call

```jsonc
POST /transfer   (Unix socket, owner-only)
{ "intent": { "kind": "send",   "chain": "base",   "to": "0x…", "amountPai": "1000000000000000000" } }
{ "intent": { "kind": "cross",  "chain": "hedera", "dstEid": 40245, "to": "0x…", "amountPai": "…" } }
{ "intent": { "kind": "redeem", "chain": "base",   "amountPai": "…" } }
→ { kind, chain, amountPai, hash, crossingId? }   or 409 with the reason
```

Amounts are always 18-decimal PAI units, on both chains. hbarPAI has 6 decimals, so an amount must be a whole multiple of 1e12.

### The guard, in order

| # | Check | Where | Limit in policy now |
|---|---|---|---|
| 1 | Amount is positive, a multiple of 1e12, within the per-transfer cap and the rolling 24-hour cap (recorded in `state/transfers.jsonl`) | `checkIntent` | 20 PAI per transfer, 50 PAI per day |
| 2 | Recipient is the agent itself or on the closed `payees` list. An injected prompt can't add a payee | `checkIntent` | `payees` is empty |
| 3 | A crossing goes only to a destination allowed from that chain | `checkIntent` | Base → 40285, Hedera → 40245 |
| 4 | The transaction built is decoded and its target, selector and every argument compared with the intent; its LayerZero options are exactly the configured ones | `inspectTransfer` | |
| 5 | The value sent is within the fee ceiling for that chain | `inspectTransfer` | 0.02 ETH on Base, 20 HBAR on Hedera |
| 6 | The agent holds enough of the token; the lane is active and not frozen; this side's gate is DOWN; the far side's moat can pay the answer (§5) | signerd | |
| 7 | Gas is estimated at the live gas price | signerd | |

A failed check returns 409 with the reason and signs nothing.

### What a crossing costs the agent

The agent pays what any sender pays (§14): the raise's gas, the LayerZero fee and the Troll fee. It sends up to the fee ceiling and is refunded the rest in the same transaction.

| | Base → Hedera | Hedera → Base |
|---|---|---|
| Measured on the deployed contracts (§14) | 0.00015714 ETH | 4.0125 HBAR |
| Extra the agent adds | 1,000,000 delivery gas above the enforced 1,500,000 | 1,000,000 delivery gas above the enforced 700,000, and the **prepaid return fare**: Base's `ackFee` + 10 %, dropped into Base's moat (at most 0.0005 ETH) |
| What the extra costs | roughly 0.000044 ETH (from the two measured fees: 0.00015131 at 1,000,000 gas, 0.00017338 at 1,500,000) | the drop added about 2.9 HBAR when measured (§14, History) |
| Fee ceiling against the cost | 0.02 ETH, about 100 times the cost | 20 HBAR, about 3 times the cost with the drop |

### Before mainnet

**Rehearsed on copies of both live chains, 2026-12-07.** The whole deployment ran on forks of Base and Hedera mainnet as bankon.eth, from the forge script and from the deployer page. What it showed, which testnet could not: LayerZero's default verifier for this route on mainnet is a placeholder that refuses every message, so the bridge pins its own (LayerZero Labs and Horizen) through `proposeConfig`; a live lane and its verifiers each wait one day; one answer from Hedera to Base is quoted at 57.8 HBAR against 2.1 on testnet, so the moat is funded from the live quote, last; one answer from Base to Hedera is 0.000199 ETH. Settings: `config/mainnet.json`. Record: [the OVERLORD handoff, section 2](../../deploy/OVERLORD_HANDOFF.md).


These are open. None is done.

1. **Deploy and fill in.** `policy.transfer.chains` holds testnet chain ids, RPC endpoints and addresses. A mainnet needs its own entries after its own deploy (§10), and `enabled` set to `true`.
2. **Set the caps for real money.** 20 PAI per transfer and 50 PAI per day are test values, and 1 PAI is 1 USDC. `payees` must be filled deliberately: it is the only way funds leave to anyone but the agent.
3. **Tighten the fee ceiling on Base.** 0.02 ETH is about 100 times a crossing's cost. It is refunded above cost, but it is also the most a wrong quote could spend. Size it from mainnet's measured fee.
4. **Drop the extra delivery gas, or size it.** The enforced minimum already covers the largest delivery measured (1,090,006 of 1,500,000 into Hedera; 338,088 of 700,000 into Base). The agent's extra 1,000,000 buys nothing on those figures and is charged on every crossing. Set `lzReceiveGas` to `0` unless mainnet deliveries measure higher.
5. **Re-measure the return fare path.** Whether a crossing can prepay its return fare depends on LayerZero's executor: on testnet it caps native drops into Hedera at 0.01 HBAR, so only Hedera → Base prepays. Read the cap on mainnet before relying on either direction, and set `prepayReturn.maxDrop` from mainnet's `ackFee`.
6. **Fund the moats and watch them.** A crossing into a chain is answered from that chain's moat, and tolls refill it only in part (2.5 % of a fare on Base, 41 % on Hedera). Until the toll floor exists (§14), the Hedera moat needs topping up by hand; the agent refuses to send when the far moat can't answer.
7. **Finish the ownership handoff.** Base's Drawbridge is owned by the governed account; Hedera's is still owned by agent-8004 (§13).
8. **Use dedicated RPC endpoints.** The policy points at public endpoints, which rate-limit.

<details>
<summary>Learned on testnet: what shaped the guard</summary>

- **Estimate at the live gas price.** An estimate at price 0 skips the toll and then runs out of gas in `Troll.collect` (FINDINGS 25). The signer always estimates at the price it will pay.
- **Hedera has two units.** The LayerZero quote and `msg.value` are in tinybars; JSON-RPC values and the gas price are in weibars, 10^10 smaller (FINDINGS 20). The fee ceiling is kept in the wire unit of each chain so the two are never mixed.
- **A crossing can strand on a dry moat.** The contract's `raise` doesn't check the far moat; the delivery would revert and wait for a retry. So the signer reads the far side's `ackCapacity` and refuses first (FINDINGS 29, 31).
- **A fee storm raises the toll mid-flight.** In the 10,000-transaction test, raises sent with a fixed value began reverting `TollUnpaid` as Base's base fee climbed. The agent sends its ceiling and takes the refund, so it kept working.
- **A first delivery to a new Hedera account is the expensive one.** The recipient's first hbarPAI costs about 720,000 gas by itself, which is why the lane enforces 1,500,000.
- **The return fare can be prepaid in one direction only**, for the executor's cap above. The guard accepts exactly one native drop, to the Troll, of the amount the signer read itself.
- **Tests:** `agent/test/transfer.test.ts`, 9 tests: both chains' units, both crossing directions, redeem, every intent check, every tampered field, the return-fare drop. Fork rehearsal against the deployed contracts: `agent/src/tools/transfer-fork.ts`.
- **The older call remains.** `POST /bridge/raise` (Base USDC → hbarPAI to the agent itself) still serves the automatic revenue sweep.

</details>

## 10. Deploy runbook (`script/DeployDrawbridge.s.sol`)

```sh
cd bridge/drawbridge
# Base Sepolia (owner = the governed account; it must exist on Base Sepolia first)
BRIDGE_OWNER=0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2 BRIDGE_GUARDIAN=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
  ../../keycreator/with-password.sh agent-8004 -- forge script script/DeployDrawbridge.s.sol \
  --rpc-url https://sepolia.base.org --keystore ../../bankon-vault/keystore/agent-8004 --password-file {PW} --sender 0x80040C8C06B886654bCc48fFf648514b7A2dC9F0 --broadcast
# Hedera testnet (owner = bankon.eth's wallet)
BRIDGE_OWNER=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 BRIDGE_OWNER_IS_EOA=1 BRIDGE_GUARDIAN=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
  … same, --rpc-url https://testnet.hashio.io/api
```

What it does, in order: refuses a chain not in the config, an endpoint whose `eid()` differs, a non-canonical Create3d; deploys the Treasury, Troll, PAI or hbarPAI (+ `init()` on Hedera), CreditWell (Base), Drawbridge at the predicted addresses; checks every wiring; proposes a lane to every other configured chain with **limits** and **enforced gas**; **seeds the moat**; sets the **guardian**; hands **ownership + delegate** to `BRIDGE_OWNER`. A re-run after the handover only verifies. Then `activateLane` on each side (anyone, after the delay). Mainnet needs `ALLOW_MAINNET=1`, a pinned `RoyalT.CROWN`, and the operator's OK.

Still to do before live crossings: pin the verifier (ULN) config explicitly per pathway; measure Hedera destination gas on the first crossing and set `transitGas` to measured ×1.25.

## 11. Tests and evidence

| Suite (`bridge/drawbridge/test/`) | Tests | Covers |
|---|---|---|
| `Drawbridge.hardening.t.sol` | 10 | limits both ways, inbound bounce, guardian, delayed loosening, enforced gas, value-conservation fuzz, **gate reasons, dry far moat** |
| `Drawbridge.hostile.t.sol` | 17 | hostile scenarios H1–H14 (replay, stale, double mint, fee units…) |
| `Drawbridge.lanes.t.sol` | 9 | lane registry: propose, delay, activate, freeze, no peer changes |
| `Drawbridge.lz.t.sol` | 6 | end to end on LayerZero's mock endpoints |
| `Drawbridge.closure.t.sol` | 2 | invariants: every crossing closes completely |
| `hbarPAI.t.sol` | 11 | hbarPAI on a simulated HTS; Base → Hedera → Base stays fully backed (+ fuzz) |
| `CreditWell.t.sol` | 8 | USDC ⇄ PAI 1:1, dust |
| `Troll.t.sol` | 4 | toll split, refund, moat-only outflow |

Agent: `agent/test/transfer.test.ts`, `agent/test/bridge.test.ts` (all agent tests: 87 pass, 0 fail).

OVERLORD page: `test/run/overlord-fork.sh` (`bloxchain/overlord-fork.ts`) rehearses every action of `www/overlord/` on an anvil fork of Base Sepolia with the role holders impersonated: step 6, approve and cancel of a governed request and of the handover, `lowerLimits`, `freezeLane`, and each refusal (wrong wallet, inside the timelock, raising a limit, a lane that is not active). 25 checks pass; log `test/logs/2026-12-04/overlord-fork.log`.

Logs (`test/logs/2026-12-04/`): `drawbridge-hardening.log`, `drawbridge-hitl-owner-fork.log`, `drawbridge-ui-fork.log`, `drawbridge-transfers-fork.log`, `drawbridge-moat-gate.log`, `cctp-usdc-sepolia-to-base.log`. Run suites one file at a time (`forge test --match-path test/<file>`); a full parallel compile runs out of memory on this machine.

<a id="12-deployed-testnet-2026-12-04-and-the-first-live-crossings"></a>
## 12. Deployed (testnet, second deployment 2026-12-05) and its live crossings

Every deployed contract, from its blockchain address to its source file and line, with its deploy transaction and verified source: **[deployments/README.md](deployments/README.md)** (machine-readable: [deployments/testnet.json](deployments/testnet.json); raw Foundry broadcast records: [deployments/tx-records/](deployments/tx-records/)). All nine contracts are exact matches on Sourcify (runtime and creation), so Blockscout (Base) and HashScan (Hedera) show the source. `testnet/proof.json` re-checks every address and transaction live (`docs/status/TESTNET_PROOF.md`).

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Owner | the HITL governed account `0x2B18…cBa2` (since 2026-12-07, §13) | agent-8004 (interim) |
| Guardian | bankon.eth | bankon.eth |
| Moat seed | 0.005 ETH | 20 HBAR |
| Moat now (2026-12-07) | 0.0049083 ETH = 43 return fares | 13.066 HBAR = 6 return fares |
| Return fare (`ackFee`) | 0.000113736 ETH | 2.1460 HBAR |
| Lane | 40285 active, delivery gas 1,500,000; 40428 (0G) proposed only | 40245 active, delivery gas 700,000; 40428 proposed only |
| PAI form | basePAI `0xeD02…59aE` (symbol `basePAI`; contract `PAI`) | hbarPAI = HTS `0.0.11740529` behind `hbarPAI` (symbol `hbarPAI`) |

**Crossings on this deployment** (costs hop by hop in §14):

| | Direction | Raise | Delivered | Sender paid |
|---|---|---|---|---|
| 2026-12-05, agent-8004, 5 PAI | Base → Hedera | [`0xadc1…0e73`](https://base-sepolia.blockscout.com/tx/0xadc1a0ca89a506f7e2cc0970ffe3958cb62d685ebaa02c31ce1b9adc02ab0e73) | [`0x8482…d01e`](https://hashscan.io/testnet/transaction/0x8482a8eeced49c1ba356fdae42387aaff9c202e4a9397b6a9b1bb420b27ad01e), by hand after the first try ran out of gas | 0.00015714 ETH |
| 2026-12-05, agent-8004 | Hedera → Base | [`0xb1f8…8da6`](https://hashscan.io/testnet/transaction/0xb1f81ec6c7aa06e1ed7cd8619a2aa8bab944e1d6dd3f8b4fb4ba7c8e661a8da6) | [`0xe902…241a`](https://base-sepolia.blockscout.com/tx/0xe902210bb914c7e228d1b76c4d51554d12d9b0096f068f1129ab67d6affc241a) | 4.0125 HBAR |
| 2026-12-07, the operator's wallet, 1 PAI | Base → Hedera | [`0xaca5…96a2`](https://base-sepolia.blockscout.com/tx/0xaca50510a9b189a16fbd00ac52a21eb1643bd8fb5dbbef2b208d624b282396a2) | [`0x6ab9…92e9`](https://hashscan.io/testnet/transaction/0x6ab9adc601db3847167bd3ca64293f25e249968a2bb8667257f4f0ddd8c692e9), 42 s later | 0.00018253 ETH |

Logs: `test/logs/2026-12-05/bridge-redeploy-v2.log`, `test/logs/2026-12-07/operator-bridge-test-1.log`.

<details>
<summary>History: the first deployment (2026-12-04) and its first crossings</summary>

The first deployment (`deployments/README-v1.md`) was owned by agent-8004 on Base and bankon.eth on Hedera, with basePAI at `0x6198…25a3`, and paid the Tfee's 38.2 % to RoyalT. Its moats were seeded with 0.005 ETH (43 return fares) and 20 HBAR (9 return fares).

| Direction | Raise | Delivered (mint) | Confirmed back (closed) | Time |
|---|---|---|---|---|
| Base → Hedera | `0x211c…ed97` | `0x0f0c…9830` | `0x9063…4611` | landed 47 s, closed +16 s |
| Hedera → Base | `0xf7f3…c494` | `0x4d86…65d0` | `0x1fa8…9009` | landed 47 s, closed 94 s |

Then 1 basePAI was redeemed for 1 USDC, leaving CreditWell USDC 0 = basePAI 0 + hbarPAI 0 + in flight 0. Base → Hedera cost the sender 0.00020264 ETH (gas 0.0000041765 + LayerZero 0.00019544 + Troll fee 0.0000030220); Hedera → Base 3.9001 HBAR (gas 0.81040 + LayerZero 2.2392 + Troll fee 0.85056). Log: `test/logs/2026-12-04/drawbridge-live-crossings.log`; deploy log: `drawbridge-deploy-testnet.log`.

</details>

## 13. Governance: the HITL governed account and the handoff

**Who controls what** (read live on the page, `www/drawbridge/` → *Governance and handoff*, by `governance.js`):

| Role | Can | Can't |
|---|---|---|
| **Owner** | propose a lane (live after `LANE_DELAY`), set limits (tighter now, looser after the delay), set the guardian, set the minimum delivery gas (enforced options), freeze a lane, hand over ownership | mint, move anyone's PAI or USDC, repoint an active lane, withdraw the moat, skip a delay |
| **Guardian** | brake only: `freezeLane`, `lowerLimits` | anything that loosens |
| **LayerZero delegate** | the OApp's verifier and library config at the endpoint | — it always follows the owner: `transferOwnership` calls `endpoint.setDelegate(newOwner)` (drawbridge.sol:277) |

**Decided owners (operator, 2026-12-04):** on Base Sepolia, agent-8004's **HITL governed account** `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2` (Bloxchain BasicAccount clone, the same address as on Sepolia); on Hedera, bankon.eth (Bloxchain has no factory on Hedera). The guardian is bankon.eth on both.

**Why a governed account:** every owner call becomes a *request* that waits the account's **24 h timelock**, and **bankon.eth approves or cancels** it (or approves it sooner). The agent can propose rule changes; only the human can make them happen. bankon.eth is also the account's recovery, so it can always take the account back. (Design and the Sepolia run of the same account: `bloxchain/DESIGN.md`.)

**Why the bridge was deployed with an interim owner:** the account must whitelist the Drawbridge as its target (Bloxchain's guard checks (target, selector)), so the Drawbridge had to exist first. agent-8004 owned it for the deploy and the first crossings; it hands over in step 5 below.

### The handoff on Base Sepolia (each step needs the operator's OK; step 6 is bankon.eth's signature)

| # | Who signs | Call | Done when (read from chain; the page ticks it) |
|---|---|---|---|
| 1 | agent-8004 | `BasicFactory.cloneBloxDeterministic(owner agent-8004, broadcaster K, recovery bankon.eth, 86400, 0, 0)`: the factory requires minter = first owner | ✅ **2026-12-04**, tx [`0xfe0e…9dad`](https://base-sepolia.blockscout.com/tx/0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad), 16,156,001 gas (Base caps a tx at 16,777,216). `isClone` true; owner agent-8004, recovery bankon.eth, broadcaster K, timelock 86400. Log `test/logs/2026-12-04/bloxchain-base-mint.log` |
| 2 | agent-8004 | send relayer K (`0xB10c…3F80`) gas on Base Sepolia (it submits the signed meta-transactions; it can authorise nothing) | ✅ **2026-12-04**, 0.01 ETH, tx [`0x9066…464c`](https://base-sepolia.blockscout.com/tx/0x906602893d33f4f430d5f78c93f8427d367d72230b57a2424a6dd5342d99464c) |
| 3 | agent-8004 signs, K submits | **guard batch**: register the Drawbridge owner functions and whitelist the Drawbridge for each: `proposeLane` `0x5480582f`, `setLimits` `0x00e09891`, `lowerLimits` `0x2d86127d`, `setGuardian` `0x8a0dac4a`, `freezeLane` `0x9668da72`, `setEnforcedOptions` `0xb98bd070`, `transferOwnership` `0xf2fde38b` | ✅ **2026-12-04**, in 3 meta-transactions (Base caps a transaction at 16.78M gas; each used 1.2M–3.6M): [`0xb01b…34d9`](https://base-sepolia.blockscout.com/tx/0xb01bdcdd65651a9109269760ab027bfbd0baaff05dca38e3d191e3c6c4d734d9), [`0x74e8…4fc8`](https://base-sepolia.blockscout.com/tx/0x74e85fb398f18a3129f1cb0109ec8579ccdaa6cf9c1025ea8933750d604e4fc8), [`0x0ed7…c664`](https://base-sepolia.blockscout.com/tx/0x0ed700c41af2fdecb19321b09ccb0e18b5ae275fd2d9efe3a61b77207435c664); inner records COMPLETED; each selector's whitelist = [Drawbridge] |
| 4 | agent-8004 signs, K submits | **role batch**: AGENT_ROLE (agent-8004) may *request* those calls (time-delay request); OWNER may approve and cancel; K may execute the approved meta-transactions | ✅ **2026-12-04**, in 5 meta-transactions: [`0x6759…98e2`](https://base-sepolia.blockscout.com/tx/0x675947696b1f7e4938bea2197f0eac8f701a14e85b4a0818389dfed945aa98e2), [`0xbed9…5c3e`](https://base-sepolia.blockscout.com/tx/0xbed920cfa53dec71ce0edb786fab01b4e5d9ccf3f3bb1379a628d6f681585c3e), [`0x69b4…c37a`](https://base-sepolia.blockscout.com/tx/0x69b48afa8825ec421a973545272fa82d563092d0b3db77a8ac7d6c881b87c37a), [`0x6274…14b2`](https://base-sepolia.blockscout.com/tx/0x6274559fa9eea7ddbac7b4bf4fdd0dcfc20cd4d26a4a13bb4eb6df3e960914b2), [`0x6830…c350`](https://base-sepolia.blockscout.com/tx/0x68304019caefb0f880cab7d3496e8796a3c6bf72b1ae218a616c6c97547ec350); `hasRole(AGENT_ROLE, agent-8004)` = true |
| 5 | agent-8004 | `Drawbridge.transferOwnership(0x2B18…cBa2)`: one step (OpenZeppelin `Ownable`), and it moves the LayerZero delegate too | ✅ **2026-12-04**, tx [`0xd497…18c1`](https://base-sepolia.blockscout.com/tx/0xd4977cfc4b47a3fbb8d3b4766332f6b70b6777a73c2cf013594aec5ca72e18c1): `owner()` = the account; `EndpointV2.delegates(bridge)` = the account |
| 6 | **bankon.eth** | `account.transferOwnershipRequest()` (data `0x538cdba8`), from any wallet on Base Sepolia (`www/hitl.html` is Sepolia-only for now) | request recorded |
| 7 | agent-8004 signs, K submits | `transferOwnershipApprovalWithMetaTx`, at once (closes the window in which the agent could cancel) | the account's `owner()` = bankon.eth; agent-8004 keeps only AGENT_ROLE |

Steps 3–4 come before 5, so the bridge is never owned by an account that can't yet call it. Hedera needs none of this: bankon.eth owns it directly.

**Rehearsed, then live (2026-12-04).** `bloxchain/base-handoff.ts` builds every batch; `test/run/bloxchain-base-fork.sh` ran steps 3–7 on a Base Sepolia fork and then a timelocked Drawbridge call through the account: **15/15** (request PENDING; approval before 24 h refused `BeforeReleaseTime`; K refused `NoPermission`; the owner approved after 24 h and the bridge applied it; after the handover agent-8004 was refused and bankon.eth approved). `test/run/bloxchain-base-live.sh` then sent the 8 batches live (log `test/logs/2026-12-04/bloxchain-base-live.log`). **The first live governed request** is pending: agent-8004 asked the account for `lowerLimits(0G lane, 0, 0)` ([`0x6765…2965`](https://base-sepolia.blockscout.com/tx/0x676544864de2b798d0b4bd3174504c923d17712b1f9e3c6cc421f75907ff2965), txId 9), releasable at 2026-12-05 12:19 UTC by the account's owner only.

**After the handoff, a rule change looks like this:** agent-8004 requests (say) `setLimits(40285, …)` through the account → the request waits 24 h, visible as a pending record → bankon.eth approves (or cancels) → the account calls the Drawbridge → the Drawbridge emits `LimitsSet` (or `LimitsPending` if it loosens an active lane, which then waits the bridge's own `LANE_DELAY` too). Two independent delays protect anything that loosens.

### Feedback from events (what the page shows)

The page reads every event the bridge and the account emit, newest first, with a filter (All / Governance / Crossings): Blockscout's decoded logs for Base Sepolia (the contracts are verified there), the Hedera mirror node's logs decoded with the topic table in `governance.js`.

| Event | Meaning |
|---|---|
| `OwnershipTransferred` | owner changed (the handoff, step 5) |
| `GuardianSet` · `LaneProposed` · `LaneActivated` · `LaneFrozen` | guardian set; lane proposed (activates after the delay); lane on; lane frozen (one way) |
| `LimitsSet` · `LimitsPending` · `EnforcedOptionSet` · `PeerSet` | limits applied; looser limits queued; minimum delivery gas set; peer set at activation |
| `GateOpened` · `Lowered` · `GateConfirmed` · `GateClosed` | crossing burned here; arrived and minted there; confirmation received; closed |
| `Slammed` · `Bounced` · `InboundLimited` · `ReclaimRequested` | refunded; refused, bounce sent; over the inbound limit; reclaim asked |
| `Initialized` (the account) | the governed account was minted |

Roles (owner, guardian, delegate on both chains), the account (minted, owner, recovery, timelock, K's gas) and each handoff step are read from chain on load and every 60 s; nothing on the panel is typed in by hand.

## 14. Gas and cost of every hop

A crossing is three hops. The sender pays on the source chain; everything after is prepaid.

| Hop | Chain | Who pays the gas | Out of |
|---|---|---|---|
| source: approve, deposit, **raise** | source | the sender | their own gas |
| 1: **delivery** (`lzReceive`: mint, then send the confirmation) | destination | the LayerZero executor | the sender's **LayerZero fee** |
| 2: **confirmation** (`GateClosed`) | source | the LayerZero executor | the destination **moat**'s return fee (`AckFunded`) |

**The sender's total = gas (every source step; + the L1 data fee on Base) + LayerZero fee + Troll fee.**

- **Troll fee** (troll.sol:53, §4): `toll = callFee + Tfee` (the Tfee by the golden-ratio rule of §4; `callFee × 1.1618…` on the contracts live before 2026-12-20), where `callFee` is the gas the raise measures of itself plus 42,000, at the transaction's gas price: about 90 % of the gas used, so the toll is about 1.05 × the raise's gas fee. 94.68 % of the toll goes to the source's moat (callFee plus 61.8 % of the Tfee) and 5.32 % to the Treasury (38.2 % of the Tfee). Emitted as `TollTaken(payer, callFee, toll, toMoat, toTreasury)`, where `toMoat` already includes callFee.
- **LayerZero fee:** `ExecutorFeePaid` + Σ `DVNFeePaid` in the raise; on both live crossings this equals exactly the value the bridge forwarded to the endpoint.
- **Refund:** the raise is sent with a padded budget (`value`), and `value − LayerZero − toll` comes back in the same transaction.

**Calculator:** `www/drawbridge/gascost.js` reads all of this from receipts alone (no indexer): gas used × effective gas price (+ `l1Fee`), the fee events, `TollTaken`, `AckFunded`. Tested against the live receipts (`agent/test/gascost.test.ts`, 4/4; the Hedera gas cost equals the mirror node's `charged_tx_fee` to the tinybar). The same module runs:
- **on the page, before sending:** *Estimated cost* = gas (approve and deposit at their measured gas, the raise estimated live) × gas price + the LayerZero quote + the expected Troll fee. The quote is taken on the **combined** options the raise actually pays for (`combineOptions`: the enforced minimum plus the caller's), fixed 2026-12-04 after the page quoted 0.000151 ETH against 0.000195 ETH paid;
- **on the page, after sending:** each tracker step shows its gas used × price = cost; the raise adds the LayerZero fee, the Troll fee and its split, and the refund; delivery and confirmation (their tx hashes from LayerZero Scan) show their gas and who paid it; the total line gives *Your cost* and *Gas used by this crossing* across all hops;
- **for the docs:** `node bridge/drawbridge/script/crossing-costs.mjs --write` (into `deployments/testnet.json` → `costs`).

**Crossings on the deployed contracts** (second deployment; every figure read from the receipts with `gascost.js` on 2026-12-07):

| | Base → Hedera, agent (2026-12-05) | Hedera → Base, agent (2026-12-05) | Base → Hedera, operator's wallet (2026-12-07) |
|---|---|---|---|
| Raise gas | 473,945 at 0.006 gwei = 0.0000028437 ETH | 463,712 × 193 tinybar = 0.89496 HBAR | 591,057 (through a smart account) = 0.0000035463 ETH; approve 218,162 and deposit 249,799 add 0.0000028577 ETH |
| LayerZero fee | 0.00015131 ETH (delivery gas was 1,000,000) | 2.1791 HBAR | 0.00017338 ETH (delivery gas 1,500,000) |
| Troll fee | 0.0000029888 ETH (moat 0.0000028298, Treasury 0.00000015899) | 0.93845 HBAR (moat 0.88853, Treasury 0.049922) | 0.0000027504 ETH (moat 0.0000026041, Treasury 0.00000014631) |
| callFee, as gas | 428,759 (90.5 % of the gas used) | 418,526 (90.3 %) | 394,559 (66.8 %: the smart account's own gas is outside the raise) |
| **Sender's total** | **0.00015714 ETH** (the raise alone) | **4.0125 HBAR** | **0.00018253 ETH** (all three steps) |
| Sent and refunded | 0.00018131 ETH sent, 0.000027011 back | 25 HBAR sent, 21.882 back | paid by the account's relayer |
| Hop 1 delivery | 1,090,006 gas on Hedera, by hand, after the executor's try ran out at 1,088,479 | 338,088 gas on Base | 1,065,593 gas on Hedera = 1.8222 HBAR (executor); the recipient's first hbarPAI |
| Return fare from the destination moat | 2.1460 HBAR | 0.000113736 ETH | 2.1460 HBAR |
| Hop 2 confirmation | 85,668 gas on Base | not recorded | not recorded |

Each row adds up: sender's total = gas + LayerZero fee + Troll fee, and sent − LayerZero fee − Troll fee = refunded, to the last unit. The first crossing is what moved the enforced delivery gas into Hedera from 1,000,000 to 1,500,000 (tx [`0xf539…12a0`](https://base-sepolia.blockscout.com/tx/0xf53946a78d8a6f16bb2f58755d857039ade192a66ab0d326006df27850f112a0)): a first transfer of hbarPAI to an account costs about 720,000 gas by itself. The two deliveries to first-time recipients since then used 1,090,006 and 1,065,593; × 1.25 = 1,362,508, inside 1,500,000.

**Both moats reconcile to the last unit** against the Troll's own events (`TollTaken`, `AckFunded`), read 2026-12-07:

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Seed | 5,000,000,000,000,000 wei | 2,000,000,000 tinybar |
| + tolls' share | 10,642,448,068,026 (4 raises) | 165,034,624 (2 raises) |
| + prepaid return fare (one drop) | 125,109,883,051,690 | 0 |
| − return fares paid | 227,472,514,639,438 (2 answers) | 858,402,896 (4 answers) |
| **= moat on chain** | **4,908,279,816,480,278** | **1,306,631,728** |
| Treasury received | 597,944,966,325 wei | 9,272,456 tinybar |
| Fares left (`ackCapacity`) | 43 | 6 |

Hedera's moat has paid out 8.58 HBAR and taken in 1.65: at this rate it needs a top-up after 6 more crossings into Hedera (FINDINGS 31, below).

<details>
<summary>History: the first deployment's crossings (2026-12-04)</summary>

**The first live crossings, first deployment** (`test/logs/2026-12-04/drawbridge-crossing-costs.log`):

| | Base → Hedera | Hedera → Base |
|---|---|---|
| Source gas | 696,046 over 4 tx (approve 55,437 · deposit 121,425 · a reverted raise 50,000 · raise 469,184) = 0.0000041765 ETH | raise 468,441 × 173 tinybar = 0.81040 HBAR |
| LayerZero fee | 0.00019544 ETH | 2.2392 HBAR |
| Troll fee | 0.0000030220 ETH (moat 0.0000028613, then RoyalT, now the Treasury, 0.00000016076) | 0.85056 HBAR (moat 0.80531, then RoyalT, now the Treasury, 0.045246) |
| **Sender's total** | **0.00020264 ETH** | **3.9001 HBAR** |
| Hop 1 delivery | 1,099,793 gas on Hedera (1.9026 HBAR, executor) | 372,276 gas on Base (0.0000026805 ETH, executor) |
| Return fee from the destination moat | 2.1460 HBAR | 0.00011374 ETH |
| Hop 2 confirmation | 85,687 gas on Base (executor) | 72,015 gas on Hedera (executor) |
| Gas used across the crossing | 1,881,526 | 912,732 |


</details>

**The moat doesn't refill itself yet (FINDINGS 31).** A crossing's return message is paid by the *destination's* moat, but its Troll fee refills the *source's* moat, and it is sized on source gas, not on the return fee. On the deployed contracts a Base raise puts about 0.0000028 ETH into Base's moat, while an answer to Base costs 0.000113736 ETH from it (2.5 %); on Hedera 0.889 HBAR in against 2.146 HBAR out (41 %). The moats were seeded (43 and 9 fares) and the page shows the fares left. When the far moat can't pay a return trip, `gate()` reports the drawbridge UP and the page won't send (the contract's `raise` itself doesn't check the moat); a crossing already in flight is not lost: if the far moat is dry, the delivery reverts at `Troll.fundAck` ("TROLL/moat-dry"), so neither the mint nor the confirmation happens, and LayerZero keeps the message to retry once the moat is topped up (donations to the Troll deepen it). **Fixed without a new contract where LayerZero allows it: the prepaid return fare.** LayerZero's executor can drop native gas on the destination in the same delivery, before `lzReceive`. So a crossing can bring its own return fare: a native-drop option (worker 1, type 2: amount, receiver) of the destination's `ackFee(src)` + 10 % to the destination's Troll, whose `receive()` adds it to the moat. Measured on the live endpoints:
- **Hedera → Base: on.** The page and the agent's signer add the drop. Base's fare was 0.000113736 ETH; with the drop the LayerZero fee went from 2.2392 to about 5.24 HBAR (the executor's price for delivering ETH on Base). The agent's guard accepts exactly one drop, to the Troll, at most `prepayReturn.maxDrop` (0.0005 ETH), with the amount it read itself (`agent/test/transfer.test.ts`).
- **Base → Hedera: not possible.** The executor caps native drops into Hedera at 1,000,000 tinybars (0.01 HBAR; `Executor_NativeAmountExceedsCap(214600724, 1000000)`), and the fare is 2.15 HBAR. The Hedera moat is still topped up by hand (any transfer to the Troll deepens it). The cap belongs to LayerZero's executor configuration and may differ on mainnet: check it before mainnet.

Next version (a contract change): a toll floor of the local return fare, so each chain's own raises fund the moat that answers crossings into it.

### Gas settings: Standard, Fast, Priority (operator, 2026-12-04)
The Bridge card has three speeds. What they change, and what they can't:
- **Queue position on Base, by the tip.** The page reads `eth_feeHistory` over the last 10 blocks. **Low traffic** (blocks under the EIP-1559 50 % target; Base Sepolia runs at about 2 %): every speed pays the minimum tip (0.001 gwei) and goes in the next block, so everything is sent fast. **Busy:** Standard bids the 25th percentile of recent tips, Fast 1.25 × the median, Priority 1.25 × the 90th percentile, so Fast is ahead of Standard and Priority ahead of both. A ceiling (0.5 gwei) bounds it. (`gascost.js` `tierTip`, tested.)
- **Delivery gas headroom:** Standard sends none and relies on the bridge's enforced minimum (Base → Hedera **1,500,000**, tx [`0xf539…12a0`](https://base-sepolia.blockscout.com/tx/0xf53946a78d8a6f16bb2f58755d857039ade192a66ab0d326006df27850f112a0); Hedera → Base 700,000; the largest deliveries used 1,090,006 and 338,088). Fast adds 200,000, Priority 600,000. The executor charges for gas requested, so headroom costs LayerZero fee; it keeps a delivery from running out of gas (the slow path: a manual retry).
- **Not changeable:** LayerZero has no paid queue. After your block, DVNs verify (about 6 s here) and the executor delivers in order, whatever the bid. Hedera has one gas price for everyone and consensus order, so there only the headroom changes. That price is fixed in dollars, so in HBAR it moves with the exchange rate: 193 tinybar per gas on 2026-12-05, 171 and 179 on 2026-12-07.
- **The Troll fee follows the gas price**, so a higher tip raises it too; the estimate shows both.
- **Bug found and fixed on a fork:** the first version multiplied the node's suggested tip (`eth_maxPriorityFeePerGas`). On a quiet chain that suggestion echoes your own last tip, so ×4 compounded: approve 4 gwei, deposit 16, raise 64, and a 0.0002 ETH crossing cost 0.059 ETH. The tiers now come from fee-history percentiles across 10 blocks with a floor and ceiling; re-run on a fresh fork, every step paid 0.001 gwei.

<a id="gas-station"></a>
### gas.station: adapting to live gas (operator, 2026-12-04)
The gas a crossing needs changes on the live chains, so the page watches it and adapts. `www/drawbridge/gasstation.js`, the **gas.station** panel on the Drawbridge page, reads every 15 s:
- **Per chain:** Base's next base fee, traffic (`eth_feeHistory` gasUsedRatio) and Blockscout's own slow / average / fast (`/api/v2/stats`, the numbers on its [gas tracker](https://base-sepolia.blockscout.com/gas-tracker)); Hedera's fixed gas price and the network's HBAR rate (mirror node `/network/exchangerate`). Block time measured from the chain; USD from DeFiLlama for ETH.
- **Per lane:** the delivery gas the bridge enforces (`enforcedOptions`), what recent deliveries on the destination actually used (`Lowered` events, their receipts), confirmations' gas against `ACK_GAS` (150,000, a contract constant), the LayerZero fee for a crossing now, the return fare and the moat's fares left (`ackFee`, `ackCapacity`), and a crossing's all-in cost now in native and USD.
- **Adapting:** recommended delivery gas = the largest recent delivery × 1.25, rounded up to 10,000. If that exceeds the enforced minimum, the Bridge card adds the difference to every crossing (`adaptiveExtraGas`, a floor under each speed's headroom) and the panel tells the owner the minimum to set (`setEnforcedOptions`, a governed change). On 2026-12-07 both lanes are covered: 1,090,006 × 1.25 = 1,362,508 < 1,500,000 into Hedera; 338,088 × 1.25 = 422,610 < 700,000 into Base.
- **The scan pages:** each chain card links to its explorer's view, Blockscout's gas tracker for Base and the Drawbridge on HashScan for Hedera. The Hedera mirror refuses a topic filter without a timestamp range, so the page reads the newest 100 logs and filters them itself.
- **A storm raises the toll:** in the 10,000-transaction hammer ([docs/status/TPS.md](../../docs/status/TPS.md)), back-to-back full blocks raised Base's base fee 12.5 % a block, and raises sent with a fixed value began reverting `TollUnpaid`. The page and the agent are safe: the page budgets the toll at maxFeePerGas (2 × base fee + tip), the agent sends its 0.02 ETH cap; both are refunded the rest in the same transaction.


<details>
<summary>History: the first deployment's second round, where the prepaid return fare was proven (2026-12-04)</summary>

Two more crossings of 2 PAI each, after the Hedera moat was topped up with 100 HBAR ([`0xfb07…71c7`](https://hashscan.io/testnet/transaction/0xfb07f8c43d9c47c044de485c322d629460bf7612f30dc14ce557d6d0f97171c7), 8 → 55 return fares). Log `test/logs/2026-12-04/drawbridge-crossings-round2.log`; costs per hop in `deployments/testnet.json` `costs`.

| | Base → Hedera (enforced options only) | Hedera → Base (return fare prepaid) |
|---|---|---|
| raise | [`0x39ee…72db`](https://base-sepolia.blockscout.com/tx/0x39ee2de323cfe8108d86e21430dcd6f6a7b17567bc9897009cda3fd9cd4472db), 413,070 gas | [`0x0668…59d2`](https://hashscan.io/testnet/transaction/0x06685cb45c9b885500a824aa96e00c5aa632ffb4252576a6623aec2a271059d2), 435,953 gas |
| native drop | — (the executor caps drops into Hedera at 0.01 HBAR) | [`0xaf81…86ed`](https://base-sepolia.blockscout.com/tx/0xaf81dd5143292f4968528ecf7ff76b68e7f50b067213f5899b6a76e1c04e86ed): the executor sent 125,109,883,051,690 wei (Base's fare + 10 %) to Base's Troll, 5 s before delivery |
| delivery | [`0x2301…26a5`](https://hashscan.io/testnet/transaction/0x23012fe40bcfa1c8ff0614384010b413184a556699f023a608eee236c8c326a5), **361,577 gas** | [`0xcda8…0d95`](https://base-sepolia.blockscout.com/tx/0xcda8072f7a5d12f02fb798efc71e6c6d17aed7bec393fa92f8691a8702940d95), 372,288 gas; return fare 113,736,257,319,719 wei from Base's moat |
| confirmation | [`0x590f…035f`](https://base-sepolia.blockscout.com/tx/0x590f44a162e1f735a583b33dfb7b2787869b5075d8b84e258748bdaff33e035f), 72,007 gas | [`0xed59…9c67`](https://hashscan.io/testnet/transaction/0xed593fd4ca0611b054155df1dc25b0aa258cdb2a5de57a8891b59fd1f9ef9c67), 72,024 gas |
| sender paid | **0.00017527 ETH** (gas 0.0000035538 + LayerZero 0.00016896 + Troll 0.0000027506) | **6.7932 HBAR** (gas 0.77164 + LayerZero 5.1839 incl. the drop + Troll 0.83775); without the drop 3.9001 |
| time to close | about 2 min | about 2 min |

- **Base's moat reconciles to the wei:** 4,889,124,994,480,280 + 2,604,234,599,999 (the Base → Hedera toll's share) + 125,109,883,051,690 (the drop) − 113,736,257,319,719 (the return fare) = 4,903,102,854,812,250, the moat read afterwards. The Hedera → Base crossing paid its own way home and left the 10 % margin in the moat. Hedera's moat reconciles to the tinybar the same way.
- **The prepaid fare costs the sender about 2.9 HBAR** (the drop, priced through LayerZero's ETH/HBAR feed), and it removes that crossing's draw on the far moat. That is the trade: the sender pays the full round trip, and no moat drains.
- **The first delivery into Hedera was the expensive one.** This delivery used 361,577 gas; the first used 1,099,793. The first one evidently paid a one-time cost (likely the recipient's first hbarPAI). The 1.4M minimum of that deployment was sized on it. On the second deployment two first deliveries to fresh accounts were measured (1,090,006 and 1,065,593) and the minimum is 1,500,000. The gas.station keeps recommending from the largest recent delivery, so it stays safe.
- **Owner changes are governed.** The Base Drawbridge's owner is the governed account (on the second deployment since 2026-12-07), so a gas.station recommendation (`setEnforcedOptions`) is requested by agent-8004, waits 24 h, and is approved by the account's owner (§13).

</details>

## 15. How LayerZero is used, and what it costs (evidence from testnet)
**What LayerZero does here.** The Drawbridge is a LayerZero V2 **OApp** (`Drawbridge` inherits `OApp` + `OAppOptionsType3`). LayerZero carries messages only; it never holds PAI and never decides whether to mint. The bridge burns on the source, and the destination mints only on a message that LayerZero's verifier has signed for, from the registered peer.

| Piece | What it is on these lanes | Where |
|---|---|---|
| **EndpointV2** | Base Sepolia `0x6EDCE654…f10f` (eid 40245), Hedera testnet `0xbD672D15…631d` (eid 40285), read with `eid()` | §2; `_lzSend`, `_lzReceive` |
| **Peers** | each chain's Drawbridge is the other's only peer, set through a time-locked lane proposal (`proposeLane` → `LaneActivated`) | §6 |
| **Send library** (ULN302) | Base `0xC1868e05…35C9`, Hedera `0x1707575f…40F4`; it charges the fee and emits `PacketSent`, `ExecutorFeePaid`, `DVNFeePaid` | receipts below |
| **DVN** (verifier) | one required DVN each way, **LayerZero Labs**: Base `0xe1a12515…b2d6`, Hedera `0xEc7Ee1f9…E14D`; 2 block confirmations (read from the endpoint config, FINDINGS 27; `test/logs/2026-12-04/drawbridge-hardening.log`) | the DVN signs the packet hash on the destination |
| **Executor** | Base `0x8a3d588d…9d3d`, Hedera `0xe514d331…110e`; it calls `lzReceive` on the destination with the gas the options ask for | the bulk of the fee: it prepays destination gas |
| **Delegate** | follows the owner (`transferOwnership` calls `endpoint.setDelegate`), so verifier and library config change only through governance | §13 |

**The four message kinds** (`MSG_TRANSIT`, `MSG_CONFIRM`, `MSG_BOUNCE`, `MSG_RECLAIM`, §3): a crossing is one TRANSIT out and one CONFIRM (or BOUNCE) back, so **every crossing is two LayerZero messages**. A reclaim after 30 days (`slam`) sends a RECLAIM.

**Options (how much gas the destination gets).** Type-3 options. The owner sets an **enforced minimum** per lane (`setEnforcedOptions`): Base → Hedera **1,500,000** lzReceive gas (tx `0xf539…12a0`; 1,400,000 on the first deployment), Hedera → Base **700,000**. The caller can add more; `raise` pays for `combineOptions(eid, TRANSIT, callerOptions)` = enforced + caller's, so nobody can underfund a delivery. The return message's gas is a contract constant, `ACK_GAS` = 150,000. Options may also carry a **native drop** to the far Troll (prepaying the return fare, §14); the Hedera-side executor caps drops into Hedera at 0.01 HBAR, so this works Hedera → Base only.

**Who pays which message.** The sender pays the TRANSIT's fee in `raise` (`msg.value`; the excess is refunded in the same transaction). The destination's **moat** pays the CONFIRM's fee inside the delivery (`Troll.fundAck`, event `AckFunded`), which the sender's toll refills on the source side (§4, §5). If a moat is dry, the delivery reverts and LayerZero keeps the message for retry: delayed, never lost.

**Ordering and speed.** LayerZero has no fee market for priority: after the source block and its 2 confirmations, the DVN verifies (about 6 s on these pathways) and the executor delivers in nonce order. Paying more buys **gas headroom**, not position (§14, gas settings).

### The cost, message by message (live testnet, 2026-12-04)
Read from the receipts by `node bridge/drawbridge/script/lz-evidence.mjs` (log `test/logs/2026-12-04/drawbridge-layerzero-evidence.log`). Every total equals the value the bridge forwarded to the endpoint, and each CONFIRM equals the moat's `AckFunded` to the unit.

| Message | Sent on | Transaction | Executor | DVN (LayerZero Labs) | LayerZero total | Paid by |
|---|---|---|---|---|---|---|
| Base → Hedera **TRANSIT** | Base | [`0x211c…ed97`](https://base-sepolia.blockscout.com/tx/0x211cb4ff394bed6bcf6fe71e5a16efc28776bc7456f4ce7e09c4493ad51ced97) · [LayerZero Scan](https://testnet.layerzeroscan.com/tx/0x211cb4ff394bed6bcf6fe71e5a16efc28776bc7456f4ce7e09c4493ad51ced97) | 0.00018639 ETH | 0.0000090493 ETH | **0.00019544 ETH** | sender (`raise`) |
| ↳ **CONFIRM** back | Hedera (in the delivery) | [`0x0f0c…9830`](https://hashscan.io/testnet/transaction/0x0f0ccd708721d36b965a45cf28d3b7ae6bbb8b459fe0d63e5fd993b80a9c9830) | 2.0389 HBAR | 0.10713 HBAR | **2.1460 HBAR** | Hedera moat (`AckFunded`) |
| Hedera → Base **TRANSIT** | Hedera | [`0xf7f3…c494`](https://hashscan.io/testnet/transaction/0xf7f318258973ae889af29934cbe40af78a6c30ec6f1b1f6d6b04280cb15ac494) · [LayerZero Scan](https://testnet.layerzeroscan.com/tx/0xf7f318258973ae889af29934cbe40af78a6c30ec6f1b1f6d6b04280cb15ac494) | 2.1320 HBAR | 0.10713 HBAR | **2.2392 HBAR** | sender (`raise`) |
| ↳ **CONFIRM** back | Base (in the delivery) | [`0x4d86…65d0`](https://base-sepolia.blockscout.com/tx/0x4d861c6a2661d4bc3232583067bd5323d59f364ad3a7764f64576517d69365d0) | 0.00010469 ETH | 0.0000090493 ETH | **0.00011374 ETH** | Base moat (`AckFunded`) |

**What it means.**
- **LayerZero is most of a crossing's cost.** Base → Hedera: the sender paid 0.00020264 ETH in all, of which LayerZero 0.00019544 (96 %), gas 0.0000041765, Troll fee 0.0000030220. Hedera → Base: 3.9001 HBAR, of which LayerZero 2.2392 (57 %), gas 0.81040, Troll fee 0.85056 (§12, §14).
- **The executor is about 95 % of each LayerZero fee**, because it prepays the destination's gas: 1,500,000 gas on Hedera for a TRANSIT into Hedera (1,400,000 when these fees were measured), 700,000 on Base for one into Base, 150,000 for each CONFIRM. The DVN's fee is flat per message (0.0000090493 ETH from Base, 0.10713 HBAR from Hedera).
- **So the enforced gas is the lever on cost.** Delivery into Hedera used 1,099,793 gas; into Base 372,276. The gas.station (§14) compares recent deliveries with the enforced minimum and recommends the value; raising it costs every crossing more executor fee, lowering it risks a delivery running out of gas (a manual retry). The CONFIRM's 150,000 is comfortably above the 72,015–85,687 used.
- **In dollars** (2026-12-04 rates: HBAR $0.0488 from Hedera's mirror node; testnet ETH has no value, so mainnet ETH $1,564.72 is shown for scale): Base → Hedera ≈ $0.32 to the sender, of which LayerZero ≈ $0.31; Hedera → Base ≈ $0.19, of which LayerZero ≈ $0.11. The gas.station panel shows the same figures live.
- **One crossing's full LayerZero bill is both messages:** Base → Hedera = 0.00019544 ETH (sender) + 2.1460 HBAR (Hedera's moat); Hedera → Base = 2.2392 HBAR (sender) + 0.00011374 ETH (Base's moat). The toll is sized to refill the source moat; the imbalance between moats, and the prepaid return fare that fixes it where the executor allows, are in §14.
