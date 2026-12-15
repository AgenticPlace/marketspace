# DEPLOY — iNFT4 to 0G Aristotle (16661), live

The runbook for the one live run. Every command here is either read-only or yours to sign; nothing in this
repository signs a mainnet transaction. Blockchain is forever and each deployment has one chance, so the
order is fixed: **decide → issue the oracle → pre-flight → place the factory → pre-flight GO → simulate →
broadcast → verify → bring the oracle online → record.**

The UI for all of it is the OVERLORD handoff page (step 2). The ceremony's design is in
[`OVERLORD_HANDOFF.md`](OVERLORD_HANDOFF.md); this file is how to run it.

> **2026-12-09: this runbook is the single-chain form (0G Aristotle, three contracts, v4.3).** The armed mainnet
> deployment is four chains and ten contracts, signed from the deployer page:
> [`deploy/OVERLORD_HANDOFF.md`, section 3](../../deploy/OVERLORD_HANDOFF.md). Where the two differ, that section
> holds. Sections 1a (custody), 3 and 9 (the oracle) and the one-way doors here still apply as written. The pre-flight
> is now `python3 preflight/preflight.py` (all four chains), and the Agency's `MINTER_ROLE` is granted last, after the
> canonical mints, not in the run.

## 0 · What goes live

| contract | address (create3d, bankon.eth, one per chain) | salt label | record |
|---|---|---|---|
| iNFT_7857 v4.3.0 | `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` | `deltaverse.inft7857.pisfuu8j` | `deploy/inft7857-salt.json` |
| THlNK | `0x0c69c928b09d9E38c781Ea93f4825876aC35dA69` | `deltaverse.thlnk.v3` (provisional) | |
| THOT_v3 | `0x88877Da0d977536504375DC79c9b36b3465ab888` | `deltaverse.thot.pisd1vol` | `deploy/thot-salt.json` |
| Agency | `0x77AE89c2042777Ad87917922Fb820d79f0619777` | `deltaverse.agency.inft4.nm63` | `deploy/agency-salt.json` |
| create3d factory (prerequisite) | `0xa5A2581d564248801cc5e06DbB764c99c170320A` | `deltaverse.create3d.v1` via Nick's CREATE2 | `scripts/deploy-create3d.mjs` |

- **Custody: OVERLORD-direct.** bankon.eth `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169` deploys and holds
  every role. The receipt records `custody: "overlord-direct"`.
- **Oracle:** `kairos-oracle`, an agent in the Identity → Agent vault (`identity-aas/`). Its key never
  leaves the vault.
- **Cost:** the pre-flight estimates ≈ 0.021 0G at 2 gwei. bankon.eth holds ≈ 117.6 0G (nonce 0) as of
  2026-10-03.

## 1 · Decide before signing

These go into the constructors. **Permanent** means no function can ever change it.

| input | default | permanent? | note |
|---|---|---|---|
| `TOKEN_NAME` | `mindX iNFT-7857` | **yes** | also the EIP-712 domain name every oracle signature is bound to |
| `TOKEN_SYMBOL` | `MINFT` | **yes** | |
| `THOT_NAME` / `THOT_SYMBOL` | `THOT` / `THOT` | **yes** | |
| salts → addresses | the three recorded labels above | **yes** | the deploy script refuses a recorded label for any deployer but bankon.eth |
| `ORACLE` | none — **required** | no (`setOracle`, admin) | never `address(0)`: that switches verification off ("any signature accepted"). Never bankon.eth's own key: refused off local chains since v4.3 (audit C13). It is kairos-oracle |
| `ROYALTY_FEE_BPS` | `500` (5 %) | no (`setDefaultRoyalty`) | contract cap 2500 |
| `ROYALTY_RECEIVER` · `TREASURY` · `FEE_RECIPIENT` | bankon.eth | no | treasury: `setTreasury`; Agency fee: `setFeeRecipient` |
| `CLONE_FEE_WEI` | `0` | no (`setCloneFee`) | |
| `COMMITMENT_REGISTRY` | unset | no (`setCommitmentRegistry`) | no THOT registry exists anywhere yet, so `attachThotRoot` is unavailable at launch |

