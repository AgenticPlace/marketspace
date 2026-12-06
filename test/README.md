# Tests: what was run this week, and how to reproduce it

Every run made during ETHGlobal Agentic Markets 2026 is logged here by date, so the work can be seen and repeated. Logs are verbatim except that home and scratch paths are shortened to `~` and `<scratch>`.

## Reproduce
```bash
git clone --recurse-submodules https://github.com/AgenticPlace/marketspace && cd marketspace
(cd contracts/create3d && forge test)                      # Create3d factory
test/run/inft4-each.sh                                     # iNFT4 core suite, one file at a time
test/run/inft4-each.sh 'test/hostile/*.t.sol'              # iNFT4 adversarial suites
(cd contracts/inft4 && forge build --sizes --skip test --skip script)   # sizes vs EIP-170 / Hedera caps
test/run/rehearse-bankon.sh                                # mainnet-shape deploy as bankon.eth (impersonated, no key)
test/run/rehearse-testnet-296.sh                           # Hedera testnet runbook on anvil --chain-id 296
test/run/hostile-env.sh                                    # attack the deploy tooling and the vault (H1-H10)
test/run/agent-signerd.sh                                  # attack the keyed x402 signer daemon (Hedera, Base, bridge)
test/run/agent-server-smoke.sh                             # the real agent server against local fakes, every door
test/run/preview-names.sh                                  # not a test: serves the Names page with a local desk to look at
vault/.venv/bin/python -m pytest test/vault -q             # vault signing service (signd, agentsign)
(cd agent && npx tsx --test test/*.test.ts)                # agent: policy, rails, doors, prices, bridge, /markets/ reader
(cd bridge/drawbridge && forge test)                       # Drawbridge, Troll, CreditWell, hbarPAI, hostile H11-H14
(cd uniswap/hook && forge test)                            # v4 agent-holder fee hook
```
Requirements: Foundry (tested with forge 0.3.0), python3, openssl. iNFT4 builds with via-IR. **Running the whole suite in one solc process needs more than 6 GB of RAM**, so the runner compiles and tests one file at a time in sparse mode (peak 0.45–1.0 GB per file).

## Results, 2026-12-02 (`logs/2026-12-02/`)
### Create3d (`create3d-tests.log`)
7 passed, 0 failed.

### iNFT4 core suite, one file at a time (`inft4-tests-each.log`): **280 passed, 0 failed**
| File | Passed | Failed | Peak MB | Seconds |
|---|---:|---:|---:|---:|
| BROBOT_example.t.sol | 4 | 0 | 518 | 52.9 |
| iNFT_7857_attach.t.sol | 6 | 0 | 584 | 62.9 |
| Fee.t.sol | 23 | 0 | 472 | 15.6 |
| iNFT_7857_open.t.sol | 15 | 0 | 542 | 55.9 |
| DeployGuards.t.sol | 6 | 0 | 958 | 162.2 |
| Agency.t.sol | 15 | 0 | 668 | 78.8 |
| iNFT_7857_bond.t.sol | 1 | 0 | 751 | 101.0 |
| AgentOwnership.t.sol | 15 | 0 | 687 | 79.6 |
| THOT_v2.t.sol | 18 | 0 | 519 | 47.3 |
| THOT_v1.t.sol | 26 | 0 | 447 | 27.5 |
| AgentWallet.t.sol | 27 | 0 | 894 | 137.3 |
| FinalPass.t.sol | 26 | 0 | 812 | 107.4 |
| iNFT_7857_ported.t.sol | 58 | 0 | 668 | 73.8 |
| iNFT_7857_royalty.t.sol | 40 | 0 | 1001 | 194.9 |

### Contract sizes (`inft4-src-sizes.log`)
Every deployable contract is under EIP-170 (24,576 B). iNFT_7857 is 24,076 B of runtime and 27,568 B of initcode. That initcode is larger than Hedera's ~24 KB creation-transaction payload, so it deploys through Create3d. The one contract over the limit, `B_SuiteHandler`, is a test helper that is never deployed.

