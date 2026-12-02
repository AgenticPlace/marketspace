# iNFT4 pre-flight — chain 16661 (0G Aristotle)

**NO-GO** · 2 blocker(s) · 3 warning(s) · generated 2026-11-28T09:06:54.504Z

Read-only. Nothing here was signed or sent. Every line is checked against the thing it describes:
the build, the ABI and selector registries, the compiled sources, the `.md`, and the chain itself.

## Blockers — each must be cleared before signing

- ✗ **chain · create3d factory** — 0xa5A2581d564248801cc5e06DbB764c99c170320A absent — a one-way bootstrap, signed separately — fix: `node scripts/deploy-create3d.mjs bootstrap --only=16661   # dry-run; add --live with PRIVATE_KEY`
- ✗ **ceremony · ORACLE** — not given — the live run refuses an unset oracle — fix: `npm run iaas -- agent list   # the kairos-oracle address, then --oracle 0x…`

## Warnings — signed with these known

- △ **ceremony · independent audit** — not independently audited (README status) — AUDIT.md does not claim to be one
- △ **ceremony · THOT registry** — THOTCommitmentRegistry deployed nowhere — attachThotRoot unavailable at launch (COMMITMENT_REGISTRY unset)
- △ **tests · suites** — not run in this report — to clear: `node scripts/preflight-inft4.mjs --tests`

## Every check

| | area | check | detail |
|---|---|---|---|
| ✓ | build | iNFT_7857 | gathered artifact == fresh build |
| ✓ | build | iNFT_7857 size | runtime 24076 B / 24576 (EIP-170) · initcode 27568 B / 49152 (EIP-3860) |
| ✓ | abi | iNFT_7857 | abis.json → deploy/artifacts/inft4/iNFT_7857.json |
| ✓ | abi | iNFT_7857 selectors | 88 selectors match the build |
| ✓ | contract | iNFT_7857 | 2 source file(s) hash to the build metadata · 0.8.24+commit.e11b9ed9 · runs 200 · cancun |
| ✓ | md | iNFT_7857 | deploy/iNFT4/src/iNFT_7857.md names 43/66 functions |
| ✓ | build | THOT_v1 | gathered artifact == fresh build |
| ✓ | build | THOT_v1 size | runtime 5255 B / 24576 (EIP-170) · initcode 6385 B / 49152 (EIP-3860) |
| ✓ | abi | THOT_v1 | abis.json → deploy/artifacts/inft4/THOT_v1.json |
| ✓ | abi | THOT_v1 selectors | 24 selectors match the build |
| ✓ | contract | THOT_v1 | 1 source file(s) hash to the build metadata · 0.8.24+commit.e11b9ed9 · runs 200 · cancun |
| ✓ | md | THOT_v1 | deploy/iNFT4/src/THOT_v1.md names 5/5 functions |
| ✓ | build | Agency | gathered artifact == fresh build |
| ✓ | build | Agency size | runtime 15059 B / 24576 (EIP-170) · initcode 16564 B / 49152 (EIP-3860) |
| ✓ | abi | Agency | abis.json → deploy/artifacts/inft4/Agency.json |
| ✓ | abi | Agency selectors | 44 selectors match the build |
| ✓ | contract | Agency | 6 source file(s) hash to the build metadata · 0.8.24+commit.e11b9ed9 · runs 200 · cancun |
| ✓ | md | Agency | deploy/iNFT4/src/Agency.md names 20/23 functions |
| ✓ | chain | chain id | RPC reports 16661 |
| ✗ | chain | create3d factory | 0xa5A2581d564248801cc5e06DbB764c99c170320A absent — a one-way bootstrap, signed separately |
| ✓ | chain | iNFT_7857 address | deltaverse.inft7857.pisfuu8j → 0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88 (== recorded salt) |
| ✓ | chain | iNFT_7857 free | 0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88 empty |
| ✓ | chain | THOT_v1 address | deltaverse.thot.pisd1vol → 0x88877Da0d977536504375DC79c9b36b3465ab888 (== recorded salt) |
| ✓ | chain | THOT_v1 free | 0x88877Da0d977536504375DC79c9b36b3465ab888 empty |
| ✓ | chain | Agency address | deltaverse.agency.inft4.nm63 → 0x77AE89c2042777Ad87917922Fb820d79f0619777 (== recorded salt) |
| ✓ | chain | Agency free | 0x77AE89c2042777Ad87917922Fb820d79f0619777 empty |
| ✓ | chain | bankon.eth funds | 117.628661574224766627 native · nonce 0 · rough cost 0.05045496008829618 at 4.000000007 gwei (initcode×220 + 1.5M config/roles) |
| ✗ | ceremony | ORACLE | not given — the live run refuses an unset oracle |
| ✓ | ceremony | custody | OVERLORD-direct: OVERLORD = deployer = bankon.eth 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; FEE_RECIPIENT = bankon.eth; EXPECTED_CHAIN_ID = 16661 |
| △ | ceremony | independent audit | not independently audited (README status) — AUDIT.md does not claim to be one |
| △ | ceremony | THOT registry | THOTCommitmentRegistry deployed nowhere — attachThotRoot unavailable at launch (COMMITMENT_REGISTRY unset) |
| △ | tests | suites | not run in this report |

## Where it lands

| contract | address |
|---|---|
| iNFT_7857 | `0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88` |
| THOT_v1 | `0x88877Da0d977536504375DC79c9b36b3465ab888` |
| Agency | `0x77AE89c2042777Ad87917922Fb820d79f0619777` |

## The one-way doors

- **1 · contentRoot is spent forever** (iNFT_7857.sol _rootEverUsed) — one root, one token — **including burned tokens**. Burning does not free the root. A mistaken mint permanently consumes that content root on that contract.
- **2 · THOT root attaches once** (attachThotRoot) — *"can never be re-attached to a different root."* A wrong root attached to a token is that token's root for as long as the token exists.
- **3 · Open is one-way** (mintOpenAgent) — there is no `sealOpenAgent` and no `cloneOpenAgent`, by design. An open intelligence cannot later be made sealed.
- **4 · The create3d salt fixes the address** (inft7857-salt.json) — address = f(factory, deployer, salt). The salt choice is permanent for that deployer, and the factory bootstrap on a new chain is itself irreversible.
- **5 · The renounce is final** (DeployOps stage 6) — the deployer cannot take a role back. That is the point — and it means an incomplete configuration at stage 5 can only be repaired by the OVERLORD afterwards, never by the deployer.

## The ceremony (after GO)

```bash
cd ~/DeltaVerse/deploy/iNFT4 && read -rs DEPLOYER_PRIVATE_KEY && export DEPLOYER_PRIVATE_KEY && \
  EXPECTED_CHAIN_ID=16661 OVERLORD=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 FEE_RECIPIENT=0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169 ORACLE=<kairos-oracle> forge script script/DeployINFT4.s.sol --rpc-url https://evmrpc.0g.ai            # simulate
# then the same with --broadcast
```
