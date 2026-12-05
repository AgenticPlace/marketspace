// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import "forge-std/Test.sol";
import {Treasury} from "../src/treasury.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract Taker {
    Treasury t;

    constructor(Treasury _t) {
        t = _t;
    }

    receive() external payable {
        if (address(t).balance > 0) t.redeem(payable(address(this)), address(t).balance); // not the OVERLORD: must fail
    }
}

contract TreasuryTest is Test {
    address constant OVERLORD = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; // bankon.eth
    Treasury t;
    address payer = makeAddr("payer");
    address out = makeAddr("out");

    function setUp() public {
        t = new Treasury(OVERLORD);
        vm.deal(payer, 10 ether);
    }

    function _pay(uint256 amt) internal {
        vm.prank(payer);
        (bool ok,) = address(t).call{value: amt}("");
        assertTrue(ok);
    }

    function test_anyone_pays_in_and_it_is_counted() public {
        vm.prank(payer);
        (bool ok,) = address(t).call{value: 1 ether}("");
        assertTrue(ok);
        assertEq(address(t).balance, 1 ether);
        assertEq(t.received(), 1 ether);
    }

    function test_only_the_overlord_redeems() public {
        _pay(1 ether);
        vm.prank(payer);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.redeem(payable(payer), 1 ether);
        vm.expectRevert(Treasury.NotOverlord.selector); // this test contract, the deployer, is not the OVERLORD either
        t.redeem(payable(out), 1);
        vm.prank(OVERLORD);
        t.redeem(payable(out), 0.4 ether);
        assertEq(out.balance, 0.4 ether);
        assertEq(address(t).balance, 0.6 ether);
        assertEq(t.redeemed(), 0.4 ether);
        assertEq(t.received() - t.redeemed(), address(t).balance);
    }

    function test_cannot_redeem_more_than_is_held() public {
        _pay(1 ether);
        vm.prank(OVERLORD);
        vm.expectRevert();
        t.redeem(payable(out), 1 ether + 1);
    }

    function test_tokens_only_the_overlord() public {
        MockUSDC usdc = new MockUSDC();
        deal(address(usdc), address(t), 5e6);
        vm.prank(payer);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.redeemToken(address(usdc), payer, 5e6);
        vm.prank(OVERLORD);
        t.redeemToken(address(usdc), out, 5e6);
        assertEq(usdc.balanceOf(out), 5e6);
    }

    function test_a_recipient_cannot_take_more_by_reentering() public {
        _pay(2 ether);
        Taker k = new Taker(t);
        vm.prank(OVERLORD);
        vm.expectRevert(); // the recipient calls redeem itself on receiving: NotOverlord, so the payment reverts
        t.redeem(payable(address(k)), 1 ether);
        assertEq(address(t).balance, 2 ether);
    }

    function test_no_way_to_change_the_overlord() public {
        assertEq(t.overlord(), OVERLORD);
        for (uint256 i; i < 4; ++i) {
            string[4] memory sigs = ["transferOwnership(address)", "setOverlord(address)", "renounceOwnership()", "owner()"];
            (bool ok,) = address(t).call(abi.encodeWithSignature(sigs[i], payer));
            assertFalse(ok);
        }
    }

    function testFuzz_books_balance(uint96 a, uint96 b) public {
        a = uint96(bound(a, 1, 5 ether));
        _pay(a);
        b = uint96(bound(b, 0, a));
        vm.prank(OVERLORD);
        t.redeem(payable(out), b);
        assertEq(t.received() - t.redeemed(), address(t).balance);
    }

    // ── handing the right on: offered by the OVERLORD, taken only by the one it was offered to ────────────────────
    function test_handover_needs_the_offer_and_the_acceptance() public {
        address daio = makeAddr("daio");
        vm.prank(payer);
        (bool ok,) = address(t).call{value: 1 ether}("");
        assertTrue(ok);

        vm.prank(daio);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.offerOverlord(daio); // no one can offer the right to themselves
        vm.prank(daio);
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord(); // nor take it without an offer

        vm.prank(OVERLORD);
        t.offerOverlord(daio);
        assertEq(t.overlord(), OVERLORD); // an offer changes nothing
        vm.prank(daio);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.redeem(payable(out), 1);
        vm.prank(OVERLORD);
        t.redeem(payable(out), 0.25 ether); // the OVERLORD still redeems while the offer stands

        vm.prank(payer);
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord(); // a third party cannot complete it
        vm.prank(daio);
        t.acceptOverlord();
        assertEq(t.overlord(), daio);
        assertEq(t.pendingOverlord(), address(0));

        vm.prank(OVERLORD);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.redeem(payable(out), 1); // the old OVERLORD has nothing left
        vm.prank(OVERLORD);
        vm.expectRevert(Treasury.NotOverlord.selector);
        t.offerOverlord(OVERLORD);
        vm.prank(daio);
        t.redeem(payable(out), 0.75 ether);
        assertEq(out.balance, 1 ether);
    }

    function test_offer_can_be_changed_or_withdrawn_before_it_is_accepted() public {
        address a = makeAddr("a");
        address b = makeAddr("b");
        vm.startPrank(OVERLORD);
        t.offerOverlord(a);
        t.offerOverlord(b); // replaces the offer to a
        vm.stopPrank();
        vm.prank(a);
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord();
        vm.prank(OVERLORD);
        t.offerOverlord(address(0)); // withdrawn
        vm.prank(b);
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord();
        assertEq(t.overlord(), OVERLORD);
    }

    function test_the_right_cannot_be_taken_by_the_zero_address() public {
        vm.prank(address(0));
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord(); // pendingOverlord is zero by default; that must not be a way in
    }

    function testFuzz_only_the_offered_address_accepts(address offered, address caller) public {
        vm.assume(offered != address(0) && caller != offered);
        vm.prank(OVERLORD);
        t.offerOverlord(offered);
        vm.prank(caller);
        vm.expectRevert(Treasury.NotOffered.selector);
        t.acceptOverlord();
        assertEq(t.overlord(), OVERLORD);
    }
}
