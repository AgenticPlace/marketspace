# Drawbridge: full technical reference

The PAI bridge between **Base** and **Hedera** (and 0G): contracts, messages, state machine, fees and the moat, the drawbridge DOWN/UP state, limits and roles, the client page, the agent's programmable transfers, the deploy runbook and the tests. Current as of 2026-12-04. Every claim points at a file. Findings are numbered as in [FINDINGS.md](FINDINGS.md).

- Design rationale and decisions: [../DESIGN.md](../DESIGN.md)
- What the tests found and fixed: [FINDINGS.md](FINDINGS.md)
- Deterministic addresses and salts: [SALT_REGISTRY.md](SALT_REGISTRY.md)
- Imported (pre-existing) code and its provenance: [IMPORT.md](IMPORT.md), [PROVENANCE.sha256](PROVENANCE.sha256)

---

## 1. What it is

A **burn-and-mint** bridge for one asset, **PAI**, carried over **LayerZero V2**. PAI is a USDC-backed credit: on Base, the CreditWell mints 1 PAI per 1 USDC deposited and redeems 1:1. A crossing **burns** PAI on the source and **mints** the same amount on the destination, then the destination **confirms** back so the source closes the crossing completely. No pool, no wrapped IOU, no admin mint: supply on every chain is created only by the CreditWell (against USDC) or by a verified crossing (against a burn).