### Deploy rehearsals
| Log | What | Result |
|---|---|---|
| `rehearse-bankon.log` | `DeployINFT4.s.sol` as bankon.eth, impersonated on anvil (no key), default vanity salts | 8/8 stages; `0x7857…5d88`, `0x8887…b888`, `0x77AE…9777`; largest tx 5.64M gas |
| `rehearse-296.log` | `hedera/scripts/deploy-testnet.sh --broadcast` on anvil `--chain-id 296`, throwaway keystore | 8/8 stages; roles handed to bankon.eth; deployer holds nothing |

### Failures kept on purpose
| Log | What it shows |
|---|---|
| `inft4-test-batched-OOM.log` | 43 test files compiled together: solc was SIGKILLed at 4.9 GB. This is why the runner goes one file at a time |
| (in the conversation record) | The first chain-296 rehearsal stopped with "no signer": Foundry 0.3.0 does not set `msg.sender` from `--keystore` alone. The script's guard caught it, and the runbook now passes `--sender` |

### keycreator
An end-to-end test on anvil (recorded in `keycreator/README.md`) ground a key, sealed it, shredded the plaintext, checked permissions of 700/600, and signed a transfer from the keystore.

## Results, 2026-12-03 (`logs/2026-12-03/`)
### iNFT4 adversarial ("hostile") suites, one file at a time: **114 passed, 0 failed**
| File | Passed | Peak MB | Seconds |
|---|---:|---:|---:|
| A_7702.t.sol | 2 | 1014 | 150.0 |
| A_Base.t.sol | 2 | 377 | 4.1 |
| A_Findings.t.sol | 10 | 765 | 95.3 |
| A_Probes.t.sol | 15 | 345 | 4.7 |
| B_FeeFuzz.t.sol | 10 | 650 | 76.6 |
| B_Findings.t.sol | 11 | 864 | 125.9 |
| B_Gas.t.sol | 4 | 700 | 81.4 |
| B_Invariants.t.sol (256 runs × 500 depth) | 11 | 1007 | 1314.4 |
| C_Base.t.sol | 2 | 377 | 4.1 |
| C_BlastRadius.t.sol | 22 | 896 | 99.3 |
| C_DeployCeremony.t.sol | 10 | 744 | 85.8 |
| C_DepsAndChain.t.sol | 9 | 830 | 88.8 |
| DeployGuards.t.sol | 6 | 959 | 164.0 |

### Hostile environment (`test/run/hostile-env.sh`, `hostile-env.log`)
Each scenario attacks the tooling on anvil and reports PASS (the defence held) or FINDING (it did not).

