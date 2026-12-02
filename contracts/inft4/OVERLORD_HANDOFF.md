# The OVERLORD handoff

A deploy is not finished when the contracts exist. It is finished when **the deployer holds
nothing** and that can be checked by someone who was not there.

## The problem this solves

In this constellation the handoff machinery has been built and rehearsed before — and never
executed. Every SHAMBA LUV contract still shows the deployer as owner; `deploy/overseers.json` is an
empty array. Nothing failed. Nothing complained. The step was simply never taken, and no artifact
recorded its absence.

So iNFT4 makes the absence loud: **stage 7 fails the run** if any privileged role is still held by
the deployer, even though the contracts deployed successfully, and the receipt carries
`deployer_holds_none` as a field a reader checks rather than a fact they assume.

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

**bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` is the deployer of record for the vanity
addresses.** `deploy/inft7857-salt.json` (`0x7857…5d88`) and `deploy/thot-salt.json` (`0x8887…b888`)
were ground for that deployer. create3d namespaces the salt by the deployer, so the same labels signed
by any other key land at ordinary addresses that no salt file records. Off 31337/1337, stage 1 now
**refuses** that combination unless `ALLOW_NONVANITY=1` is set, and the receipt records the override
(`allow_nonvanity: true`). On a local chain it only warns.

Because bankon.eth deploys, it cannot also be the OVERLORD. Stage 6 refuses `OVERLORD == deployer`
(`OVERLORD is the deployer - that is not a handoff`). A live run therefore needs `OVERLORD` set to a
**separate, named handoff target**, an OVERSEER or a multisig. **That target has not been named**; it is
an operator decision still to make, and no live run can happen without it. There is no "deployer is
OVERLORD" mode, and none should be added in its place.

## OVERLORD-direct — bankon.eth deploys and holds (operator decision, 2026-10-02)

The operator settled the open question above: **bankon.eth is the OVERLORD**. The hierarchy says the
same thing (docs/HIERARCHY.md: the OVERLORD deploys; docs/GOVERNANCE.md: DICTATOR until it devolves to a
DAIO). So the live run sets `OVERLORD` to the deployer itself:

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

Every line must read `deployer: false  overlord: true`. Anything else means the handoff did not
complete, whatever the receipt says.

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