Set a non-default by exporting it before steps 6 and 7. Unset means the default above. `EXPECTED_CHAIN_ID` is
required off local chains (v4.3, audit C16), and `ALLOW_PUBLIC_TEST_KEYS`, `ALLOW_NONVANITY` and
`ALLOW_UNSET_ORACLE` must never be set on a live run.

## 1a · Custody — read before signing (red team, 2026-11-28)

Under OVERLORD-direct custody **one key holds every power** in [`RED_TEAM.md`](RED_TEAM.md)'s matrix. A thief with
it cannot take a holder's token, but can freeze every move (not burn), make sealed handoffs impossible or
unverified, swap the registry, capture fees, and, for ever, deploy any code at the vanity addresses on every chain
not yet deployed (C15). Before the live run:

1. **Hold the create3d namespace cold, for ever.** bankon.eth stays the deployer of record after the deploy: cold
   storage, never EIP-7702-delegated (C21), never used for daily signing.
2. **Plan the move of the admin and pauser roles to a multisig with a timelock** (the devolution in
   `OVERLORD_HANDOFF.md`). Until then, watch `Paused`, `OracleUpdated`, `CommitmentRegistryUpdated`,
   `TreasuryUpdated`, `CloneFeeUpdated`, `FeeRecipientUpdated`, `DefaultRoyaltyUpdated` and `TokenRoyaltyUpdated`.
3. **Mint canonical roots before the Agency is open (audit N-3/B6).** The run grants the Agency `MINTER_ROLE` at
   stage 5, after which anyone who pays its fee can mint any root first. Right after step 7: `Agency.pause()`
   (AGENCY_ADMIN_ROLE), mint every genesis and canonical root (BROBOT, savante, PYTHAI) from the iNFT, then
   `Agency.unpause()`. Do not publish a canonical root's manifest before its mint, and use a private relay for it.
4. **Publish the per-chain record** (address, chainid, runtime codehash) for each deployment, so integrations check
   the chain they are on rather than trusting "0x7857… on any chain".

## 2 · Open the OVERLORD handoff

```bash
cd ~/DeltaVerse && python3 -m http.server 8800 --bind 127.0.0.1
# http://127.0.0.1:8800/pages/overlord-handoff.html  → CONNECT · SIGN as bankon.eth (no gas)
```

The page has three sections:
1. **Pre-flight:** the latest report, with GO or NO-GO, each blocker and its fix, and the doors.
2. **Live board:** every recorded deployment, read from each chain on page load.
3. **Builder:** the archetypes and the iNFT4 mint. The mint button stays disabled until 0G holds the
   contract.

## 3 · Issue the oracle (once)

In your own terminal. The passphrase prompts need a real TTY.

```bash
cd ~/DeltaVerse
npm run iaas -- init                                                    # vault at ~/.deltaverse/identity-aas (passphrase twice)
npm run iaas -- agent create kairos-oracle --purpose inft.sealedKey,inft.clone
npm run iaas -- agent list                                              # → the kairos-oracle "address"
export ORACLE=0x…                                                       # that address
```

Keep the passphrase somewhere you would keep a wallet seed. Without it the oracle cannot sign, and
`setOracle` (bankon.eth) is the only way to replace it.

## 4 · Pre-flight (read-only)

```bash
node scripts/preflight-inft4.mjs --chain 16661 --tests --oracle $ORACLE
# → deploy/iNFT4/preflight/PREFLIGHT-16661.md  (and the page's ① section)
```

**Checks** (build ⇄ ABI ⇄ contract ⇄ `.md` ⇄ chain):
- **build and registries:** the gathered artifacts equal a fresh build, contract sizes are within limits,
  and `abis.json` / `selectors.json` carry the v4.1 ABI;
