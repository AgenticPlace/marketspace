# BANKON PYTHAI: review before the OVERLORD handoff

Written 2026-12-09 (UTC). A machine review by the house. It is not an independent audit and does not claim to be one.
Nothing here is deployed.

| | |
|---|---|
| Contract | [`src/BankonPythai.sol`](src/BankonPythai.sol), 295 lines, no imports |
| Token | name `BANKON`, symbol `PYTHAI`, 18 decimals |
| Supply | 111111.111111111111111111 (`111111111111111111111111` base units), minted once to the `overlord` argument |
| Build | solc 0.8.24, EVM shanghai, optimizer 200 runs |
| Size | runtime 8,925 bytes of 24,576; creation code 9,558 bytes |
| Tests | 25 pass, 0 fail: 13 in `test/BankonPythai.t.sol`, 12 in `test/BankonPythaiReview.t.sol` (2 invariants, 256 runs × 500 calls each). The first 13 also pass at 20,000 fuzz runs |
| Came from | `~/DeltaVerse/deploy/bankon-pythai/` (untracked there), copied 2026-12-09. The earlier `contracts-evm/BKPY.sol` is retired and must not be deployed |

## What the contract can and cannot do

- **No mint, no burn, no fee, no rebase.** `totalSupply` is an immutable. Two invariants hold it: the balances of
  every holder sum to the supply after any sequence of transfers, and the caps never fall below 1,000.
- **The overlord cannot take a holder's tokens.** Its powers are: raise the two trade caps, switch the caps on or
  off, mark contracts as pairs, exempt accounts from the caps, name the liquidity wallet, hand over its role in two
  steps, and send out what was sent to the contract itself by mistake.
- **Wallet to wallet is never capped.** The caps apply only when one side is a registered pair and neither side is
  exempt. Only a contract can be registered as a pair.

## Changes from BKPY, each with its test

| # | Change | Test |
|---|---|---|
| 1 | The overlord is a constructor argument. BKPY used `msg.sender`, which under Create3d is the factory's one-use proxy: the supply would have gone to an address nobody controls | `test_create3d_deploy_mints_to_the_named_overlord_not_the_proxy`, `test_Place_AddressIgnoresTheOverlordArgument_SupplyFollowsIt` |
| 2 | The role moves in two steps and zero can never hold it | `test_overlord_handover_is_two_step`, `test_Role_APendingHandoverCanBeCancelled` |
| 3 | Only a contract can be marked as a pair | `test_a_wallet_can_never_be_marked_as_a_pair` |
| 4 | wBTC is the first pair asset on Ethereum only | `test_primary_pair_asset_is_wbtc_only_on_mainnet` |
| 5 | Rescue checks the length of a token's reply and refuses a `false` | `test_rescue_returns_what_was_misdirected`, `test_Rescue_ATokenThatAnswersFalseIsNotReportedAsRescued` |

## Findings of this pass

| Id | Severity | State | Finding |
|---|---|---|---|
| R-1 | low | accepted | After a handover the outgoing overlord keeps its exemption from the caps until the new overlord clears it with `setLimitExempt(old, false)`. It keeps no other power. Pinned by `test_R1_OutgoingOverlordKeepsItsExemption_UntilTheNewOneClearsIt`. The handover step in the handoff lists the clearing call |
| R-2 | low | accepted | The caps are per transfer, not per wallet or per block: a buyer can make several capped buys. They slow a first-block sweep; they are not an anti-whale rule and the documents must not call them one |
| R-3 | info | accepted | A pool that lives inside a shared contract (Uniswap v4's PoolManager, Balancer's Vault) cannot be capped without capping every pool in it. On such venues the caps do not apply unless that shared contract is registered, which would also cap unrelated flows. V2 and V3 pairs are their own contracts and work as intended |
| R-4 | info | accepted | `approve` is the standard form, with the standard front-running caveat when changing a non-zero allowance. There is no `permit` |
| R-5 | info | open, operator | **One address, several supplies.** Create3d gives the same address on every chain, and each copy mints the full supply to its overlord. Deploying on four chains makes four supplies of 111,111.11. The handoff therefore offers Ethereum only, and lists the other chains as a decision |
| R-6 | info | fixed | The source header said EVM paris while the build used shanghai. The header now says shanghai, with the reason in `foundry.toml`: the factory needs PUSH0 and the token is placed only through it |
| R-7 | info | open, operator | **bankon.eth is the deployer of record for this address on every chain, for ever.** The address is a function of the factory, the deployer and the salt. On any chain where bankon.eth has not yet deployed, whoever holds that key can place any code at the token's address (the same finding as iNFT4's C15). The key stays cold |

## What is not covered

- No outside review. No formal verification.
- Behaviour inside a real Uniswap v2 or v3 pool on a fork is not tested here; the pair in the tests is a stand-in
  contract. The earlier `BKPY.uniswap.t.sol` (17 tests, in DeltaVerse) ran against a v2 fork for the predecessor.
- The deploy script `script/DeployBankonPythai.s.sol` is exercised by the rehearsal, not by a unit test.

## To run

```sh
cd contracts/bankon-pythai
forge test                              # 25 tests
FOUNDRY_FUZZ_RUNS=20000 forge test --match-path test/BankonPythai.t.sol
```
