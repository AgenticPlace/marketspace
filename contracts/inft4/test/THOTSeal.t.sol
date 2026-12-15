// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {THOT_v3} from "../src/THOT_v3.sol";
import {THOTSeal} from "../src/THOTSeal.sol";

contract THOTSealTest is Test {
    THOT_v3 t; THOTSeal s;
    uint256 constant FEE = 161803398874989; // the φ fee on 0.001 of gas
    address owner = address(0xAD); address platform = address(0x9A); address author = address(0xA1); address bob = address(0xB0B); address eve = address(0xE7E);
    uint256 constant OK = 0x0A11CE; uint256 constant OK2 = 0x0B0B;
    bytes KEY = abi.encode("bob reading key"); bytes ENV = abi.encode("content key sealed to bob");
    uint256 id;

    function setUp() public {
        vm.warp(1_800_000_000);
        t = new THOT_v3("THOT", "THOT", owner, platform, 10 gwei); s = new THOTSeal(address(t), owner, vm.addr(OK));
        THOT_v3.Anchor memory a; a.hash = sha256("the ciphertext"); a.bps = 500; a.fixedWei = 0.01 ether; a.guard = address(s); a.locator = "ar://cipher";
        vm.startPrank(author); id = t.anchor(author, a); t.approve(address(s), id);
        s.seal(id, a.hash, keccak256("salted"), keccak256("scheme"), "ar://cipher", abi.encode("sealed to author")); vm.stopPrank();
        vm.prank(bob); s.setReadingKey(KEY); vm.deal(bob, 10 ether); vm.deal(author, 10 ether);
    }
    function _offer(uint256 v) internal returns (uint256 o) { vm.prank(bob); o = s.offer{value: v}(id, uint40(block.timestamp + 1 days)); }
    function _proof(uint256 pk, address to, uint256 o) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(pk, s.deliveryDigest(id, 1, author, to, keccak256(KEY), keccak256(ENV), o)); return abi.encodePacked(r, ss, v);
    }

    function test_a_sealed_thot_moves_only_with_its_key() public {
        vm.startPrank(author); // paying directly would open a move that nobody can make, and strand the THOT
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.Guarded.selector, id, address(s))); t.payRoyalty{value: 0.01 ether}(id, 0);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.Guarded.selector, id, address(s))); t.transferFrom(author, bob, id);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.Guarded.selector, id, address(s))); t.setPrice(id, 1 ether);
    }
    function test_sale_moves_payment_royalty_key_and_token_together() public {
        uint256 o = _offer(1 ether); bytes memory p = _proof(OK, bob, o); vm.prank(author); s.fill(o, ENV, p);
        assertEq(t.ownerOf(id), bob); assertEq(s.sealedKeyOf(id, 1, bob), ENV); assertTrue(s.holderCanRead(id)); assertTrue(t.locked(id));
        assertEq(t.balanceDue(author), 0.05 ether); assertEq(t.balanceDue(platform), FEE); assertEq(s.balanceDue(author), 0.95 ether - FEE, "the holder sends the transaction and bears the fee");
        assertEq(address(s).balance, s.balanceDue(author));
        vm.prank(author); vm.expectRevert(); s.fill(o, ENV, p);
    }
    function test_no_key_no_sale() public {
        uint256 o = _offer(1 ether); bytes memory bad = _proof(OK2, bob, o); bytes memory other = _proof(OK, eve, o); bytes memory good = _proof(OK, bob, o);
        vm.startPrank(author);
        vm.expectRevert(THOTSeal.BadDeliveryProof.selector); s.fill(o, ENV, bad);
        vm.expectRevert(THOTSeal.BadDeliveryProof.selector); s.fill(o, ENV, other);
        vm.expectRevert(THOTSeal.BadDeliveryProof.selector); s.fill(o, abi.encode("another key, not the checked one"), good);
        vm.stopPrank(); vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THOTSeal.NotHolder.selector, eve)); s.fill(o, ENV, good);
    }
    function test_the_buyer_cannot_take_the_key_and_the_money() public {
        uint256 o = _offer(1 ether); vm.expectRevert(abi.encodeWithSelector(THOTSeal.OfferStillOpen.selector, o)); s.expire(o);
        vm.warp(block.timestamp + 1 days + 1); bytes memory p = _proof(OK, bob, o);
        vm.prank(author); vm.expectRevert(abi.encodeWithSelector(THOTSeal.NoOffer.selector, o)); s.fill(o, ENV, p);
        s.expire(o); assertEq(s.balanceDue(bob), 1 ether); vm.expectRevert(); s.expire(o);
        vm.prank(bob); s.withdraw(payable(bob)); assertEq(bob.balance, 10 ether);
    }
    function test_an_offer_keeps_its_oracle_and_version() public {
        uint256 o = _offer(1 ether); bytes memory p = _proof(OK, bob, o); bytes memory q = _proof(OK2, bob, o);
        address next = vm.addr(OK2); vm.prank(owner); s.setOracle(next);
        vm.prank(author); vm.expectRevert(THOTSeal.BadDeliveryProof.selector); s.fill(o, ENV, q);
        uint256 snap = vm.snapshot(); vm.prank(author); s.fill(o, ENV, p); assertEq(t.ownerOf(id), bob); vm.revertTo(snap);
        vm.startPrank(author); s.seal(id, keccak256("c2"), keccak256("p2"), keccak256("scheme"), "ar://2", ENV);
        vm.expectRevert(abi.encodeWithSelector(THOTSeal.OfferOutdated.selector, o)); s.fill(o, ENV, p); assertEq(s.versionCount(id), 2); assertEq(s.fieldAt(id, 1).locator, "ar://cipher");
    }
    function test_give_and_share() public {
        bytes memory p = _proof(OK, bob, 0); vm.startPrank(author);
        s.share(id, bob, ENV); assertEq(t.ownerOf(id), author);
        vm.expectRevert(abi.encodeWithSelector(THOTSeal.NoReadingKey.selector, eve)); s.share(id, eve, ENV);
        vm.expectRevert(abi.encodeWithSelector(THOTSeal.WrongPayment.selector, 0, 0.01 ether + FEE)); s.give(id, bob, ENV, p);
        uint256 had = author.balance; s.give{value: 1 ether}(id, bob, ENV, p); assertEq(author.balance, had - 0.01 ether - FEE, "the rest came back"); assertEq(t.ownerOf(id), bob); assertEq(address(s).balance, 0);
        vm.expectRevert(abi.encodeWithSelector(THOTSeal.NotHolder.selector, author)); s.seal(id, keccak256("c"), keccak256("p"), keccak256("x"), "ar://x", ENV);
    }
    function test_the_owner_can_only_choose_the_oracle() public {
        vm.prank(eve); vm.expectRevert(); s.setOracle(eve);
        vm.startPrank(owner); s.setOracle(address(0)); s.renounceOwnership(); vm.stopPrank();
        vm.prank(bob); vm.expectRevert(THOTSeal.NoOracle.selector); s.offer{value: 1 ether}(id, uint40(block.timestamp + 1 days));
    }
    function test_offers_are_bounded() public {
        vm.startPrank(bob); vm.expectRevert(); s.offer{value: 1}(id, uint40(block.timestamp + 10)); vm.expectRevert(); s.offer{value: 1}(id, uint40(block.timestamp + 31 days));
        vm.expectRevert(abi.encodeWithSelector(THOTSeal.NotSealed.selector, 5)); s.offer{value: 1}(5, uint40(block.timestamp + 1 days)); vm.stopPrank();
        uint256 o = _offer(0.001 ether); bytes memory p = _proof(OK, bob, o); vm.prank(author); vm.expectRevert(); s.fill(o, ENV, p);
    }
}
