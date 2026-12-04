// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// DrawbridgeV2 hardening (new work, 2026-12-04; FINDINGS.md 27), against LayerZero's mock endpoints (TestHelperOz5).
// What a hostile environment needs beyond "it works": per-lane value limits in both directions (default-deny), an
// inbound limit that bounces instead of sticking, a guardian that can only brake, loosening only after the lane delay,
// and an enforced minimum destination gas the caller cannot undercut. Value is conserved in every case.
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {EnforcedOptionParam} from "@layerzerolabs/oapp-evm/contracts/oapp/interfaces/IOAppOptionsType3.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {DrawbridgeV2} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {RoyalT} from "../src/royalt.sol";
import {PAIm} from "../src/pai_multichain.sol";

contract DrawbridgeV2HardeningTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint32 constant A = 1;
    uint32 constant B = 2;
    uint128 constant MAX = type(uint128).max;

    struct Side {
        DrawbridgeV2 db;
        Troll troll;
        PAIm pai;
    }

    Side a;
    Side b;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address guard = address(0x6A4D);
    bytes opts;

    function _deploySide(uint32 eid, uint64 delay) internal returns (Side memory s) {
        RoyalT royal = new RoyalT();
        uint256 n = vm.getNonce(address(this));
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        s.pai = new PAIm(trollAddr, dbAddr, "PYTHAI PAI", "PAI");
        s.troll = new Troll(dbAddr, payable(address(royal)));
        s.db = new DrawbridgeV2(endpoints[eid], address(s.pai), address(s.troll), address(this), delay);
        assertEq(address(s.db), dbAddr);
    }

    function _wire(uint64 delay, bool limits) internal {
        a = _deploySide(A, delay);
        b = _deploySide(B, delay);
        a.db.proposeLane(B, bytes32(uint256(uint160(address(b.db)))));
        b.db.proposeLane(A, bytes32(uint256(uint160(address(a.db)))));
        if (limits) {
            a.db.setLimits(B, MAX, MAX, 1 days);
            b.db.setLimits(A, MAX, MAX, 1 days);
        }
        vm.warp(block.timestamp + delay);
        a.db.activateLane(B);
        b.db.activateLane(A);
        vm.prank(address(a.troll));
        a.pai.mint(alice, 1_000 ether);
        vm.deal(alice, 10 ether);
        (bool ok1,) = payable(address(a.troll)).call{value: 1 ether}("");
        (bool ok2,) = payable(address(b.troll)).call{value: 1 ether}("");
        assertTrue(ok1 && ok2);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0);
    }

    function _raise(uint256 amt) internal returns (bytes32 id) {
        vm.prank(alice);
        id = a.db.raise{value: 0.05 ether}(B, bob, uint128(amt), opts);
    }

    /// Value is conserved: PAI on A + PAI on B + in flight is always what alice started with.
    function _conserved() internal view {
        assertEq(a.pai.totalSupply() + b.pai.totalSupply() + a.db.inFlight(), 1_000 ether, "value not conserved");
    }

    function test_defaultDeny_aLaneWithoutLimitsCarriesNoValue() public {
        _wire(0, false);
        vm.prank(alice);
        vm.expectRevert(bytes("DB/rate-limit"));
        a.db.raise{value: 0.05 ether}(B, bob, 1 ether, opts);
        _conserved();
    }

    function test_outbound_refusesOverLimit_thenDecaysLinearly() public {
        _wire(0, true);
        a.db.setLimits(B, 100 ether, MAX, 1 days); // tighter: applies now
        _raise(100 ether);
        vm.prank(alice);
        vm.expectRevert(bytes("DB/rate-limit"));
        a.db.raise{value: 0.05 ether}(B, bob, 1 ether, opts);
        vm.warp(block.timestamp + 12 hours); // half a window: half the limit is free again
        (uint256 out_,) = a.db.available(B);
        assertEq(out_, 50 ether);
        _raise(50 ether);
        verifyPackets(B, addressToBytes32(address(b.db)));
        verifyPackets(A, addressToBytes32(address(a.db)));
        assertEq(b.pai.balanceOf(bob), 150 ether);
        _conserved();
    }

    function test_inbound_overLimit_bouncesAndRefunds_nothingStuck() public {
        _wire(0, true);
        b.db.setLimits(A, MAX, 10 ether, 1 days); // B accepts at most 10 PAI a day from A
        bytes32 id = _raise(100 ether);
        verifyPackets(B, addressToBytes32(address(b.db))); // B refuses to mint and bounces
        assertEq(b.pai.totalSupply(), 0, "minted over the inbound limit");
        assertEq(b.db.landed(id), 2, "not cancelled");
        verifyPackets(A, addressToBytes32(address(a.db))); // A refunds alice
        assertEq(a.pai.balanceOf(alice), 1_000 ether, "not refunded");
        assertEq(a.db.inFlight(), 0);
        _conserved();
        // and a crossing within the limit still lands
        _raise(10 ether);
        verifyPackets(B, addressToBytes32(address(b.db)));
        verifyPackets(A, addressToBytes32(address(a.db)));
        assertEq(b.pai.balanceOf(bob), 10 ether);
        _conserved();
    }

    function test_guardian_canOnlyBrake() public {
        _wire(0, true);
        a.db.setGuardian(guard);
        vm.startPrank(guard);
        a.db.lowerLimits(B, 5 ether, 5 ether); // may lower
        vm.expectRevert(bytes("DB/not-lower"));
        a.db.lowerLimits(B, 6 ether, 5 ether); // may not raise through lowerLimits
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        a.db.setLimits(B, MAX, MAX, 1 days); // may not loosen
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        a.db.proposeLane(77, bytes32(uint256(1))); // may not add lanes
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        a.db.setGuardian(guard); // may not appoint
        a.db.freezeLane(B); // may freeze
        vm.stopPrank();
        vm.prank(alice);
        vm.expectRevert(bytes("DB/lane-closed"));
        a.db.raise{value: 0.05 ether}(B, bob, 1 ether, opts);
        vm.startPrank(bob); // a stranger can do neither
        vm.expectRevert(bytes("DB/not-brake"));
        b.db.freezeLane(A);
        vm.expectRevert(bytes("DB/not-brake"));
        b.db.lowerLimits(A, 0, 0);
        vm.stopPrank();
    }

    function test_loosening_waitsTheLaneDelay_tighteningDoesNot() public {
        _wire(1 days, false);
        a.db.setLimits(B, 0, 0, 1 days); // the lane exists but was activated with no limits: still deny
        b.db.setLimits(A, MAX, MAX, 1 days);
        a.db.setLimits(B, 100 ether, MAX, 1 days); // looser on an ACTIVE lane: pending, not applied
        (uint128 lim,,,) = a.db.outLimits(B);
        assertEq(lim, 0, "loosened without the delay");
        vm.expectRevert(bytes("DB/limits-delay"));
        a.db.applyLimits(B);
        vm.warp(block.timestamp + 1 days);
        a.db.applyLimits(B); // anyone, after the delay
        (lim,,,) = a.db.outLimits(B);
        assertEq(lim, 100 ether);
        a.db.setLimits(B, 40 ether, MAX, 1 days); // tighter: at once
        (lim,,,) = a.db.outLimits(B);
        assertEq(lim, 40 ether);
    }

    function test_enforcedGas_callerCannotUnderfundDelivery() public {
        _wire(0, true);
        bytes memory bare = OptionsBuilder.newOptions(); // type 3, no executor gas at all
        vm.prank(alice);
        vm.expectRevert(); // without an enforced minimum the executor refuses zero lzReceive gas: nothing is sent
        a.db.raise{value: 0.05 ether}(B, bob, 1 ether, bare);
        EnforcedOptionParam[] memory e = new EnforcedOptionParam[](1);
        e[0] = EnforcedOptionParam(B, 1, OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0));
        a.db.setEnforcedOptions(e);
        vm.prank(alice);
        a.db.raise{value: 0.05 ether}(B, bob, 1 ether, bare); // the owner's minimum carries it
        verifyPackets(B, addressToBytes32(address(b.db)));
        verifyPackets(A, addressToBytes32(address(a.db)));
        assertEq(b.pai.balanceOf(bob), 1 ether, "delivery underfunded");
        assertEq(a.db.inFlight(), 0, "not confirmed");
        _conserved();
    }

    function test_enforcedOptions_onlyOwner() public {
        _wire(0, true);
        a.db.setGuardian(guard);
        EnforcedOptionParam[] memory e = new EnforcedOptionParam[](1);
        e[0] = EnforcedOptionParam(B, 1, OptionsBuilder.newOptions().addExecutorLzReceiveOption(1, 0));
        vm.prank(guard);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        a.db.setEnforcedOptions(e);
    }

    /// Fuzz: any mix of crossings and inbound limits conserves value, and nothing stays in flight once delivered.
    /// forge-config: default.fuzz.runs = 64
    function testFuzz_limits_conserveValue(uint64 inLimitWhole, uint32 seed) public {
        _wire(0, true);
        uint128 inLimit = uint128(bound(inLimitWhole, 0, 300)) * 1 ether;
        b.db.setLimits(A, MAX, inLimit, 1 days);
        for (uint256 i; i < 4; i++) {
            uint256 amt = (uint256(keccak256(abi.encode(seed, i))) % 150 + 1) * 1 ether;
            _raise(amt);
            verifyPackets(B, addressToBytes32(address(b.db)));
            verifyPackets(A, addressToBytes32(address(a.db)));
            _conserved();
        }
        assertEq(a.db.inFlight(), 0, "something stuck in flight");
        assertLe(b.pai.totalSupply(), inLimit, "minted over the inbound limit");
    }
}
