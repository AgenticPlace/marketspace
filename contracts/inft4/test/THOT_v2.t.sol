// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {THOT_v2} from "../src/THOT_v2.sol";
import {THOTRails} from "../src/THOTRails.sol";

/// THOT_v2 is a reference for data (THOTpaper, THOT-ANS 0.2); THOTRails are the rails it is owned, sold,
/// shared and rented on.
/// Fixture hashes use keccak256: sha256 is a precompile call and would consume a pending vm.prank.
contract THOTv2Test is Test {
    address internal admin = address(0xAD);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal carol = address(0xCA201);
    address internal pillar = address(0x9111A2);
    address internal attester = address(0xA77E57);

    THOT_v2 internal thot;
    THOTRails internal rails;

    function setUp() public {
        vm.warp(1_800_000_000);
        thot = new THOT_v2("THOT", "THOT", admin);
        rails = new THOTRails(address(thot));
        vm.startPrank(admin);
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        thot.grantRole(thot.ATTESTER_ROLE(), attester);
        vm.stopPrank();
    }

    function _a(bytes32 hash, THOT_v2.Kind kind, uint256 parentId, uint256 runId, bool bound)
        internal
        pure
        returns (THOT_v2.Anchor memory)
    {
        return THOT_v2.Anchor({hash: hash, kind: kind, dim: kind == THOT_v2.Kind.DATASET ? 4096 : 0, bound: bound,
            parentId: parentId, runId: runId, provenance: bytes32(0), node: address(0), locator: "ar://example"});
    }

    function _mine(address who, bytes32 hash) internal returns (uint256 id) {
        vm.prank(who);
        id = thot.anchor(_a(hash, THOT_v2.Kind.DATASET, 0, 0, false));
    }

    // ───────────── the reference ─────────────

    function test_anyone_anchors_their_own_thot() public {
        uint256 id = _mine(alice, keccak256("the bytes"));
        assertEq(thot.ownerOf(id), alice);
        THOT_v2.Reference memory r = thot.referenceOf(id);
        assertEq(r.hash, keccak256("the bytes"), "the identity hash, as supplied (sha256 of the bytes in production)");
        assertEq(r.author, alice); assertEq(r.pillar, alice);
        assertEq(r.dim, 4096);
        assertEq(thot.hashIndex(keccak256("the bytes")), id);
        assertEq(uint8(thot.permanenceOf(id)), uint8(THOT_v2.Permanence.REFERENCED));
    }

    function test_a_pillar_anchors_for_an_author_and_others_cannot() public {
        vm.prank(pillar);
        uint256 id = thot.commit(bob, _a(keccak256("x"), THOT_v2.Kind.DATASET, 0, 0, false));
        assertEq(thot.ownerOf(id), bob);
        assertEq(thot.referenceOf(id).pillar, pillar);
        vm.prank(alice);
        vm.expectRevert();
        thot.commit(bob, _a(keccak256("y"), THOT_v2.Kind.DATASET, 0, 0, false));
    }

    function test_anchoring_is_idempotent() public {
        uint256 a = _mine(alice, keccak256("same"));
        uint256 b = _mine(alice, keccak256("same"));
        assertEq(a, b);
        assertEq(thot.balanceOf(alice), 1);
    }

    function test_lineage_dataset_run_checkpoint_inft() public {
        uint256 dataset = _mine(alice, keccak256("dataset"));
        vm.startPrank(alice);
        uint256 run = thot.anchor(_a(keccak256("run manifest"), THOT_v2.Kind.RUN_MANIFEST, dataset, 0, false));
        uint256 checkpoint = thot.anchor(_a(keccak256("weights"), THOT_v2.Kind.CHECKPOINT, dataset, run, false));
        uint256 descriptor = thot.anchor(_a(keccak256("inft descriptor"), THOT_v2.Kind.INFT_DESCRIPTOR, checkpoint, 0, false));
        vm.stopPrank();
        THOT_v2.Reference memory r = thot.referenceOf(checkpoint);
        assertEq(r.parentId, dataset); assertEq(r.runId, run);
        assertEq(thot.referenceOf(descriptor).parentId, checkpoint);
    }

    function test_a_run_must_be_a_run_manifest_and_parents_must_exist() public {
        uint256 dataset = _mine(alice, keccak256("dataset"));
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.RunIsNotAManifest.selector, dataset));
        thot.anchor(_a(keccak256("w"), THOT_v2.Kind.CHECKPOINT, dataset, dataset, false));
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.UnknownThot.selector, uint256(42)));
        thot.anchor(_a(keccak256("w"), THOT_v2.Kind.CHECKPOINT, 42, 0, false));
        vm.stopPrank();
    }

    function test_bound_never_moves_tradeable_does() public {
        vm.prank(alice);
        uint256 bound = thot.anchor(_a(keccak256("core memory"), THOT_v2.Kind.DATASET, 0, 0, true));
        uint256 free = _mine(alice, keccak256("dataset for sale"));
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.Bound.selector, bound));
        thot.transferFrom(alice, bob, bound);
        thot.transferFrom(alice, bob, free);
        vm.stopPrank();
        assertEq(thot.ownerOf(free), bob);
    }

    function test_the_locator_cannot_break_the_metadata() public {
        THOT_v2.Anchor memory a = _a(keccak256("q"), THOT_v2.Kind.DATASET, 0, 0, false);
        a.locator = 'ipfs://x","evil":"1';
        vm.prank(alice);
        vm.expectRevert(THOT_v2.BadLocator.selector);
        thot.anchor(a);
    }

    function test_token_uri_is_derived() public {
        uint256 id = _mine(alice, keccak256("the bytes"));
        string memory uri = thot.tokenURI(id);
        assertGt(bytes(uri).length, 100);
        assertTrue(_contains(uri, '"kind":"dataset"'));
        assertTrue(_contains(uri, '"permanence":"referenced"'));
        assertTrue(_contains(uri, '"name":"thot:0x'));
    }

    // ───────────── permanence: derived from evidence ─────────────

    function test_permanence_rises_with_evidence_only() public {
        uint256 id = _mine(alice, keccak256("p"));
        vm.prank(attester);
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.NothingAnchoredYet.selector, id));
        thot.recordAttestation(id, keccak256("verified"));

        vm.prank(alice); thot.recordCommit(id, keccak256("commit tx"));
        assertEq(uint8(thot.permanenceOf(id)), uint8(THOT_v2.Permanence.COMMITTED));
        vm.prank(pillar); thot.recordStorage(id, keccak256("data tx"));
        assertEq(uint8(thot.permanenceOf(id)), uint8(THOT_v2.Permanence.STORED));
        vm.prank(attester); thot.recordAttestation(id, keccak256("verified"));
        assertEq(uint8(thot.permanenceOf(id)), uint8(THOT_v2.Permanence.ATTESTED));

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.AlreadyRecorded.selector, id));
        thot.recordCommit(id, keccak256("another"));
    }

    function test_only_owner_or_pillar_records_evidence_only_attesters_attest() public {
        uint256 id = _mine(alice, keccak256("e"));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(THOT_v2.NotOwnerOrPillar.selector, bob));
        thot.recordCommit(id, keccak256("c"));
        vm.prank(alice); thot.recordCommit(id, keccak256("c"));
        vm.prank(alice);
        vm.expectRevert();
        thot.recordAttestation(id, keccak256("self-attested"));
    }

    // ───────────── rails: share ─────────────

    function test_share_until_a_time_and_lapse_on_sale() public {
        uint256 id = _mine(alice, keccak256("shared"));
        vm.prank(alice); rails.grantAccess(id, carol, uint64(block.timestamp + 1 days));
        assertTrue(rails.hasAccess(id, carol));
        assertTrue(rails.hasAccess(id, alice), "the owner always has access");
        assertFalse(rails.hasAccess(id, bob));
        vm.warp(block.timestamp + 1 days + 1);
        assertFalse(rails.hasAccess(id, carol), "expired");

        vm.prank(alice); rails.grantAccess(id, carol, uint64(block.timestamp + 1 days));
        vm.prank(alice); thot.transferFrom(alice, bob, id);
        assertFalse(rails.hasAccess(id, carol), "a new owner starts clean");
    }

    // ───────────── rails: rent ─────────────

    function test_rent_on_terms() public {
        uint256 id = _mine(alice, keccak256("rentable"));
        vm.prank(alice); rails.setTerms(id, 0.01 ether, 30);
        vm.deal(bob, 1 ether);
        vm.prank(bob); rails.rent{value: 0.07 ether}(id, 7);
        assertEq(rails.userOf(id), bob);
        assertTrue(rails.hasAccess(id, bob));
        assertEq(rails.proceeds(alice), 0.07 ether);

        vm.deal(carol, 1 ether);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.AlreadyRented.selector, id, bob));
        rails.rent{value: 0.01 ether}(id, 1);

        vm.warp(block.timestamp + 7 days + 1);
        assertEq(rails.userOf(id), address(0));
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.WrongPayment.selector, 0.02 ether, 0.01 ether));
        rails.rent{value: 0.02 ether}(id, 1);
    }

    function test_a_rental_and_its_terms_lapse_when_the_thot_changes_hands() public {
        uint256 id = _mine(alice, keccak256("r"));
        vm.prank(alice); rails.setUser(id, carol, uint64(block.timestamp + 10 days));
        vm.prank(alice); rails.setTerms(id, 1 ether, 3);
        vm.prank(alice); thot.transferFrom(alice, bob, id);
        assertEq(rails.userOf(id), address(0));
        (uint128 price,) = rails.terms(id);
        assertEq(price, 0);
        vm.deal(carol, 5 ether);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.NotForRent.selector, id));
        rails.rent{value: 1 ether}(id, 1);
    }

    // ───────────── rails: sell ─────────────

    function test_sell_with_the_authors_royalty() public {
        uint256 id = _mine(alice, keccak256("for sale"));
        vm.prank(alice); rails.setRoyalty(id, 500);   // 5%
        vm.prank(alice); thot.transferFrom(alice, bob, id);   // bob owns it now; alice is still the author

        vm.startPrank(bob);
        thot.approve(address(rails), id);
        rails.list(id, 1 ether);
        vm.stopPrank();
        vm.deal(carol, 2 ether);
        vm.prank(carol); rails.buy{value: 1 ether}(id);

        assertEq(thot.ownerOf(id), carol);
        assertEq(rails.proceeds(alice), 0.05 ether, "the author's royalty");
        assertEq(rails.proceeds(bob), 0.95 ether, "the seller's share");
        uint256 before = bob.balance;
        vm.prank(bob); rails.withdraw();
        assertEq(bob.balance - before, 0.95 ether);
        assertEq(rails.priceOf(id), 0, "the listing is gone");
    }

    function test_royalty_is_the_authors_once() public {
        uint256 id = _mine(alice, keccak256("roy"));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.NotAuthor.selector, bob));
        rails.setRoyalty(id, 100);
        vm.prank(alice); rails.setRoyalty(id, 100);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.RoyaltyAlreadySet.selector, id));
        rails.setRoyalty(id, 900);
    }

    function test_bound_thot_cannot_be_listed_but_can_be_rented_and_shared() public {
        vm.prank(alice);
        uint256 id = thot.anchor(_a(keccak256("bound"), THOT_v2.Kind.DATASET, 0, 0, true));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.BoundThot.selector, id));
        rails.list(id, 1 ether);
        vm.prank(alice); rails.grantAccess(id, carol, uint64(block.timestamp + 1 days));
        vm.prank(alice); rails.setUser(id, bob, uint64(block.timestamp + 1 days));
        assertTrue(rails.hasAccess(id, carol));
        assertTrue(rails.hasAccess(id, bob));
    }

    function test_a_listing_lapses_when_the_thot_changes_hands() public {
        uint256 id = _mine(alice, keccak256("l"));
        vm.startPrank(alice);
        thot.approve(address(rails), id);
        rails.list(id, 1 ether);
        thot.transferFrom(alice, bob, id);
        vm.stopPrank();
        vm.deal(carol, 1 ether);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(THOTRails.NotForSale.selector, id));
        rails.buy{value: 1 ether}(id);
    }

    function test_nothing_to_withdraw() public {
        vm.prank(bob);
        vm.expectRevert(THOTRails.NothingToWithdraw.selector);
        rails.withdraw();
    }

    function _contains(string memory hay, string memory needle) internal pure returns (bool) {
        bytes memory h = bytes(hay); bytes memory n = bytes(needle);
        if (n.length > h.length) return false;
        for (uint256 i; i <= h.length - n.length; ++i) {
            bool ok = true;
            for (uint256 j; j < n.length; ++j) if (h[i + j] != n[j]) { ok = false; break; }
            if (ok) return true;
        }
        return false;
    }
}
