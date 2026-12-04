// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// DrawbridgeV2 against LayerZero's own mock endpoints (TestHelperOz5): real OApp, real endpoint, real packets.
// Added 2026-12-03 (new work, AgenticPlace). The imported invariant suite was a scaffold; these tests drive the contract.
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {Origin} from "@layerzerolabs/oapp-evm/contracts/oapp/OApp.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {DrawbridgeV2} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {RoyalT} from "../src/royalt.sol";
import {PAIm} from "../src/pai_multichain.sol";

contract DrawbridgeV2LzTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint32 constant A = 1; // TestHelperOz5 numbers its mock endpoints 1..n
    uint32 constant B = 2;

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
        address paiAddr = vm.computeCreateAddress(address(this), n);
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        s.pai = new PAIm(trollAddr, dbAddr, "PYTHAI PAI", "PAI"); // gate = the Troll, minter = the drawbridge
        s.troll = new Troll(dbAddr, payable(address(royal)));
        s.db = new DrawbridgeV2(endpoints[eid], address(s.pai), address(s.troll), address(this), 0); // LANE_DELAY 0 in tests
        assertEq(address(s.pai), paiAddr);
        assertEq(address(s.troll), trollAddr);
        assertEq(address(s.db), dbAddr);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        a = _deploySide(A);
        b = _deploySide(B);
        a.db.proposeLane(B, bytes32(uint256(uint160(address(b.db)))));
        a.db.setLimits(B, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        b.db.proposeLane(A, bytes32(uint256(uint160(address(a.db)))));
        b.db.setLimits(A, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        a.db.activateLane(B);
        b.db.activateLane(A);
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0); // TRANSIT delivery = mint + a full LZ send (the ACK)
        vm.prank(address(a.troll));
        a.pai.mint(alice, 1_000 ether); // the gate mints alice's starting balance
        vm.deal(alice, 10 ether);
        // moats fund the ACKs (Troll.receive deepens the moat)
        (bool ok1,) = payable(address(a.troll)).call{value: 1 ether}("");
        (bool ok2,) = payable(address(b.troll)).call{value: 1 ether}("");
        assertTrue(ok1 && ok2);
    }

    /// FINDING (pre-existing): with any non-zero gas price, raise() pays msg.value = lzFee + toll but OAppSender._payNative
    /// demands msg.value == nativeFee exactly, so every crossing reverts with NotEnoughNative.
    function test_raise_withGasPrice_doesNotRevert() public {
        vm.txGasPrice(1 gwei);
        vm.prank(alice);
        a.db.raise{value: 0.05 ether}(B, bob, 100 ether, opts);
        assertEq(a.pai.balanceOf(alice), 900 ether);
        assertEq(a.db.inFlight(), 100 ether);
    }

    /// FINDING (pre-existing): the destination sends its CONFIRM from inside _lzReceive, where msg.value is 0, so
    /// _payNative reverts and the whole delivery fails: bob is never minted.
    function test_roundTrip_mintsConfirmsAndClosesCompletely() public {
        vm.prank(alice);
        bytes32 id = a.db.raise{value: 0.05 ether}(B, bob, 100 ether, opts);
        (,,,,, DrawbridgeV2.Gate g0) = a.db.crossings(id);
        assertEq(uint8(g0), uint8(DrawbridgeV2.Gate.OPEN));

        verifyPackets(B, address(b.db)); // deliver TRANSIT on B: mint, then send CONFIRM back
        assertEq(b.pai.balanceOf(bob), 100 ether, "bob minted on B");

        verifyPackets(A, address(a.db)); // deliver CONFIRM on A: closes completely
        (address from,,,,, DrawbridgeV2.Gate g1) = a.db.crossings(id);
        assertEq(from, address(0), "record deleted");
        assertEq(uint8(g1), uint8(DrawbridgeV2.Gate.NONE));
        assertEq(a.db.inFlight(), 0, "in-flight settled");
        assertEq(a.pai.totalSupply() + b.pai.totalSupply(), 1_000 ether, "supply conserved across chains");
    }

    function test_slam_afterReclaimDelay_refundsOnce() public {
        vm.prank(alice);
        bytes32 id = a.db.raise{value: 0.05 ether}(B, bob, 100 ether, opts);
        vm.expectRevert(bytes("DB/too-soon"));
        a.db.slam{value: 0.05 ether}(id, opts);
        vm.warp(block.timestamp + a.db.RECLAIM_DELAY() + 1);
        a.db.slam{value: 0.05 ether}(id, opts); // permissionless: asks B to settle
        assertEq(a.pai.balanceOf(alice), 900 ether, "no refund on the timer alone");
        verifyPackets(B, address(b.db)); // the stale TRANSIT bounces, the RECLAIM cancels: B never mints
        assertEq(b.pai.balanceOf(bob), 0);
        assertEq(b.db.landed(id), 2, "cancelled on B");
        verifyPackets(A, address(a.db)); // the bounces refund alice exactly once
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
        assertEq(a.db.inFlight(), 0);
        vm.expectRevert(bytes("DB/not-open"));
        a.db.slam{value: 0.05 ether}(id, opts); // never twice
    }

    function test_staleTransit_isBounced_notMinted() public {
        vm.prank(alice);
        a.db.raise{value: 0.05 ether}(B, bob, 100 ether, opts);
        vm.warp(block.timestamp + a.db.RECLAIM_DELAY() + 1);
        verifyPackets(B, address(b.db)); // B refuses the stale transit and bounces it
        assertEq(b.pai.balanceOf(bob), 0, "no mint on a stale transit");
        verifyPackets(A, address(a.db)); // the bounce refunds alice on A
        assertEq(a.pai.balanceOf(alice), 1_000 ether);
        assertEq(a.db.inFlight(), 0);
    }

    function test_onlyPeer_canDeliver() public {
        // a non-peer sender is rejected by OApp's peer check: lzReceive from a random origin reverts
        vm.expectRevert();
        vm.prank(address(endpoints[B]));
        b.db.lzReceive(
            Origin_(A, bytes32(uint256(uint160(address(0xBAD)))), 1),
            bytes32(0),
            abi.encode(uint8(1), bytes32(uint256(1)), bob, uint128(1 ether), uint64(block.timestamp)),
            address(0),
            ""
        );
        assertEq(b.pai.balanceOf(bob), 0);
    }

    /// FINDING (pre-existing, design), now fixed: a transit delivered in time whose CONFIRM is late used to let a timed
    /// slam() refund alice while bob kept the mint. Now slam asks B, B answers CONFIRM (it landed), and A closes once.
    function test_slam_afterDeliveredTransit_doesNotDoublePay() public {
        vm.prank(alice);
        bytes32 id = a.db.raise{value: 0.05 ether}(B, bob, 100 ether, opts);
        verifyPackets(B, address(b.db)); // delivered in time: bob minted on B, CONFIRM queued for A
        vm.warp(block.timestamp + a.db.RECLAIM_DELAY() + 1); // ... and the CONFIRM is late
        a.db.slam{value: 0.05 ether}(id, opts);
        verifyPackets(B, address(b.db)); // RECLAIM on B: it landed, so CONFIRM again
        verifyPackets(A, address(a.db)); // the late CONFIRM closes; the duplicate is ignored
        assertEq(a.pai.balanceOf(alice), 900 ether, "no refund: the crossing landed");
        assertEq(b.pai.balanceOf(bob), 100 ether);
        assertEq(a.db.inFlight(), 0);
        assertEq(a.pai.totalSupply() + b.pai.totalSupply(), 1_000 ether, "paid out exactly once");
    }

    function Origin_(uint32 srcEid, bytes32 sender, uint64 nonce) internal pure returns (Origin memory o) {
        o = Origin(srcEid, sender, nonce);
    }
}