**Naming (operator's convention, 2026-12-05):** PAI is the unit, 1 PAI = 1 USDC, and so a measure of any cryptocurrency's value in USDC. Each chain's form has the chain's prefix: **basePAI**, **hbarPAI**, **0gPAI**, and reserved **ethPAI**, **polPAI**, **BTCPAI**. **xPAI** is the interchain intermediary (in flight, or the reference point that guarantees an equal exchange of value). The two testnet tokens deployed 2026-12-05 keep their fixed on-chain symbols `PAI` and `hPAI`. Full table: [../DESIGN.md](../DESIGN.md) "Naming".

| Chain | eid | PAI form | Decimals | Backing |
|---|---|---|---|---|
| Base Sepolia (84532) | 40245 | **basePAI** (`PAIm`, ERC-20; on-chain symbol `PAI`) | 18 | the CreditWell holds the USDC |
| Hedera testnet (296) | 40285 | **hbarPAI** (an HTS token behind `HPAI`; on-chain symbol `hPAI`) | 6 | only by crossing |
| 0G Galileo (16602) | 40428 | **0gPAI** (`PAIm`) | 18 | only by crossing |

**Invariant (value conservation):** USDC in the CreditWell = PAI on Base + hbarPAI on Hedera (×1e12) + 0gPAI + PAI in flight. The price holds because every unit anywhere redeems, through a crossing back to Base, for 1 USDC. Fuzzed in `test/DrawbridgeV2.hardening.t.sol` (`testFuzz_limits_conserveValue`) and `test/HPAI.t.sol` (`test_baseToHederaAndBack_staysFullyBacked` and its fuzz).

**Dust rule:** every amount is a whole multiple of 1e12 PAI units (6 decimals), because hbarPAI is an int64 HTS amount at 6 dp (`raise` reverts `DB/dust`; `HPAI._units` reverts `Dust`).

## 2. Contracts

| Contract | File | Role | Admin |
|---|---|---|---|
| `DrawbridgeV2` | `src/drawbridge.sol` | the OApp: raise, receive, confirm, bounce, reclaim; lanes, limits, enforced options, gate views | owner (governed account), guardian (brake only) |
| `Troll` | `src/troll.sol` | the tollkeeper: takes the golden toll, keeps the **moat**, pays return messages | none (only the Drawbridge may call it) |
| `RoyalT` | `src/royalt.sol` | receives the royal share of each toll | — |
| `PAIm` | `src/pai_multichain.sol` | PAI/0gPAI (solmate ERC-20, EIP-2612 permit); mint/burn only by its gate (CreditWell) and the Drawbridge | none |
| `CreditWell` | `src/credit_well.sol` | USDC ⇄ PAI 1:1 on Base; refuses on chains without USDC | none |
| `HPAI` | `src/hpai_hedera.sol` | hbarPAI adapter: treasury and supply/wipe key of the HTS token; mint/burn only by the Drawbridge | none |

**Addresses (testnet, Create3d; deployer agent-8004, salts in SALT_REGISTRY.md):** Drawbridge `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39`, CreditWell `0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d`, PAIm/HPAI `0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3`, Troll `0x469c763A709082c775f0505F750b1A7591DC0d75`, RoyalT `0x177Eff95C7c17AD1DBd25AFcEDB03C9F9612a1E8`. The same address on every chain: the peer of a lane is always the Drawbridge's own address. **Deployed 2026-12-05 on Base Sepolia and Hedera testnet**, source verified (exact match), every transaction in [deployments/](deployments/README.md) (§12).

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
- **Golden toll (`Troll.collect`):** `toll = callFee × 1.161803398874989485`, where `callFee = (raise's gas + 42,000) × tx.gasprice`. Of the surcharge, 1/φ (61.8%) plus the raw callFee go to the **moat**; the rest (38.2%) to RoyalT. Overpayment is refunded in the same transaction.
- **The moat (`Troll.moat`):** a native-token reserve whose **only outflow** is `fundAck`, which pays the LayerZero fee of a CONFIRM or BOUNCE. It can't be withdrawn by anyone. It fills from tolls and donations (an EVM call with value; on Hedera a native HBAR transfer would skip `receive()`, FINDINGS 21).
- **Gas:** `raise` 623k–725k on mocks (410k on the Base fork with real LayerZero); destination executor gas enforced at 1,000,000 (Hedera, until measured) / 700,000 (Base, 0G); return messages `ACK_GAS` 150,000. Clients estimate at the **live gas price** (+30% +50,000): an estimate at price 0 skips the toll and runs out of gas in `Troll.collect` (FINDINGS 25).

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

**Proven (`test/DrawbridgeV2.hardening.t.sol`):**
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

- hbarPAI is an HTS token with **6 decimals**; `HPAI` holds the supply and wipe keys; `burn` wipes from `msg.sender` of `raise` only, so no approval is needed on Hedera.
- A recipient must have hbarPAI **associated** or a free auto-association slot; otherwise the mint fails and the crossing **bounces** back (no stuck message).
- Units: tinybars inside the EVM, weibars on JSON-RPC (×1e10). Gas limit 15M per transaction.
- `HPAI.init()` creates the token, payable in HBAR; anyone may call it once. **10 HBAR was too little** on testnet (HTS rc 9 `INSUFFICIENT_TX_FEE`; the fee is about $1 = 20.4 HBAR at the testnet rate): 35 HBAR worked, 10.68 HBAR stayed in the adapter for auto-renewal (FINDINGS 30). Foundry can't simulate the HTS system contract, so the deploy runs in two stages (`HTS_INIT_SEPARATE=1`, then `init()` with cast, then the script again).
- Fund the moat only with an EVM call (FINDINGS 21).

## 8. The client page: `www/drawbridge/` (a self-contained dapp)

The folder holds everything the dapp needs: `index.html` (the page), `drawbridge.js` (lanes, contracts and crossings, read live), `drawbridge-cross.js` (the wallet actions), `faq.html` (the bridge FAQ), `technical.html` (this document, generated), and copies of the site's `ap.css` and `ap-login.js` that `docs/review/build.py` refreshes. Lift the folder out and it runs on its own; the old `www/drawbridge.html` redirects here.


A keyless page (viem 2.58.8 pinned on esm.sh; the wallet signs; sign-in via login333). **"From"** picker: Base Sepolia or Hedera testnet (`?from=hedera`).

| Action | Base | Hedera |
|---|---|---|
| Balances | USDC, PAI, ETH | hbarPAI (via `HPAI.balanceAsPAI`), HBAR |
| Drawbridge state | per lane: DOWN/UP with reason, return fares here and there | same |
| Cross | approve (only if needed) → deposit (only the missing PAI) → raise; LZ fee quoted, toll budget refunded | raise only; fee in HBAR (quote ×1e10) |
| Send (same chain) | PAI or USDC `transfer` | hbarPAI `transfer` through the HTS token's ERC-20 facade |
| Redeem | PAI → USDC at the CreditWell | — (cross back to Base) |
| Your crossings / Find a crossing / Reclaim | last ~50 min of `GateOpened` (200-block log chunks, FINDINGS 26) + crossings remembered in the browser; lookup by id; reclaim after 30 days | same, on Hedera |

Every write is simulated with `eth_call` first, so a refusal is shown without spending gas. Local testing only: `?rpc=http://127.0.0.1:<port>&draw=…&well=…` (overrides accepted only with a local RPC).

## 9. Programmable transfers for agents: `agent/src/transfer.ts` + signerd `POST /transfer`

An agent (or any program that drives one) states an **intent**; the signer turns it into the exact transaction, decodes it back and checks it against policy before signing. The agent process never holds a key.

```jsonc
POST /transfer   (Unix socket, owner-only; agent/src/signerd.ts)
{ "intent": { "kind": "send",   "chain": "base",   "to": "0x…", "amountPai": "1000000000000000000" } }
{ "intent": { "kind": "cross",  "chain": "hedera", "dstEid": 40245, "to": "0x…", "amountPai": "…" } }
{ "intent": { "kind": "redeem", "chain": "base",   "amountPai": "…" } }
→ { kind, chain, amountPai, hash, crossingId? }   or 409 with the reason
```

Guard, in order (`checkIntent`, `inspectTransfer`, then signerd):
1. amount positive, whole multiple of 1e12, ≤ `maxPerTransferPai`; rolling 24 h ≤ `maxPerDayPai` (also recorded in `state/transfers.jsonl`);
2. recipient is the agent itself or on the closed `payees` list (an injected prompt can't add one);
3. a crossing only to the destinations allowed from that chain; `value ≤ maxNativeWire` (wei on Base, weibars on Hedera); LayerZero options exactly the configured ones;
4. the single transaction's target, selector and arguments decoded and compared to the intent;
5. signerd: the agent holds enough of the token; for a crossing, the lane is active, **this side's gate is DOWN, and the far side's moat can pay the return** (§5); estimate at the live gas price.

Policy: `agent/policy.json` → `transfer` (off until enabled and each chain's addresses are filled after deploy). The older `POST /bridge/raise` (Base USDC → hbarPAI to the agent itself) remains for the automatic revenue sweep.

Tests: `agent/test/transfer.test.ts` (6 tests: both chains' units, both crossing directions, redeem, every intent check, every tampered field). Fork rehearsal against the real deployed contracts: `agent/src/tools/transfer-fork.ts`.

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

What it does, in order: refuses a chain not in the config, an endpoint whose `eid()` differs, a non-canonical Create3d; deploys RoyalT, Troll, PAIm or HPAI (+ `init()` on Hedera), CreditWell (Base), Drawbridge at the predicted addresses; checks every wiring; proposes a lane to every other configured chain with **limits** and **enforced gas**; **seeds the moat**; sets the **guardian**; hands **ownership + delegate** to `BRIDGE_OWNER`. A re-run after the handover only verifies. Then `activateLane` on each side (anyone, after the delay). Mainnet needs `ALLOW_MAINNET=1`, a pinned `RoyalT.CROWN`, and the operator's OK.

Still to do before live crossings: pin the verifier (ULN) config explicitly per pathway; measure Hedera destination gas on the first crossing and set `transitGas` to measured ×1.25.

## 11. Tests and evidence

| Suite (`bridge/drawbridge/test/`) | Tests | Covers |
|---|---|---|
| `DrawbridgeV2.hardening.t.sol` | 10 | limits both ways, inbound bounce, guardian, delayed loosening, enforced gas, value-conservation fuzz, **gate reasons, dry far moat** |
| `DrawbridgeV2.hostile.t.sol` | 17 | hostile scenarios H1–H14 (replay, stale, double mint, fee units…) |
| `DrawbridgeV2.lanes.t.sol` | 9 | lane registry: propose, delay, activate, freeze, no peer changes |
| `DrawbridgeV2.lz.t.sol` | 6 | end to end on LayerZero's mock endpoints |
| `DrawbridgeV2.closure.t.sol` | 2 | invariants: every crossing closes completely |
| `HPAI.t.sol` | 11 | hbarPAI on a simulated HTS; Base → Hedera → Base stays fully backed (+ fuzz) |
| `CreditWell.t.sol` | 8 | USDC ⇄ PAI 1:1, dust |
| `Troll.t.sol` | 4 | toll split, refund, moat-only outflow |

Agent: `agent/test/transfer.test.ts`, `agent/test/bridge.test.ts` (all agent tests: 87 pass, 0 fail).

Logs (`test/logs/2026-12-04/`): `drawbridge-hardening.log`, `drawbridge-hitl-owner-fork.log`, `drawbridge-ui-fork.log`, `drawbridge-transfers-fork.log`, `drawbridge-moat-gate.log`, `cctp-usdc-sepolia-to-base.log`. Run suites one file at a time (`forge test --match-path test/<file>`); a full parallel compile runs out of memory on this machine.

## 12. Deployed (testnet, 2026-12-05) and the first live crossings

Every deployed contract, from its blockchain address to its source file and line, with its deploy transaction and verified source: **[deployments/README.md](deployments/README.md)** (machine-readable: [deployments/testnet.json](deployments/testnet.json); raw Foundry broadcast records: [deployments/tx-records/](deployments/tx-records/)). All nine contracts are exact matches on Sourcify (runtime and creation), so Blockscout (Base) and HashScan (Hedera) show the source. `testnet/proof.json` re-checks every address and transaction live (`docs/TESTNET_PROOF.md`).

| | Base Sepolia | Hedera testnet |
|---|---|---|
| Owner | agent-8004 (interim, until the HITL governed account is set up on Base Sepolia with the Drawbridge as its target) | bankon.eth |
| Guardian | bankon.eth | bankon.eth |
| Moat seed | 0.005 ETH (43 return fares) | 20 HBAR (9 return fares) |
| Lane | 40285 active; 40428 (0G) proposed only | 40245 active; 40428 proposed only |
| PAI form | basePAI = `PAIm` `0x6198…25a3` (symbol `PAI`) | hbarPAI = HTS `0.0.11725983` behind `HPAI` (symbol `hPAI`) |

**First live crossings (agent-8004, 1 USDC round trip):**

| Direction | Raise | Delivered (mint) | Confirmed back (closed) | Time |
|---|---|---|---|---|
| Base → Hedera | `0x211c…ed97` | `0x0f0c…9830` | `0x9063…4611` | landed 47 s, closed +16 s |
| Hedera → Base | `0xf7f3…c494` | `0x4d86…65d0` | `0x1fa8…9009` | landed 47 s, closed 94 s |

Then 1 basePAI redeemed for 1 USDC. Afterwards CreditWell USDC 0 = basePAI 0 + hbarPAI 0 + in flight 0. A Hedera raise cost 3.9 HBAR all in (20 HBAR budget, excess refunded). Log: `test/logs/2026-12-05/drawbridge-live-crossings.log`; deploy log: `drawbridge-deploy-testnet.log`.
