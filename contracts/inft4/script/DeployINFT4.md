# `DeployINFT4.s.sol` — the whole suite, ending in the OVERLORD's hands

Deploys `iNFT_7857`, `THOT_v3`, `Agency`, the agent companions, `THlNK` and the commitment
registry, wires them together, then moves every privileged role to the OVERLORD and **proves** the deployer kept nothing.

## Run it

```bash
# local rehearsal — all eight stages, no real funds
anvil &
DEPLOYER_PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
OVERLORD=0x70997970C51812dc3A010C7d01b50e0d17dc79C8 \
  forge script script/DeployINFT4.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
```

| env | required | default |
|---|---|---|
| `DEPLOYER_PRIVATE_KEY` | **yes** | — . With the default `INFT_SALT` / `THOT_SALT`, the deployer of record is **bankon.eth** `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` |
| `OVERLORD` | no | unset ⇒ **handoff SKIPPED**, and the receipt says so |
| `FEE_RECIPIENT` | no | `OVERLORD`, else deployer. Production: bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` |
| `EXPECTED_CHAIN_ID` | **yes, off local chains** | `0` = accept any, allowed on 31337/1337 only; anywhere else unset is refused (v4.3, audit C16) |
| `MIN_BALANCE_WEI` | no | `0.01 ether` |
| `TOKEN_NAME` / `TOKEN_SYMBOL` / `THOT_NAME` / `THOT_SYMBOL` | no | mindX defaults |
| `ROYALTY_RECEIVER` / `ROYALTY_FEE_BPS` | no | OVERLORD / `500` (contract caps at 2500) |
| `ORACLE` | **yes, off local chains** | unset is refused on any chain but 31337/1337 — see below. Equal to the deployer or the OVERLORD is refused off local chains too (v4.3, audit C13) |
| `ALLOW_PUBLIC_TEST_KEYS` | no | `0`. Off 31337/1337 the script refuses any of 33 published test accounts (hardhat 0-19, ganache 0-9, private keys 1-3; v4.3, audit C14, extending N-4) as deployer, OVERLORD, fee recipient, royalty receiver, treasury or oracle. `=1` accepts it deliberately and the receipt records it. Never on a live run |
| `GAS_PRICE_FLOOR_WEI` | **yes, off local chains** | the least gas price the Agency and THOT_v3 work their φ fee out on. Permanent |
| `THOT_PLATFORM` | no | who is owed the φ fee on a THOT sale: `FEE_RECIPIENT`. The admin can change it later |
| `TREASURY` / `CLONE_FEE_WEI` | no | OVERLORD / `0` |
| `COMMITMENT_REGISTRY` | no | unset ⇒ **not wired** (none is deployed anywhere yet) |
| `INFT_SALT` | no | `deltaverse.inft7857.pisfuu8j` — recorded in `deploy/inft7857-salt.json`; its vanity address `0x7857…5d88` holds only for deployer bankon.eth |
| `THOT_SALT` | no | `deltaverse.thot.pisd1vol` — recorded in `deploy/thot-salt.json`; `0x8887…b888` for bankon.eth only |
| `AGENCY_SALT` | no | `deltaverse.agency.inft4.nm63`, recorded in `deploy/agency-salt.json` and ground for bankon.eth: `0x77AE…9777`, 7s at both ends (chosen 2026-10-03). Before that the default was the plain `deltaverse.agency.inft4.v1` |
| `ALLOW_NONVANITY` | no | `0`. Off 31337/1337, a recorded vanity label (`INFT_SALT` / `THOT_SALT` default) with a deployer that is not bankon.eth is **refused** at stage 1; `=1` (exactly `1`) accepts it deliberately and the receipt carries `allow_nonvanity: true`. On 31337/1337 it is a warning only |
| `RECEIPT_STAGE` | no | `inft4` |

The three salt labels must be **unset or non-empty, and pairwise distinct**. `INFT_SALT=` (set, empty) is not
"use the default" — it is refused at stage 1; so are two labels that are the same.

**Superseded 2026-10-02:** the paragraph below describes the separate-target handoff. The operator then chose
OVERLORD-direct custody (bankon.eth deploys and holds; `OVERLORD` = the deployer; `OVERLORD_HANDOFF.md`). It is kept
because the separate-target handoff is the path a later devolution takes.

**Deployer of record, and the handoff target (operator decision, 2026-09-14).** bankon.eth deploys, because
the recorded vanity addresses `0x7857…5d88` and `0x8887…b888` hold only for that deployer. Stage 6 refuses
`OVERLORD == deployer`, so a live run with bankon.eth as deployer needs `OVERLORD` set to a **separate, named
handoff target**: an OVERSEER or a multisig. That target has **not been named yet**; it is an operator
decision still to make. There is no "deployer is OVERLORD" mode.

An unset `OVERLORD` is not an error — it is a **recorded state**. The script logs that the deployer
still holds every role and the receipt carries `handoff_done: false`, because an un-handed-off
deployment is one the deployer still controls and that fact must be written down, not omitted.

## Signing without a key in the environment (added 2026-12-02)

Leave `DEPLOYER_PRIVATE_KEY` unset and give forge a wallet. The deployer is then `msg.sender`:

```bash
# hardware wallet (bankon.eth, mainnet; the operator signs)
forge script script/DeployINFT4.s.sol --rpc-url hedera_mainnet --broadcast --slow --ledger --sender 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
# encrypted keystore (agent signer, testnet)
forge script script/DeployINFT4.s.sol --rpc-url hedera_testnet --broadcast --slow \
  --keystore ../../bankon-vault/keystore/agent-8004 --password-file ../../bankon-vault/agent-8004.password --sender $(cat ../../bankon-vault/agent-8004.address)
