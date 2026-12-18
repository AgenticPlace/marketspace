# THOT and the knowledge economy

> **2026-12-15:** THOT_v3 is what ships. The document of record is AgenticPlace/THOT (`docs/SPEC.md`, `docs/ECONOMY.md`).
> This file is the v2 design and its survey, kept for reference.

How knowledge is referenced, embedded, stored, owned and moved in the DeltaVerse, and what is still missing.
Written 2026-12-01 from:
- the mindX THOT documents (`docs/blockchain/THOTpaper.md`, `spec/THOT-ANS.md`, the THOT/THLNK Matryoshka paper,
  `daio/contracts/THOT/`);
- a survey of the embedding and storage code across mindX, bankml, browseML, parsec and DeltaVerse;
- the contracts drafted here: `src/THOT_v2.sol`, `src/THOTRails.sol`, `src/iNFTAccount.sol`, `src/iNFTEvolution.sol`.

Facts carry a file path. Recommendations are marked as such. Nothing here is deployed.

## Status

| Contract | What it is | Runtime size | Tests |
|---|---|---|---|
| `src/THOT_v2.sol` | the reference: THOT-ANS identity, kind, dim, lineage, provenance; permanence derived from evidence | 10,684 B | `test/THOT_v2.t.sol` (with the rails) |
| `src/THOTRails.sol` | own, sell (author royalty), share, rent; `hasAccess` | 5,231 B | 18 for THOT_v2 and the rails together |
| `src/iNFTAccount.sol` | the iNFT as a wallet; modules, handlers, owned contracts | 10,237 B | `test/AgentWallet.t.sol` 27, `test/AgentOwnership.t.sol` 15 |
| `src/iNFTEvolution.sol` | versions after the genesis, citing a THOT the agent's account holds | 8,229 B | in AgentWallet |
| `src/iNFTAttributes.sol` | a name for each thing the agent carries: a value, a THOT, another contract's token, a contract its account owns, or a version it evolved to; one call to read it | about 7.2 kB | `test/iNFTAttributes.t.sol` 12, `test/iNFTAttributes_suite.t.sol` 13 with the dNFT (real suite) |
| `src/dNFTEvolution.sol` | the agent's evolution as a locked dynamic NFT its account holds; metadata built on chain from the current version | | in `test/iNFTAttributes_suite.t.sol` |
| `src/ERC6551Registry.sol` | one account address per iNFT | 806 B | in AgentWallet |

- **Tests:** 60/60 across the three files.
- **Branch:** all on `audit/inft4-final`, stored in the private repo. Review gates the deploy to chain, not storage.
- **What is decided (the OVERLORD, 2026-12-01):**
  - THOT stays exactly what it is;
  - memories are owned, sold, shared and rented, on the rails;
  - categorisation belongs to the iNFT;
  - the THOT review recommendations are taken: T2 pillars plus self-anchoring; T3 provenance optional; T4 sha256
    identity, which yields the CIDv1; T5 derived tokenURI; T6 bound or tradeable; T9 `balanceOf`.
- **What is open:** §7. **How to put it together:** §8, the integration guide (ar.io name, ENS name, the parsec ENS
  module).
- **Not yet in the deploy run:** THOT_v2 replaces THOT_v1 under the same label and address. The script, gather and
  preflight swap is listed in §7.

## 1. What THOT is, and stays

The operator, 2026-12-01: "THOT is an evolving concept but must remain from its essential core to be simply
exactly what it is." The core, as mindX defines it:

**THOT is a reference for data.** A reference says "this is the hash of the bytes, here is where they live, this is
what produced them, this is what they descend from" (`THOTpaper.md` §1).

