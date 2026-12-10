# iNFT4 — carried forward from the two live launches

> SHAMBA LUV ([luv.pythai.net](https://luv.pythai.net), Ethereum, launched 2026-07-25) and SCIEN·TIFIC
> ([scientific.pythai.net](https://scientific.pythai.net), Ethereum · Optimism · Base · Arbitrum One, launched
> 2026-07-22) are the estate's two live deployments. This page takes what their handoffs taught and maps each
> lesson onto the iNFT4 ceremony: done already, changed now, or still open.
>
> Sources (paths in the origin repository, DeltaVerse; those files are not imported here, see [PREEXISTING.md](../../PREEXISTING.md)): `docs/LUV_LIVE_PROOF.md` ·
> `docs/LUV_MAINNET_RUNBOOK.md` ·
> `docs/LUV_GO_LIVE.md` · `docs/LIVE-CONTRACTS.md` ·
> [`deploy/OVERLORD_HANDOFF.md`](OVERLORD_HANDOFF.md) §1 and §3 · records
> `deploy/luv-deployed.json` and
> `live/tokens/scientific-multichain.json`.

## The lessons, and where iNFT4 stands

| # | what the live launch showed | from | iNFT4 |
|---|---|---|---|
| 1 | **Deployed is not verified.** Of ten LUV contracts and the multichain SCIEN·TIFIC token, only the LUV token and the liquidity locker carry the explorer's checkmark, months later. SCIEN·TIFIC has its standard-input ready and was never submitted. | both | **changed:** verification is now a step of the ceremony (DEPLOY.md §10), not "optional". The standard-input is written before the broadcast, so the submission is one command after it. |
| 2 | **Every transaction is the proof.** LUV_LIVE_PROOF lists each deploy, the owner acceptance and every wiring call, with block and time; the SCIEN·TIFIC record lists each chain's tx and the full naming ladder. | both | **changed:** §10 now records every tx of the run — the factory bootstrap, the three stages, every grant — with block and UTC time, into `deployments/16661/inft4.json` and LIVE-CONTRACTS.md. |
| 3 | **Exercise every rail on mainnet, and publish it.** LUV proved claims, third-party trades and fee flushes on chain; the batch flush was only proven on anvil, and the proof says so. | LUV | **changed:** §10 adds a live-proof pass: small real calls down each path (open mint, sealed mint, transfer, clone, agency, royalty), the txs written to `LIVE_PROOF.md`, and every path not exercised named as such. |
| 4 | **Predictions outlive the launch.** SCIEN·TIFIC's docs still had to carry a "do not verify against these" table for its pre-salt prediction and an old rehearsal address. | SCIEN·TIFIC | **changed:** §10 writes the same table at record time: the 1,928 vanity candidates, the anvil/1337 rehearsal addresses, and the one launch address per contract. |
| 5 | **Two networks share a name.** The SCIEN·TIFIC rail listed 0G Galileo (16602) while the iNFT ceremony targets Aristotle (16661). | SCIEN·TIFIC | **done (v4.3.0):** `EXPECTED_CHAIN_ID` is required off local chains; the preflight reads the chain id from the RPC. |
| 6 | **Naming multiplies signatures.** Arbitrum took five signatures to SCIEN·TIFIC's one elsewhere, because the naming toggle was on during the launch. | SCIEN·TIFIC | **kept separate:** the iNFT4 run never names. An `inft.bankon.eth` on 0G is a later, separate ceremony (registry deploy + `claimRoot` once, then 2 signatures per name) and an open decision. |
| 7 | **Rehearse again after the audit.** LUV re-ran its localnet rehearsal after the final audit and sign-off, before mainnet. | LUV | **done:** the anvil ceremony was re-run on v4.3.0 after the red team (`test/hostile/anvil/C_ceremony_after_fixes.log`, commit 21590a4). |
| 8 | **Record salt → address before signing.** `scientific-salt.json` and `liqlock-salt.json` stopped any drifted artifact from landing somewhere new. | both | **done:** `inft7857-salt.json`, the preflight's address check, and create3d's `f(factory, deployer, salt)` binding. |
| 9 | **Immediate handovers move at once; two-step ones wait.** LUV's handoff moved `admin` and the batcher immediately and left five contracts pending acceptance. | LUV | **done for now:** OVERLORD-direct, nothing is handed over in the run. Devolution to a DAIO is two-step and proves control first (OVERLORD_HANDOFF.md, custody). |
| 10 | **What the site promises, the chain must match.** LUV's roadmap said "100 quadrillion paired"; a V2 pair holds at most 2¹¹²−1, so the copy was corrected in public. | LUV | **rule:** no iNFT4 site, press or marketplace copy before the read-back. Fees (φ/10), soulbound, royalty enforcement and supply are stated from the chain after §8, never from the docs. |
| 11 | **The hot key is hot for one session.** Rotate any key that touched a shared machine. | LUV | **open:** custody findings C1, C2b and C15 (RED_TEAM.md) — the single bankon.eth key still holds every role. |
| 12 | **Carry the open items forward in writing.** LUV's Stage 3 list (thin pool, fee flushes, paymaster deposit) kept the next work visible after launch. | LUV | **done:** RED_TEAM.md "Every finding, and its state now" and the blockers B-1 to B-4 are the iNFT4 carry list. |

## What this changed in the ceremony

- **DEPLOY.md §10 · Record** gained four items: every tx with block and time; explorer verification as a step;
  the live-proof pass; the "do not verify against these" table.
- Nothing in the contracts, the scripts or the addresses changed. The salt → address records are unchanged.

## What the mainnet preparation of 2026-12-09 took from them

| Lesson from the live launches | In the v4.4.0 preparation |
|---|---|
| Explorer verification was never done; SCIEN·TIFIC is deployed, not verified | Standard inputs are built before signing (`script/standard-input.sh`, nine files). Verification is a numbered step of the request, and a chain is not marked done before it ([`AFTER_SIGNATURE.md`](AFTER_SIGNATURE.md)) |
| A record held anvil addresses under chain 1 | Rehearsal receipts live in `deployments/mainnet-rehearsal/` with stage `fork-rehearsal`; `script/receipt.py` writes a live receipt only from a live chain and refuses a local node |
| The planned ownership move never ran | OVERLORD-direct: there is no move. Custody is read from the chain by the rehearsal and by the page's checks |
| Something went public in mid-run | The Agency cannot mint until the last signature; stopping before it is a complete, closed deployment |
| Testnet and mainnet ids were confused | Every list entry names its chain id; the page reads the id from the wallet and from the RPC, and the pre-flight from the RPC |
| A signer trusted the bytes on the screen | The page's Verify rebuilds every deployment call and compares it with a build of the source; the publisher refuses a list the tree does not build |

## Still to learn from

- **The LP lock matured, by plan.** LUV's liquidity lock reached maturity on 2026-11-22 and, read at
  Ethereum block 26,513,117 (2026-11-28), is matured, not withdrawn and not extended: 100% of the LP is still in
  the locker, movable only by bankon.eth. The operator let it lapse on purpose, as a live test of
  **redemption** (`withdraw`, beneficiary only) and/or **continuation** (`extend_default` after maturity,
  measured from the old maturity: it would re-lock to 2027-02-20). Both were simulated without signing and
  both work. The record is `luv-lock.json` and [`OVERLORD_HANDOFF.md`](OVERLORD_HANDOFF.md) §1a.
  **For iNFT4:** every time-bound state (the oracle, any timelock a DAIO devolution adds) gets the same
  treatment: a stated plan for maturity, a read-back with its block, and public copy that says what the
  chain says ("matured, in the locker", not "locked").
- **The three pending SCIEN·TIFIC chains** (Polygon, 0G Galileo, Zilliqa EVM) are a partial rollout that
  is safe because CREATE2 is idempotent. iNFT4 is single-chain (16661); a second chain would ride create3d at
  the same addresses only under the same deployer and salt.
