# agent-8004's governed account on Bloxchain (Sepolia)

Written 2026-12-03, for ParticleCS "Best Governed Agentic App". It began as a design. Since then the Sepolia account is live through step 6 of 8, each transaction sent on the operator's OK. On Base Sepolia the same account took ownership of the first Drawbridge on 2026-12-04; the bridge was redeployed on 2026-12-05, and the account has to be given the new one (see [Base Sepolia](#base-sepolia-the-same-account-owning-the-drawbridge-operators-decision-2026-12-04)). Status is marked on each step below.

**How it was made:** five readers went over `@bloxchain/sdk` 2.0.2, `@bloxchain/contracts` 2.0.0 and the upstream docs and source. Then came one design, and two adversarial verifiers. Their corrections are folded in below; the original notes are in the session scratchpad.

## The idea in one paragraph
agent-8004 gets a non-custodial smart account on Sepolia, where rules are enforced on chain:
- The **agent** may update one ENS text record on its own resolver, and may only *request* ETH transfers.
- A **relayer** key submits its signed intents.
- The **operator** (bankon.eth) owns the account and is its recovery address. It is the human who approves or vetoes every held transfer.

After the handover the agent cannot change the rules. Anything outside the whitelist reverts on chain.

## Actors and roles
| Actor | Address | Protected role | Can |
|---|---|---|---|
| Operator | bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` (EOA on Sepolia, 4.5 ETH) | RECOVERY from the mint; OWNER after the handover | approve or cancel held transfers; change policy; take the account back |
| Agent | agent-8004 `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` | OWNER until the handover, then only `AGENT_ROLE` | sign `setText` on its resolver (instant), request ETH transfers (time-locked) |
| Relayer K | `blox-relayer` `0xB10cB75dF2287a56a2811F7fDB196e7860463F80` (created 2026-12-03 on the operator's OK; keystore in the vault, password sealed; funded 0.05 ETH) | BROADCASTER | submit signed meta-transactions; it cannot authorise anything itself |
| BasicFactory | `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8` | event forwarder | — |

**The self-owner rule:** the minter must be the owner (`BasicFactory.cloneBlox` throws unless `from == initialOwner`). So agent-8004 mints, configures, and then hands ownership to bankon.eth.

## Facts the design rests on (each read from source)
- **The guard sees only (target, selector), never the payee.** Native ETH is never whitelist-gated (EngineBlox.sol:1483-1485). So "pay only this payee" can't be a whitelist rule; it is the human review on the timelock. BasicAccount exposes no hooks (BaseStateMachine.sol:302-304), so that route is out.
- **The agent's resolver** `0xadfF…D9eF` is an ENSv2 PermissionedResolver. Its `setText` is `setText(bytes,string,string)` = `0xc7279f88`, gated by setter roles granted through `grantSetterRoles`, and agent-8004 is admin.
- **Errors:** TargetNotWhitelisted `0x1fe7e0ac`, SignerNotAuthorized `0x3b94fe24`, BeforeReleaseTime `0xee142cd7`, NoPermission `0xf37a3442`.
- **A policy rejection is a mined status-0 transaction**, linkable on Etherscan. The protocol keeps no record of it. A **cancel by the owner is recorded** (status CANCELLED).
- **The account** (deterministic, index 0, salt 0): `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, minted 2026-12-03.
- **Gas:**
  - The mint uses about 76.74M gas on Sepolia (SDK `sendWithGasLimit` 100M). The base fee was 22 wei on Dec 3, so the cost is negligible.
  - publicnode caps `eth_call` gas at 2²⁴. So the SDK's strict mint pre-flight fails there even though a real send succeeds: send the mint with `simulationMode: 'skip'`.
  - Fork gas is about 4.6× low for the mint; use the fork for logic only.

