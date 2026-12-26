# The OVERLORD handoff

A deploy is not finished when the contracts exist. It ends in a **renounce**: the deployer gives up
its roles. It does not start there. It runs in three phases:

1. **Dictator, 1:1.** The deployer starts as dictator: one wallet holds every role. This is by
   necessity, not a flaw. An administrator must set the correct parameters before anything can be
   handed over.
2. **Handoff to the DAIO.** The dictator phase lasts until handoff to the DAIO is acceptable. The
   handoff grants every role to the DAIO first.
3. **Renounce.** The deployer then gives up its roles. Afterwards it holds no role, and anyone can
   check that, including someone who was not there.

Future clones and copies of the protocol can go straight to the DAIO. They start from a working
prototype whose parameters are already known. Only the first deployment needs the dictator phase.

In this file the dictator phase is called OVERLORD-direct, and the handoff is called devolution to a
DAIO (docs/GOVERNANCE.md: DICTATOR until it devolves to a DAIO).

## The problem this solves

In this constellation the handoff machinery has been built and rehearsed before, and never
executed. Every SHAMBA LUV contract still shows the deployer as owner; `deploy/overseers.json` is an
empty array. Nothing failed. Nothing complained. The step was never taken, and no artifact recorded
its absence.

So iNFT4 makes every run say which phase it is in. In the handed-off form, **stage 7 fails the run**
if any privileged role is still held by the deployer, even though the contracts deployed successfully.
In the dictator phase (OVERLORD-direct, below) the receipt says `deployer_holds_none: false` in plain
sight. Either way the receipt carries `deployer_holds_none` as a field a reader checks, not a fact
they assume. A deployer that still holds its roles is a recorded phase, not a forgotten step.

## The ceremony

```bash
# 1. rehearse locally first — always. These are anvil's PUBLISHED keys: local only. Off a
#    local chain the script refuses 33 published test accounts (v4.3, audit C14).
anvil &
DEPLOYER_PRIVATE_KEY=0xac09…ff80 OVERLORD=0x7099…79C8 \
  forge script script/DeployINFT4.s.sol --rpc-url http://127.0.0.1:8545 --broadcast

# 2. the live run — superseded by OVERLORD-direct (operator decision 2026-10-02, below):
#    bankon.eth deploys AND holds. This separate-target form is kept for the later
#    devolution to a DAIO. EXPECTED_CHAIN_ID is required off local chains (v4.3).
EXPECTED_CHAIN_ID=<id> \
DEPLOYER_PRIVATE_KEY=0x<bankon.eth key — 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169> \
OVERLORD=<named OVERSEER or multisig — operator decision, not yet made> \
FEE_RECIPIENT=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
  forge script script/DeployINFT4.s.sol --rpc-url <rpc> --broadcast
```

## Who deploys, and who receives (operator decision, 2026-09-14 — superseded 2026-10-02, see the next section)

This section records the earlier decision. Its second paragraph, on a separate handoff target, is
superseded by the next section. It now describes the handed-off form only.

**bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` is the deployer of record for the vanity
addresses.** `deploy/inft7857-salt.json` (`0x7857…5d88`) and `deploy/thot-salt.json` (`0x8887…b888`)
were ground for that deployer. create3d namespaces the salt by the deployer, so the same labels signed
by any other key land at ordinary addresses that no salt file records. Off 31337/1337, stage 1 now
**refuses** that combination unless `ALLOW_NONVANITY=1` is set, and the receipt records the override
(`allow_nonvanity: true`). On a local chain it only warns.

The decision at the time was that bankon.eth, because it deploys, could not also be the OVERLORD. In the
handed-off form stage 6 refuses `OVERLORD == deployer` (`OVERLORD is the deployer - that is not a handoff`),
so a run of that form needs `OVERLORD` set to a **separate, named handoff target**, an OVERSEER or a multisig.
On 2026-09-14 that target had not been named, and the section said there was no "deployer is OVERLORD" mode
and that none should be added. The decision of 2026-10-02 replaced this: bankon.eth deploys and holds, as
the next section describes.

## OVERLORD-direct — bankon.eth deploys and holds (operator decision, 2026-10-02)

The operator settled the open question above: **bankon.eth is the OVERLORD**. The hierarchy says the
same thing (docs/HIERARCHY.md: the OVERLORD deploys; docs/GOVERNANCE.md: DICTATOR until it devolves to a
DAIO). This is the dictator phase: one wallet holds every role while the parameters are set. So the
live run sets `OVERLORD` to the deployer itself:

```bash
EXPECTED_CHAIN_ID=16661 \
DEPLOYER_PRIVATE_KEY=0x<bankon.eth key> \
OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
FEE_RECIPIENT=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
ORACLE=<kairos-oracle address: npm run iaas -- agent list> \
  forge script script/DeployINFT4.s.sol --rpc-url https://evmrpc.0g.ai --broadcast