# anvil rehearsal as bankon.eth, no key (anvil --auto-impersonate)
forge script script/DeployINFT4.s.sol --rpc-url http://127.0.0.1:8547 --broadcast --unlocked --sender 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169
```

If no wallet is given, forge's default sender is refused with "no signer". Always pass `--sender <address>` with `--keystore`: Foundry 0.3.0 does not set `msg.sender` from a keystore alone (found in the chain-296 rehearsal).

**Rehearsed 2026-12-02** on anvil, impersonating bankon.eth with no key, using the default vanity salts and OVERLORD-direct custody:
- All eight stages passed.
- iNFT_7857 landed at `0x7857…5d88`, THOT_v1 at `0x8887…b888` and Agency at `0x77AE…9777`.
- Gas per transaction: factory 305,124 · iNFT_7857 5,635,426 · THOT_v1 1,321,892 · Agency 3,536,172 · 2 × grantRole about 51k. That is 10.9M in total; the largest is under Hedera's 15M-per-transaction cap.
- Receipt: `hedera/deployments/rehearsals/31337-bankon-impersonated.json`.

## Stage 5 is where the suite becomes a suite

The Agency is granted `MINTER_ROLE` on the iNFT **while the deployer still holds admin**. After
stage 6 renounces it, nobody but the OVERLORD can grant it, and an Agency that cannot mint cannot do
the one thing it exists for. The script then re-asserts *after* stage 7 that the Agency's minting
right **survived** the handoff — renouncing the deployer's roles must not have taken the contract's
with it.

`COMMITMENT_REGISTRY` is wired only if supplied. Pointing the iNFT at a plausible-looking address
would make every later `attachThotRoot` revert for reasons nobody diagnoses.

## Rehearsed, on anvil, 2026-09-14 — create3d addressing

All eight stages, three contracts through the create3d factory, three handoffs, three stage-7 assertions:

```
stage 1 PREDICT    create3d factory placed (local chain): 0xa5A2581d564248801cc5e06DbB764c99c170320A
stage 1 PREDICT    predicted: 0x0c293fcd067f67BAe179279541a5478e0929Df83   (deltaverse.inft7857.pisfuu8j)
stage 1 PREDICT    predicted: 0xb87b83C24E4836216540D58d525106707ef41048   (deltaverse.thot.pisd1vol)
stage 1 PREDICT    predicted: 0x79eEd7d80513A6C9378490ee80A35B84834E415a   (deltaverse.agency.inft4.v1)
stage 3 DEPLOY     iNFT_7857 / THOT_v1 / Agency — each at its predicted address
stage 4 VERIFY     runtime bytes: 18865 / 5255 / 10235
stage 5 CONFIGURE  agency holds MINTER_ROLE; treasury, fee and royalty read back
stage 6 HANDOFF    roles moved to: 0x7099…79C8   (×3)
stage 7 ASSERT     deployer holds nothing; OVERLORD holds every role   (×3)
stage 8 LEDGER     deployments/31337/inft4.json
```

Receipt: `addressing: create3d`, the factory, all three salt labels, `handoff_done: true`,
`deployer_holds_none: true`. Checked independently of the script:

- every address recomputed with `cast` from the receipt alone (`keccak(deployer ++ keccak(label))` →
  CREATE2 proxy under the factory → CREATE nonce 1) — three matches;
- on chain after the run: the deployer holds no `DEFAULT_ADMIN_ROLE` on the iNFT, the OVERLORD does, and
  the Agency still holds `MINTER_ROLE`.

The addresses differ from the recorded vanity addresses because the anvil deployer is not bankon.eth —
salts are namespaced by deployer, which is the property working as designed.

Refusals, each rehearsed on anvil on the date in its row (local rehearsals, not deployments):

| date | run | result |
|---|---|---|
| 2026-09-14 | the same deploy again on the same chain | exit 1 at stage 1, `predicted address already occupied`; nothing broadcast |
| 2026-09-14 | chain 8453, `ORACLE` set, no factory on chain | exit 1 at stage 1, `create3d factory absent on this chain`; factory code still `0x` afterwards |
| 2026-09-14 | fresh 31337, `INFT_SALT=` (set, empty) — audit U14 | exit 1 at stage 1, `empty salt label - unset the variable to use the recorded default`; block 0, deployer nonce 0, factory code `0x` afterwards |
| 2026-09-14 | fresh 31337, `THOT_SALT` = the `INFT_SALT` default — audit U21 | exit 1 at stage 1, `DeployINFT4: duplicate salt labels`; block 0, deployer nonce 0, factory code `0x` afterwards |
| 2026-09-15 | anvil `--chain-id 8453` with the factory placed first, `ORACLE` set, default labels, anvil deployer (not bankon.eth), `ALLOW_NONVANITY` unset — audit O1 | exit 1 at stage 1, `recorded vanity salt label with a deployer that is not bankon.eth`; block 1 and deployer nonce 1 (the factory placement only) afterwards |
| 2026-09-15 | the same, `ALLOW_NONVANITY=true` | exit 1, same refusal: only the exact value `1` opens it |
| 2026-09-15 | the same, `ALLOW_NONVANITY=1` | exit 0, all eight stages; receipt carries `allow_nonvanity: true`, addresses `0x0c29…Df83` / `0xb87b…1048` / `0x79eE…415a`, not the recorded vanity ones |

Rows 3 and 4 were added on 2026-09-14, in a later run of the same rehearsal. That run repeated the
31337 deploy, the same-chain rerun and the 8453 refusal with identical results, and its receipt was
byte-identical to the committed `deployments/31337/inft4.json`. The O1 rows come from a 2026-09-15 run
in a scratch copy. It repeated every earlier row with the same results, and its 31337 receipt was again
byte-identical. On 31337 the default labels with anvil's deployer log
`WARNING: recorded vanity label, deployer is not bankon.eth (local chain)` and continue. On 8453,
non-default labels with the same deployer pass with no warning and no `allow_nonvanity` field. The
U14, U21 and O1 refusals are also held down by `test/DeployGuards.t.sol`, which additionally checks
that bankon.eth with the default labels lands on `0x7857…5d88` and `0x8887…b888`. A bankon.eth run was
not rehearsed on anvil: forge needs the key to sign.

The nonce-derived rehearsal of 2026-09-12 (`0x5FbD…`, `0xe7f1…`, `0x9fE4…`) is superseded. Those were
plain `CREATE` addresses, `keccak256(rlp(deployer, nonce))`. The chain id is not an input, so the same
deployer at the same nonce gets the same address on any chain. But the address moves with every earlier
transaction the deployer sends, so it cannot be pinned before signing, and C1 refuses the mark to it.

Read that for exactly what it says: **the ceremony works.** It is not evidence that anything is
deployed on a public chain, and it is not an audit.

## Genesis rehearsal, chain 1337, 2026-09-14

**Local rehearsal, chain 1337, not a deployment. Not a mint of Savante: VERDICT: DEFER.** Audit U2's
"Done when": a local token with `sealedKeyHash == 0` and the genesis THOT attached.

```bash
anvil --chain-id 1337 --port 8631 &
git clone https://github.com/cryptoAGI/savante /tmp/savante && git -C /tmp/savante checkout 1fcca89
python3 script/genesis_rehearsal.py --savante /tmp/savante      # refuses non-local RPC, chain ≠ 1337, non-anvil
```

What `script/genesis_rehearsal.py` does, in order, signing only with anvil's public test keys:

1. deploys the **real** mindX `THOTCommitmentRegistry`, vendored unedited in `test/vendor/mindX` (mindX `56fa394`), with OVERLORD (anvil #1) as its gate and admin;
2. runs `script/DeployINFT4.s.sol` (via `forge script`) with `COMMITMENT_REGISTRY` set, `OVERLORD` = anvil #1, `EXPECTED_CHAIN_ID=1337`. All eight stages pass, and the iNFT runtimeHash is `0xfbdc…f2d8`;
3. `bind/savante_publish.py --calldata --to <OVERLORD>`, then OVERLORD (holding `MINTER_ROLE` after stage 6) sends `mintOpenAgent`. `--to` is the token's custody address, not the iNFT's: `_safeMint` to the iNFT reverts `ERC721InvalidReceiver`;
4. issues `merkle.root` in the registry, with `ternaryHead` = leaf 0 (`persona`) and `cid` = the manifest CID, then `attachThotRoot(1, merkle.root)`. Passing `identity.contentRoot` reverts `ThotRootNotRegistered`.

Asserted with `cast` against the node, and checked again by hand after the run:

| getter | observed |
|---|---|
| `getPayload(1).sealedKeyHash` | `0x0000…0000` |
| `openMint(1)` | `true` |
| `thotRootOf(1)` | `0xdc1d…fbe1` = savante `merkle.root` |
| `getPayload(1).contentRoot` | `0x4557…5473` = savante `identity.contentRoot` |
| `commitmentRegistry()` / `ownerOf(1)` | the rehearsal registry / OVERLORD |

Savante `1fcca89`: `thot:84899795…27e2`, `bafkreieerglzkjrkmwrxhmrk53bf3tvhp3aut3qlatwpdtoutmspuxrh4i`, rung `referenced`.
The receipt, `deployments/1337/genesis-rehearsal.json`, lists every address, tx hash and assertion. The
`attachThotRoot` refusals (registry unset, root unregistered, root revoked, double attach) are held down
by `test/iNFT_7857_attach.t.sol` against the same vendored registry.

**The tx hashes belong to the 2026-09-14 run.** A hash covers the whole signed transaction, including the
nonce and the gas fields that forge and cast fill in from the node at send time. The receipt's
`reproducibility` block lists which fields reproduce and which do not. The script was re-run twice on
2026-09-15, each time on a fresh anvil (chain 1337) in a scratch copy with a clean savante checkout at
`1fcca89`. Both runs exited 0. Every field except `tx` and `rehearsed_on` was identical to the committed
receipt: every address, the suite receipt with `iNFT_runtimeHash` `0xfbdc…f2d8`, `tokenId`, the roots,
`ternaryHead`, the mint parameters and all assertions. The registry deploy, `authorizeIssuer` and all 21
DeployINFT4 hashes repeated. The `mintOpenAgent`, `issueTHOT4096` and `attachThotRoot` hashes came out
different in each run.

## Roles handed over

| contract | roles |
|---|---|
| `iNFT_7857` | `MINTER_ROLE`, `PAUSER_ROLE`, `TREASURER_ROLE`, `DEFAULT_ADMIN_ROLE` |
| `THOT_v1` | `PILLAR_ROLE`, `DEFAULT_ADMIN_ROLE` |
| `Agency` | `AGENCY_ADMIN_ROLE`, `DEFAULT_ADMIN_ROLE` |

`DEFAULT_ADMIN_ROLE` is listed **last** in each array because it is what authorises the others.

## Before any live run

1. Set `EXPECTED_CHAIN_ID` — stage 0 is the only thing standing between a mainnet key and the wrong chain.
   Deploy as **bankon.eth** if the recorded `INFT_SALT` / `THOT_SALT` labels are used, and set `OVERLORD` to the
   named handoff target (OVERSEER or multisig), which has not been chosen yet. Stage 6 refuses bankon.eth as
   both deployer and OVERLORD.
2. Set `FEE_RECIPIENT` to bankon.eth explicitly rather than inheriting it from `OVERLORD`.
3. **Set `ORACLE`.** An earlier version of this document called `address(0)` "legal, set it later." That
   was wrong in a way worth spelling out, because the two halves are true in different files and only
   dangerous together:

   - `iNFT_7857._verifyOracleSignature` **returns early** when the oracle is unset — its own comment
     says *"any signature accepted (dev mode). Production deployments MUST set an oracle."*
   - this script defaulted `ORACLE` to `address(0)`.

   Composed, a deployment following the documented default ships a sealed-key handoff that verifies
   nothing: `transferWithSealedKey` and `cloneAgent` succeed with empty proof bytes. `_isAuthorized`
   still gates *who* may call them, so it is not theft by a stranger — it is that the oracle
   attestation, which the contract calls the heart of the ERC-7857 security model, is decorative.

   The script now **refuses** an unset oracle on any chain but 31337/1337. Override deliberately with
   `ALLOW_UNSET_ORACLE=1`, which records the choice rather than hiding it. Setting the oracle later
   with `setOracle` is still possible — but only the OVERLORD can, after the stage-6 handoff.
4. Read `AUDIT.md` and `OVERLORD_HANDOFF.md` first.

5. Read `RED_TEAM.md` "What a stolen bankon.eth key can still do" and `DEPLOY.md` §1a (custody, and the N-3 rule:
   pause the Agency, mint canonical roots, unpause).

**The receipt (v4.3).** Besides custody, it records `oracle`, `treasury` and `feeRecipient` read back from the
contracts, and `broadcast`: `false` for a simulation, `true` only when the run broadcast (audits C13, C23). It is
still the script's claim; verify on chain after finality (C24). The rehearsal receipts committed under
`deployments/` predate these fields, and the runtime sizes and hashes in the 2026-09-14 log above predate v4.1 to
v4.3 (now 24,076 / 5,255 / 15,059 B).

A live deployment is the OVERLORD's signature, never this script's.