## Transactions, in order (each one needs an OK)
1. ✅ **agent-8004 → K:** 0.05 ETH for gas. Done 2026-12-03 on the operator's OK, [tx 0xe529…7253](https://sepolia.etherscan.io/tx/0xe529e1e35968690bc8745e344503624a1b948e9790fa5756ffd0806e06407253), verified in TESTNET_PROOF.md.
2. ✅ **agent-8004 → BasicFactory:** done 2026-12-03 on the operator's OK, [tx 0x75f7…709a](https://sepolia.etherscan.io/tx/0x75f78208e74cdccb60f7af02bdaa3790685a5a44444be7768d51ebdc2e61709a), block 12266236, 76,742,283 gas. The account is at `0x2B18…cBa2` as predicted; `isClone` is true; owner agent-8004, recovery bankon.eth, broadcaster K, timelock 86400. Verified in TESTNET_PROOF.md.
   - `cloneBloxDeterministic(owner=agent-8004, broadcaster=K, recovery=bankon.eth, timelock=86400, index=0, salt=0)`, gas limit 100M, `simulationMode: 'skip'`.
   - Check `isClone(predicted)` first.
   - After it lands, the receipt's clone must equal `0x2B18…cBa2`, and `assertOwnedAccount` must pass.
3. ✅ **agent-8004 → account:** 0.01 ETH, with normal gas. Done 2026-12-03 on the operator's OK, [tx 0x66d4…7aa5](https://sepolia.etherscan.io/tx/0x66d48869546e5728198cc28e61e0de7d58195a8671054ba1c70ecc7d76047aa5), 25,536 gas. The `receive()` is a cold delegatecall, so not `transfer`.
4. ✅ **Guard batch** (agent-8004 signs as owner, K submits). Done 2026-12-03 on the operator's OK, [tx 0xedd8…dd17](https://sepolia.etherscan.io/tx/0xedd88b21ba22dd9aff72587921b84a6c0718a1af679a3b555e204a286e45dd17), 5,205,443 gas, inner record COMPLETED; whitelist for setText = [agent resolver]. Script `bloxchain/live-step4.ts` (holds no key):
   - `REGISTER_FUNCTION("setText(bytes,string,string)", "AGENT_ENS_TEXT", [sign, execute meta request-and-approve])`.
   - `ADD_TARGET_TO_WHITELIST(0xc7279f88, 0xadfF…D9eF)`.
5. ✅ **Role batch** (same signers). Done 2026-12-03 on the operator's OK, [tx 0xbf6e…3cff](https://sepolia.etherscan.io/tx/0xbf6e44b28b8146218792041da81522f0a47d083863191ef9f9738edcb3753cff), 16,667,738 gas, inner record COMPLETED; agent-8004 holds AGENT_ROLE. Script `bloxchain/live-step5.ts` (holds no key):
   - `CREATE_ROLE("AGENT_ROLE")`, then `ADD_WALLET(agent-8004)`.
   - AGENT_ROLE gets:
     - sign-meta-request-and-approve on `0xde0df793` and on `0xc7279f88`;
     - execute-time-delay-request on `0xe85b3c5e` and on native `0xd8cb519d`.
   - BROADCASTER gets:
     - execute-meta on `0xc7279f88` (bit 6);
     - bits 6 and 7 on native. Bit 7 is needed for the meta-approve in demo 3.
   - OWNER gets approve, cancel and sign-meta-approve on native (bits 1, 2, 4).
