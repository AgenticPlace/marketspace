// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {THOT_v3} from "../src/THOT_v3.sol";
import {THlNK} from "../src/THlNK.sol";
import {THOTRails} from "../src/THOTRails.sol";

contract THlNKTest is Test {
    THOT_v3 t; THlNK k;
    uint256 constant FEE = 161803398874989; // the φ fee on 0.001 of gas
    address platform = address(0x9A); address a1 = address(0xA1); address a2 = address(0xA2); address cur = address(0xC0); address bob = address(0xB0B); address eve = address(0xE7E);
    uint256 x; uint256 y; uint256 z;
    function setUp() public {
        t = new THOT_v3("THOT", "THOT", address(this), platform, 10 gwei); k = new THlNK(address(t));
        address[5] memory w = [a1, a2, cur, bob, eve]; for (uint256 i; i < 5; ++i) vm.deal(w[i], 1000 ether);
        x = _thot(a1, "x", 0.01 ether, 500, THOT_v3.Policy.ROYAL); y = _thot(a2, "y", 0, 1000, THOT_v3.Policy.ROYAL); z = _thot(a1, "z", 0, 0, THOT_v3.Policy.BOUND);
    }
    function _thot(address who, string memory s, uint96 f, uint16 b, THOT_v3.Policy p) internal returns (uint256) {
        THOT_v3.Anchor memory a; a.hash = keccak256(bytes(s)); a.fixedWei = f; a.bps = b; a.policy = p; vm.prank(who); return t.anchor(who, a);
    }
    function _ids(uint256 a, uint256 b) internal pure returns (uint256[] memory r) { r = new uint256[](2); (r[0], r[1]) = (a, b); }
    function _make() internal returns (uint256 id) { uint256[] memory l = _ids(x, y); vm.prank(cur); id = k.create(cur, "rates and rain", 0, 200, l); }

    function test_collect_by_reference_and_link() public {
        uint256 id = _make(); assertEq(t.ownerOf(x), a1, "the THOT stays with its holder"); assertEq(k.thotsOf(id).length, 2); assertTrue(k.locked(id));
        uint256[] memory one = new uint256[](1); one[0] = z; vm.prank(cur); k.collect(id, one); // a bound THOT can be collected
        THlNK.Link[] memory l = new THlNK.Link[](2); l[0] = THlNK.Link(0, 1, THlNK.Relation.CAUSAL, 9000); l[1] = THlNK.Link(1, 2, THlNK.Relation.COMPOSITE, 10_000);
        vm.prank(cur); k.link(id, l); assertEq(k.linkCount(id), 2); assertEq(uint8(k.linkAt(id, 0).relation), uint8(THlNK.Relation.CAUSAL));
        vm.startPrank(cur); vm.expectRevert(abi.encodeWithSelector(THlNK.AlreadyCollected.selector, z)); k.collect(id, one);
        one[0] = 77; vm.expectRevert(); k.collect(id, one);
        l[0] = THlNK.Link(0, 3, THlNK.Relation.CAUSAL, 1); vm.expectRevert(THlNK.BadLink.selector); k.link(id, l);
        l[0] = THlNK.Link(1, 1, THlNK.Relation.CAUSAL, 1); vm.expectRevert(THlNK.BadLink.selector); k.link(id, l); vm.stopPrank();
        vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THlNK.NotHolder.selector, eve)); k.link(id, l);
    }
    function test_selling_it_pays_every_author_by_their_own_terms() public {
        uint256 id = _make(); vm.prank(cur); k.setPrice(id, 10 ether); bytes32 st = k.stateOf(id); vm.prank(bob); k.buy{value: 10 ether + FEE}(id, st, 10 ether);
        assertEq(k.ownerOf(id), bob); assertEq(k.balanceDue(a1), 0.25 ether, "5% of half"); assertEq(k.balanceDue(a2), 0.5 ether, "10% of half");
        assertEq(k.balanceDue(platform), FEE); assertEq(k.balanceDue(cur), 10 ether - 0.25 ether - 0.5 ether, "seller and curator are one here");
        vm.prank(bob); k.setPrice(id, 20 ether); vm.prank(eve); k.buy{value: 20 ether + FEE}(id, st, 20 ether); assertEq(k.balanceDue(a2), 1.5 ether, "and again on the resale");
        assertEq(address(k).balance, k.balanceDue(a1) + k.balanceDue(a2) + k.balanceDue(platform) + k.balanceDue(cur) + k.balanceDue(bob));
    }
    function test_it_does_not_move_unpaid_and_one_payment_is_one_move() public {
        uint256 id = _make(); vm.startPrank(cur); vm.expectRevert(abi.encodeWithSelector(THlNK.RoyaltyNotPaid.selector, id)); k.transferFrom(cur, bob, id);
        (uint256 s, uint256 c, uint256 p) = k.royaltyDue(id, 0); assertEq(s, 0.01 ether); assertEq(c, 0); assertEq(p, FEE);
        vm.expectRevert(abi.encodeWithSelector(THlNK.WrongPayment.selector, 0, s + p)); k.payRoyalty(id, 0);
        k.payRoyalty{value: s + p}(id, 0); k.transferFrom(cur, bob, id); vm.stopPrank();
        vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THlNK.RoyaltyNotPaid.selector, id)); k.transferFrom(bob, eve, id);
    }
    function test_thots_inside_change_hands_with_it() public {
        uint256 id = _make(); vm.prank(a1); t.setPrice(x, 1 ether);
        vm.prank(cur); k.buyIn{value: 1 ether + FEE}(id, x, 1 ether); assertEq(t.ownerOf(x), address(k)); assertEq(k.heldCount(id), 1);
        uint256 w = _thot(cur, "w", 0, 0, THOT_v3.Policy.ROYAL); vm.startPrank(cur); t.approve(address(k), w); k.putIn{value: FEE}(id, w); assertEq(k.heldCount(id), 2); assertEq(k.thotsOf(id).length, 3);
        k.setPrice(id, 3 ether); vm.stopPrank(); bytes32 st = k.stateOf(id); vm.prank(bob); k.buy{value: 3 ether + FEE}(id, st, 3 ether);
        vm.prank(cur); vm.expectRevert(abi.encodeWithSelector(THlNK.NotHolder.selector, cur)); k.takeOut(id, x, cur);
        vm.prank(bob); k.takeOut{value: 0.01 ether + FEE}(id, x, bob); assertEq(t.ownerOf(x), bob); assertEq(k.heldCount(id), 1); assertTrue(k.collects(id, x), "still collected");
        assertEq(k.balanceDue(a1), 0.05 ether, "paid for the THOT inside too");
    }
    function test_contents_cannot_change_under_a_buyer() public {
        uint256 id = _make(); vm.prank(a1); t.setPrice(x, 1 ether); vm.startPrank(cur); k.buyIn{value: 1 ether + FEE}(id, x, 1 ether); k.setPrice(id, 2 ether); bytes32 seen = k.stateOf(id);
        k.takeOut{value: 0.01 ether + FEE}(id, x, cur); vm.stopPrank(); bytes32 now_ = k.stateOf(id);
        vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THlNK.StateChanged.selector, id, now_)); k.buy{value: 2 ether + FEE}(id, seen, 2 ether);
    }
    function test_nobody_takes_what_is_not_theirs() public {
        uint256 id = _make(); uint256 other = 2; uint256[] memory none; vm.prank(eve); k.create(eve, "eve", 0, 0, none);
        vm.prank(a1); t.setPrice(x, 1 ether); vm.prank(cur); k.buyIn{value: 1 ether + FEE}(id, x, 1 ether);
        vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THlNK.NotInside.selector, x)); k.takeOut{value: 0.01 ether + FEE}(other, x, eve);
        vm.prank(a2); t.approve(address(k), y); vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THlNK.NotAllowed.selector, eve)); k.putIn{value: FEE}(other, y);
        THOT_v3.Anchor memory a; a.hash = keccak256("stray"); vm.prank(eve); vm.expectRevert(); t.anchor(address(k), a);
        vm.prank(cur); vm.expectRevert(); k.setPrice(id, 1000);
        vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THlNK.RoyaltyTooHigh.selector, 1001)); k.create(eve, "e", 0, 1001, none);
        vm.prank(eve); vm.expectRevert(THlNK.BadTitle.selector); k.create(eve, 'a"b', 0, 0, none);
    }
    function test_access_to_a_thlnk_can_be_rented() public {
        uint256 id = _make(); THOTRails r = new THOTRails(address(k)); vm.prank(cur); r.setTerms(id, 0.1 ether, 30); vm.prank(bob); r.rent{value: 0.1 ether}(id, 1); assertTrue(r.hasAccess(id, bob));
    }
    /// the costliest case: 64 THOTs by 64 authors, all first-time payees
    function test_a_full_thlnk_still_sells() public {
        uint256[] memory l = new uint256[](64); for (uint256 i; i < 64; ++i) l[i] = _thot(address(uint160(0x10000 + i)), vm.toString(i), 1000, 2500, THOT_v3.Policy.ROYAL);
        vm.prank(cur); uint256 id = k.create(cur, "full", 0, 1000, l); uint256[] memory one = new uint256[](1); one[0] = x; vm.prank(cur); vm.expectRevert(abi.encodeWithSelector(THlNK.Full.selector, id)); k.collect(id, one);
        vm.prank(cur); k.setPrice(id, 1 ether); bytes32 st = k.stateOf(id); vm.prank(bob); uint256 g = gasleft(); k.buy{value: 2 ether}(id, st, 1 ether); g -= gasleft(); emit log_named_uint("gas, 64 authors", g); assertLt(g, 6_000_000);
        assertEq(k.balanceDue(platform), 1618033988749894, "0.024 of gas: one place up"); assertEq(bob.balance, 999 ether - 1618033988749894, "the rest came back");
    }
    function testFuzz_every_wei_is_owed(uint96 price, uint96 f1, uint16 b1, uint16 cb, uint96 cf) public {
        uint256 p = _thot(a1, "p", uint96(bound(f1, 0, 1 ether)), uint16(bound(b1, 0, 2500)), THOT_v3.Policy.OPEN); uint256[] memory l = new uint256[](3); (l[0], l[1], l[2]) = (p, y, x);
        vm.prank(cur); uint256 id = k.create(cur, "f", uint96(bound(cf, 0, 1 ether)), uint16(bound(cb, 0, 1000)), l); uint256 v = bound(price, 5 ether, 500 ether); vm.prank(cur); k.setPrice(id, v);
        bytes32 st = k.stateOf(id); vm.prank(bob); k.buy{value: v + FEE}(id, st, v); assertEq(address(k).balance, v + FEE); assertEq(v + FEE, k.balanceDue(a1) + k.balanceDue(a2) + k.balanceDue(cur) + k.balanceDue(platform));
    }
}
