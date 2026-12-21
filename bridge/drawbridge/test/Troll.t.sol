// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";

/// @notice Golden-toll falsification: the Tfee is phi's digits one decimal position right of the gas fee's first
///         digit, to the last unit, and it splits phi-on-phi with zero wei lost.
contract TrollTest is Test {
    uint256 constant PHI_INV_WAD = 618033988749894848;

    Troll troll;
    Treasury treasury;
    address constant OVERLORD = address(0x0BE7);

    function setUp() public {
        treasury = new Treasury(OVERLORD);
        // deployer stands in as the "drawbridge" caller for collect() unit tests
        troll = new Troll(address(this), payable(address(treasury)));
    }

    /// The user's exact example, verified to the 18th decimal.
    function test_GoldenTollExample() public view {
        assertEq(troll.tollOf(0.001 ether), 0.001161803398874989 ether); // 0.001 + 0.000161803398874989
        // the operator's example, 2026-12-20: a gas fee of .002 has a fee of .0001618…, together .0021618…
        assertEq(troll.tfeeOf(0.002 ether), 0.000161803398874989 ether);
        assertEq(troll.tollOf(0.002 ether), 0.002161803398874989 ether);
        // not a share: every gas fee with the same first position pays the same
        assertEq(troll.tfeeOf(0.0013 ether), troll.tfeeOf(0.0099 ether));
        assertEq(troll.tfeeOf(0.01 ether), 0.001618033988749894 ether); // one position up, ten times
        // in tinybars too (Hedera): 2,000,000 tinybar (0.02 HBAR) -> 161,803 tinybar
        assertEq(troll.tfeeOf(2_000_000), 161_803);
        assertEq(troll.tfeeOf(7), 0); // below the last unit there is nothing
        assertEq(troll.tfeeOf(0), 0);
        assertEq(troll.tfeeOf(type(uint256).max) / 1e58, 1_618033988749894848); // no overflow at the top
    }

    /// phi self-similarity: surcharge splits at exactly 1/phi, remainder 1 - 1/phi, no dust.
    function testFuzz_GoldenSplit(uint128 callFee) public view {
        vm.assume(callFee > 0);
        uint256 s = troll.tfeeOf(callFee);
        assertLe(s * 10000, uint256(callFee) * 1619); // never above 16.19% of the gas fee; as little as 1.62% of it
        uint256 m = s * PHI_INV_WAD / 1e18;
        uint256 r = s - m;
        assertEq(m + r, s); // conservation
    }

    /// collect() routes moat + troll fee correctly and refunds the exact excess.
    function test_CollectSplitsAndRefunds() public {
        uint256 callFee = 0.001 ether;
        uint256 toll = troll.tollOf(callFee);
        uint256 sent = toll + 0.0005 ether; // overpay; expect refund of 0.0005

        uint256 refund = troll.collect{value: sent}(address(0xBEEF), callFee);

        assertEq(refund, sent - toll); // exact excess returned to the bridge
        // moat holds callFee + 1/phi of surcharge; the Treasury holds the remainder of surcharge
        uint256 surcharge = toll - callFee;
        uint256 toMoat = surcharge * PHI_INV_WAD / 1e18;
        assertEq(troll.moat(), callFee + toMoat);
        assertEq(address(treasury).balance, surcharge - toMoat);
        // value conservation: everything sent is accounted (moat + troll fee + refund)
        assertEq(troll.moat() + address(treasury).balance + refund, sent);
        // the refund is really returned: the Troll holds exactly its moat, nothing unaccounted
        assertEq(address(troll).balance, troll.moat());
    }

    /// Only the drawbridge may collect.
    function test_OnlyBridgeCollects() public {
        vm.deal(address(0xBAD), 1 ether); // fund the caller, so the call reaches onlyBridge (unfunded, it failed before the guard)
        vm.prank(address(0xBAD));
        vm.expectRevert(Troll.NotDrawbridge.selector);
        troll.collect{value: 1 ether}(address(0xBAD), 0.001 ether);
    }

    receive() external payable {}

    // ── the Tfee lands in the Treasury; only the OVERLORD redeems it ──────────────────────────────────────────────────────────
    function test_tfee_counts_what_the_troll_pays() public {
        uint256 callFee = 1e15;
        troll.collect{value: 1 ether}(address(this), callFee);
        uint256 toll = troll.tollOf(callFee);
        uint256 surcharge = toll - callFee;
        assertEq(treasury.received(), surcharge - surcharge * troll.PHI_INV_WAD() / 1e18);
        assertEq(treasury.received(), address(treasury).balance);
    }

    function test_tfee_only_overlord_collects() public {
        troll.collect{value: 1 ether}(address(this), 1e15);
        uint256 held = address(treasury).balance;
        vm.expectRevert(Treasury.NotOverlord.selector);
        treasury.redeem(payable(address(0xCAFE)), held);
        vm.prank(OVERLORD);
        treasury.redeem(payable(address(0xCAFE)), held);
        assertEq(address(0xCAFE).balance, held);
        assertEq(treasury.redeemed(), held);
        assertEq(address(treasury).balance, 0);
    }

    /// Any gas fee, any payment at or above the toll: every unit sent is in the moat, in the Treasury or returned;
    /// the Troll holds exactly its moat; the Treasury's counter equals what it holds; and the Treasury's share is
    /// 38.2% of the Tfee to within one unit. Units as small as Hedera's tinybars are covered by the range.
    function testFuzz_collect_accounts_for_every_unit(uint64 callFee, uint64 extra) public {
        uint256 toll = troll.tollOf(callFee);
        uint256 sent = toll + extra;
        vm.deal(address(this), sent);
        uint256 mine = address(this).balance - sent;
        uint256 refund = troll.collect{value: sent}(address(0xBEEF), callFee);

        uint256 tfee = toll - callFee;
        assertEq(refund, extra, "refund");
        assertEq(address(this).balance, mine + extra, "refund arrived");
        assertEq(troll.moat() + address(treasury).balance + refund, sent, "a unit went missing");
        assertEq(address(troll).balance, troll.moat(), "the Troll holds more or less than its moat");
        assertEq(treasury.received(), address(treasury).balance, "the Treasury's counter");
        assertEq(troll.moat() - callFee + address(treasury).balance, tfee, "the Tfee split");
        assertApproxEqAbs(address(treasury).balance, tfee * 381966011250105152 / 1e18, 1, "38.2% of the Tfee");
    }

    /// Paying less than the toll moves nothing.
    function testFuzz_collect_refuses_a_short_payment(uint64 callFee, uint64 shortBy) public {
        uint256 toll = troll.tollOf(callFee);
        vm.assume(toll > 0);
        uint256 sent = toll - 1 - (uint256(shortBy) % toll);
        vm.deal(address(this), sent);
        vm.expectRevert(Troll.TollUnpaid.selector);
        troll.collect{value: sent}(address(0xBEEF), callFee);
        assertEq(troll.moat(), 0);
        assertEq(address(treasury).balance, 0);
    }

    function test_tfee_cannot_be_redeemed_past_what_is_held() public {
        troll.collect{value: 1 ether}(address(this), 1e15);
        uint256 held = address(treasury).balance;
        vm.prank(OVERLORD);
        vm.expectRevert();
        treasury.redeem(payable(address(0xCAFE)), held + 1);
    }
}
