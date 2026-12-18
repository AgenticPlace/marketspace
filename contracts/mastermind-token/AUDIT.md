# MASTERMIND (MASTER, symbol MIND): review before the handoff

Not deployed on any live chain. Not audited from outside. Handed to the OVERLORD on 2026-12-14, along with BANKON PYTHAI.

**Where this stands in this repository.** The source, its tests and the review below come from the DeltaVerse repository
(`contracts-evm/mastermind-token`, audit follow-up `a444910`). The build here gives the same 10,515 bytes of creation
code as the audited artifact there, and the same 24 tests pass. Three things differ from what the review says:

- **Who deploys.** The review plans for the BANKON DAIO to hold the deployment. The DAIO is not deployed. bankon.eth signs
  instead, so the address is the one Create3d gives bankon.eth, not the DAIO's.
- **Where.** Ethereum only. The same address on another chain would be a second supply.
- **The agent.** None at deployment, so bankon.eth controls the contract. `bindAgent` hands control to the owner of an
  iNFT; that iNFT's contract must have a real oracle set first (the deploy rule below).

The scripts and records named below (`scripts/`, `deploy/suites.json`, `live/`) are in the DeltaVerse repository. The
rehearsal for this handoff is `contracts/mastermind-token/script/rehearse.sh`.

---

## mastermind-token: `mastermind.sol` (MASTERMIND, suite E14)

The coin of the MASTERMIND lineage (Professor Codephreak → AUTOMINDx → MASTERMIND), bound to its iNFT agent, and
able to **orchestrate**.

