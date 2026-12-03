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

### iNFT4 adversarial ("hostile") suites
Running; this table is added when the run finishes (`inft4-test-DeployGuards-t-sol-test-hostile-t-sol.log`).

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