6. ✅ (done 2026-12-03 on the operator's OK, [tx 0x770f…8f86](https://sepolia.etherscan.io/tx/0x770f987e663cec331da9552516afc97fd0ef55011d6a961af2607e1f7cb18f86), 258,628 gas; checked: the account may write `agent-status` only, K may not) **agent-8004 → resolver:** `grantSetterRoles(<setText(name, "agent-status", "")>, account)`. Key name `agent-status`, confirmed by the operator 2026-12-03.
7. **bankon.eth → account:** `transferOwnershipRequest()`. **The operator authorises this one**, from `www/hitl.html` (CONNECT, then *Request ownership handover*) or any wallet: to the account, data `0x538cdba8`, value 0. Rehearsed on a fork 2026-12-03: 416,092 gas, request #3 (`test/logs/2026-12-03/bloxchain-handover-fork.log`).
8. **Handover, immediately:** agent-8004 signs SIGN_META_APPROVE over the request, and K submits `transferOwnershipApprovalWithMetaTx`. Keyless script `bloxchain/live-step8.ts` (prepare / submit / verify); rehearsed on the fork: 298,869 gas, inner COMPLETED, owner = recovery = bankon.eth.
   - bankon.eth is owner at once, and stays recovery.
   - Doing it immediately closes the window where the agent could cancel the handover (verifier E2), and removes the 24-hour deadline risk.

## Demos (all after step 8: bankon.eth owns, agent-8004 holds only AGENT_ROLE)
| # | What | Expected on chain |
|---|---|---|
| 1 ✅ allowed | Agent signs `setText(agent-8004.agenticplace.eth, "agent-status", …)` on its resolver; K submits `requestAndApproveExecution` | Record COMPLETED; the resolver emits `TextUpdated` |
| 2 ❌ policy | The same intent aimed at the parent resolver `0xd8b7…bE31` | Mined revert **TargetNotWhitelisted(0xd8b7…, 0xc7279f88)** |
| 2b ❌ permission | Agent signs an *instant* native transfer | Mined revert **SignerNotAuthorized(agent-8004)**: the agent may only request through the timelock |
| 3 ⏳ review before settle | Agent requests two 0.001 ETH transfers to bankon.eth (`executeWithTimeLock`, S1 and S2) | S1: bankon.eth cancels → **CANCELLED**. S2: an early approve fails with **BeforeReleaseTime**; after 24h bankon.eth approves → **COMPLETED** (or bankon.eth signs a meta-approve and K submits it at once) |

**Rules for the demos:**
- Build each rejection only after the previous transaction is mined. The signer's nonce is checked first, so a stale nonce would revert as InvalidNonce instead (verifier E4).
- `eth_call` each rejection first and confirm the decoded error.
- Send the rejections with `simulationMode: 'skip'` and an explicit gas value.
- Prove each one with `cast run <hash>`. The clone is unverified, so Etherscan may not decode the error.

**Signing:** EIP-712 typed data (domain "Bloxchain", version 1.1.0, verifyingContract = the account) through `signMetaTransactionWithWallet`. Or, from a keystore: `buildMetaTxTypedData`, then `cast wallet sign --data`, then `createSignedMetaTransactionWithSignature`. Never `signMessage`, whose EIP-191 prefix gives InvalidSignature.

## Rehearsal: done, 61/61 (`npm run rehearse:fork`, log `test/logs/2026-12-03/bloxchain-fork.log`)

Beyond the demos table, the rehearsal proves the headline claim. After the handover, the agent's attempts to approve or cancel its own S2 revert `NoPermission`, and its signed guard batch reverts `SignerNotAuthorized`. Afterwards the whitelist and S2 are unchanged. The meta-approve path is untested on the fork, because the owner is then the real bankon.eth, so **the real run settles S2 with bankon.eth's plain `approveTimeLockExecution`**.

How the rehearsal is set up:
- **Fork:** an anvil fork of Sepolia with `--gas-limit 200000000`.
- **EIP-712 signers** for the owner and agent are anvil test keys standing in for agent-8004. Anvil can't sign for an impersonated address.
- **Plain transactions** from the real bankon.eth and agent-8004 addresses are impersonated: the handover request, cancel, approve, and `grantSetterRoles` on the real resolver.
- **Time:** `evm_increaseTime 86401` for the BeforeReleaseTime → approve path.
- **Pass criteria:** each demo's inner status and decoded error as in the table, and the repo untouched.

## Console: `www/hitl.html`
The console reads the account live and lets bankon.eth sign its three plain transactions from any wallet. Login is EIP-6963 or WalletConnect, followed by SIWE. Each write is simulated before it is sent.

`getPendingTransactions`, `getTransaction` and `getFunctionWhitelistTargets` revert `NoPermission(0x0)` for a caller with no role. The console therefore eth_calls them from the owner. The records are public storage, and nothing is signed.

## Operator decisions before the real run
1. ~~Relayer key K~~ **done 2026-12-03:** `blox-relayer` `0xB10cB75dF2287a56a2811F7fDB196e7860463F80`, made with `keycreator.sh --agent`. The key was never shown; the password is sealed in the vault, with no plaintext file.
2. ~~Confirm bankon.eth can sign~~ **confirmed by the operator 2026-12-03.** You sign plain transactions from bankon.eth `0x10f7…` on Sepolia: step 7, and the cancel and approve in demo 3.
3. ~~The resolver key name~~ **done:** `agent-status`.
4. **Which partner gets the third slot** (Uniswap or ParticleCS) is still your call at submission. This work keeps ParticleCS open.

## Base Sepolia: the same account, owning the Drawbridge (operator's decision 2026-12-04)
The same deterministic account `0x2B18…cBa2` exists on Base Sepolia (same factory, same implementation, same arguments). There its job is to own the **Drawbridge**: every owner call (lanes, limits, guardian, enforced options, ownership) is requested by agent-8004, waits the 24 h timelock, and is approved or cancelled by bankon.eth. The guardian's brake (`freezeLane`, `lowerLimits` called by bankon.eth directly on the bridge) does not go through the account.

### What was done for the first bridge (2026-12-04)
The first Drawbridge on Base Sepolia was `0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39` (then named DrawbridgeV2; record in `bridge/drawbridge/deployments/testnet-v1.json`).
1. ✅ **Mint:** done 2026-12-04 on the operator's "OK, mint the Base governed account", [tx 0xfe0e…9dad](https://base-sepolia.blockscout.com/tx/0xfe0e7ccae9ddc89f9e70f31e77994a6c96099619aea04c0c4c55abed119e9dad), block 67277091, 16,156,001 gas (Base caps a transaction at 16,777,216; sent with exactly that limit). `isClone` true; owner agent-8004, recovery bankon.eth, broadcaster K, timelock 86400. Log `test/logs/2026-12-04/bloxchain-base-mint.log`.
2. ✅ **Fund K:** done 2026-12-04 on the operator's "OK, fund K on Base", 0.01 ETH, [tx 0x9066…464c](https://base-sepolia.blockscout.com/tx/0x906602893d33f4f430d5f78c93f8427d367d72230b57a2424a6dd5342d99464c).
3. ✅ **Guard batch:** done 2026-12-04 in 3 meta-transactions (batches g1 to g3 of `base-handoff.ts`): the seven Drawbridge owner functions registered under `DRAWBRIDGE_OWNER`, each whitelisted for the first bridge only. Gas used 3,599,180, 2,258,394 and 1,194,774 (`test/logs/2026-12-04/bloxchain-base-live.log`).
4. ✅ **Role batch:** done 2026-12-04 in 5 meta-transactions (batches r1 to r5): AGENT_ROLE (agent-8004) may request the seven functions (time-delay request), OWNER approves and cancels, K executes signed approvals.
5. ✅ **`transferOwnership(account)` on the first bridge** by agent-8004, 2026-12-04, [tx 0xd497…18c1](https://base-sepolia.blockscout.com/tx/0xd4977cfc4b47a3fbb8d3b4766332f6b70b6777a73c2cf013594aec5ca72e18c1): owner and LayerZero delegate = the account.
   Rehearsed first on a fork, steps 3–7 plus a timelocked Drawbridge call: 15/15 (`test/run/bloxchain-base-fork.sh`). One governed request was made live: `lowerLimits(0G, 0, 0)` on the first bridge, txId 9, releasable 2026-12-05 12:19 UTC.

The seven owner functions are `proposeLane`, `setLimits`, `lowerLimits`, `setGuardian`, `freezeLane`, `setEnforcedOptions` and `transferOwnership`. The redeployed bridge has the same seven with the same selectors (read from its source on branch `testnet`, `bridge/drawbridge/src/drawbridge.sol`, and checked with `cast sig`).

### The redeployed bridge (2026-12-05)
The bridge was redeployed on 2026-12-05 so that the Tfee is paid to the Treasury. The Drawbridge on Base Sepolia is now `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa` (`bridge/drawbridge/deployments/testnet.json`). Read live on 2026-12-05 at 11:03 UTC (block 67733544):

| What | Value |
|---|---|
| New Drawbridge `0xA3c0…DFaa`: owner | agent-8004 `0x8004…C9F0` (interim) |
| New Drawbridge: guardian | bankon.eth `0x10f7…D169` |
| New Drawbridge: LayerZero delegate | agent-8004 (it moves with the owner in `transferOwnership`) |
| Governed account `0x2B18…cBa2`: owner | agent-8004 (the handover, steps 6 and 7, has not happened) |
| Account whitelist for each of the seven functions | the first bridge `0xEA9a…cA39` only |
| Account: pending requests | txId 9 (`lowerLimits` on the first bridge) |
| First Drawbridge `0xEA9a…cA39`: owner and delegate | the governed account |
| Relayer K on Base Sepolia | 0.00989 ETH |

What this means:
- **The account cannot act on the new bridge yet.** The guard checks (target, selector). A request that names `0xA3c0…DFaa` reverts `TargetNotWhitelisted` until that address is on the whitelist of each function (EngineBlox.sol:1471-1502).
- **Only the whitelist has to be repeated.** Registered functions and role grants are keyed by selector, not by bridge address, and the selectors are unchanged. Registering a function twice is refused (`OperationFailed`, EngineBlox.sol:1310-1312), and so is adding a target twice (`ItemAlreadyExists`, EngineBlox.sol:1407-1410). So the new work is seven `ADD_TARGET_TO_WHITELIST` actions (batches w1 and w2), not the old batches g1 to r5. `base-handoff.ts prepare` reads the account and refuses a batch that does not fit.
- **The whitelist batch is signed by the account's owner.** Today that is agent-8004. After the handover it would be bankon.eth, who would then have to sign the EIP-712 data. So the whitelist comes before the handover.
- **Then the bridge is handed over** with one plain transaction from agent-8004: `Drawbridge.transferOwnership(account)`.
- **The first bridge stays on the whitelist until it is removed** (batches x1 and x2, optional). An approval checks the whitelist again (EngineBlox.sol:485 and 566), so once the first bridge is removed, txId 9 can only be cancelled. txId 9 changes nothing on the live bridge either way.

### What is left on Base Sepolia: exact steps
Each step that sends a transaction needs its own OK. Steps A to D are agent-8004's and relayer K's; step E is bankon.eth's signature. Run from the repository root. `bloxchain/base-handoff.ts state` (read-only) prints what is left at any time.

A. **Rehearse on a fork** (nothing is sent to a live chain; the vault asks for agent-8004's password twice, to sign the two batches):
   `bloxchain/base-rebind.sh fork`
   Expected: `OK` after each of w1 and w2; `state` lists `0xA3c0…DFaa` on all seven whitelists; the drill ends with `0 fail`. The drill hands the bridge to the account on the fork, has agent-8004 request `lowerLimits` through the account, shows that nobody can approve before 24 h and that K never can, then runs the handover and shows that only bankon.eth can approve afterwards. **Not run yet**: it needs the vault signature.
B. **Whitelist the new bridge** (OK: "whitelist the new Base bridge"; two meta-transactions, signed by agent-8004, sent by K with a 4,000,000 gas limit each):
   `bloxchain/base-rebind.sh live`
   Expected: `OK` after each batch, and `state` no longer lists "batches w1..".
C. **Hand the new bridge to the account** (OK: "hand the new Base bridge to the governed account"; one transaction from agent-8004). The script refuses if step B is incomplete or if agent-8004 is not the bridge's owner:
   `bloxchain/base-rebind.sh bridge`
   Expected: `state` prints the Drawbridge owner and endpoint delegate as `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`.
D. **Tidy the first bridge (optional, operator's decision).** Cancel txId 9 while agent-8004 still owns the account (to `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, `cancelTimeLockExecution(uint256)` with 9; an `eth_call` from agent-8004 succeeds today), then remove the first bridge from the whitelists:
   `BATCHES="x1 x2" bloxchain/base-rebind.sh live`
   After the handover the same two things need bankon.eth: the cancel as a plain transaction, the removal as two EIP-712 signatures.
E. **Step 6, bankon.eth authorises** on Base Sepolia (chain 84532), from any wallet (done 2026-12-07 as a signed one-call delegation that a relayer sent, because the address is a smart account there; the call into the account came from bankon.eth's address): to `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, data `0x538cdba8` (`transferOwnershipRequest()`), value 0, gas limit 2,000,000. Rehearsed on a fork of the first deployment (`test/logs/2026-12-04/overlord-fork.log`: only bankon.eth can send it).
F. **Step 7, the approval, at once** (OK: "approve the Base handover"; agent-8004 signs, K sends with a 1,000,000 gas limit):
   `bloxchain/base-rebind.sh approve`
   Expected: `Base Sepolia: STEP 8 OK` (owner = recovery = bankon.eth, agent-8004 holds only AGENT_ROLE). This meta-approval path was rehearsed on a Sepolia fork (298,869 gas), not on a Base fork. If it is refused, the tested fallback is the delayed approval: 24 h after step E, agent-8004 or bankon.eth sends `transferOwnershipDelayedApproval(<txId>)` to the account (both rehearsed on a Base fork, 2026-12-04).

After step F, every owner call on the new bridge is a request by agent-8004 that bankon.eth approves or cancels after 24 h. `test/run/overlord-fork.sh` rehearses the OVERLORD page against that state; it needs a fork taken after step B, and makes the bridge transfer and a first request on the fork itself if they are missing.

The Drawbridge page shows each step ticking from chain state: `www/drawbridge/`, *Governance and handoff*.
