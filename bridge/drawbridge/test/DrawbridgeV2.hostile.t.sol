// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// Hostile scenarios H11–H14 for the bridge (new work, AgenticPlace, 2026-12-03), on LayerZero's own mock endpoints.
//   H11 a spoofed peer: wrong sender, right sender from an unregistered eid, or a direct call that skips the endpoint
//   H12 a replayed CONFIRM (and a replayed TRANSIT, BOUNCE): exactly-once holds even if the transport repeats a message
//   H13 the wrong eid for 0G (40419 instead of 40428): config, lanes and inbound packets all refuse it
//   H14 a fee-unit mismatch (Hedera: tinybars in the EVM, weibars on the wire): too little reverts with nothing burned,
//       too much comes back, and the bridge's own balance (ACK funds) is never spent on a user's crossing
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {Origin} from "@layerzerolabs/oapp-evm/contracts/oapp/OApp.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {DrawbridgeV2} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {RoyalT} from "../src/royalt.sol";
import {PAIm} from "../src/pai_multichain.sol";
import {ILayerZeroEndpointV2, MessagingParams, MessagingFee} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";

contract DrawbridgeV2HostileTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint32 constant A = 1;
    uint32 constant B = 2;
    uint8 constant MSG_TRANSIT = 1;
    uint8 constant MSG_CONFIRM = 2;
    uint8 constant MSG_BOUNCE = 3;

    struct Side {
        DrawbridgeV2 db;
        Troll troll;
        PAIm pai;
    }

    Side a;
    Side b;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    bytes opts;

    function _deploySide(uint32 eid) internal returns (Side memory s) {
        RoyalT royal = new RoyalT();
        uint256 n = vm.getNonce(address(this));
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        s.pai = new PAIm(trollAddr, dbAddr, "PYTHAI PAI", "PAI");
        s.troll = new Troll(dbAddr, payable(address(royal)));
        s.db = new DrawbridgeV2(endpoints[eid], address(s.pai), address(s.troll), address(this), 0);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        a = _deploySide(A);
        b = _deploySide(B);
        a.db.proposeLane(B, _b32(address(b.db)));
        a.db.setLimits(B, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        b.db.proposeLane(A, _b32(address(a.db)));
        b.db.setLimits(A, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        a.db.activateLane(B);
        b.db.activateLane(A);
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0);
        vm.prank(address(a.troll));
        a.pai.mint(alice, 1_000 ether);
        vm.deal(alice, 10 ether);
        (bool ok1,) = payable(address(a.troll)).call{value: 1 ether}("");
        (bool ok2,) = payable(address(b.troll)).call{value: 1 ether}("");
        assertTrue(ok1 && ok2);
    }

    function _b32(address x) internal pure returns (bytes32) {
        return bytes32(uint256(uint160(x)));
    }

    /// Deliver a message to `db` as its endpoint would, from `srcEid`/`sender`.
    function _deliver(DrawbridgeV2 db, uint32 dstEid, uint32 srcEid, address sender, uint64 n, bytes memory payload) internal {
        vm.prank(address(endpoints[dstEid]));
        db.lzReceive(Origin(srcEid, _b32(sender), n), keccak256(abi.encode(srcEid, n, payload)), payload, address(0), "");
    }

    function _raise(uint128 amt) internal returns (bytes32 id) {
        vm.prank(alice);
        id = a.db.raise{value: 0.05 ether}(B, bob, amt, opts);
    }

    // ── H11: spoofed peer ────────────────────────────────────────────────────────────────────────────────────────
    function test_H11_transitFromNonPeer_isRejected() public {
        vm.expectRevert(); // OApp: OnlyPeer
        _deliver(b.db, B, A, address(0xBAD), 1, abi.encode(MSG_TRANSIT, bytes32(uint256(7)), bob, uint128(1 ether), uint64(block.timestamp)));
        assertEq(b.pai.balanceOf(bob), 0);
    }

    function test_H11_realPeerAddress_fromUnregisteredEid_isRejected() public {
        // the right contract address, but claimed from an eid with no lane: a peer is (eid, address), not address alone
        vm.expectRevert();
        _deliver(b.db, B, 99, address(a.db), 1, abi.encode(MSG_TRANSIT, bytes32(uint256(7)), bob, uint128(1 ether), uint64(block.timestamp)));
        assertEq(b.pai.balanceOf(bob), 0);
    }

    function test_H11_directCall_skippingTheEndpoint_isRejected() public {
        vm.expectRevert(); // OApp: OnlyEndpoint
        vm.prank(address(0xBAD));
        b.db.lzReceive(Origin(A, _b32(address(a.db)), 1), bytes32(0), abi.encode(MSG_TRANSIT, bytes32(uint256(7)), bob, uint128(1 ether), uint64(block.timestamp)), address(0), "");
        assertEq(b.pai.balanceOf(bob), 0);
    }

    function test_H11_forgedConfirm_cannotCloseAnOpenCrossing() public {
        bytes32 id = _raise(100 ether);
        vm.expectRevert();
        _deliver(a.db, A, B, address(0xBAD), 1, abi.encode(MSG_CONFIRM, id));
        (,,,,, DrawbridgeV2.Gate g) = a.db.crossings(id);
        assertEq(uint8(g), uint8(DrawbridgeV2.Gate.OPEN), "still open: only B's drawbridge can confirm");
        assertEq(a.db.inFlight(), 100 ether);
    }

    function test_H11_forgedBounce_cannotRefundAnOpenCrossing() public {
        bytes32 id = _raise(100 ether);
        vm.expectRevert();
        _deliver(a.db, A, B, address(0xBAD), 1, abi.encode(MSG_BOUNCE, id));
        assertEq(a.pai.balanceOf(alice), 900 ether, "no refund from a stranger");
        (,,,,, DrawbridgeV2.Gate g) = a.db.crossings(id);
        assertEq(uint8(g), uint8(DrawbridgeV2.Gate.OPEN));
    }

    // ── H12: replays ─────────────────────────────────────────────────────────────────────────────────────────────
    function test_H12_replayedConfirm_isIgnored_andDoesNotJam() public {
        bytes32 id = _raise(100 ether);
        verifyPackets(B, address(b.db));
        verifyPackets(A, address(a.db)); // the real CONFIRM closes
        assertEq(a.db.inFlight(), 0);
        // the same CONFIRM again, from the real peer: ignored (no revert, so the channel is never jammed)
        _deliver(a.db, A, B, address(b.db), 1_000, abi.encode(MSG_CONFIRM, id));
        _deliver(a.db, A, B, address(b.db), 1_001, abi.encode(MSG_CONFIRM, id));
        assertEq(a.db.inFlight(), 0, "no underflow, no second close");
        assertEq(a.pai.balanceOf(alice), 900 ether);
        assertEq(a.pai.totalSupply() + b.pai.totalSupply(), 1_000 ether);
    }

    function test_H12_replayedConfirm_forUnknownId_changesNothing() public {
        _raise(100 ether);
        _deliver(a.db, A, B, address(b.db), 1_000, abi.encode(MSG_CONFIRM, keccak256("never raised")));
        assertEq(a.db.inFlight(), 100 ether, "the open crossing is untouched");
    }

    function test_H12_replayedTransit_mintsOnce() public {
        bytes32 id = _raise(100 ether);
        verifyPackets(B, address(b.db));
        assertEq(b.pai.balanceOf(bob), 100 ether);
        // the same TRANSIT replayed by the peer under a new nonce: landed[id] says MINTED, so nothing happens
        _deliver(b.db, B, A, address(a.db), 1_000, abi.encode(MSG_TRANSIT, id, bob, uint128(100 ether), uint64(block.timestamp)));
        assertEq(b.pai.balanceOf(bob), 100 ether, "minted exactly once");
    }

    function test_H12_replayedBounce_refundsOnce() public {
        bytes32 id = _raise(100 ether);
        vm.warp(block.timestamp + a.db.RECLAIM_DELAY() + 1);
        verifyPackets(B, address(b.db)); // stale: B bounces
        verifyPackets(A, address(a.db)); // refund
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
        _deliver(a.db, A, B, address(b.db), 1_000, abi.encode(MSG_BOUNCE, id));
        assertEq(a.pai.balanceOf(alice), 1_000 ether, "refunded exactly once");
        assertEq(a.db.inFlight(), 0);
    }

    function test_H12_confirmAfterRefund_doesNotRevive() public {
        bytes32 id = _raise(100 ether);
        vm.warp(block.timestamp + a.db.RECLAIM_DELAY() + 1);
        verifyPackets(B, address(b.db));
        verifyPackets(A, address(a.db)); // refunded via BOUNCE
        _deliver(a.db, A, B, address(b.db), 1_000, abi.encode(MSG_CONFIRM, id));
        assertEq(a.db.inFlight(), 0);
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
        assertEq(b.pai.balanceOf(bob), 0, "and B never minted: landed[id] is CANCELLED");
        assertEq(b.db.landed(id), 2);
    }

    // ── H13: the wrong eid for 0G ────────────────────────────────────────────────────────────────────────────────
    function test_H13_configCarries40428_not40419() public view {
        string memory cfg = vm.readFile("config/testnet.json");
        assertEq(vm.parseJsonUint(cfg, ".chains.16602.eid"), 40428, "0G Galileo eid read on chain");
        assertEq(vm.parseJsonUint(cfg, ".chains.84532.eid"), 40245);
        assertEq(vm.parseJsonUint(cfg, ".chains.296.eid"), 40285);
        string memory reh = vm.readFile("config/rehearsal.json");
        assertTrue(vm.parseJsonUint(reh, ".chains.16602.eid") != 40419);
    }

    function test_H13_raiseToStaleEid_isRefused_withNothingBurned() public {
        a.db.proposeLane(40428, _b32(address(0x0601))); // the real 0G lane is proposed ...
        a.db.setLimits(40428, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        vm.prank(alice);
        vm.expectRevert(bytes("DB/lane-closed")); // ... but a raise to the stale 40419 finds no lane
        a.db.raise{value: 0.05 ether}(40419, bob, 100 ether, opts);
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
        assertEq(a.db.inFlight(), 0);
    }

    function test_H13_packetClaimingStaleEid_isRejected() public {
        vm.expectRevert();
        _deliver(b.db, B, 40419, address(a.db), 1, abi.encode(MSG_TRANSIT, bytes32(uint256(7)), bob, uint128(1 ether), uint64(block.timestamp)));
        assertEq(b.pai.balanceOf(bob), 0);
    }

    function test_H13_endpointReportsItsOwnEid() public view {
        // what DeployDrawbridge.s.sol checks before wiring: endpoint.eid() must equal the config's eid
        (bool ok, bytes memory ret) = address(endpoints[B]).staticcall(abi.encodeWithSignature("eid()"));
        assertTrue(ok);
        assertEq(abi.decode(ret, (uint32)), B);
    }

    // ── H14: fee units ───────────────────────────────────────────────────────────────────────────────────────────
    function _quoteTransit(uint128 amt) internal view returns (uint256) {
        // a TRANSIT payload of the same size as raise() builds
        bytes memory payload = abi.encode(MSG_TRANSIT, bytes32(0), bob, amt, uint64(block.timestamp));
        MessagingFee memory f = ILayerZeroEndpointV2(endpoints[A]).quote(MessagingParams(B, _b32(address(b.db)), payload, opts, false), address(a.db));
        return f.nativeFee;
    }

    function test_H14_feeIn_tinybarScale_reverts_nothingBurned() public {
        uint256 fee = _quoteTransit(100 ether);
        assertGt(fee, 0);
        // a caller who confused units sends the fee divided by 1e10 (tinybar vs weibar)
        vm.prank(alice);
        vm.expectRevert();
        a.db.raise{value: fee / 1e10}(B, bob, 100 ether, opts);
        assertEq(a.pai.balanceOf(alice), 1_000 ether, "the burn rolled back");
        assertEq(a.db.inFlight(), 0);
    }

    function test_H14_bridgeBalance_isNeverSpentOnAUsersCrossing() public {
        vm.deal(address(a.db), 1 ether); // ACK funds or LZ refunds sitting in the bridge
        vm.prank(alice);
        vm.expectRevert(); // msg.value - lzFee underflows: the bridge's own balance can't pay a user's fee
        a.db.raise{value: 0}(B, bob, 100 ether, opts);
        assertEq(address(a.db).balance, 1 ether);
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
    }

    function test_H14_overpayment_inWeibarScale_isRefunded() public {
        uint256 fee = _quoteTransit(100 ether);
        uint256 before = alice.balance;
        vm.txGasPrice(0); // no toll: the whole excess must come back
        vm.prank(alice);
        a.db.raise{value: 5 ether}(B, bob, 100 ether, opts); // far more than the fee (a 1e10-scaled mistake, capped by her balance)
        assertEq(before - alice.balance, fee, "alice paid exactly the LayerZero fee");
        assertEq(a.db.inFlight(), 100 ether);
    }
}