| | |
|---|---|
| **coin** | MIND: `name()` MASTER, `symbol()` MIND, 18 decimals. **221,200,200 × 10¹⁸**, minted once to the overlord, never more |
| **the number** | the MASTERMIND MINT NFT (MINDZ #2, Polygon `0x100d…939e`, owned by the PYTHAI wallet): trait `221200200 → MINT`, "total supply at launch is 221,200,200", and **2 2 1 2 0 0 2 0 0** struck on the coin's rim. Readable on-chain as `MINT`, `LINEAGE`, `MINT_NFT`, `COIN_IMAGE` |
| **the agent (iNFT)** | `bindAgent(nft, id)` binds a MASTERMIND agent on the ERC-7857 iNFT (suite E3, `iNFT_7857`). From then on the **controller is the agent's owner**: handing over the iNFT hands over the mind. `unbindAgent()` returns control to the overlord; a burnt agent falls back to the overlord |
| **orchestration** | `orchestrate(Call[] calls, bytes32 plan)` runs a campaign: 1–32 calls `(target, value, data)` in order, **atomic** (a failing step reverts it all with `StepFailed(index, reason)`), plain `call` only, no re-entry. Numbered (`campaigns`) and logged (`Step`, `CampaignRun`) |
| **who may orchestrate** | the **controller** (full reach), or an executor holding a live iNFT usage grant (`authorizeUsage`) from the iNFT's **current** owner. **`ORCHESTRATE` (1 << 8)** lets it make only the (target, selector) calls the current controller has allowed with `allowExecutorCall` (selector `0x00000000` = a plain ETH send); it may not spend the contract's ETH beyond what it sends in, target the contract itself, or call the standard asset-moving functions even if allowed. The allowlist is keyed by the controller that wrote it, so it starts empty after the agent changes hands. **`ORCHESTRATE_TREASURY` (1 << 9)**, added to ORCHESTRATE, gives the controller's full reach. A previous owner's grant does not count (iNFT grants survive transfers, so this is checked) |
| **treasury** | receives ETH, ERC-20s, and ERC-721 / ERC-1155 (safe-transfer hooks + ERC-165); `sendValue` / `sendToken` by the controller. Campaigns by the controller or a treasury-granted executor can move it too |
| **overlord** | an explicit constructor argument (zero rejected). The handover takes two steps: `transferOverlord(to)` proposes, then `acceptOverlord()` from `to`. Proposing zero cancels. Control is never lost: a burnt, unreadable or self-held agent falls back to the overlord |
| **style** | zero imports, solc **0.8.24 pinned**, EVM **paris** (no PUSH0/MCOPY, so it runs on every chain of the rail), 8,956 bytes runtime |

```bash
forge test    # 24 tests: the 12 originals plus production hardening (explicit overlord, a CREATE3d deploy held by a
              # DAIO-like deployer, two-step handover, a self-held agent, a broken iNFT, plain vs treasury executors,
              # NFT receipt + ERC-165, sendToken to a non-contract) and the 2026-11-30 audit (no self-overlord,
              # the executor allowlist, a vault redeem refused)
```

**In the deployer:**
- `deploy/suites.json` suite **`mastermind` (E14, cognition / orchestration, depends on `cognition-inft`)**, with args
  `[{ overlord }, { deployed: 'inft-7857' }]`.
- The artifact is `deploy/artifacts/mastermind/MasterMind.json`. The anvil group is in `scripts/deploy-stack-anvil.mjs`.
- Verification sources come from `scripts/lib/holdings-src.mjs`.

**Rehearsed on anvil (full stack):**
- deployed with supply 221,200,200, overlord bankon.eth, `agentNFT` = the stack's iNFT;
- a campaign moved 600 MIND from the treasury and read the iNFT registry in one atomic transaction;
- a stranger was refused (`NotTheMind`);
- the verify bundle has its standard-json.

### Production audit (2026-11-27)

| # | finding | severity | fix |
|---|---|---|---|
| 1 | the constructor fell back to `msg.sender` for a zero overlord. Under CREATE3d that is the throwaway proxy, so the whole mint would have gone to an address nobody controls | critical | the overlord must be explicit; zero reverts (`test_create3d_deploy_held_by_a_daio_mints_to_the_named_overlord`) |
| 2 | `transferOverlord` was one-step and accepted zero. A typo or `0x0` froze control forever | high | two-step propose/accept; zero can never take the role |
| 3 | an executor with ORCHESTRATE could drain the treasury (ETH, MIND, any token) through `orchestrate`, while `sendValue`/`sendToken` were controller-only | high | the treasury needs `ORCHESTRATE_TREASURY`. A plain executor is held to its own `msg.value`, can't target the mind, and can't call asset-moving selectors |
| 4 | an agent iNFT sent to the contract itself made the contract its own controller: deadlock | medium | the controller falls back to the overlord; `bindAgent` refuses a self-held agent |
| 5 | `controller()`'s try/catch can't catch a malformed reply, so a misbehaving iNFT bricked every controller-gated call | medium | low-level `staticcall` with length and shape checks; any bad answer falls back |
| 6 | safe transfers of ERC-721 / ERC-1155 into the treasury reverted | low | receiver hooks and ERC-165 |
| 7 | `^0.8.24` floated the compiler and the Cancun target can emit MCOPY/PUSH0, which isn't supported on every chain of the rail | low | solc pinned to 0.8.24, EVM paris |

### Audit follow-up (2026-11-30)

Both findings were reproduced as working exploits before the fix.

| # | finding | severity | fix |
|---|---|---|---|
| 8 | fix #2 still let the overlord role go to the contract itself: propose `address(this)`, then call `acceptOverlord` from inside a campaign. The controller became the contract, so no one could ever act again | high | `transferOverlord` refuses `address(this)` (`test_the_mind_cannot_become_its_own_overlord`) |
| 9 | fix #3 was a denylist, and no denylist names every function that moves value. A plain ORCHESTRATE executor redeemed the treasury's ERC-4626 vault position to itself with `redeem(shares, receiver, owner)`; WETH `withdraw` and similar calls had the same effect | high | plain executors now need an allowlist: the controller names each (target, selector) with `allowExecutorCall`, keyed by that controller. The denylist stays as a floor that can't be allowed (`test_plain_executor_cannot_redeem_a_vault_position`, `test_executor_allowlist_rules`) |

**Verified:**
- forge: 24/24 tests pass (2026-11-30).
- The artifact `deploy/artifacts/mastermind/MasterMind.json` equals a source-only build, so verification compiles the same bytes. The test-only create3d copy is vendored rather than remapped, so no test setting leaks into the metadata.
- Anvil rehearsal through the real create3d factory (`node scripts/rehearse-mastermind-create3d.mjs`, fresh anvil), re-run 2026-11-30 on the follow-up artifact (first run 2026-11-27). 19/19 checks passed:
  - The factory deployed at its canonical address `0xa5A2…320A`, and MasterMind landed at the predicted `addressOf(deployer, salt)`. Deploy gas: 2,336,972.
  - 221,200,200 MIND went to the named overlord (bankon.eth, impersonated on anvil), with 0 to the factory and 0 to the deployer.
  - A stranger's campaign reverted with `NotTheMind`. The overlord's two-step campaign moved 600 MIND from the treasury in one transaction.
  - Follow-up rules held on chain: `transferOverlord(the mind)` was refused; `transfer` and the mind itself could not be allowlisted; an allowed call was recorded; and a stranger could not edit the allowlist.
  - The two-step handover kept bankon.eth in office until the new overlord accepted, and the new controller started with an empty allowlist.
  - Not covered here: plain-executor campaigns, which need a live iNFT grant. The forge suite covers those.
- Full-stack anvil rehearsal (`node scripts/deploy-stack-anvil.mjs`, then `node scripts/rehearse-mastermind-stack.mjs`, on a fresh anvil; the stack script rewrites the tracked `live/deployed.json` and `live/deploy-stack.jsonl`), re-run 2026-11-30 on a fresh chain. `scripts/deploy-stack-anvil.mjs` deployed 23 contracts across 10 suites, all owned by bankon.eth, with verify bundles for all 23. MasterMind's `agentNFT` was the stack's `iNFT_7857`. 24/24 MasterMind checks passed:
  - Unbound, the whole mint sat with bankon.eth and the overlord controlled. A real agent minted by bankon.eth was bound by the controller only; after that, control passed to the agent's owner and the overlord's campaigns were refused.
  - The controller's campaign moved 600 MIND from the treasury and read the iNFT registry in one atomic transaction.
  - A plain executor with a real iNFT `ORCHESTRATE` grant was refused an un-allowlisted call and ran it once allowed. It could not target the mind, could not move tokens, and could not spend the treasury's ETH, though it could forward its own `msg.value`. With `ORCHESTRATE_TREASURY` it could move treasury MIND.
  - When control moved to a new agent owner, the old grant went stale and the new controller started with an empty allowlist; the executor and the old owner were refused. Unbinding returned control to the overlord, and self-overlord was still refused.
  - This `iNFT_7857` moves tokens only through `transferWithSealedKey` with an oracle proof, and the stack has no oracle. A plain transfer reverted with `TransferRequiresSealedKey`, so the change of owner was exercised by rebinding to a second agent. The sealed-key transfer is covered by the next rehearsal.
- Sealed-key iNFT transfer rehearsal (`node scripts/deploy-stack-anvil.mjs`, then `node scripts/rehearse-inft-sealed-transfer.mjs`, on a fresh anvil), run 2026-11-30. 21/21 checks passed:
  - bankon.eth set a real oracle key. Proofs are EIP-712 `SealedKeyHandoff` signatures, and the off-chain digest matched the contract's `sealedKeyDigest`.
  - These were refused: a proof from the wrong key, an empty proof, the wrong nonce, a changed recipient, a different sealed key, a stranger submitting the owner's valid proof, and a replay of a used proof. A valid proof moved the agent, stored `keccak256(sealedKey)` and advanced the nonce.
  - MasterMind control followed the agent to its new owner with no rebind. The old executor grant went stale, the new controller started with an empty allowlist, and the executor and previous owner were refused.
  - **Deploy rule:** with `oracle = 0`, `iNFT_7857` accepts any proof, and an empty proof moved an agent. The anvil stack deploys it that way, and `deploy/iNFT4/src/iNFT_7857.sol` has the same fallback (recorded as admin-custody risk C3 / N-7 in `deploy/iNFT4/RED_TEAM.md` on `audit/inft4-final`). The iNFT a live MasterMind binds to must have a real oracle set and never be left at zero.

Slither 0.11.6 (2026-11-30, solc 0.8.24, `--evm-version paris`, optimizer 200) on `src/mastermind.sol` at `a444910`: no High findings, and none of the 10 findings needs a code change.

| Impact | Detector | Verdict |
|---|---|---|
| Medium | `uninitialized-local`: `sel` in `_executorMayCall` | Intended. A zero selector stands for empty calldata (a plain ETH send), which the controller must allow like any other call. |
| Low | `missing-zero-check`: `agentNFT_` in the constructor | Intended. Zero means no agent yet; `controller()` falls back to the overlord. |
| Low | `missing-zero-check`: `who` in `grantOf` | False positive. `who` is an argument to the call, not its target. |
| Low | `calls-loop`: external call in `orchestrate` | Intended. A campaign is all or nothing: one failed step reverts every step. |
| Low | `timestamp`: grant expiry in `grantOf` | Intended. Grant expiry is measured in seconds, so a validator nudging the timestamp changes nothing that matters. |
| Info | `low-level-calls` ×5 | Intended. Each return value is checked or bounded. |

### Deploying: CREATE3d, held by the DAIO

The deploy goes through the canonical create3d factory **`0xa5A2581d564248801cc5e06DbB764c99c170320A`**. The
DAIO's executor calls `factory.deploy(salt, creationCode ++ abi.encode(overlord, agentNFT))`, so the address is
`f(factory, DAIO, salt)`. It doesn't depend on the bytecode or the constructor arguments, so the overlord can
differ per chain.

```bash
node scripts/deploy-create3d.mjs addr <DAIO executor> deltaverse.mastermind.v1     # predict, any chain, read-only
```

For one MasterMind address on every chain, the DAIO executor itself must sit at one address on every chain. The
DAIO factory record (`deploy/daio-factory-salt.json`) puts the factory at a different address on BSC, so BSC gets
a different MasterMind address unless the DAIO is placed there at the same address.

**Before going live:**
- **The DAIO:** record the Treasury signers and deploy the BANKON DAIO (it holds the deploy). Then predict the address.
- **Launch salt:** `deltaverse.mastermind.v1`, unless the saltgrinder picks a vanity one.
- **The agent:** mint the MASTERMIND agent on iNFT_7857, then call `bindAgent`.
- **The mint recipient:** the overlord (bankon.eth, the OVERLORD-direct default) or the PYTHAI wallet.
- **Holdings repo:** `node scripts/gather-holdings.mjs` to hold it in `~/PYTHAI`.
