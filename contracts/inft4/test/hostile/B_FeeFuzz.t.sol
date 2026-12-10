// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {stdError} from "forge-std/StdError.sol";
import {Fee} from "../../src/Fee.sol";
import {Agency} from "../../src/Agency.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {AgencyLaunch} from "../AgencyLaunch.sol";

/// External wrapper so overflow reverts can be observed with expectRevert.
contract B_FeeHarness {
    function goldenFee(uint256 c) external pure returns (uint256) { return Fee.goldenFee(c); }
    function goldenFeeSides(uint256 c, uint256 s) external pure returns (uint256) { return Fee.goldenFeeSides(c, s); }
    function perSeat(uint256 c, uint256 s) external pure returns (uint256) { return Fee.agencyFeePerSeatSum(c, s); }
}

/// @notice Every arithmetic path of Fee and of Agency.quote, at 50,000+ runs (see B_REPORT.md for the
///         command). Properties are derived from Fee.sol's own NatSpec, quoted per test.
contract B_FeeFuzzTest is Test {
    B_FeeHarness internal f;
    Agency internal agency;

    // largest cost goldenFee accepts: PHI_WAD * leadingPlace(cost) must not overflow (leading-digit
    // rule, 2026-12-01). PHI_WAD * 1e58 fits, PHI_WAD * 1e59 does not, so every cost below 1e59 works.
    uint256 internal constant MAX_COST = 1e59 - 1;

    function setUp() public {
        f = new B_FeeHarness();
        iNFT_7857 nft = new iNFT_7857("n", "N", address(this), address(this), 0, address(0), address(0), 0);
        agency = new Agency(address(nft), address(this), address(0xBA0C0), AgencyLaunch.open());
    }

    /// Monotone: more cost never means less fee.
    function testFuzz_B_GoldenFeeMonotone(uint256 a, uint256 b) public view {
        a = bound(a, 0, MAX_COST);
        b = bound(b, 0, MAX_COST);
        if (a > b) (a, b) = (b, a);
        assertLe(f.goldenFee(a), f.goldenFee(b));
    }

    /// "Reverts on overflow rather than wrapping: a silently wrapped fee is a free mint. a cost >= 1e59 wei
    /// is the only input that can trip it." Exact boundary: MAX_COST works, MAX_COST+1 reverts.
    function testFuzz_B_GoldenFeeOverflowBoundaryIsExact(uint256 c) public {
        if (c <= MAX_COST) {
            uint256 fee = f.goldenFee(c);
            assertLe(fee, c / 6 + 1, "fee <= ~16.18% of cost");
        } else {
            vm.expectRevert(stdError.arithmeticError);
            f.goldenFee(c);
        }
    }

    function test_B_GoldenFeeOverflowBoundaryPoints() public {
        f.goldenFee(MAX_COST);
        vm.expectRevert(stdError.arithmeticError);
        f.goldenFee(MAX_COST + 1);
        assertEq(MAX_COST + 1, 1e59, "the 1e59 in the NatSpec");
        assertLe(Fee.PHI_WAD * 1e58, type(uint256).max, "one place below the boundary fits");
    }

    /// Floored, never rounded up, and the remainder reconstructs the exact product.
    function testFuzz_B_FloorAndRemainderReconstruct(uint256 c) public pure {
        c = bound(c, 0, MAX_COST);
        (uint256 fee, uint256 rem, uint256 div) = Fee.goldenFeeWithRemainder(c);
        assertEq(fee, Fee.goldenFee(c));
        assertLt(rem, div);
        assertEq(fee * div + rem, Fee.leadingPlace(c) * Fee.PHI_WAD);
    }

    /// atLeast: never below the floor, never changes a fee above it, equals max(fee, floor).
    function testFuzz_B_AtLeast(uint256 fee, uint256 minWei) public pure {
        uint256 r = Fee.atLeast(fee, minWei);
        assertGe(r, fee);
        assertGe(r, minWei);
        assertEq(r, fee > minWei ? fee : minWei);
    }

    /// Per-seat sum vs batch fee: the batch is never smaller, and never more than `seats - 1` wei larger
    /// (Fee.sol: "Differs ... by up to seats − 1 wei"). Fee.t.sol fuzzes uint96/uint8; this covers the full
    /// non-overflowing domain, including seats far above MAX_AGENCY_SIZE.
    function testFuzz_B_PerSeatGapBoundFullDomain(uint256 seatCost, uint256 seats) public view {
        seats = bound(seats, 1, 1e6);
        // goldenFeeSides multiplies place × seats × PHI_WAD, so its domain is place × seats ≤ max/PHI_WAD
        // (≈ 7.156e58), tighter than goldenFee's 1e59; bounding seatCost × seats there covers it.
        seatCost = bound(seatCost, 0, type(uint256).max / Fee.PHI_WAD / seats);
        uint256 batch = f.goldenFeeSides(seatCost, seats);
        uint256 sum = f.perSeat(seatCost, seats);
        assertGe(batch, sum);
        assertLe(batch - sum, seats - 1);
    }

    /// Fibonacci ladder: discount (k, k+1) never increases a fee; surcharge (k+1, k) never decreases it;
    /// and both are within [1/2, 2] of the fee for k >= 2 (F(k+1)/F(k) in [1, 2]).
    function testFuzz_B_FibLadderBounds(uint256 fee, uint8 k) public pure {
        fee = bound(fee, 0, type(uint128).max);
        uint256 kk = bound(k, 2, 89);
        uint256 down = Fee.fibLadder(fee, kk, kk + 1);
        uint256 up = Fee.fibLadder(fee, kk + 1, kk);
        assertLe(down, fee);
        assertGe(up, fee);
        assertGe(down, fee / 2);
        assertLe(up, fee * 2);
    }

    /// Agency.quote is monotone in gas price and in seats, is zero ONLY at gas price 0 (the reference gas is
    /// large enough that no positive gas price floors to zero), and is exactly the sum of its parts.
    function testFuzz_B_QuoteMonotoneAndZeroOnlyAtZero(uint256 gp1, uint256 gp2, uint8 s1, uint8 s2) public {
        gp1 = bound(gp1, 0, 1e40);
        gp2 = bound(gp2, 0, 1e40);
        uint256 n1 = bound(s1, 1, 50);
        uint256 n2 = bound(s2, 1, 50);
        if (gp1 > gp2) (gp1, gp2) = (gp2, gp1);
        if (n1 > n2) (n1, n2) = (n2, n1);
        vm.txGasPrice(gp1);
        (uint256 c1, uint256 sf1,, uint256 t1) = agency.quote(n1, address(0));
        (,,, uint256 t1b) = agency.quote(n2, address(0));
        vm.txGasPrice(gp2);
        (,,, uint256 t2) = agency.quote(n1, address(0));
        assertLe(t1, t1b, "monotone in seats");
        assertLe(t1, t2, "monotone in gas price");
        assertEq(t1, c1 + sf1);
        assertEq(t1 == 0, gp1 == 0, "zero only at gas price zero");
        // leading-digit rule: the creation fee and each seat fee are place × φ/10, floored per seat,
        // and never above the old cost × φ/10 (place <= cost).
        uint256 cPlace = Fee.leadingPlace(222_400 * gp1);
        uint256 sPlace = Fee.leadingPlace(310_000 * gp1);
        assertEq(t1, (cPlace * Fee.PHI_WAD) / 10e18 + n1 * ((sPlace * Fee.PHI_WAD) / 10e18), "exact");
        uint256 oldExactNum = (222_400 + 310_000 * n1) * gp1 * Fee.PHI_WAD;
        assertLe(t1 * 10e18, oldExactNum, "never above cost x phi/10");
    }

    /// The only gas prices at which quote() reverts are the astronomically unpayable ones: the seat cost
    /// SEAT_GAS_UNITS × gp reaching 1e59, where PHI_WAD × leadingPlace overflows (leading-digit rule). The
    /// threshold is ~3.2e53 wei/gas; any real tx at that price would cost ~1e59 wei of gas first. Under the
    /// rule the boundary is exact for any seat count (the fee no longer scales with cost inside a place).
    function testFuzz_B_QuoteRevertsOnlyAboveTheOverflowThreshold(uint256 gp) public {
        uint256 threshold = (uint256(1e59) - 1) / 310_000;   // largest gp with 310_000 × gp < 1e59
        gp = bound(gp, 0, type(uint256).max / 310_000);
        vm.txGasPrice(gp);
        if (gp <= threshold) {
            agency.quote(50, address(0));
        } else {
            vm.expectRevert(stdError.arithmeticError);
            agency.quote(1, address(0));
        }
    }

    /// Royalty arithmetic: royaltyDue = max(fixedWei, price·bps/1e4), never below either, overflow only
    /// for price > 2^256/bps (the caller's own declared price); royaltyInfo is 0 for enforced terms and the
    /// ERC-2981 default (≤ 25%) otherwise.
    function testFuzz_B_RoyaltyDueAndInfo(uint96 fixedWei, uint16 bps, uint256 price) public {
        bps = uint16(bound(bps, 0, 2500));
        price = bound(price, 0, type(uint256).max / 10_000);
        iNFT_7857 nft =
            new iNFT_7857("n", "N", address(this), address(0xD00D), 2500, address(0), address(0xDEAD), 0);
        uint256 id = nft.mintOpenAgentWithRoyalty(
            address(0xA1), keccak256("r"), "u", bytes32(0), 768, 1, "", iNFT_7857.RoyaltyTerms(address(0xCAFE), fixedWei, bps)
        );
        uint256 plain = nft.mintOpenAgent(address(0xA1), keccak256("p"), "u", bytes32(0), 768, 1, "");
        uint256 due = nft.royaltyDue(id, price);
        assertGe(due, fixedWei);
        assertGe(due, price * bps / 10_000);
        assertEq(due, fixedWei > price * bps / 10_000 ? fixedWei : price * bps / 10_000);
        (, uint256 i1) = nft.royaltyInfo(id, price);
        assertEq(i1, 0);
        (, uint256 i2) = nft.royaltyInfo(plain, price);
        assertLe(i2, price);
        assertEq(i2, price * 2500 / 10_000);
    }
}