| # | Attack | Result |
|---|---|---|
| H1 | Impostor code at the canonical Create3d address | **FINDING, fixed.** The suite deployed through it, because `stage1Factory` only checked that code existed. `DeployOps` now pins the Create3d runtime codehash (`0xf037…63a7`, read identically on Ethereum mainnet and anvil). `DeployGuards.t.sol` asserts the refusal |
| H2 | Runbook pointed at a non-296 chain | PASS |
| H3 | A published test key (anvil #0) as deployer on chain 296 | PASS: refused |
| H4 | Oracle set to the deployer's own key | PASS: refused |
| H5 | Deployer with zero balance | PASS: refused, no execution completed |
| H6 | The same deploy run twice | PASS: refused, addresses already occupied |
| H7 | Wrong keystore password | PASS: refused, nonce unchanged |
| H8a–e | keycreator: key on stdout/stderr; overwriting an unsealed grind; file modes and shredding; 64-hex in seal output; overwriting a keystore | PASS (5/5) |
| H9 | No wallet at all | PASS: refused; Foundry's default sender never signs |
| H10a–g | BANKON vault: key in CLI output; plaintext in the store; stolen ciphertext without its key file; stolen ciphertext + another key file; ciphertexts swapped between entries; one tampered byte; a path-like agent id | PASS (7/7) |

**20/20 after the H1 fix** (run 2026-12-03T04:50Z, `hostile-env.log`). The first full run stopped after H1. Its cause was a bug in the harness's scenario loop, which passed all the names to H1 as one argument. It is fixed.

### Vault and agent runtime
| Test | Result |
|---|---|
| `test/vault/test_signd.py`: the loopback signing service | 10/10. Owner-only socket; out-of-scope messages refused; provenance verifies and a tampered body fails; bad ids and oversized bodies refused; a key-less agent degrades; the audit holds hashes, never keys or messages |
| `test/run/agent-signerd.sh`: the keyed x402 signer under `run-with-key` | 11/11 on the first run; 18/18 in the final run below; 19/19 after the SIGTERM case (2026-12-03) |
| `agent/test/guard.test.ts`: policy + guarded signer, signing real Hedera transfers offline | 5/5; all agent files in the final run below |
| Upstream vault suite | 46/46 |

## Final run, 2026-12-03T08:45Z (`logs/2026-12-03/final/`)
Every fast suite run again in one pass, one after another (never two forge compiles at once): **163 passed, 0 failed, 3 skipped** (the 3 skipped tests read SaucerSwap live and are opt-in). `final/SUMMARY.txt` lists the exit codes and times. The iNFT4 suites above (280 core + 114 hostile) were not re-run: they take about 2 hours one file at a time, and their code has not changed since.

| Suite | Log | Passed | Failed |
|---|---|---:|---:|
| Create3d | `create3d.log` | 7 | 0 |
| Bridge: Drawbridge, Troll, CreditWell, hPAI (7 suites) | `drawbridge.log` | 56 | 0 |
| Uniswap v4 agent-holder fee hook | `uniswap-hook.log` | 24 | 0 |
| Agent (9 files) | `agent-unit.log` | 41 (+3 skipped) | 0 |
| Signer daemon under attack | `agent-signerd.log` | 18 | 0 |
| Agent server against local fakes | `agent-server-smoke.log` | 7 | 0 |
| Vault signing service | `vault-signd.log` | 10 | 0 |

### Bridge suites (`drawbridge.log`)
| Suite | Passed | What it proves |
|---|---:|---|
| `Drawbridge.lanes.t.sol` | 9 | Lanes are proposed, wait out the delay, then activate; a frozen lane refuses |
| `Drawbridge.hostile.t.sol` | 17 | H11–H14: a spoofed peer, replays, the wrong eid (40419), a fee-unit mismatch |
| `Drawbridge.lz.t.sol` | 6 | Round trips on LayerZero mock endpoints: mint, confirm, close; stale transits bounce; slam after the delay refunds once |
| `Drawbridge.closure.t.sol` | 2 | Fuzzed invariants (48 runs × 24 calls): no inflation, no loss, and every crossing closes |
| `Troll.t.sol` | 4 | The toll: split by φ, excess refunded, the moat only pays ACKs |
| `CreditWell.t.sol` | 8 | USDC in, PAI out 1:1; redeem in exact multiples; the backing holds across a bridge round trip |
| `hbarPAI.t.sol` | 10 | The Hedera HTS adapter: one-shot init, int64 bounds, a failed mint bounces |

### Agent files (`agent-unit.log`)
| File | Passed | What it proves |
|---|---:|---|
| `guard.test.ts` | 5 | The spend policy and guarded signer, signing real Hedera transfers offline |
| `saucer.test.ts` | 12 | The SaucerSwap swap: path encoding, slippage floor, the policy on every swap |
| `saucer.live.test.ts` | 0 (3 skipped) | Live reads of SaucerSwap on testnet; opt-in |
| `rails.test.ts` | 6 | Offers on both rails (HBAR, Base USDC); earnings booked from what the buyer signed |
| `front-doors.test.ts` | 4 | MCP and A2A sell on the same x402 terms; a redirected payee is refused; a price change gives fresh terms |
| `registration.test.ts` | 2 | The ERC-8004 registration file and its data: URI |
| `pricing.test.ts` | 5 | Adaptive prices (normal, raised, conserve), the balance cache, the Hedera fee meter |
| `bridge.test.ts` | 4 | The bridge decision and the guard: LayerZero options, and 14 tampered fields refused |
| `markets-crossings.test.ts` | 3 | The `/markets/` crossings reader (logs encoded by viem) and the per-asset ledger totals |

### Signer daemon under attack (`agent-signerd.log`): 24/24 with allowance draws (`agent-signerd-allowance.log`); 19/19 (case 19 added 2026-12-03: SIGTERM to the vault wrapper must stop signerd; log `agent-signerd-topic.log`)
- **Hedera:** an owner-only socket; an in-policy payment signed; refusals for over-cap, self-payment, mainnet terms, a burst past the daily cap, and a ledger write without a topic.
- **Base:** an in-policy USDC payment signed as EIP-3009 from the agent; refusals for over-cap, self-payment, another token and a Permit2 request.
- **Bridge:** refused while the policy is disabled.
- **Key handling:** the key is absent from output, state and the process environment.

### Live checks, 2026-12-03
| Log | What | Result |
|---|---|---|
| `markets-crossings-live.log` | The `/markets/` crossings reader against the public RPCs of Base Sepolia, Hedera testnet and 0G Galileo | 200,000 blocks scanned per chain, no failed range; no code at the predicted bridge address yet (not deployed) |
| `drawbridge-deploy-rehearsal.log`, `hpai-deploy-rehearsal.log` | The bridge and hbarPAI deploy scripts on forks | Addresses predicted; deploy path rehearsed |
| `pool-setup-dryrun.log` | The v4 hook pool setup, dry run | Clean |
| `deploy-broadcast-296.log` | `hedera/scripts/deploy-testnet.sh --broadcast` on **Hedera testnet**, signed by agent-8004 | Run 1 placed Create3d but stopped on a too-early code check (fixed: retry); run 2 deployed the suite, 8/8 stages, 22 txs `SUCCESS`, 23.72 HBAR, roles read back |
| `testnet-proof.log` | `docs/review/testnet_proof.py` after the broadcast, now also checking Sourcify status | 40 entries: 38 ✅, 2 ⏳, 0 ❌; 6 contracts verified on Sourcify |
| `www-register-tests.log` | `agent/test/www-register.test.ts`: `www/register.js` against `agent/src` (file, calldata, agentId, lookup) and the signerd ERC-8004 guards | 7/7 |
| `erc8004-register-dryrun.log` | `agent/src/tools/erc8004-register.ts` dry run against the live registry; the page loaded in Chrome | Registry 2.0.0; agent-8004 not registered; 1,537-byte URI, 1,435,811 gas; page: no console errors |
| `agentmint-fork.log` | `test/run/agentmint-fork.sh`: the full `agentmint.py --broadcast` on an anvil fork of 296, agent impersonated (no key): mint, release, TBA, fee to bankon.eth, ERC-8004 register, bind, guards | 15/15 |
| `hook-fork.log` | `test/run/hook-fork.sh`: the Uniswap v4 hook on an anvil fork of **Sepolia**, against the official PoolManager, agent impersonated (no key), broadcasts to a temp dir: deploy (flags `0x1080`), pool, liquidity, non-holder swap at 1618 pips and holder swap at 618 pips (read from the PoolManager's `Swap` event), repo untouched | 12/12 |
| `hook-fork-unichain.log` | The same runner with `HOOK_CHAIN=unichain-sepolia`, against Unichain Sepolia's official PoolManager `0x00B0…62AC` | 12/12 |
| `agent-tests-books.log` | All agent tests after the builder-payment rule (`src/books.ts`, `test/books.test.ts`): an x402 payer on `builderAccounts` is booked as `test`; `/markets/` reclassifies builder payers, shows `test` and `decision` lines, and keeps both out of revenue | 58 pass, 3 skipped (live), 0 fail; `tsc` clean |
| `agent-server-smoke-books.log` | `test/run/agent-server-smoke.sh` after the same change | all PASS |
| `agent-tests-bazaar.log`, `agent-server-smoke-bazaar.log` | x402 Bazaar discovery (`src/bazaar.ts`, `test/bazaar.test.ts`): the 402 for `/signal` and `/research` carries `extensions.bazaar` (info + schema), `serviceName` and 5 tags, sanitized per the spec's validation rules; checked on the real server | 61 pass, 3 skipped (live), 0 fail; smoke all PASS |
| `agent-tests-ucp.log`, `agent-server-smoke-ucp.log` | UCP business profile at `/.well-known/ucp` (`src/ucp.ts`, `test/ucp.test.ts`) against release v2026-08-25: required members, version pattern, reverse-domain keys outside `dev.ucp.*`, mcp + a2a bindings, x402 handler per rail (from the same `offersFor()` as the 402), `Cache-Control: public, max-age=60` | 65 pass, 3 skipped (live), 0 fail; smoke all PASS |
| `bloxchain-fork.log` | `test/run/bloxchain-fork.sh`: the Bloxchain governed account on an anvil fork of Sepolia (real addresses impersonated, anvil keys stand in for EIP-712 signers): mint, guard and role batches, resolver grant, handover, allowed `setText`, `TargetNotWhitelisted` and `SignerNotAuthorized` mined reverts, agent can't approve or cancel its own transfer or rewrite its whitelist, CANCELLED and COMPLETED held transfers; repo untouched by content hash | 61/61 |
| `bloxchain-fund-account.log` | Step 3 on Sepolia: agent-8004 funds the governed account with 0.01 ETH | tx `0x66d4…7aa5`, verified live |
| `bloxchain-guard-batch.log` | Step 4 on Sepolia: guard batch signed by agent-8004 (EIP-712 from the vault), submitted by K (`bloxchain/live-step4.ts`) | inner COMPLETED; whitelist = [agent resolver] |
| `bloxchain-role-batch.log` | Step 5 on Sepolia: role batch (AGENT_ROLE + 7 grants), same signers (`bloxchain/live-step5.ts`) | inner COMPLETED; agent-8004 holds AGENT_ROLE |
| `bloxchain-resolver-grant.log` | Step 6 on Sepolia: agent-8004 grants the governed account `setText(agent-status)` on its resolver | account allowed; other key and K refused |
| `bloxchain-handover-fork.log` | Steps 7–8 on a Sepolia fork before the real run: bankon.eth's request, agent-8004's vault-signed approval via `live-step8.ts`, and the console's four handover states in headless Brave | STEP 8 OK; 4 UI fixes |
| `overlord-fork.log` | `test/run/overlord-fork.sh`: every action of the OVERLORD page (`www/overlord/`) on an anvil fork of Base Sepolia, role holders impersonated, no key used: handoff step 6 (data `0x538cdba8`), approve and cancel of governed request 9 and of the handover, the 24 h timelock, the guardian's `lowerLimits` and `freezeLane`, and every refusal | 25 passed, 0 failed |
| `../2026-12-05/login333-local-ports.log` | `cd agent && npx tsx --test test/login333.test.ts test/login333-hedera.test.ts test/www-register.test.ts`: 21 pass. Adds the local-port rule: a login333 server on a loopback domain answers a page on any loopback port and names that page in the message; a server on a public domain does not. Found when sign-in from the site on port 8790 failed with "Failed to fetch" against a server started for port 8090 |
| `../2026-12-05/drawbridge-network-pill.log` | The Bridge card with a stand-in wallet that starts on Ethereum, in headless Brave: the network pill, the switch prompt, a declined switch, switching from the pill and from the send pane, and the digits-only amount field. No exceptions. A real wallet extension was not used |
| `../2026-12-05/login333-unauthorized-account.log` | Sign-in with a stand-in wallet that refuses the first signature with error 4100 (account not authorised for the site): the page opens the account chooser, asks again and signs in; when the wallet keeps refusing, the panel says what to do. No exceptions. A real wallet extension was not used |
| `../2026-12-05/drawbridge-gas-on-arrival.log` | Gas on arrival on the Bridge card, against the live testnets with a stand-in wallet: the switch, the presets, a custom amount, an amount over the route's limit, the cost row, and the route into Hedera where it is not offered. Quotes only: no crossing with gas on arrival has been sent |
| `../2026-12-05/pai-peg-fork.log` | The 1:1 peg shown on a fork of Base Sepolia: deposit 1 USDC, redeem twice, with the well's USDC and the PAI supply after each step; and the refusals (minting without the well, redeeming PAI not held, a fraction finer than USDC, no owner, fee or pause) |
| `../2026-12-05/swap-pai.log` | swapPAI (redeem PAI as ETH, pay for PAI with ETH, through Uniswap v3, with the φ fee to the Treasury) and the Treasury (only the OVERLORD redeems): the 13 + 7 tests, and the page run on a fork with both contracts at their predicted addresses, the Treasury's balance before and after, an ordinary account refused, and the OVERLORD (impersonated) redeeming. Run before the live deployment |
| `../2026-12-05/swap-pai-live.log` | **Live on Base Sepolia:** the Treasury and swapPAI deployed from agent-8004, then 1 basePAI redeemed as ETH and 0.0005 ETH paid for basePAI, with the well's USDC, the PAI supply and the Treasury's balance after each step; Sourcify result |
| `../2026-12-05/hbarpai-saucerswap-pool-live.log` | **Live:** 3 basePAI crossed to Hedera, the hbarPAI/WHBAR pool created and seeded on SaucerSwap (the first mint ran out of gas; fixed), and the agent's first real swap through signerd with its HCS line. The swap used a demonstration floor, stated in the log |
| `../2026-12-05/bridge-redeploy-v2.log` | **Live:** the bridge stack redeployed with clean names (Drawbridge, PAI, hbarPAI) and the Tfee paid to the Treasury; 81 tests; ten contracts verified; a crossing each way (the first delivery to Hedera ran out of gas at 1,000,000 and was retried; the lane now enforces 1,500,000); swapPAI each way; the new SaucerSwap pool and one swap |
| `../2026-12-05/bridge-audit.log` | **Read-only audit:** every fee event on both chains against the live Treasury and moat (equal to the unit); the Treasury fork test on both chains; live settings; gas used by each live call; Slither's detector groups. Report: `bridge/drawbridge/AUDIT.md` |
| `../2026-12-05/first-deployment-redeemed.log` | **Live:** the first deployment wound down: the agent's position withdrawn from the first pool (about 22 HBAR back), the old hbarPAI crossed to Base on the first bridge, and 3.00825 USDC redeemed from the first well; what cannot be taken back and why |
| `../2026-12-05/x402-first-settled-payment.log` | **Live:** the first x402 payment settled on Hedera testnet: a test buyer (0.0.11753293) paid agent-8004 0.05 HBAR for `/signal`, the facilitator settled it, and the agent booked ledger line 4 as a test. Run on this machine only; signers stopped afterwards |
| `hedera-docs-review.log` | hbarPAI against Hedera's token docs, the drawbridge against Hedera's account and EVM docs, login333's key-rotation check; bridge suites run one file at a time (the full compile is OOM-killed on this 5.8 GB machine) with gas reports | see the log |
| `bloxchain-fund-k.log` | Step 1 for real: agent-8004 → relayer K, 0.05 Sepolia ETH, on the operator's OK | tx `0xe529…7253` status 1 |
| `govern-ui.log` | `www/hitl.html` in Chrome: live Sepolia (not minted yet) and a fork with a minted account (live card, held transfer with block-time countdown, lookup), and the page's simulate-then-decode path (`BeforeReleaseTime`, `NoPermission`, owner cancel OK) | all PASS |
| `ui-login333.log` | login333 sign-in + holdings recognition (unit, live reads, HTTP) and the marketspace pages in Chrome (registry, bridge, governed account against the minted account, shared sign-in widget); three bugs found and fixed, including a safety gate on the handover | all PASS |
| `unichain-bridge.log` | Ethereum Sepolia ↔ Unichain Sepolia canonical bridge: contracts checked, a deposit that landed, a withdrawal started (waiting to prove), status via viem/op-stack, the review page in Chrome | deposit landed; withdrawal in progress |
| `login333-modules.log` | login333's chain modules: evm + hedera unit tests, agent-8004 signing in live on both modules against the real mirror node, the copy-sign-paste path in Chrome | 14/14 login tests; live sign-ins recognised as Owner |
| `testnet-proof-unichain.log` | `docs/review/testnet_proof.py` after adding the Unichain Sepolia funding tx | 0 failing |
| `ens-parent-simulate-funded.log` | `agentens.sh parent --mint-mock --simulate` from agent-8004 after funding | steps 1–5 ok; 6 reverts until the commit is mined (designed) |
| `agentmint-dryrun.log` | `hedera/agentmint.py status` + `mint` dry run against live 296: fee quote, simulation (agency #1, token #1), 810,945 gas | nothing signed |
| `agent-server-live.log` | `test/run/agent-server-live.sh`: the real server against the live mirror and facilitators, read-only stand-in signer | 8/8; nothing signed or booked |
| `signerd-erc8004-live-refusals.log` | signerd's ERC-8004 routes, live under the vault: a forged URI and someone else's agentId | Both refused before signing; the real register held for an explicit OK |
| `ens-sepolia-simulate.log` | `agentens.sh check`, `parent --mint-mock --simulate`, `agent --simulate` on Sepolia from agent-8004; the EOA's ENSIP-28 consent | Contracts verified; parent 1–5 ok (6–7 wait on earlier steps, expected); agent resolver ok after the salt fix; consent recovers to the agent |
| `markets-live-check.log` | `/markets/` in Chrome against the live chains | 5 Hedera contracts "code present", balance and ledger live, no console errors |
| `agentdeploy-guards.log` | `test/run/agentdeploy.sh`: the guards of `hedera/agentdeploy.py` against live testnet, nothing signed | 17/17; balance unchanged, nothing written |
| `agentdeploy-fork-and-verify.log` | A signed `agentdeploy.py --broadcast` on an anvil fork of Hedera testnet; Sourcify status of the live suite | Deployed at the predicted address, runtime matches; duplicate refused; 5 exact + 1 partial match |

### Failures kept on purpose (2026-12-03)
Each one found a problem. The fix is in the commit named, and the suite now passes.

| Log | What failed | What it led to |
|---|---|---|
| `drawbridge-import-tests.log` | The imported invariant suite: "No contracts to fuzz". It was a scaffold (constant `true`, and the handler inherited `Test`, so Foundry skipped it) | Replaced by real closure invariants (`466bad5`) |
| `drawbridge-lz-before-fix.log` | Every LayerZero round trip: `NotEnoughNative` (found in `7c2ff57`). `_payNative` demanded `msg.value == fee` exactly, but `raise` sends fee + toll and the ACK is sent with no value. Separately, the Troll kept the excess toll it reported as refunded | `_payNative` pays from the bridge's balance, bounded; the Troll returns the excess (`2d2fd5c`, FINDINGS #2 and #3); `drawbridge-lz-after-fix.log` |
| `drawbridge-closure-invariants.log` | The new invariants reverted. `slam()` refunded on a timer alone, so a late CONFIRM paid out twice | `slam()` now asks the destination (RECLAIM); ACK gas raised (`466bad5`); `drawbridge-after-reclaim-fix.log` |
| `inft4-test-DeployGuards-…-C-DepsAndChain-t-sol.log` | `DeployGuards`: the deploy did not refuse impostor code at the Create3d address (H1) | The Create3d runtime codehash is pinned; `inft4-DeployGuards-after-H1-fix.log` 6/6 |

## 2026-12-04
| Log | What | Result |
|---|---|---|
| `2026-12-04/drawbridge-ui-fork.log` | The Drawbridge page end to end on a Base Sepolia fork with the real deploy script and LayerZero endpoint: approve, deposit, quote, raise, redeem, crossing lists | crossing opened; 4 bugs found and fixed (FINDINGS 25–26) |
| `2026-12-04/drawbridge-hardening.log` | Drawbridge hardening: per-lane limits both ways (default-deny, inbound bounce), guardian, delayed loosening, enforced gas; every bridge suite; live verifier config | 65/65; runtime 15,712 B |
| `2026-12-04/drawbridge-hitl-owner-fork.log` | Bridge deployed and handed to the HITL account on a Base Sepolia fork; the account's mint fits Base's 2^24 gas cap; page crosses from Hedera | owner + delegate = 0x2B18…cBa2; deployer refused |
| `2026-12-04/cctp-usdc-sepolia-to-base.log` | Circle CCTP V2: 10 USDC Sepolia → Base Sepolia for agent-8004 (approve, burn, attest, mint) | 9.999 USDC on Base Sepolia; fee 0.001 |
| `2026-12-04/drawbridge-transfers-fork.log` | Page Send box (USDC, PAI) and the agent's programmable send / cross / redeem against the deployed contracts on a fork | all succeed; stranger and overdraft refused |
| `2026-12-04/drawbridge-moat-gate.log` | Drawbridge DOWN/UP: gate reasons on chain, moat drained and restored, page refuses to cross while UP | 67/67 bridge tests; transfer 6/6 |
| `2026-12-04/drawbridge-deploy-testnet.log` | Drawbridge deployed to Base Sepolia and Hedera testnet: every transaction, lane activation, gate state, Sourcify 9/9 and Blockscout 5/5 verification | deployed, DOWN both ways |
| `2026-12-04/bloxchain-base-mint.log` | agent-8004's HITL governed account minted on Base Sepolia (the Drawbridge's decided owner), roles read back, and the page's Governance and handoff panel against the live chains | minted; roles as designed; no console errors |
| `2026-12-04/drawbridge-crossing-costs.log` | Gas and cost of every hop of both live crossings, from receipts (`node bridge/drawbridge/script/crossing-costs.mjs`) | Base → Hedera 0.00020264 ETH, Hedera → Base 3.9001 HBAR; LayerZero fee = executor + DVN events exactly |
| `2026-12-04/drawbridge-cost-ui-fork.log` | The Bridge card's *Estimated cost* and the tracker's per-hop costs, headless Brave on a Base Sepolia fork; before and after the combined-options quote fix | quote = paid to the wei after the fix; no console errors |
| `2026-12-04/drawbridge-prepaid-return.log` | The prepaid return fare: live quotes with a LayerZero native drop to the far Troll (Hedera → Base accepted; Base → Hedera capped at 0.01 HBAR), the page from both sides, the Base enforced-gas change simulated | Hedera → Base on; Base → Hedera not possible (executor cap) |
| `2026-12-04/drawbridge-gas-settings.log` | The enforced delivery gas into Hedera raised to 1.4M (live tx), the Standard / Fast / Priority speeds on both chains, and the tip-compounding bug caught on a fork and fixed | quiet chain: every speed at the floor tip; busy ordering tested |
| `2026-12-04/drawbridge-tps.log` + `test/tps/drawbridge-tps-{automine,blocks}-2026-12-04.json` | TPS hammer (Foundry anvil, `test/run/drawbridge-tps.sh 10000`): 10,000 raises, a limiter burst, 10,000 slams 30 days later, on the deployed Drawbridge's state warmed from a Base Sepolia fork; automine and Base-shaped 120M-gas blocks; books checked. See `docs/status/TPS.md` | all checks pass in both modes |
| `2026-12-04/drawbridge-tps-tollunpaid.log` | The first 10,000 run: a fixed raise value reverted `TollUnpaid` once full blocks had raised the base fee (FINDINGS 32) | finding; fixed in the hammer |
| `2026-12-04/drawbridge-layerzero-evidence.log` | Every LayerZero message of the live crossings, from receipts (`script/lz-evidence.mjs`): send library, executor and DVN fees, the moat's `AckFunded` | totals = the fees paid, to the unit |
| `2026-12-04/drawbridge-live-crossings.log` | First live crossings, Base → Hedera and Hedera → Base, with delivery and confirmation transactions, timings, costs, and the redeem | both closed; backing exact |
| `2026-12-04/drawbridge-bridge-card-fork.log` | The From/To Bridge card and its transaction tracker, driven in headless Brave on a Base Sepolia fork | 3 steps ticked, no errors |

## Release v1.0.0, 2026-12-06 (`logs/2026-12-06/release-v1.0.0-tests.log`)
Run one suite after another before the tag. iNFT4 was not run again: its source has not changed since the runs above.

| Suite | Result |
|---|---|
| `contracts/create3d` | 20 passed, 0 failed |
| `uniswap/hook` | 66 passed, 0 failed |
| `bridge/drawbridge` | 100 passed, 0 failed, 15 skipped (the skipped tests read live forks) |
| `agent` | 151 passed, 0 failed |
| `ens/contracts` (rehearsals on a fork, `ens/test/logs/2026-12-06/`) | NameEscrow 66 checks pass, mintPAI 27 pass |
| `ens/test/rehearse-agent-names.sh` (Sepolia fork) | AgentNames: 43 checks pass |
| `ens/test/rehearse-name-mint.sh` (mainnet fork) | NameMint: 66 checks pass, paid in ETH and in USDC |
| Live site, all 22 pages in a headless browser | no script errors, no failed requests (one optional settings file is absent by design) |