```

**The oracle is `kairos-oracle`**, an agent in the Identity → Agent vault (`identity-aas/`). Issue it
once with `npm run iaas -- init` and `npm run iaas -- agent create kairos-oracle --purpose
inft.sealedKey,inft.clone`. Its key never leaves the vault. Kairos signs only events it has confirmed
on 0G, and chronos stamps each signature. Rehearsed end to end on anvil 2026-10-03
(`npm run rehearse:iaas`).

- **Stage 6** grants bankon.eth any role a constructor left out (THOT_v1's `PILLAR_ROLE`) and renounces
  nothing.
- **Stage 7** asserts bankon.eth holds every role, and the Agency's `MINTER_ROLE`.
- **The receipt** says `custody: "overlord-direct"` and `deployer_holds_none: false`. That is true: nothing
  was handed off, because the OVERLORD signed.
- **Off a local chain** only bankon.eth may run this mode.
- **For independent verification**, every `cast` line below should read `overlord: true`, with
  OVERLORD = DEP.

**Devolution** to a DAIO later is the grant-then-renounce below, signed by bankon.eth. It is also one-way.
It happens when handoff to the DAIO is acceptable, not before. Until then bankon.eth holding every role
is the intended state.

## Hedera testnet (296): handed off, and agent-8004's registration (AgenticPlace, 2026-12-03)

This section is new work for ETHGlobal Agentic Markets. The rest of this file is pre-existing.

**The deploy.** On testnet the deployer is **agent-8004**, `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0` = Hedera `0.0.11711769`, signing with its own vault key. The OVERLORD is **bankon.eth**, `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`.
- The deploy ran the handed-off form, the grant-then-renounce above: it is not OVERLORD-direct.
- The receipt `hedera/deployments/296.json` reads `custody: "handed-off"` and `deployer_holds_none: true`.
- Read live on 2026-12-03 through Hashio:

| check | bankon.eth | agent-8004 (deployer) |
|---|---|---|
| `DEFAULT_ADMIN_ROLE` on iNFT_7857 / THOT_v1 / Agency | true / true / true | false / false / false |
| `MINTER_ROLE` on iNFT_7857 | true (and Agency: true) | false |
| Agency `feeRecipient()` | bankon.eth | |

**The registration of agent-8004 in ERC-8004 is the agent's own act, not the OVERLORD's.**
- **The registry:** `IdentityRegistry` `0x8004A818BFB912233c491871b3d84c89A494BD9e` on 296 (v2.0.0).
- **What `register(agentURI)` does:** it mints the identity token to `msg.sender` and sets `agentWallet` to the sender. So the agent registers itself, with its own key.
- **bankon.eth signs nothing here and receives nothing.** The OVERLORD's part is the operator's OK to send it, and nothing more.
- **Live before sending (2026-12-03):** `balanceOf(agent-8004) = 0` and `balanceOf(bankon.eth) = 0`.
- **Sent 2026-12-03 on the operator's OK: agentId 222.** Register tx [`0x33a6…8b5b`](https://hashscan.io/testnet/transaction/1796334693.496870856) and `setAgentURI` tx `0x092d…de2d`, 2.62 HBAR in total. Afterwards `ownerOf(222)` = `getAgentWallet(222)` = agent-8004, `balanceOf(bankon.eth)` is still 0, and the on-chain file equals `agent/registration/agent-8004.json`.
- **Step 3 sent 2026-12-03 on the operator's OK:** iNFT_7857 #1 (agency #1), released to agent-8004, OPEN. Its TBA is `0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459`, and `bindAgentId(1, "222")` is set. The φ fee of 3,236,066 tinybar reached bankon.eth (0.0.11711689); Agency refunded the other half. bankon.eth signed nothing.
- **bankon.eth is owned by the operator.** Subname minting under bankon.eth, and subname minting as a service, are wanted. The mainnet facts and steps are in `ens/PLAN.md` §6a: the NameWrapper holder is `0x5416…2A99`, and the name is not yet Locked.

| step | signer | command (run from the repo root; tsx resolves only from `agent/`) | cost |
|---|---|---|---|
| 1. start the signer under the vault | agent-8004 | `cd agent && AGENT_ACCOUNT_ID=0.0.11711769 ../vault/.venv/bin/python ../vault/agentvault.py run-with-key --agent agent-8004 -- node --import tsx src/signerd.ts &` | none |
| 2. register, then `setAgentURI` with its own `registrations` entry | agent-8004 | `cd agent && node --import tsx src/tools/erc8004-register.ts --send` | ≤ 2.6 HBAR (1,435,811 gas dry-run) |
| 3. mint its iNFT through Agency, release, open the ERC-6551 account, `bindAgentId` | agent-8004 | `python3 -I hedera/agentmint.py mint --broadcast` | ≈ 1.5 HBAR; the φ fee (3,236,066 tinybar) goes to bankon.eth as `feeRecipient` |

**Guards in signerd (`agent/src/signerd.ts`):**
- It accepts only a `data:` registration-v1 file that names agent-8004's wallet on 296, at most 8 KB.
- It allows one identity per account: `register` refuses with 409 if `balanceOf > 0`.
- `set-uri` refuses with 403 unless `ownerOf(agentId)` is the agent.
- The exact calldata is decoded before signing, and the gas is capped.
- These refusals were checked live: `test/logs/2026-12-03/signerd-erc8004-live-refusals.log`.

**Why the mint needs no OVERLORD signature.** `Agency.createAgency` (`src/Agency.sol:166`) has no role check, and Agency holds `MINTER_ROLE`, which bankon.eth granted it at stage 5.
- The token is OPEN: no sealed key.
- Its contentRoot is the keccak of the same registration file the registry holds.
- `bindAgentId` is one-shot: a door that only opens once.

**What stays with bankon.eth.** Every admin, pauser and treasurer role on the suite, and the Agency's fees. It can pause minting at any time (`PAUSER_ROLE`), and that would stop step 3.

**Verify independently after sending:**
- `cast call 0x8004A818BFB912233c491871b3d84c89A494BD9e 'ownerOf(uint256)(address)' <agentId> --rpc-url https://testnet.hashio.io/api` returns agent-8004.
- `getAgentWallet(<agentId>)` returns the same address.
- `tokenURI(<agentId>)` decodes to `agent/registration/agent-8004.json`.
- `iNFT_7857.ownerOf(<tokenId>)` returns agent-8004.
- The receipts are `hedera/deployments/296-erc8004.json` and `296-agent-inft.json`; every tx is re-checked in `docs/status/TESTNET_PROOF.md`.