- **sources and docs:** every compiled source still matches the build, and every function the suite wrote
  is named in its `.md`;
- **chain:** the chain id is right, the factory is present, each predicted address equals its recorded salt
  and is empty, and bankon.eth is funded;
- **ceremony:** the oracle is set and is an EOA, and the tests pass.

After step 3 the only expected blocker is the factory.

## 5 · Place the create3d factory (one-way)

```bash
node scripts/deploy-create3d.mjs bootstrap --only=16661                 # dry-run: predicts, pre-flights, signs nothing
read -rs PRIVATE_KEY && export PRIVATE_KEY                              # bankon.eth key, read without echo
node scripts/deploy-create3d.mjs bootstrap --only=16661 --live          # places 0xa5A2…320A on 0G
unset PRIVATE_KEY
```

The factory goes through Nick's CREATE2 factory, so it lands at the same address on every chain, and anyone
may place it. Placing it is a separate signature from the suite.

## 6 · Pre-flight again — it must say GO

```bash
node scripts/preflight-inft4.mjs --chain 16661 --tests --oracle $ORACLE   # exit 0 = GO, 2 = NO-GO
```

The remaining warnings are signed knowingly: no independent audit (`AUDIT.md` does not claim to be one), and
no THOT registry. Do not continue on NO-GO.

## 7 · Simulate, then broadcast

```bash
cd ~/DeltaVerse/deploy/iNFT4
read -rs DEPLOYER_PRIVATE_KEY && export DEPLOYER_PRIVATE_KEY                # bankon.eth
export EXPECTED_CHAIN_ID=16661 \
       OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 \
       FEE_RECIPIENT=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169

forge script script/DeployINFT4.s.sol --rpc-url https://evmrpc.0g.ai               # SIMULATE
```

**Read the simulation.** The simulation writes a receipt with `"broadcast": false`; only the broadcast run's receipt
says `true` (v4.3, audit C23). Every stage must print, and:
- **stage 1:** the three predicted addresses must be exactly the table in §0.
- **stage 6:** `not needed - OVERLORD-direct custody`.
- **stage 7:** `OVERLORD-direct: the OVERLORD deployed and holds every role`, three times.

Any revert here costs nothing.

```bash
forge script script/DeployINFT4.s.sol --rpc-url https://evmrpc.0g.ai --broadcast   # SIGN
unset DEPLOYER_PRIVATE_KEY
```

**If the broadcast is interrupted:**
- **Do:** finish it with the same command plus `--resume`. It sends only what was not sent.
- **Do not:** start a fresh run. Stage 1 refuses any predicted address that already holds code, by design.

## 8 · Verify — the chain's word, not the receipt's, after finality

Wait for finality before you verify (audit C24: a reorg can drop a stage after the receipt was written). The
receipt now also records `oracle`, `treasury` and `feeRecipient`: check each against the chain below.

```bash
R=https://evmrpc.0g.ai; B=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; Z=0x$(printf '0%.0s' {1..64})
N=0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88; T=0x88877Da0d977536504375DC79c9b36b3465ab888; A=0x77AE89c2042777Ad87917922Fb820d79f0619777

for X in $N $T $A; do echo "$X code bytes: $(( ($(cast code $X --rpc-url $R | wc -c) - 3) / 2 ))"; done
for ROLE in $Z $(cast keccak MINTER_ROLE) $(cast keccak PAUSER_ROLE) $(cast keccak TREASURER_ROLE); do
  echo "iNFT  $ROLE bankon.eth: $(cast call $N 'hasRole(bytes32,address)(bool)' $ROLE $B --rpc-url $R)"; done
for ROLE in $Z $(cast keccak PILLAR_ROLE); do
  echo "THOT  $ROLE bankon.eth: $(cast call $T 'hasRole(bytes32,address)(bool)' $ROLE $B --rpc-url $R)"; done
for ROLE in $Z $(cast keccak AGENCY_ADMIN_ROLE); do
  echo "Agency $ROLE bankon.eth: $(cast call $A 'hasRole(bytes32,address)(bool)' $ROLE $B --rpc-url $R)"; done
echo "Agency mints:  $(cast call $N 'hasRole(bytes32,address)(bool)' $(cast keccak MINTER_ROLE) $A --rpc-url $R)"
echo "oracle:        $(cast call $N 'oracle()(address)' --rpc-url $R)   (must be \$ORACLE)"
echo "name/symbol:   $(cast call $N 'name()(string)' --rpc-url $R) / $(cast call $N 'symbol()(string)' --rpc-url $R)"
echo "ERC-5192/4906: $(cast call $N 'supportsInterface(bytes4)(bool)' 0xb45a3c0e --rpc-url $R) / $(cast call $N 'supportsInterface(bytes4)(bool)' 0x49064906 --rpc-url $R)"
```

