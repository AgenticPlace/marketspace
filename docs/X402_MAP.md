# x402: full URL map (Base / Coinbase origin → x402 Foundation)

This maps every URL to its local copy. Policy: RTFM. Read the spec and the source here before using any x402 API.

**Mirror:**
- `~/ethglobal-refs/src/x402-foundation_x402` @ `c0b465d`
- `blockydevs_x402` (the fork carrying Hedera work) @ 6fe0d4b

## Lineage (read from the GitHub API, 2026-12-03)
- **Origin:** x402 was created by **Coinbase**, the company behind **Base**.
  - Authors of record on x402.org posts: Erik Reppel, Carson Roscoe, Josh Nickerson, and others at Coinbase.
  - The V2 launch post and the Batch Settlement post (Cloudflare + Coinbase) are linked below.
- **Canonical repo today:** https://github.com/x402-foundation/x402
  - The Linux Foundation's x402 Foundation now governs it (the launch announcement is on x402.org).
- **Coinbase's own repo:** https://github.com/coinbase/x402 is now a fork. Per the API, its parent and source are `x402-foundation/x402`.

## Sites and docs
| URL | What | Local |
|---|---|---|
| https://www.x402.org/ | protocol home (x402 Foundation) | docs/x402.org/index.html |
| https://x402.org/llms.txt | site index (posts, members, events) | docs/x402.org/llms.txt |
| https://x402.org/x402-v2-launch/ | V2 launch post (Coinbase authors) | — |
| https://x402.org/x402-batch-settlement/ | Batch Settlement (Cloudflare + Coinbase) | — |
| https://x402.org/linux-foundation-announces-operational-launch-of-x402-foundation-to-standardize-internet-native-payments-for-ai-agents-and-applications/ | x402 Foundation launch | — |
| https://docs.cdp.coinbase.com/x402/welcome | **Coinbase Developer Platform (CDP) x402 docs**: hosted facilitator, seller/buyer guides | — (page is 454 KB of HTML; use llms.txt) |
| https://docs.cdp.coinbase.com/llms.txt | CDP docs index, including the x402 SDK reference | docs/docs.cdp.coinbase.com/llms.txt |
| https://docs.cdp.coinbase.com/sdks/cdp-sdks-v2/typescript/x402/index.md | CDP TypeScript x402 SDK reference: `CdpX402Client`, `X402Server`, `createCdpFacilitatorClient`, `SpendTracker`, `applySpendControls`, `getCdpBatchSettlementScheme` | — |
| https://docs.cdp.coinbase.com/x402/seller/settlement-pending.md | CDP seller guide: settlement pending | — |
| https://docs.cdp.coinbase.com/coinbase-for-agents/wallet-mcp/skill.md | Coinbase Wallet MCP skill (x402 payments from an agent wallet) | — |
| https://docs.cdp.coinbase.com/cdp-cli/skill.md | CDP CLI skill (backend x402 payments) | — |
| https://docs.base.org/llms.txt | Base docs index | docs/docs.base.org/llms.txt |
| https://docs.base.org/build-on-base/accept-payments/charge-for-an-api | **Base: charge for an API with the x402 `exact` scheme** | — |
| https://docs.base.org/build-on-base/accept-payments/call-a-paid-service | Base: call a paid (x402) service | — |
| https://docs.base.org/build-on-base/accept-payments/settle-usage-based-payments | Base: usage-based settlement | — |
| https://docs.base.org/build-on-base/accept-payments/batch-high-frequency-payments | Base: batched high-frequency payments | — |

