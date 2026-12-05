# RoyalT

RoyalT is a royalty collector for the marketspace. It is an extension of the iNFT: it is where a royalty on
an iNFT sale, or on THOT distribution, can be sent. It is not part of the bridge. Nothing in the bridge
refers to it; the bridge fee is the Tfee, and the Tfee is paid to the Treasury.

The file was moved here from `bridge/drawbridge/src/royalt.sol` on 2026-12-05 (commit `7c56ac8`), when the
bridge was redeployed without it.

| | |
|---|---|
| source | [`royalt.sol`](royalt.sol), 50 lines, solc 0.8.26, one import (solmate `SafeTransferLib`) |
| tests | [`test/RoyalT.t.sol`](test/RoyalT.t.sol), 17 tests, all passing (2026-12-05) |
| tests with the iNFT | [`test-inft/RoyalT_iNFT.t.sol`](test-inft/RoyalT_iNFT.t.sol), 4 tests: 3 pass, 1 fails on purpose and records the defect below |
| deployed from this folder | no |
| ready to deploy | **no**: `CROWN` is still the burn address, and the defect below is open |

## What the contract does

- **It receives ETH.** `receive()` adds the amount to `accrued` and emits `Tribute(source, amount)`. A call
  that carries data is refused, because there is no fallback function.
- **`render()` pays out.** Anyone may call it. It sends everything in `accrued` to `CROWN`, sets `accrued`
  to zero, adds the amount to `renderedTotal` and emits `Rendered(caller, amount)`. It reverts with
  `ROYALT/empty` when nothing has accrued. The caller is paid nothing.
- **`royaltyInfo(tokenId, salePrice)`** answers in the shape of ERC-2981: the receiver is `CROWN` and the
  amount is `salePrice × 16180339887498948 / 1e18`, which is 1.6180339887498948% of the price, rounded down.
  The token id is ignored: the answer is the same for every token.
- **Nobody administers it.** There is no owner, no role, no setter and no upgrade path. `CROWN` and the rate
  are compile-time constants.

## CROWN must be set before compiling

`CROWN` is a constant in the source, and as written it is the burn address
`0x000000000000000000000000000000000000dEaD` ([`royalt.sol`](royalt.sol) line 15). A deployment of the file as
it stands would send everything it collects to an address nobody controls.

Before compiling for deployment:

1. The operator decides the collecting address (see "Waiting on the operator" below).
2. Replace the constant on line 15 with that address.
3. Run the tests with the gate on. `test_Crown_readyForDeployment` fails while `CROWN` is the burn address or
   zero:

```bash
ROYALT_REQUIRE_CROWN=true FOUNDRY_SPARSE_MODE=true forge test --match-path "test/RoyalT.t.sol"
```

Every other test reads `CROWN` from the contract, so the suite passes unchanged after the constant is set.

## Running the tests

```bash
cd contracts/royalt
FOUNDRY_SPARSE_MODE=true forge test --match-path "test/RoyalT.t.sol"
FOUNDRY_PROFILE=inft FOUNDRY_SPARSE_MODE=true forge test --match-path "test-inft/RoyalT_iNFT.t.sol"
```

The second command compiles `iNFT_7857` from `../inft4/src` through the IR pipeline. It takes about 40 seconds
and a few gigabytes of memory, so on a small machine run it alone. Its result is 3 passed and 1 failed; the
failure is the defect below and is expected until the defect is fixed.

**solmate is not vendored under `contracts/lib`.** `foundry.toml` borrows the copy that comes with the Uniswap
hook's libraries, at `uniswap/hook/lib/uniswap-hooks/lib/v4-core/lib/solmate`. On a clone where that
submodule is not checked out, the project does not resolve until the `solmate/` remapping points at another
copy.

## What the tests hold down

| statement | test |
|---|---|
| a payment accrues and emits `Tribute` | `test_Receive_accruesAndEmitsTribute`, `test_Receive_sumsSeveralPayments` |
| a call with data is refused | `test_CallWithDataIsRefused` |
| `render()` sends everything to `CROWN`, callable by anyone, caller paid nothing | `test_Render_sendsEverythingAccruedToCrown_calledByAnyone` |
| `render()` reverts when nothing accrued | `test_Render_revertsWhenNothingAccrued`, `test_Render_twiceInARowTheSecondReverts` |
| `renderedTotal` sums every payout | `test_Render_totalsAcrossCycles` |
| if `CROWN` refuses ETH, `render()` reverts and the amount is still owed | `test_Render_revertsAndKeepsAccruedWhenCrownRefuses` |
| received = accrued + rendered, and the balance equals `accrued` | `testFuzz_Accounting_receivedEqualsAccruedPlusRendered` |
| the rate is 1.6180339887498948%, for every token id, rounded down | `test_RoyaltyInfo_onOneEther`, `test_RoyaltyInfo_roundsDown_smallPrices`, `testFuzz_RoyaltyInfo_sameForEveryTokenId` |
| `CROWN` is set before deployment | `test_Crown_readyForDeployment` with `ROYALT_REQUIRE_CROWN=true` |

