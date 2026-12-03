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
test/run/agent-signerd.sh                                  # attack the keyed x402 signer daemon
vault/.venv/bin/python -m pytest test/vault -q             # vault signing service (signd, agentsign)
(cd agent && npx tsx --test test/*.test.ts)                # agent spend policy + guarded signer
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
| `test/run/agent-signerd.sh`: the keyed x402 signer under `run-with-key` | 11/11 |
| `agent/test/guard.test.ts`: policy + guarded signer, signing real Hedera transfers offline | 5/5 |
| Upstream vault suite | 46/46 |