## Specs: https://github.com/x402-foundation/x402/tree/main/specs
| URL | Local |
|---|---|
| [x402-specification-v2.md](https://github.com/x402-foundation/x402/tree/main/specs/x402-specification-v2.md) | specs/x402-specification-v2.md |
| [x402-specification-v1.md](https://github.com/x402-foundation/x402/tree/main/specs/x402-specification-v1.md) | specs/x402-specification-v1.md |
| [transports-v2/](https://github.com/x402-foundation/x402/tree/main/specs/transports-v2) | specs/transports-v2/ |
| [extensions/](https://github.com/x402-foundation/x402/tree/main/specs/extensions) | specs/extensions/ |
| [schemes/auth-capture/scheme_auth_capture_evm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/auth-capture/scheme_auth_capture_evm.md) | specs/schemes/auth-capture/scheme_auth_capture_evm.md |
| [schemes/auth-capture/scheme_auth_capture.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/auth-capture/scheme_auth_capture.md) | specs/schemes/auth-capture/scheme_auth_capture.md |
| [schemes/batch-settlement/scheme_batch_settlement_cloudflare.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/batch-settlement/scheme_batch_settlement_cloudflare.md) | specs/schemes/batch-settlement/scheme_batch_settlement_cloudflare.md |
| [schemes/batch-settlement/scheme_batch_settlement_evm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/batch-settlement/scheme_batch_settlement_evm.md) | specs/schemes/batch-settlement/scheme_batch_settlement_evm.md |
| [schemes/batch-settlement/scheme_batch_settlement.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/batch-settlement/scheme_batch_settlement.md) | specs/schemes/batch-settlement/scheme_batch_settlement.md |
| [schemes/batch-settlement/scheme_batch_settlement_svm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/batch-settlement/scheme_batch_settlement_svm.md) | specs/schemes/batch-settlement/scheme_batch_settlement_svm.md |
| [schemes/exact/scheme_exact_algo.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_algo.md) | specs/schemes/exact/scheme_exact_algo.md |
| [schemes/exact/scheme_exact_aptos.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_aptos.md) | specs/schemes/exact/scheme_exact_aptos.md |
| [schemes/exact/scheme_exact_canton.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_canton.md) | specs/schemes/exact/scheme_exact_canton.md |
| [schemes/exact/scheme_exact_cardano.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_cardano.md) | specs/schemes/exact/scheme_exact_cardano.md |
| [schemes/exact/scheme_exact_casper.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_casper.md) | specs/schemes/exact/scheme_exact_casper.md |
| [schemes/exact/scheme_exact_concordium.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_concordium.md) | specs/schemes/exact/scheme_exact_concordium.md |
| [schemes/exact/scheme_exact_evm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_evm.md) | specs/schemes/exact/scheme_exact_evm.md |
| [schemes/exact/scheme_exact_hedera.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_hedera.md) | specs/schemes/exact/scheme_exact_hedera.md |
| [schemes/exact/scheme_exact_keeta.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_keeta.md) | specs/schemes/exact/scheme_exact_keeta.md |
| [schemes/exact/scheme_exact_lnbtc.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_lnbtc.md) | specs/schemes/exact/scheme_exact_lnbtc.md |
| [schemes/exact/scheme_exact.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact.md) | specs/schemes/exact/scheme_exact.md |
| [schemes/exact/scheme_exact_near.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_near.md) | specs/schemes/exact/scheme_exact_near.md |
| [schemes/exact/scheme_exact_starknet.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_starknet.md) | specs/schemes/exact/scheme_exact_starknet.md |
| [schemes/exact/scheme_exact_stellar.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_stellar.md) | specs/schemes/exact/scheme_exact_stellar.md |
| [schemes/exact/scheme_exact_sui.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_sui.md) | specs/schemes/exact/scheme_exact_sui.md |
| [schemes/exact/scheme_exact_svm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_svm.md) | specs/schemes/exact/scheme_exact_svm.md |
| [schemes/exact/scheme_exact_ton.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_ton.md) | specs/schemes/exact/scheme_exact_ton.md |
| [schemes/exact/scheme_exact_xrpl.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_xrpl.md) | specs/schemes/exact/scheme_exact_xrpl.md |
| [schemes/upto/scheme_upto_evm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/upto/scheme_upto_evm.md) | specs/schemes/upto/scheme_upto_evm.md |
| [schemes/upto/scheme_upto.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/upto/scheme_upto.md) | specs/schemes/upto/scheme_upto.md |
| [schemes/upto/scheme_upto_svm.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/upto/scheme_upto_svm.md) | specs/schemes/upto/scheme_upto_svm.md |
| [schemes/upto/scheme_upto_xrpl.md](https://github.com/x402-foundation/x402/tree/main/specs/schemes/upto/scheme_upto_xrpl.md) | specs/schemes/upto/scheme_upto_xrpl.md |

## TypeScript packages: https://github.com/x402-foundation/x402/tree/main/typescript/packages
| npm name | GitHub | Local |
|---|---|---|
| `@x402/core` | [typescript/packages/core](https://github.com/x402-foundation/x402/tree/main/typescript/packages/core) | src/x402-foundation_x402/typescript/packages/core |
| `@x402/extensions` | [typescript/packages/extensions](https://github.com/x402-foundation/x402/tree/main/typescript/packages/extensions) | src/x402-foundation_x402/typescript/packages/extensions |
| `@x402/mcp` | [typescript/packages/mcp](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mcp) | src/x402-foundation_x402/typescript/packages/mcp |
| `@x402/axios` | [typescript/packages/http/axios](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/axios) | src/x402-foundation_x402/typescript/packages/http/axios |
| `@x402/express` | [typescript/packages/http/express](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/express) | src/x402-foundation_x402/typescript/packages/http/express |
| `@x402/fastify` | [typescript/packages/http/fastify](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/fastify) | src/x402-foundation_x402/typescript/packages/http/fastify |
| `@x402/fetch` | [typescript/packages/http/fetch](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/fetch) | src/x402-foundation_x402/typescript/packages/http/fetch |
| `@x402/hono` | [typescript/packages/http/hono](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/hono) | src/x402-foundation_x402/typescript/packages/http/hono |
| `@x402/next` | [typescript/packages/http/next](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/next) | src/x402-foundation_x402/typescript/packages/http/next |
| `@x402/paywall` | [typescript/packages/http/paywall](https://github.com/x402-foundation/x402/tree/main/typescript/packages/http/paywall) | src/x402-foundation_x402/typescript/packages/http/paywall |
| `@x402/aptos` | [typescript/packages/mechanisms/aptos](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/aptos) | src/x402-foundation_x402/typescript/packages/mechanisms/aptos |
| `@x402/avm` | [typescript/packages/mechanisms/avm](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/avm) | src/x402-foundation_x402/typescript/packages/mechanisms/avm |
| `@x402/canton` | [typescript/packages/mechanisms/canton](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/canton) | src/x402-foundation_x402/typescript/packages/mechanisms/canton |
| `@x402/cardano` | [typescript/packages/mechanisms/cardano](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/cardano) | src/x402-foundation_x402/typescript/packages/mechanisms/cardano |
| `@x402/casper` | [typescript/packages/mechanisms/casper](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/casper) | src/x402-foundation_x402/typescript/packages/mechanisms/casper |
| `@x402/concordium` | [typescript/packages/mechanisms/concordium](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/concordium) | src/x402-foundation_x402/typescript/packages/mechanisms/concordium |
| `@x402/evm` | [typescript/packages/mechanisms/evm](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/evm) | src/x402-foundation_x402/typescript/packages/mechanisms/evm |
| `@x402/hedera` | [typescript/packages/mechanisms/hedera](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/hedera) | src/x402-foundation_x402/typescript/packages/mechanisms/hedera |
| `@x402/keeta` | [typescript/packages/mechanisms/keeta](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/keeta) | src/x402-foundation_x402/typescript/packages/mechanisms/keeta |
| `@x402/near` | [typescript/packages/mechanisms/near](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/near) | src/x402-foundation_x402/typescript/packages/mechanisms/near |
| `@x402/stellar` | [typescript/packages/mechanisms/stellar](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/stellar) | src/x402-foundation_x402/typescript/packages/mechanisms/stellar |
| `@x402/svm` | [typescript/packages/mechanisms/svm](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/svm) | src/x402-foundation_x402/typescript/packages/mechanisms/svm |
| `@x402/tvm` | [typescript/packages/mechanisms/tvm](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/tvm) | src/x402-foundation_x402/typescript/packages/mechanisms/tvm |
| `@x402/xrpl` | [typescript/packages/mechanisms/xrpl](https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/xrpl) | src/x402-foundation_x402/typescript/packages/mechanisms/xrpl |

## Other languages, contracts, examples
| What | GitHub | Local |
|---|---|---|
| Python | [python/](https://github.com/x402-foundation/x402/tree/main/python) | python/ |
| Go | [go/](https://github.com/x402-foundation/x402/tree/main/go) | go/ |
| Java | [java/](https://github.com/x402-foundation/x402/tree/main/java) | java/ |
| EVM contracts | [contracts/evm/](https://github.com/x402-foundation/x402/tree/main/contracts/evm) | contracts/evm/ |
| Examples (ts/py/go) | [examples/](https://github.com/x402-foundation/x402/tree/main/examples) | examples/ |
| E2E (incl. Hedera transferExecutor client) | [e2e/](https://github.com/x402-foundation/x402/tree/main/e2e) | e2e/clients/typescript/hedera-transfer-executor.ts |
| Default assets per network | [DEFAULT_ASSETS.md](https://github.com/x402-foundation/x402/tree/main/DEFAULT_ASSETS.md) | DEFAULT_ASSETS.md |

## Hedera-specific x402 (used by this build)
| What | URL | Local |
|---|---|---|
| Hedera `exact` scheme spec | https://github.com/x402-foundation/x402/tree/main/specs/schemes/exact/scheme_exact_hedera.md | specs/schemes/exact/scheme_exact_hedera.md (`cryptoTransfer` :19, `transferExecutor` :20, payTo/feePayer :60-94, aliases :207) |
| `@x402/hedera` source | https://github.com/x402-foundation/x402/tree/main/typescript/packages/mechanisms/hedera | typescript/packages/mechanisms/hedera/src/ |
| Blocky402 facilitator docs | https://blocky402.com/docs/quickstart/ | ~/ethglobal-refs/docs/blocky402.com/docs/*.txt (transferExecutor marked experimental: changelog.txt:39-53, api-reference.txt:78-92,274-290) |
| BlockyDevs x402 fork | https://github.com/blockydevs/x402 | src/blockydevs_x402 |
| BlockyDevs x402 workshop | https://github.com/blockydevs/wad2026-x402-workshop | src/blockydevs_wad2026-x402-workshop |

## In-house x402 (Professor Codephreak estate)
| What | Where |
|---|---|
| cypherpunk2048/x402: HTTP-native micropayments settled on Algorand (profile "Current Focus") | https://github.com/cypherpunk2048/x402 (**private**, last push 2026-03-21) |
| cryptoAGI x402 workspace (facilitator, server-hono, client-fetch, bridge, allchainz) | ~/cryptoAGI/x402 |
| AgenticPlace AVM x402 client | ~/mindX/AgenticPlace/api/x402_avm.ts |
| On-chain receipt contract | ~/mindX/daio/contracts/x402/X402Receipt.sol |
