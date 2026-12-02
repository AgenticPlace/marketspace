// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Fee} from "../src/Fee.sol";

/// @notice The φ fee, pinned to values that already pass elsewhere in this tree.
contract FeeTest is Test {

    uint256 internal constant COST = 0.001 ether;   // 1e15 wei

    /* ── the canonical charge ───────────────────────────────────────── */

    function test_GoldenFee_MatchesGasServiceVector() public pure {
        // test/cp2048/gas_service_test.sol asserts exactly this.
        assertEq(Fee.goldenFee(COST), 161803398874989, "fee = cost x phi/10 at 18 dp");
    }

    /* ── the leading-digit rule (operator decision, 2026-12-01) ────── */

    function test_LeadingDigitRule_OperatorExample_0_0013() public pure {
        // φ's digits start one decimal place after the cost's first digit: 0.0013 → 0.000161803…
        uint256 cost = 1.3e15;
        assertEq(Fee.leadingPlace(cost), 1e15, "leading place of 0.0013 is 0.001");
        assertEq(Fee.goldenFee(cost), 161803398874989, "fee 0.000161803398874989");
        assertEq(Fee.goldenTotal(cost), 1461803398874989, "cost+fee 0.001461803398874989");
    }

    function test_LeadingDigitRule_OperatorExample_0_0001() public pure {
        assertEq(Fee.goldenFee(1e14), 16180339887498, "fee 0.000016180339887498");
    }

    function test_LeadingDigitRule_SamePlaceSameFee_OnePlaceUpTenTimes() public pure {
        uint256 f = Fee.goldenFee(1e15);
        assertEq(Fee.goldenFee(1.3e15), f, "same leading place, same fee");
        assertEq(Fee.goldenFee(9.99e15), f, "the whole decade pays the same");
        assertEq(Fee.goldenFee(1e16 - 1), f, "right up to the next power of ten");
        assertEq(Fee.goldenFee(1e16), 1618033988749894, "one place up");
        assertEq(Fee.goldenFee(1e16), f * 10 + 4, "ten times, to within the floor of phi's next digit");
        assertEq(Fee.goldenFee(1.3e14), Fee.goldenFee(1e14), "same rule a place down");
    }

    function test_LeadingPlace_Edges() public pure {
        assertEq(Fee.leadingPlace(0), 0);
        assertEq(Fee.goldenFee(0), 0, "zero cost, zero fee");
        assertEq(Fee.leadingPlace(1), 1);
        assertEq(Fee.leadingPlace(9), 1);
        assertEq(Fee.leadingPlace(10), 10);
        assertEq(Fee.leadingPlace(99), 10);
        assertEq(Fee.leadingPlace(type(uint256).max), 1e77, "loop terminates without overflow");
    }

    function test_LeadingDigitRule_SidesApplyThePlacePerSide() public pure {
        // NOT the rule on cost × sides (2.6e15 would still be place 1e15): per side, then × sides.
        assertEq(Fee.goldenFeeSides(1.3e15, 2), 323606797749978, "2 x place(1.3e15) x phi/10, floored once");
        assertEq(Fee.agencyFeePerSeatSum(1.3e15, 2), 2 * 161803398874989, "per seat");
    }

    function testFuzz_LeadingDigitRule_EqualsPlaceTimesPhiOverTen(uint128 cost) public pure {
        uint256 place = Fee.leadingPlace(cost);
        if (cost > 0) {
            assertLe(place, cost);
            assertGt(place * 10, cost, "largest power of ten <= cost");
        }
        assertEq(Fee.goldenFee(cost), (Fee.PHI_WAD * place) / (10 * Fee.WAD));
    }

    function test_GoldenTotal_IsCostPlusFee() public pure {
        assertEq(Fee.goldenTotal(COST), 1161803398874989, "total = 0.001161803398874989 ether");
        assertEq(Fee.goldenTotal(COST), COST + Fee.goldenFee(COST), "total is an ADDITION");
    }

    function test_GoldenFeeSides_ScalesPerSeat() public pure {
        assertEq(Fee.goldenFeeSides(COST, 2), 323606797749978, "two sides of a bridge");
        assertEq(Fee.goldenFeeSides(COST, 1), Fee.goldenFee(COST), "one side equals the base fee");
    }

    /* ── the ordering rule the whole design rests on ────────────────── */

    function test_MultiplyFirstDivideLast_PreservesTheDecimals() public pure {
        // The naive ordering: PHI_WAD / (10*WAD) is 0 in integer math, so the fee vanishes.
        assertEq(Fee.PHI_WAD / (10 * Fee.WAD), 0, "dividing first throws the fee away");
        assertGt(Fee.goldenFee(COST), 0, "multiplying first keeps it");
    }

    /* ── algebraically equal, operationally wrong ───────────────────── */

    function test_MultiplicativeForm_EqualsTotal_ButIsASingleNumber() public pure {
        uint256 mult = Fee.goldenTotalMultiplicativeForm(COST);
        uint256 add  = Fee.goldenTotal(COST);
        assertLe(mult > add ? mult - add : add - mult, 1, "same value to within a wei of rounding");
    }

    /* ── legacy parity, frozen ──────────────────────────────────────── */

    function test_LegacyPhiFee_IsBitExactWithTheDeployedWrapper() public pure {
        // BankonBatchWrapper.t.sol asserts phiFee(0.001 ether) == 0.0001618 ether.
        assertEq(Fee.legacyPhiFee(COST), 0.0001618 ether, "4-sig-fig legacy constant");
    }

    function test_LegacyAndGolden_DifferByTheKnownGap() public pure {
        assertEq(Fee.goldenFee(COST) - Fee.legacyPhiFee(COST), 3398874989, "~3.4 gwei on 0.001 ETH");
    }

    /* ── decimals below 18 ──────────────────────────────────────────── */

    function test_AlgorandSixDecimals_FloorsAndReportsTheRemainder() public pure {
        // 1000 microALGO -> 161.803... -> 161, and the dropped part is recoverable.
        (uint256 fee, uint256 remainder, uint256 divisor) = Fee.goldenFeeWithRemainder(1000);
        assertEq(fee, 161, "floor, never round up");
        assertEq(1000 + fee, 1161, "total in microALGO");
        assertGt(remainder, 0, "the seventh decimal microALGO cannot hold");
        assertEq(divisor, 10 * Fee.WAD, "divisor is reported so the remainder is interpretable");
    }

    function test_FeeIsNeverRoundedUp() public pure {
        (uint256 fee, uint256 remainder, uint256 divisor) = Fee.goldenFeeWithRemainder(COST);
        assertEq(fee * divisor + remainder, Fee.leadingPlace(COST) * Fee.PHI_WAD, "exact decomposition");
    }

    /* ── the ladder ─────────────────────────────────────────────────── */

    function test_Fib_AndFibIndexBuckets() public pure {
        assertEq(Fee.fib(0), 0);
        assertEq(Fee.fib(1), 1);
        assertEq(Fee.fib(7), 13);
        assertEq(Fee.fib(10), 55);
        assertEq(Fee.fibIndex(1), 2, "one agent");
        assertEq(Fee.fibIndex(5), 5);
        assertEq(Fee.fibIndex(13), 7);
        assertEq(Fee.fibIndex(55), 10);
        assertEq(Fee.fibIndex(54), 9, "a bucket holds until the next Fibonacci number is reached");
    }

    function test_FibLadder_DirectionIsTheCallersChoice() public pure {
        uint256 base = Fee.agencyFee(COST, 13);
        uint256 k = Fee.fibIndex(13);
        uint256 discounted = Fee.fibLadder(base, k, k + 1);
        uint256 surcharged = Fee.fibLadder(base, k + 1, k);
        assertLt(discounted, base, "(k, k+1) discounts toward 1/phi");
        assertGt(surcharged, base, "(k+1, k) surcharges toward phi");
    }

    /// Rounding once at the end is NOT the same as rounding per seat, and the difference is not a
    /// rounding artefact to be waved away: it decides who absorbs the sub-unit.
    function test_AgencyFee_RoundsOnce_AndTheGapIsBoundedAndDirectional() public pure {
        uint256 batch = Fee.agencyFee(COST, 10);              // one floor, at the end
        uint256 sum   = Fee.agencyFeePerSeatSum(COST, 10);    // ten floors, one per seat
        assertEq(batch, 1618033988749894, "single rounding");
        assertEq(sum,   1618033988749890, "ten roundings");
        assertGe(batch, sum, "rounding once is never the smaller of the two");
        assertLt(batch - sum, 10, "and never differs by more than seats-1 wei");
    }

    function test_AgencyFee_BothFormsAgreeOnASingleSeat() public pure {
        assertEq(Fee.agencyFee(COST, 1), Fee.goldenFee(COST), "no bulk penalty at n=1");
        assertEq(Fee.agencyFeePerSeatSum(COST, 1), Fee.goldenFee(COST), "no bulk gift at n=1");
    }

    function testFuzz_PerSeatSumNeverExceedsTheBatchFee(uint96 seatCost, uint8 seats) public pure {
        vm.assume(seats > 0);
        uint256 batch = Fee.agencyFee(seatCost, seats);
        uint256 sum   = Fee.agencyFeePerSeatSum(seatCost, seats);
        assertGe(batch, sum, "the direction of the gap is invariant");
        assertLt(batch - sum, seats, "bounded by seats-1 wei for every input");
    }

    /* ── floors ─────────────────────────────────────────────────────── */

    function test_AtLeast_KeepsAFeeFromRoundingToNothing() public pure {
        assertEq(Fee.goldenFee(5), 0, "a tiny cost floors to zero on its own");
        assertEq(Fee.atLeast(Fee.goldenFee(5), 1000), 1000, "the floor makes the service not-free");
        assertEq(Fee.atLeast(Fee.goldenFee(COST), 1000), Fee.goldenFee(COST), "floor does not inflate");
    }

    /* ── fuzz: the invariants that must hold for every input ────────── */

    function testFuzz_TotalAlwaysExceedsCost(uint128 cost) public pure {
        vm.assume(cost > 10);                       // below this the fee legitimately floors to 0
        assertGt(Fee.goldenTotal(cost), cost, "the fee is never negative and never free");
    }

    function testFuzz_FeeIsUnderOneFifthOfCost(uint128 cost) public pure {
        assertLe(Fee.goldenFee(cost), uint256(cost) / 5, "phi/10 < 0.2, always");
    }
}