The full operator list is in `operator_todo.md` at the repo root.

## Mainnet, four chains: armed 2026-12-09 (v4.4.0)

The document of record for what bankon.eth signs is now
[`deploy/OVERLORD_HANDOFF.md`, section 3](../../deploy/OVERLORD_HANDOFF.md): Base 8453, Ethereum 1, 0G Aristotle 16661
and Hedera 295, nine contracts at the same nine addresses, OVERLORD-direct. This page stays the reasoning behind the
ceremony. What is new against the sections above and below:

- The run places nine contracts, not three: the five agent companions and the THOT commitment registry are in it, and
  each is read back.
- The Agency is deployed **without** `MINTER_ROLE` (`DEFER_AGENCY_MINTER=1`). The canonical tokens are minted first;
  granting the role is the last signature, and its own step on the page.
- The Agency takes its gas figures, fee floor and launch caps at deployment (`config/mainnet.json`, per chain).
- The signing surface is the gated deployer page (`deploy/docroot/overlord/src/inft.html`): load, verify, arm, launch.
  `preflight/preflight.py` gives GO or NO-GO per chain; `script/rehearse-suite.sh` is the rehearsal;
  [`AFTER_SIGNATURE.md`](AFTER_SIGNATURE.md) is what follows a signature.
- Base 8453 was launched on 2026-12-25. The suite is deployed there, bankon.eth holds the roles (OVERLORD-direct, the
  dictator phase), and the Agency has `MINTER_ROLE`, so minting is open. Read from Base on that date.