## Findings

These were found on 2026-12-05 while writing the tests. The source was not changed.

**1. A royalty that iNFT_7857 enforces cannot be collected by RoyalT (defect, open).**
`iNFT_7857` has two royalty paths. On the advisory path (ERC-2981) a venue reads `royaltyInfo` on the token
and sends ETH to the receiver; RoyalT accrues it and `render()` forwards it, and this works
(`test_Advisory_venuePaysRoyalT_renderForwardsToCrown`). On the enforced path (v4.2, a token that does not
move until its royalty is paid) the token does not send ETH to the receiver. It credits
`royaltyBalance[receiver]` and pays only when the receiver itself calls `withdrawRoyalty`
(`contracts/inft4/src/iNFT_7857.sol` lines 565 to 574 and 597 to 601). `royalt.sol` has no function that makes
that call, so if RoyalT is named as the receiver in a token's enforced terms, every royalty paid on that token
stays inside `iNFT_7857` for good. No other account can withdraw it.
Failing test: `test_Defect_enforcedRoyaltyCreditedToRoyalT_reachesCrown` in
[`test-inft/RoyalT_iNFT.t.sol`](test-inft/RoyalT_iNFT.t.sol). The behaviour as it is today is pinned by
`test_Enforced_royaltyCreditedToRoyalT_staysInsideTheToken`.
Until this is fixed, do not name RoyalT as the receiver in `mintAgentWithRoyalty`,
`mintOpenAgentWithRoyalty` or an Agency's enforced terms. A fix belongs in RoyalT, which is not deployed: a
function anyone may call that withdraws RoyalT's balance from a given iNFT contract into RoyalT, where
`receive()` then accrues it.

**2. The rate RoyalT answers and the rate iNFT_7857 can carry are not the same number.**
`iNFT_7857` takes its royalty in whole basis points (`uint96 feeBps`, at most 2500). RoyalT's rate is
161.80339887498948 basis points. The nearest value the token can hold is 162, which is 0.0162 of the price
against RoyalT's 0.016180339887498948. A venue selling an iNFT must read `royaltyInfo` on the token; RoyalT's
own `royaltyInfo` describes RoyalT's rate and is not the token's
(`test_Advisory_tokenRateIsWholeBasisPoints_RoyalTRateIsNot`).

**3. RoyalT does not implement `IRoyaltyPolicy` or ERC-165.**
`contracts/inft4/src/interfaces/IRoyaltyPolicy.sol` asks for `royaltyInfo`, `platformCut` and
`royaltyBreakdown`. RoyalT has only the first. It also has no `supportsInterface`, so a venue that checks for
the ERC-2981 interface id on RoyalT itself gets no answer. RoyalT is a receiver for royalties; it is not a
royalty policy for the token.

**4. ETH that arrives without running `receive()` never leaves.**
ETH forced in by a contract that destroys itself, or credited as a block reward, raises the balance without
raising `accrued`. `render()` sends `accrued` only and no other function moves ETH
(`test_ForcedEthIsNotAccruedAndNeverLeaves`). The amount at risk is whatever someone chooses to force in, so
this is a note and not a loss of royalties.

**5. `royaltyInfo` reverts for a sale price above about 7.15e60 wei.**
The multiplication is not widened (`royalt.sol` line 48). Such a price is far beyond any real sale; the
boundary is pinned by `test_RoyaltyInfo_revertsAboveTheOverflowBoundary`.

## Waiting on the operator

- **Decide `CROWN`.** State the address that collects royalties, on each chain where RoyalT will be deployed.
  If it is a contract, it must accept plain ETH, or `render()` reverts.
- **Decide finding 1** before RoyalT is used with an enforced royalty: add the withdrawal function to RoyalT,
  or keep RoyalT for advisory royalties only.