| THOT-ANS field | Meaning | THOT_v2 |
|---|---|---|
| THOT-Hash | sha256 of the bytes. **The identity**: `thot:<sha256>`. Not a tx id, URL or name, so a copy from S3 to Arweave to 0G stays one object | `Reference.hash` |
| THOT-Kind | `dataset`, `checkpoint` (a model's point of departure), `inft-descriptor` or `run-manifest` (a training run) | `Reference.kind` |
| THOT-Dim | embedding dimension (Matryoshka standard 4096, auditable at prefixes 64 to 4096) | `Reference.dim` |
| THOT-Parent | lineage: checkpoint to dataset, inft-descriptor to checkpoint | `Reference.parentId` (a token id, so nobody can squat a hash and pose as a parent) |
| THOT-Run | the run-manifest that produced the item | `Reference.runId` (must be a run-manifest) |
| PWOS-Digest / PWOS-Node | provenance: the producing node's TrustReport, or a 0G Compute attestation | `Reference.provenance`, `Reference.node` |
| THOT-Locator | where the bytes are: `ar://`, `s3://`, `ipfs://`, `0g://`, `https://` | `locatorOf` |
| THOT-Commit / THOT-Data / THOT-Attestation | evidence of permanence | `Evidence` |

**Permanence is derived, never asserted** (`THOTpaper.md` §2). There are four rungs:
- *referenced*: free;
- *committed*: the commitment is on Arweave;
- *stored*: the bytes are on Arweave;
- *attested*: an independent operator verified them.

The rung is computed from the evidence present. Evidence only accumulates, and attestation refuses until something
is anchored. THOT_v2 enforces exactly this on chain, with the attestation reserved to `ATTESTER_ROLE`.

bankml already produces references in this shape: `~/cryptoAGI/bankml/sAGI/thot.py`, schema `sagi.thot_manifest/1`,
uses `thot:<sha256>`, CIDv1 raw sha2-256, and the same rung ladder. THOT_v2 matches running code, not only the paper.

## 2. What is built on THOT, not into it

```
  iNFT categorisation      .persona  .skill  .tool  .agent  .THOT        what an iNFT is
        |
  iNFTEvolution            versions after the fixed genesis              change by intelligent action
        |
  iNFTAccount              the iNFT as a wallet: holds THOT, iNFTs,      intelligence = the THOT it holds
                           tokens, owned contracts
        |
  THOTRails                own . sell . share . rent ; hasAccess         the rails
        |
  THOT_v2                  the reference: hash, kind, dim, lineage,      exactly what it is
                           provenance, permanence
        |
  storage                  Arweave . 0G . IPFS . S3 . local              where the bytes live
```

- **Categorisation belongs to the iNFT** (the operator, 2026-12-01: "iNFT could be the categorization tools from
  .persona .skill .tool .agent .THOT"). A `.skill` iNFT is what a curriculum develops. A `.persona` iNFT is a
  character. A `.tool` iNFT is a capability. An `.agent` iNFT composes the others, held in its account. A `.THOT`
  iNFT wraps one reference. THOT itself has no categories beyond THOT-Kind, which says what the data is, not what it
  is used for. *Not built yet:* see §7.
- **Order makes the skill.** The same THOT ingested in a different order develops a different skill (the operator,
  2026-12-01). A curriculum is an ordered list of THOT identities, and the order is part of what is committed:
  `keccak256(abi.encode(ordered ids))` differs for every permutation. *Recommendation:* a curriculum is itself a THOT
  of kind `dataset`, whose bytes are the ordered list of `thot:<sha256>`. It needs no new primitive, it is owned and
  traded like any THOT, and a `.skill` iNFT cites it. A training run's manifest cites the curriculum THOT as its
  dataset, so the lineage reads curriculum -> run-manifest -> checkpoint -> inft-descriptor.
- **Intelligence is what the agent holds.** An iNFT's account (`iNFTAccount`, ERC-6551) holds the THOT it learned
  from. `iNFTEvolution` versions must cite a THOT that account holds, so an agent's growth is checkable on chain.

## 3. Embeddings: what exists

| Where | Model | Dims and precision | Stored in | Index |
|---|---|---|---|---|
| mindX RAGE (`agents/memory_pgvector.py`) | bge-m3 via Ollama | 1024, float32 `vector` | `doc_embeddings`, `memories`, `catalogue_entries` | StreamingDiskANN (pgvectorscale), HNSW fallback; hybrid tsvector+vector, RRF k=60 |
| bankml Savante (`sAGI/embed.py`) | bge-m3 via Ollama | 1024, float32 | `<history>.emb` JSONL; Postgres `bankml_*` `vector(1024)` | diskann or hnsw; BM25+vector, RRF k=60 |
| browseML (`docs/embeddings.md`) | none (BM25 wasm, 58 KiB) | a 384-dim model proposed, not built | browser | BM25 |
| THOT4096 codec (`daio/contracts/THOT/python/thot/`) | none found | 4096 fp16, 64 leaves of 64 dims, prefix roots at 768/1024/2048, ternary head THOT8 | Merkle commitments (`THOTLib.sol`) | n/a |
| iNFT_7857 | n/a | dimension whitelist {8, 64, 256, 384, 512, 768, 1024, 2048, 4096, 8192, 65536, 1048576} | `IntelligencePayload.dimensions` | n/a |
| DeltaVerse plan | n/a | pgvector `halfvec(2048)` (planned only) | n/a | n/a |

**Vector identity done right already exists:** bankml keys a vector by `sha256(model ‖ GGUF digest ‖ dims ‖ text)`, so
the exact weights are part of the identity.

**The problems** (survey):
1. **Vectors from different places can't be compared.** RAGE and bankml use float32 1024 (bge-m3), THOT
   commitments assume fp16 4096, iNFT's headline value is 384, and the plan says halfvec(2048).
2. **bge-m3 is not Matryoshka-trained.** A bge-m3 1024 vector is not a valid prefix of any THOT4096 tensor, and no
   model in the estate produces 4096-dim vectors. The prefix audit in THOT-ANS has nothing real to audit yet.
3. **The embedding model and its weights digest are not on chain.** THOT-Dim says how wide a vector is, not which
   model made it. Two 1024-dim THOT from different models look comparable and are not.

**Recommendations:**
- **An embedding THOT's bytes declare their space.** Every `dataset` THOT that carries vectors has a header naming
  the model id, the weights digest, dims, precision and normalisation. bankml's identity rule is the standard. THOT
  stays as it is: the space is in the bytes the hash covers, so it cannot be swapped.
- **Choose one canonical Matryoshka model** for prefix-auditable THOT, or record that THOT4096 waits for one. Until
  then, bge-m3 THOT are valid references but not prefix-auditable.
- **Settle the storage width once:** halfvec(2048) for a Matryoshka model, or vector(1024) for bge-m3. The plan and
  the code disagree today.

## 4. Storage: what exists

| Backend | Addressed by | Encryption | Where |
|---|---|---|---|
| IPFS (Lighthouse, nft.storage) | CID as the provider returns it, re-checked by sha256 | none | `mindX/agents/storage/` (the bundle is "not a true IPFS CAR") |
| 0G Storage | 32-byte merkle root, `0g://galileo/<root>` | AES-256-GCM described, not implemented | `mindX/agents/storage/zerog_provider.py` |
| Arweave / ar.io | tx id; ANS-104 tags | n/a | parsec `src/lib/arweave/`, `DeltaVerse/ario/`, mindX `/permaweb/upload` (x402) |
| bankml local | `thot:<sha256>`; `.history` and `.memory` committed by hash, bytes local | private git (`memgit.py`) | `sAGI/thot.py` |
| on-chain registries | ARC `DatasetRegistry` (string CID); THOT commitment registry (not deployed) | n/a | `mindX/daio/contracts/` |

**Five address forms, one identity.** Five address forms are in use: 0G roots, CIDs squeezed into 32 bytes, string
CIDs, Arweave tx ids and `local://`. THOT_v2 resolves this the way THOT-ANS intends. The identity is sha256 of the
bytes, which also yields the CIDv1 (raw codec 0x55, sha2-256), and every other address is a locator. A 0G root is a
locator, not an identity.

**Three Merkle conventions.**
- Savante: RFC-6962 sha256.
- bankml manifests: keccak, 64 leaves, `keccak("")` padding.
- THOTLib: domain-tagged keccak with tombstones.

*Recommendation:* sha256 for identity (THOT-Hash), and THOTLib's domain-tagged keccak for anything proven on chain,
since the EVM verifies it cheaply. Migrate the other two to these.

**No Arweave path for THOT yet.** `THOTpaper.md` §14 says nothing is uploaded. The payment service, AO index and
storage flow are built and tested (84 + 33 tests), but have never run against a live bundler.

## 5. The knowledge economy

**Who owns what.** The author anchors a THOT and receives the token. The token is property; the reference is
immutable. Per THOT, the author chooses at anchor whether it can ever change hands (bound) or not.

**Four rights over one THOT** (`THOTRails`):

| Right | Mechanism | Who is paid |
|---|---|---|
| Own | hold the THOT token | n/a |
| Sell | list at a price; `buy` transfers it | seller, minus the author's royalty (set once by the author, at most 10%) |
| Share | `grantAccess(grantee, expiry)`, any number of grantees | n/a (free licence) |
| Rent | `setUser`, or terms plus `rent` for whole days | the owner |

A bound THOT cannot be sold, but can still be rented and shared: an agent keeps its core knowledge and still
licenses it. Every grant, rental, listing and term belongs to the owner who made it, and lapses when the THOT
changes hands.

**Where value comes from.**
- **Order.** A curriculum is worth more than the sum of its THOT, because the order develops the skill. It is
  anchored and owned like any THOT.
- **Lineage.** A checkpoint whose run-manifest and dataset are anchored, and whose provenance is attested, can be
  traced back to its inputs. Lineage is what lets a buyer price a model.
- **Permanence.** A higher rung costs real money (Turbo credits, then bytes on Arweave, then an operator's
  attestation), and buyers can read it from the chain.
- **Attestation.** An attester stakes their name on a THOT's bytes.

**Permanence as a service** (`THOTpaper.md` §3, §9). Referencing is free. Committing, storing and attesting are sold
over x402 in USDC (Base or Algorand). THOTpaper sets the facilitation fee at 15%, minimum 0.10 USDC. Parsec's
`storage-cost.ts` prices Turbo with a 10% BANKON fee. The two disagree and need one number (see §7).

## 6. The rails of transference and storage

```
 author --anchor--> THOT_v2 (reference minted to author or agent account)
    |                    |
    |--x402 USDC--> thot_storage --> bundler --> Arweave      recordStorage / recordCommit
    |                    |                                     ATTESTER --> recordAttestation
    |                    v
    |               THOTRails: list . rent . grantAccess
    |                    |
 consumer --buy/rent--> rails --> proceeds (pull) --> owner, author royalty
    |
    |--request bytes--> storage gateway --asks--> THOTRails.hasAccess(tokenId, consumer)
    |                         | yes
    |                         v
    |                  re-encryption oracle (kairos-oracle) seals the key to the consumer
    v
 ingest in curriculum order --> training run --> run-manifest THOT --> checkpoint THOT
                                                                        |
                         iNFTEvolution version cites a THOT held by the agent's account
```

**What enforces access.** The chain answers who may read (`hasAccess`), and the gateway enforces it. Privacy
therefore depends on encryption plus key release. The chain holds no bytes and no keys. The bytes are public
wherever they are stored unencrypted.

## 7. Gaps, and what to decide

Decisions for the OVERLORD:
- [ ] **iNFT categorisation:** how an iNFT declares `.persona`, `.skill`, `.tool`, `.agent` or `.THOT`. One option is
  a small companion registry, set once by the holder. A `.skill` cites its curriculum THOT, and an `.agent` lists
  the iNFTs its account holds.
- [ ] **Curricula:** as a THOT dataset whose bytes are the ordered list (recommended), or as an on-chain ordered list.
- [ ] **The canonical embedding model** for prefix-auditable THOT (none produces 4096 dims today), and the pgvector
  width: halfvec(2048) or vector(1024).
- [ ] **The facilitation fee:** 15% (THOTpaper) or 10% (parsec); and whether a φ fee applies to sales and rentals
  on the rails. Today they carry no protocol fee.
- [ ] **One Merkle convention** for on-chain proofs (THOTLib, recommended) beside sha256 identity.

Work an agent can do:
- [ ] Swap THOT_v1 for THOT_v2 in `script/DeployINFT4.s.sol` (same label, same address). Update the gather and
  preflight tools, and add THOTRails to the run.
- [ ] Have embedding THOT bytes declare their space (model id, weights digest, dims, precision, normalisation),
  following bankml's identity rule.
- [ ] Bring mindX's stale `setup_memory_db.py` (MiniLM 384, ivfflat) in line with bge-m3 1024 and diskann.
- [ ] Build a real key-sealing service. No AES sealing code exists; `sealedKeyHash` is a placeholder in
  `zerog_provider.py`. Privacy on the rails depends on this.
- [ ] Make the IPFS offload a true CAR, and open the first Arweave path for a THOT bundle (THOTpaper §14).
- [ ] Sign bankml receipts (they are `"signed": false`).
- [x] The parsec ENS module (§8 step 7): parsec-wallet `112a863`.
- [ ] Extend the named-NFT binding to EVM and THOT (§8 step 8).
- [ ] Correct `deploy/ens-service.json`: the `bankon.eth` subname registry is live on Ethereum and Base only, not on
  Polygon or 0G Galileo.

## 8. Integration guide: from the bytes to a named agent

Each step says who acts and how to know it's done. **OVERLORD** steps are signatures or decisions; **agent**
steps can be done in a repo. Facts about names were read on 2026-12-01 unless marked otherwise.

**Before you start:**
- iNFT4, THOT_v2, THOTRails and the agent companions are deployed on 0G (`OVERLORDiNFTtodo.md` §4 and §5);
- the kairos oracle is issued;
- the parsec wallet holds the keys:
  - bankon.eth for EVM;
  - the Solana owner of the ar.io names (`Dhma3UDU…ymvMg`, `ario/arns/names.json`).

### Step 1. Prepare the bytes (agent)

1. Package the data as a THOT-ANS kind:
   - `dataset`, or a curriculum (a dataset whose bytes are an ordered list of `thot:<sha256>`);
   - `checkpoint`;
   - `run-manifest`;
   - `inft-descriptor`.
2. If it carries vectors, write the embedding header into the bytes: model id, weights digest, dims, precision,
   normalisation (§3).
3. Compute `sha256` of the final bytes. That is the THOT identity, and the CIDv1 (raw, sha2-256) follows from it.
   bankml's `sAGI/thot.py` already builds this manifest.

**Done when:** you have the bytes, their sha256, and a locator plan.

### Step 2. Store the bytes (agent, paid by x402)

- **Permanent:** Arweave through `thot_storage` (quote -> 402 -> settle -> upload; THOTpaper §9). Note the data tx.
- **Hot or private:** 0G Storage, IPFS or S3. Encrypt first if the THOT is not public. Sealing is still a gap (§7).

**Done when:** at least one locator returns the bytes and they re-hash to the sha256.

### Step 3. Anchor the THOT (agent, or the agent itself)

Call `THOT_v2.anchor(...)` with:
- the hash, kind, dim, parent and run;
- the provenance;
- the locator, and bound or tradeable.

To give the THOT to an agent, anchor it **from the agent's iNFT account**: the holder calls `iNFTAccount.execute`,
or a granted module calls `executeFromModule`. The account then holds the THOT, and the THOT is part of the agent's
intelligence. A pillar can instead `commit(author = account, ...)`.

**Done when:** `THOT_v2.ownerOf(id)` is the intended holder and `rootOf(id)` is the sha256.

### Step 4. Raise permanence (owner or pillar; attester)

1. Record the Arweave data tx with `recordStorage`, or the commitment tx with `recordCommit`.
2. An attester records the verification with `recordAttestation`.

**Done when:** `permanenceOf(id)` reads the rung you paid for.

### Step 5. Choose the ar.io name (OVERLORD)

An ar.io name is a pointer whose identity is the name; THOT's identity is the hash (THOTpaper §8). The name says
"the current X". THOT says "exactly these bytes". Use both: the name points at the newest version, and every target
it has ever had is a THOT reference.

1. **Pick the form.**
   - **An undername of a name we own** (recommended): `<label>_<name>.ar.io`. It is one DNS label, with an underscore.
     The dotted form `<label>.<name>` resolves nowhere on public gateways; only our own gateway can serve dotted
     hosts (`ario/arns/README.md`).
   - **A new top-level name:** only for a product of its own. It costs ARIO (a lease, or a permabuy). The ceremony
     is `deploy/ARNS_CEREMONY.md`.
2. **Pick the parent.** We own four names, all permabuy:
   - `deltaverse`;
   - `bankon`;
   - `spintrade`;
   - `dreamodus`.

   Each allows 10 undernames by default, and 0 were used when last verified (`ario/arns/names.json`, 2026-09-10).
   THOT and agent knowledge go under **`bankon`**: THOTpaper already serves `thot_bankon`. Agents go there as
   `<agent>_bankon`, and datasets as `<label>_thot_bankon` only if a second level is ever needed.
3. **Pick the label.** Lowercase letters, digits and hyphens. Avoid the `_` separator inside a label. Keep the same
   label as the ENS name in step 6, so one word names the agent everywhere.
4. **Check it is free and the budget allows it:** `NAME=bankon node ario/arns/set-record.mjs status`, which lists the
   undernames and the limit. Beyond 10 undernames, raise the limit: parsec's ArNS adapter, intent
   `Increase-Undername-Limit`, priced by `getCost`.
5. **Point it** at the Arweave tx of the THOT bytes, or of the binding (step 8):
   `NAME=bankon CONFIRM=1 SOLANA_KEYPAIR=… node ario/arns/set-record.mjs undername <label> <tx-id>`.
   The same can be done in parsec's name controller (`setUndername`). Never paste the key into a chat or a
   command history.

**Done when:** `https://<label>_bankon.ar.io` serves the bytes, or the binding, and the response's `x-arns-record` is
`<label>`.

### Step 6. Choose the ENS name (OVERLORD)

The `bankon.eth` subname registry (`DvEnsSubnameRegistry`, one CREATE2 address `0xe03883147602cbe3C2c28f9a41d179fafda9fEa3`):
- **is live on Ethereum (1) and Base (8453)**, and bankon.eth owns the `bankon.eth` root on both (read 2026-12-01);
- **is not deployed on Polygon, 0G Galileo or 0G Aristotle**, though `deploy/ens-service.json` lists Polygon and
  Galileo. That record needs correcting.
- The wallet-recognised L1 registrar (`BankonSubnameRegistrar`) is still awaiting deploy.

1. **Pick the label:** ENS rules, lowercase `a-z0-9-`, 1-63 characters, no leading or trailing hyphen
   (`engine/ens-minter.js`). Use the same label as the ar.io undername.
2. **Check it is free.** A label is available only if both of these hold:
   - the registry says `available(bankonNode, label)`;
   - it is not reserved or registered in `deploy/ens-registered-names.json`.

   `pages/ens-mint.html` checks both.
3. **Pick the chain.**
   - Mint on **Base** for cheap writes, or on **Ethereum** for the canonical record.
   - For a name on 0G itself, deploy the registry there first through `pages/ensdeployer.html`. It is CREATE2, so it
     lands at the same address.
4. **Mint:** `mint(bankonNode, label, owner)`. bankon.eth mints free; the public pays `mintPrice` once
   `setPublicMint` is open. Make the owner the agent's iNFT account if the agent should control its own name.
5. **Write the records:**
   - `addr` = the agent's iNFT account address;
   - `text`:
     - `inft` = `eip155:16661/erc721:0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88/<tokenId>`;
     - `account` = `eip155:16661:<account>` (the account lives on 0G, so say so in CAIP form);
     - `thot` = `thot:<sha256>` of the current version;
     - `arns` = `<label>_bankon`.
   - Set the reverse name (`setPrimary`) from the account, through `iNFTAccount.execute`, so the agent's address
     reads back as its name.

**Done when:** `addr(node)` is the account, and the text records name the iNFT, the THOT and the ar.io undername.

### Step 7. The parsec ENS module (agent) — built

**Built 2026-12-01:** parsec-wallet commit `112a863` (branch `matrix-entry`), documented in `docs/ens.md` there.
- It is an `ens` adapter over `DvEnsSubnameRegistry` on Base (the default) and Ethereum, signed through
  `chain_evm_sign_tx`, with no new dependency.
- Namehash and calldata are tested against Foundry `cast`. It was also run read-only against the live registry.
- Owned names come from the primary name, because public RPCs refuse the archive scan an owner index needs.

The plan it followed is kept below.

parsec has adapters for ArNS, BANKON Names and Solana ArNS. Its namespace interface lists ENS as "future"
(`src/lib/namespaces/types.ts`). Build it to the same contract, so the wallet's existing name views manage ENS with
no special cases:

1. Add `'evm'` to `AddressChain` in `src/lib/names/controller-model.ts` (today it is `'arweave-hd' | 'solana'`),
   with an address validator.
2. Write `src/lib/namespaces/ens.ts`, an `ens` `NamespaceAdapter` over `DvEnsSubnameRegistry` (and the L1
   registrar once deployed):

   | Method | Implementation |
   |---|---|
   | `getRecord(name)` | namehash, then `ownerOf`, `addr`, the `thot`/`arns`/`inft` text records |
   | `getOwnedRecords(owner)` | `SubnameMinted` logs by owner |
   | `getCost` | `mintPrice(bankonNode)` |
   | `isReserved` | the names DB (`ens-registered-names.json`, or `namesDbUrl`) |
   | `claim` | `mint`, signed through the EVM chain pack's vault signer, never custodying keys |
   | `setRootRecord` | `setText(node, "thot", …)` / `setAddr` |
   | `setUndername` | `mint` of a child label under a name the user owns |

   Capabilities:
   - `controllers: false`;
   - `increaseUndernameLimit: false`;
   - `spawnsChildProcess: false`;
   - `acceptedPaymentMethods: ['eth']`.

   Chain: Base by default, Ethereum as an option, 0G once the registry is there.
3. Register it with `import './ens'` in `src/lib/namespaces/index.ts`, and add `__tests__/ens.test.ts` (namehash
   vectors, label rules, the availability join).
4. Generalise `NormalizedRecord.owner`, whose comment assumes Arweave owners, to an address of the adapter's chain.

**Done when:** in parsec, a user can look up, claim and set records for `<label>.bankon.eth`, and the same views
manage `<label>_bankon` on ar.io.

### Step 8. Bind the names to the agent and its THOT (agent; OVERLORD signs)

Extend parsec's named-NFT binding (`docs/named-nft-binding.md`, which binds Algorand ASAs to ArNS and BANKON names)
to EVM and THOT:

1. Upload a binding JSON to Arweave with these tags:
   - `Type: named-nft-binding`;
   - `Namespace: arns | bankon | ens`;
   - `Name`;
   - `Standard: iNFT | THOT`.

   The body:
   ```json
   {
     "chain": "eip155:16661",
     "inft": "0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88",
     "tokenId": "<id>",
     "account": "<account>",
     "thot": ["thot:<sha256>"],
     "version": "<n>",
     "boundAt": "<ms>"
   }
   ```
2. Point the ar.io undername at the binding's tx (step 5), and set the ENS text record `binding` to the same tx.
3. Spec change: add `ens` to the `Namespace` values, and `eip155:*` to `chain`.

**Done when:** from either name, a resolver reaches the binding, and from the binding the iNFT, its account and its
THOT.

### Step 9. Open the rails (owner)

- **Sell:** approve THOTRails on THOT_v2 and `list`. Set the royalty first, as the author (`setRoyalty`).
- **Rent:** `setTerms`, or `setUser`.
- **Share:** `grantAccess`.
- Storage gateways check `hasAccess` before releasing bytes or keys.

**Done when:** a renter or grantee is let through by the gateway, and a stranger is not.

### Step 10. Evolve, and keep the names current (agent; holder grants)

When the agent learns:
1. Anchor the new THOT from its account (step 3).
2. Its runtime calls `iNFTEvolution.evolve` through a granted module, citing that THOT, with the oracle's signature
   for a sealed iNFT.
3. Update the ar.io undername target and the ENS `thot` text record to the new version.

The ANT's history of targets is the agent's version chain, and every version in it is a THOT reference
(THOTpaper §8).

**Done when:** both names resolve to the newest version, and `iNFTEvolution.current(tokenId)` agrees.