- Ethereum is not deployed (read the same day). 0G Aristotle and Hedera 295 were not part of that launch.
- The Hedera testnet suite below is the earlier Agency (v4.3).

## What moves, and in what order

| contract | roles handed over |
|---|---|
| `iNFT_7857` | `MINTER_ROLE`, `PAUSER_ROLE`, `TREASURER_ROLE`, `DEFAULT_ADMIN_ROLE` |
| `THOT_v1` | `PILLAR_ROLE`, `DEFAULT_ADMIN_ROLE` |
| `Agency` | `AGENCY_ADMIN_ROLE`, `DEFAULT_ADMIN_ROLE` |

**Grant to the OVERLORD first. Renounce from the deployer second.** Renouncing
`DEFAULT_ADMIN_ROLE` before granting it leaves a contract nobody can administer — unrecoverable, on
chain, forever. `DEFAULT_ADMIN_ROLE` is listed last in each array because it is what authorises the
others.

**Configure before you hand off.** The Agency needs `MINTER_ROLE` on the iNFT, and that grant must
happen while the deployer still holds admin. Afterwards only the OVERLORD can grant it. The script
re-asserts after stage 7 that the Agency's minting right survived the handoff — renouncing the
deployer's roles must not have taken the contract's with it.

## Verifying it independently

Do not take the receipt's word for it. The receipt is the script's own claim; these are the chain's:

```bash
T=<contract address>; R=<rpc>
DEP=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169   # bankon.eth, the deployer of record
OVL=<the named handoff target the run used — the receipt's `overlord`>
ADMIN=0x0000000000000000000000000000000000000000000000000000000000000000

for ROLE in $ADMIN $(cast keccak "MINTER_ROLE") $(cast keccak "PAUSER_ROLE") $(cast keccak "TREASURER_ROLE"); do
  echo "deployer: $(cast call $T 'hasRole(bytes32,address)(bool)' $ROLE $DEP --rpc-url $R)" \
       "overlord: $(cast call $T 'hasRole(bytes32,address)(bool)' $ROLE $OVL --rpc-url $R)"
done
```

After a handoff, every line must read `deployer: false  overlord: true`. Anything else means the
handoff did not complete, whatever the receipt says. In the dictator phase (OVERLORD-direct) there has
been no handoff: OVERLORD = DEP, and every line reads `overlord: true`, as the OVERLORD-direct section
says.

## What "rehearsed" means here, exactly

On 2026-09-14, on anvil (chain 31337), all eight stages ran through the create3d factory
`0xa5A2581d564248801cc5e06DbB764c99c170320A`, salt labels `deltaverse.inft7857.pisfuu8j`,
`deltaverse.thot.pisd1vol` and `deltaverse.agency.inft4.v1`: three contracts, three handoffs, three
stage-7 assertions, producing `handoff_done: true` and `deployer_holds_none: true`
(`deployments/31337/inft4.json`). Every address was recomputed with `cast` from the receipt alone.
Two refusals were rehearsed on anvil that day. The same deploy again on the same chain stops at stage 1
(`predicted address already occupied`), and so does chain 8453 with no factory (`create3d factory absent
on this chain`). The empty-label and duplicate-label refusals were rehearsed on anvil later that day. The
vanity-deployer refusal and its `ALLOW_NONVANITY=1` override were rehearsed on 2026-09-15. The full dated
table is in [`script/DeployINFT4.md`](script/DeployINFT4.md).

