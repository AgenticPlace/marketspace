// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {THOT_v3} from "../src/THOT_v3.sol";

contract Rejects { receive() external payable { revert("no"); } function go(THOT_v3 t, uint256 id) external { t.setPrice(id, 1 ether); } function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return this.onERC721Received.selector; } }

/// @dev On receipt, tries to pass the token straight on without paying.
contract Forwards {
    function buy(THOT_v3 t, uint256 id) external payable { t.buy{value: msg.value}(id, 1 ether); }
    function onERC721Received(address, address, uint256 id, bytes calldata) external returns (bytes4) {
        THOT_v3(msg.sender).transferFrom(address(this), address(0xdead), id);
        return this.onERC721Received.selector;
    }
}

contract THOT_v3Test is Test {
    THOT_v3 t;
    address admin = address(0xAD);
    address platform = address(0x9A);
    address author = address(0xA1);
    address bob = address(0xB0B);
    address eve = address(0xE7E);
    address pillar = address(0x9111A2);
    uint256 constant FEE = 161803398874989; // the φ fee on 0.001 of gas

    function setUp() public {
        t = new THOT_v3("THOT", "THOT", admin, platform, 10 gwei);
        bytes32 role = t.PILLAR_ROLE(); bytes32 att = t.ATTESTER_ROLE();
        vm.startPrank(admin); t.grantRole(role, pillar); t.grantRole(att, eve); vm.stopPrank();
        vm.deal(bob, 100 ether); vm.deal(author, 100 ether); vm.deal(eve, 100 ether);
    }

    function _a(string memory s) internal pure returns (THOT_v3.Anchor memory a) {
        a.hash = sha256(bytes(s)); a.fixedWei = 0.001 ether; a.bps = 500; a.locator = "ar://first";
    }
    function _mint(string memory s) internal returns (uint256 id) { THOT_v3.Anchor memory a = _a(s); vm.prank(author); id = t.anchor(author, a); }
    function _due(uint256 id, uint256 p) internal view returns (uint256) { (uint256 x, uint256 y) = t.royaltyDue(id, p); return x + y; }

    // the array
    function test_the_original_arrays() public {
        uint32[4][5] memory s = [[uint32(8), 0, 0, 0], [uint32(8), 8, 0, 0], [uint32(8), 8, 8, 0], [uint32(768), 0, 0, 0], [uint32(32), 4096, 0, 0]];
        uint256[5] memory cells = [uint256(8), 64, 512, 768, 131072];
        for (uint256 i; i < 5; ++i) {
            THOT_v3.Anchor memory a = _a(vm.toString(i)); a.element = THOT_v3.Element.F32; a.shape = s[i];
            vm.prank(author); uint256 id = t.anchor(author, a);
            assertEq(t.cellsOf(id), cells[i]);
            assertEq(t.referenceOf(id).shape[0], s[i][0]);
        }
    }
    function test_bad_arrays_are_refused() public {
        THOT_v3.Anchor memory a = _a("x"); a.element = THOT_v3.Element.F16;
        vm.startPrank(author);
        vm.expectRevert(THOT_v3.BadShape.selector); t.anchor(author, a);            // an element, no array
        a.shape = [uint32(8), 0, 8, 0]; vm.expectRevert(THOT_v3.BadShape.selector); t.anchor(author, a); // a gap
        a.shape = [uint32(8), 7, 0, 0]; vm.expectRevert(THOT_v3.BadShape.selector); t.anchor(author, a); // not THOT8
        a.shape = [uint32(8), 0, 0, 0]; a.element = THOT_v3.Element.NONE; vm.expectRevert(THOT_v3.BadShape.selector); t.anchor(author, a);
    }
    function test_an_embedding_names_its_model() public {
        THOT_v3.Anchor memory a = _a("x"); a.vectorRoot = keccak256("v");
        vm.startPrank(author); vm.expectRevert(THOT_v3.BadEmbedding.selector); t.anchor(author, a);
        a.modelId = keccak256("m1"); uint256 one = t.anchor(author, a);
        a.modelId = keccak256("m2"); assertTrue(t.anchor(author, a) != one, "another model, another THOT");
    }

    // identity and lineage
    function test_anchor_to_a_holder_and_never_twice() public {
        THOT_v3.Anchor memory a = _a("x"); bytes32 h = a.hash; vm.startPrank(author); uint256 id = t.anchor(bob, a);
        assertEq(t.ownerOf(id), bob); assertEq(t.authorOf(id), author); assertEq(t.rootOf(id), h); assertEq(t.hashIndex(h), id);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.AlreadyAnchored.selector, id)); t.anchor(author, a);
    }
    function test_a_pillar_cannot_take_an_authors_id() public {
        THOT_v3.Anchor memory a = _a("x"); a.bps = 0; a.fixedWei = 0;
        vm.prank(pillar); uint256 p = t.commit(author, author, a);
        assertTrue(_mint("x") != p); assertEq(t.referenceOf(p).pillar, pillar);
        vm.prank(bob); vm.expectRevert(); t.commit(author, author, a);
    }
    function test_lineage() public {
        THOT_v3.Anchor memory r = _a("run"); r.kind = THOT_v3.Kind.RUN_MANIFEST; uint256 data = _mint("data");
        THOT_v3.Anchor memory c = _a("ckpt");
        vm.startPrank(author); uint256 run = t.anchor(author, r); c.parentId = data; c.runId = run; t.anchor(author, c);
        c.hash = keccak256("bad"); c.runId = data; vm.expectRevert(abi.encodeWithSelector(THOT_v3.RunIsNotAManifest.selector, data)); t.anchor(author, c);
        c.runId = 0; c.parentId = 7; vm.expectRevert(abi.encodeWithSelector(THOT_v3.UnknownThot.selector, 7)); t.anchor(author, c);
    }

    // soulbound until the royalty is paid
    function test_royal_is_the_default_and_does_not_move_unpaid() public {
        uint256 id = _mint("x"); assertTrue(t.locked(id));
        vm.prank(author); t.approve(eve, id);
        vm.prank(author); vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotPaid.selector, id)); t.transferFrom(author, bob, id);
        vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotPaid.selector, id)); t.safeTransferFrom(author, bob, id);
    }
    function test_paying_buys_one_move() public {
        uint256 id = _mint("x"); uint256 due = _due(id, 0); assertEq(due, 0.001 ether + FEE);
        vm.startPrank(author); t.payRoyalty{value: due}(id, 0); assertFalse(t.locked(id));
        t.transferFrom(author, bob, id); vm.stopPrank();
        assertTrue(t.locked(id)); vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotPaid.selector, id)); t.transferFrom(bob, eve, id);
    }
    function test_only_the_payer_spends_the_move() public {
        uint256 id = _mint("x"); uint256 due = _due(id, 0);
        vm.prank(author); t.setApprovalForAll(eve, true);
        vm.prank(eve); t.payRoyalty{value: due}(id, 0);
        vm.prank(author); vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotPaid.selector, id)); t.transferFrom(author, bob, id);
        vm.prank(author); t.payRoyalty{value: due}(id, 0);   // the holder is never stuck behind an operator
        vm.prank(author); t.transferFrom(author, bob, id);
    }
    function test_buy_splits_the_price() public {
        uint256 id = _mint("x"); vm.prank(author); t.setPrice(id, 10 ether);
        vm.prank(bob); t.buy{value: 10 ether + FEE}(id, 10 ether);
        assertEq(t.ownerOf(id), bob); assertEq(t.priceOf(id), 0); assertTrue(t.locked(id));
        assertEq(t.balanceDue(platform), FEE, "on top of the price, whatever the price"); assertEq(t.balanceDue(author), 10 ether);
        vm.prank(bob); t.setPrice(id, 20 ether); vm.prank(eve); t.buy{value: 20 ether + FEE}(id, 20 ether);
        assertEq(t.balanceDue(bob), 19 ether); assertEq(t.balanceDue(platform), 2 * FEE); assertEq(address(t).balance, 30 ether + 2 * FEE);
    }
    function test_buy_takes_the_exact_price_only() public {
        uint256 id = _mint("x"); vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THOT_v3.NotForSale.selector, id)); t.buy(id, 1);
        vm.prank(author); t.setPrice(id, 1 ether);
        vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THOT_v3.WrongPayment.selector, 1 ether, 1 ether + FEE)); t.buy{value: 1 ether}(id, 1 ether);
        vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THOT_v3.PriceChanged.selector, id, 1 ether)); t.buy{value: 1 ether + FEE}(id, 0.5 ether);
        vm.prank(author); vm.expectRevert(); t.setPrice(id, 1000);   // below the fixed royalty
        vm.prank(bob); vm.expectRevert(); t.setPrice(id, 1 ether);
    }
    function test_a_receiver_cannot_pass_it_on_unpaid() public {
        uint256 id = _mint("x"); vm.prank(author); t.setPrice(id, 1 ether); Forwards f = new Forwards(); vm.deal(address(this), 2 ether);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotPaid.selector, id)); f.buy{value: 1 ether + FEE}(t, id); assertEq(t.ownerOf(id), author);
    }
    function test_open_moves_freely_and_bound_never() public {
        THOT_v3.Anchor memory a = _a("o"); a.policy = THOT_v3.Policy.OPEN;
        THOT_v3.Anchor memory a2 = _a("b"); a2.policy = THOT_v3.Policy.BOUND;
        vm.startPrank(author); uint256 o = t.anchor(author, a); uint256 b = t.anchor(author, a2);
        (, uint256 hint) = t.royaltyInfo(o, 1 ether); assertEq(hint, 0.05 ether);
        t.setPrice(o, 1 ether); t.transferFrom(author, bob, o); assertEq(t.priceOf(o), 0, "an offer does not survive a move");
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.Bound.selector, b)); t.transferFrom(author, bob, b);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.Bound.selector, b)); t.setPrice(b, 1 ether);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyNotDue.selector, b)); t.payRoyalty(b, 0);
    }
    function test_a_payee_that_refuses_ether_blocks_nothing() public {
        Rejects r = new Rejects(); THOT_v3.Anchor memory a = _a("x"); vm.prank(author); uint256 id = t.anchor(address(r), a); r.go(t, id);
        vm.prank(bob); t.buy{value: 1 ether + FEE}(id, 1 ether); assertEq(t.ownerOf(id), bob);
    }
    function test_payout_withdraw_and_platform() public {
        uint256 id = _mint("x"); vm.prank(author); t.setPayout(address(0x7A1)); vm.prank(author); t.setPrice(id, 1 ether);
        vm.prank(bob); t.buy{value: 1 ether + FEE}(id, 1 ether); assertEq(t.balanceDue(address(0x7A1)), 0.05 ether);
        vm.prank(address(0x7A1)); t.withdraw(payable(address(0x7A1))); assertEq(address(0x7A1).balance, 0.05 ether);
        vm.prank(eve); vm.expectRevert(); t.setPlatform(eve);
        vm.prank(admin); t.setPlatform(eve); assertEq(t.platform(), eve); assertGt(t.balanceDue(platform), 0, "earned stays with who earned it");
    }
    function test_rates_are_capped() public {
        THOT_v3.Anchor memory a = _a("x"); a.bps = 2501; vm.prank(author);
        vm.expectRevert(abi.encodeWithSelector(THOT_v3.RoyaltyTooHigh.selector, 2501)); t.anchor(author, a);
        vm.expectRevert(THOT_v3.ZeroFloor.selector); new THOT_v3("", "", admin, platform, 0);
    }

    // homes and evidence
    function test_homes_are_added_never_removed() public {
        uint256 id = _mint("x"); vm.prank(author); t.addLocator(id, "ipfs://second");
        assertEq(t.locatorCount(id), 2); assertEq(t.locatorAt(id, 0), "ar://first");
        vm.prank(bob); vm.expectRevert(); t.addLocator(id, "ipfs://x");
        vm.prank(author); vm.expectRevert(THOT_v3.BadLocator.selector); t.addLocator(id, 'a"b');
    }
    function test_evidence_rises_and_names_who_claimed() public {
        uint256 id = _mint("x");
        vm.prank(eve); vm.expectRevert(abi.encodeWithSelector(THOT_v3.NothingAnchoredYet.selector, id)); t.recordAttestation(id, keccak256("a"));
        vm.prank(author); t.recordStorage(id, keccak256("tx")); assertEq(t.evidenceOf(id).dataBy, author);
        vm.prank(author); vm.expectRevert(abi.encodeWithSelector(THOT_v3.AlreadyRecorded.selector, id)); t.recordStorage(id, keccak256("tx2"));
        vm.prank(eve); t.recordAttestation(id, keccak256("a")); assertEq(uint256(t.permanenceOf(id)), 3);
    }
    function test_metadata_is_json() public {
        THOT_v3.Anchor memory a = _a("x"); a.element = THOT_v3.Element.F16; a.shape = [uint32(8), 8, 8, 0]; vm.prank(author); uint256 id = t.anchor(author, a);
        string memory u = t.tokenURI(id); bytes memory b = bytes(u); bytes memory j = new bytes(b.length - 27);
        for (uint256 i; i < j.length; ++i) j[i] = b[i + 27];
        assertEq(vm.parseJsonString(string(j), ".policy"), "royal"); assertEq(vm.parseJsonUintArray(string(j), ".shape").length, 3);
        assertTrue(t.supportsInterface(0xb45a3c0e) && t.supportsInterface(0x2a55205a) && t.supportsInterface(0x80ac58cd));
    }

    // money in equals money owed, whatever the price and terms
    function testFuzz_every_wei_is_owed(uint96 fixedWei, uint16 bps, uint96 price) public {
        THOT_v3.Anchor memory a = _a("f"); a.fixedWei = uint96(bound(fixedWei, 0, 1 ether)); a.bps = uint16(bound(bps, 0, 2500)); price = uint96(bound(price, 3 ether, 50 ether));
        vm.prank(author); uint256 id = t.anchor(author, a); vm.prank(author); t.setPrice(id, price);
        vm.prank(bob); t.buy{value: price + FEE}(id, price);
        uint256 due = _due(id, price); vm.deal(bob, due); vm.prank(bob); t.payRoyalty{value: due}(id, price);
        assertEq(address(t).balance, t.balanceDue(author) + t.balanceDue(platform) + t.balanceDue(bob)); assertEq(address(t).balance, uint256(price) + FEE + due);
    }

    // the φ fee: φ's digits one decimal place after the first digit of the gas cost
    function test_the_phi_fee_is_one_place_right_of_the_gas_cost() public {
        vm.txGasPrice(10 gwei);
        assertEq(t.phiFee(100_000), 0.000161803398874989 ether);                         // 0.001 of gas
        assertEq(0.001 ether + t.phiFee(100_000), 0.001161803398874989 ether);           // in all
        assertEq(t.phiFee(120_000), 0.000161803398874989 ether, "0.0012: the same first place");
        assertEq(t.phiFee(999_999), 0.000161803398874989 ether, "0.00999999: still the same");
        assertEq(t.phiFee(1_000_000), 0.00161803398874989 ether + 4, "0.01: one place up, one more digit kept");
        vm.txGasPrice(100 gwei); (, uint256 f) = t.royaltyDue(_mint("x"), 0); assertEq(f, 0.00161803398874989 ether + 4, "it follows the gas price up");
        vm.txGasPrice(0); assertEq(t.phiFee(120_000), FEE, "and never below the floor");
    }
    function test_the_seller_cannot_eat_the_buyers_margin_and_the_rest_comes_back() public {
        uint256 id = _mint("x"); vm.prank(author); t.setPrice(id, 1 ether); vm.prank(author); t.setPrice(id, 1.5 ether);
        vm.prank(bob); vm.expectRevert(abi.encodeWithSelector(THOT_v3.PriceChanged.selector, id, 1.5 ether)); t.buy{value: 2 ether}(id, 1 ether);
        vm.prank(bob); t.buy{value: 2 ether}(id, 1.5 ether); assertEq(bob.balance, 100 ether - 1.5 ether - FEE);
        vm.prank(bob); t.payRoyalty{value: 1 ether}(id, 0); assertEq(bob.balance, 100 ether - 1.501 ether - 2 * FEE);
        assertEq(address(t).balance, t.balanceDue(author) + t.balanceDue(platform));
    }
    function test_a_move_for_nothing_still_owes_the_fee() public {
        THOT_v3.Anchor memory a = _a("free"); a.fixedWei = 0; vm.prank(author); uint256 id = t.anchor(author, a);
        vm.startPrank(author); vm.expectRevert(abi.encodeWithSelector(THOT_v3.WrongPayment.selector, 0, FEE)); t.payRoyalty(id, 0);
        t.payRoyalty{value: FEE}(id, 0); t.transferFrom(author, bob, id); assertEq(t.balanceDue(platform), FEE);
    }
}