**Pass means all of these:**
- three non-zero code sizes;
- every `hasRole` line reads `true`;
- `oracle()` equals `$ORACLE`, and is **not** bankon.eth;
- the name and symbol are the ones you chose in §1.

The handoff page's live board turns the three iNFT4 rows green, and the builder's mint button enables.

## 9 · Bring the oracle online

```bash
cd ~/DeltaVerse && npm run iaas -- serve --rpc 16661=https://evmrpc.0g.ai --depth 2    # 127.0.0.1:8833
```

Kairos signs a sealed-key handoff or clone only after reading the event on 0G, two blocks deep:
- the contract's oracle is this agent;
- the sender owns the token;
- the nonce is the next one;
- the content root is the token's.

Chronos stamps every signature in `~/.deltaverse/identity-aas/kairos-ledger.jsonl`.

## 10 · Record

- **Receipt:** commit the deploy script's output `deploy/iNFT4/deployments/16661/inft4.json` and the
  broadcast log `broadcast/DeployINFT4.s.sol/16661/run-latest.json`. The broadcast log is gitignored, so
  copy it beside the receipt.
- **`docs/LIVE-CONTRACTS.md`:** add the three addresses, the deploy txs, the block, and the verification
  parameters (solc 0.8.24, 200 runs, cancun, via_ir).
- **`deploy/overlord-builder.json`:** set `expected` to `live` for the three contracts, and copy the file
  to mindX `static/overlord_builder.json`.
- **Live reads need no edit:** the mindX panel and the handoff board read the chain themselves.
- **Every transaction, with block and UTC time:** the factory bootstrap, the three stages and every grant,
  in the receipt and in LIVE-CONTRACTS.md. LUV_LIVE_PROOF.md §2 is the pattern.
- **Explorer verification (a step, not optional):** "deployed" is not "verified". Write the standard-input
  JSON before the broadcast, submit it after, and only then say *verified*. Both live launches left most
  contracts unverified for months (CARRIED_FORWARD.md #1). If the 0G explorer cannot verify via_ir output,
  record that instead of the checkmark.
- **Live proof:** small real calls down each path (open mint, sealed mint, transfer, clone, agency, royalty),
  their txs in `deploy/iNFT4/LIVE_PROOF.md`. Name every path that was not exercised.
- **"Do not verify against these":** list the vanity candidates and rehearsal addresses beside the one
  launch address per contract, as LIVE-CONTRACTS.md §3 does for SCIEN·TIFIC.

## The one-way doors

1. **contentRoot is spent forever.** One root, one token, including burned tokens.
2. **A THOT root attaches once.**
3. **Open is one-way.** An open intelligence can never be sealed.
4. **The salt fixes the address.** The factory bootstrap on a chain is itself irreversible.
5. **A role renounced is gone.** Under OVERLORD-direct nothing is renounced at deploy. Devolution to a DAIO
   later is grant-then-renounce, signed by bankon.eth.

Details: [`OVERLORD_HANDOFF.md`](OVERLORD_HANDOFF.md) "The one-way doors".