The nonce-derived rehearsal of 2026-09-12 is **superseded**. Its addresses were plain `CREATE`
addresses, a function of the deployer and its nonce only (`keccak256(rlp(deployer, nonce))`; the chain id
is not an input). They repeat wherever that deployer is at that nonce, and move with any earlier
transaction it sends, so they cannot be pinned before signing. create3d addresses depend on
(factory, deployer, salt) and do not move that way.

That proves **the ceremony works**. It does not prove anything is deployed, it was not run against a
public chain, and in that run the deployer was anvil account[0] and the OVERLORD anvil account[1]; neither
is bankon.eth, so the addresses were not the recorded vanity ones. A live deployment is
the OVERLORD's signature, and this document does not substitute for it.

## The one-way doors — read this list before you sign

Five commitments in this suite cannot be undone. Everything else is replaceable; these are not.
They are collected here because a signer should see them **together, once**, rather than discover
them spread across five files afterwards.

| # | door | where | what is permanent |
|---|---|---|---|
| 1 | **contentRoot is spent forever** | `iNFT_7857.sol` `_rootEverUsed` | one root, one token — **including burned tokens**. Burning does not free the root. A mistaken mint permanently consumes that content root on that contract. |
| 2 | **THOT root attaches once** | `attachThotRoot` | *"can never be re-attached to a different root."* A wrong root attached to a token is that token's root for as long as the token exists. |
| 3 | **Open is one-way** | `mintOpenAgent` | there is no `sealOpenAgent` and no `cloneOpenAgent`, by design. An open intelligence cannot later be made sealed. |
| 4 | **The create3d salt fixes the address** | `inft7857-salt.json` | address = f(factory, deployer, salt). The salt choice is permanent for that deployer, and the factory bootstrap on a new chain is itself irreversible. |
| 5 | **The renounce is final** | `DeployOps` stage 6 | the deployer cannot take a role back. That is the point — and it means an incomplete configuration at stage 5 can only be repaired by the OVERLORD afterwards, never by the deployer. |

Door 5 is why stage 5 grants the Agency its `MINTER_ROLE` **before** stage 6 runs: after the renounce,
nobody but the OVERLORD can grant it.

## Custody after the red team (2026-11-28)

The hostile pass ([`RED_TEAM.md`](RED_TEAM.md)) measured what one stolen key can do under OVERLORD-direct custody.
It cannot take a holder's token. It can freeze every move except burn, make sealed handoffs impossible or
unverified, swap the commitment registry, capture fees, and, because create3d addresses are a function of the
deployer and the salt alone, put any code at the vanity addresses on every chain not yet deployed (C15). That last
power cannot be handed off.

- **The bankon.eth key is a perpetual root.** Cold storage, never EIP-7702-delegated, never a daily signer.
- **Devolution should be two-step.** Before renouncing anything, the target proves control on the same chain: a
  signed message, or a transaction from it; for a Safe, `extcodesize` on that chain (C12). Grant first, renounce
  second (door 5), and only to a multisig with a timelock on the admin and pauser roles.
- **The receipt is a claim.** Verify on chain after finality (C24). The receipt records `broadcast`, `oracle`,
  `treasury` and `feeRecipient` (C13, C23).
- **The oracle is a separate key** (kairos-oracle). The script refuses one equal to the deployer or the OVERLORD
  off a local chain (C13).

## Custody is not the same as supply

One distinction the LUV runbook hammers and this one repeats: moving **contract ownership** to the
OVERLORD is not the same as moving **anything the contracts hold**. Treasury balances, clone fees
already collected, and any token supply are separate decisions with separate transactions. A handoff
that transfers admin and leaves value sitting under the deployer's key has moved the paperwork and
not the risk.
