// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// The owner's powers, and giving each one up for good (2026-12-05).
// A power given up is gone for the owner, for every later owner, and cannot come back. The brake stays.
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {EnforcedOptionParam, LzClient} from "../src/base/lz.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Drawbridge} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";
import {PAI} from "../src/pai.sol";

interface IEndpointView {
    function delegates(address oapp) external view returns (address);
    function getSendLibrary(address oapp, uint32 eid) external view returns (address);
    function isDefaultSendLibrary(address oapp, uint32 eid) external view returns (bool);
}

contract DrawbridgePowersTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint64 constant DELAY = 2 days;
    Drawbridge[4] db; // index = eid (1..3)
    PAI[4] pai;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address guard = address(0x6A4D);
    bytes constant GONE = bytes("DB/renounced");

    function _side(uint32 e) internal {
        Treasury treasury = new Treasury(address(0x0BE7));
        uint256 n = vm.getNonce(address(this));
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        pai[e] = new PAI(trollAddr, dbAddr, "PAI test", "tPAI");
        Troll t = new Troll(dbAddr, payable(address(treasury)));
        db[e] = new Drawbridge(endpoints[e], address(pai[e]), address(t), address(this), DELAY);
        (bool ok,) = payable(address(t)).call{value: 10 ether}("");
        require(ok);
    }

    function _peer(uint32 e) internal view returns (bytes32) {
        return bytes32(uint256(uint160(address(db[e]))));
    }

    function _link(uint32 x, uint32 y) internal {
        db[x].proposeLane(y, _peer(y));
        db[x].setLimits(y, 100 ether, 100 ether, 1 days);
        db[y].proposeLane(x, _peer(x));
        db[y].setLimits(x, 100 ether, 100 ether, 1 days);
        vm.warp(block.timestamp + DELAY);
        db[x].activateLane(y);
        db[y].activateLane(x);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(3, LibraryType.UltraLightNode);
        _side(1);
        _side(2);
        _side(3);
        _link(1, 2);
        vm.prank(pai[1].well());
        pai[1].mint(alice, 1_000 ether);
        vm.deal(alice, 10 ether);
        db[1].setGuardian(guard);
    }

    function _gasOption(uint32 eid) internal pure returns (EnforcedOptionParam[] memory e) {
        e = new EnforcedOptionParam[](1);
        e[0] = EnforcedOptionParam(eid, 1, OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0));
    }

    // ── who may give up a power ─────────────────────────────────────────────────────────────────────────────────
    function test_only_the_owner_gives_up_a_power() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        db[1].renounce(1);
        vm.prank(guard);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        db[1].renounce(1);
    }

    function test_nothing_and_unknown_powers_are_refused() public {
        vm.expectRevert(bytes("DB/powers"));
        db[1].renounce(0);
        vm.expectRevert(bytes("DB/powers"));
        db[1].renounce(32);
    }

    // ── each power, given up ────────────────────────────────────────────────────────────────────────────────────
    function test_lanes_given_up_no_new_lane_ever() public {
        db[1].renounce(db[1].POWER_LANES());
        vm.expectRevert(GONE);
        db[1].proposeLane(3, _peer(3));
        // the lane that exists still carries value
        vm.prank(alice);
        db[1].raise{value: 1 ether}(2, bob, 1 ether, OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0));
        verifyPackets(2, addressToBytes32(address(db[2])));
        assertEq(pai[2].balanceOf(bob), 1 ether);
    }

    function test_limits_given_up_they_can_only_fall() public {
        db[1].setLimits(2, 200 ether, 200 ether, 1 days); // a raise, queued behind the delay
        db[1].renounce(db[1].POWER_LIMITS());
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(GONE);
        db[1].applyLimits(2); // the queued raise never applies
        vm.expectRevert(GONE);
        db[1].setLimits(2, 101 ether, 100 ether, 1 days);
        vm.expectRevert(GONE);
        db[1].setLimits(2, 100 ether, 100 ether, 1 hours); // a shorter window is a raise too
        db[1].setLimits(2, 50 ether, 50 ether, 1 days); // lowering still works
        vm.prank(guard);
        db[1].lowerLimits(2, 10 ether, 10 ether); // and so does the brake
        (uint128 limit,,,) = db[1].outLimits(2);
        assertEq(limit, 10 ether);
    }

    // ── LayerZero settings: proposed, public for the delay, then applied by anyone ──────────────────────────────
    /// A settings call that pins the send library this lane uses now (it was following LayerZero's default).
    function _pinSendLibrary() internal view returns (bytes memory) {
        address lib = IEndpointView(endpoints[1]).getSendLibrary(address(db[1]), 2);
        return abi.encodeWithSignature("setSendLibrary(address,uint32,address)", address(db[1]), uint32(2), lib);
    }

    function test_settings_wait_for_the_delay_then_anyone_applies() public {
        IEndpointView ep = IEndpointView(endpoints[1]);
        assertTrue(ep.isDefaultSendLibrary(address(db[1]), 2));
        bytes memory call = _pinSendLibrary();
        bytes32 id = db[1].proposeConfig(call);
        assertEq(id, keccak256(call));
        vm.expectRevert(LzClient.ConfigNotReady.selector);
        db[1].applyConfig(call);
        vm.warp(block.timestamp + DELAY);
        vm.prank(bob); // anyone
        db[1].applyConfig(call);
        assertFalse(ep.isDefaultSendLibrary(address(db[1]), 2), "the library was not pinned");
        vm.expectRevert(LzClient.ConfigNotReady.selector);
        db[1].applyConfig(call); // each proposal applies once
    }

    function test_settings_only_the_owner_proposes_and_nothing_was_ever_proposed_by_default() public {
        bytes memory call = _pinSendLibrary();
        vm.prank(guard);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, guard));
        db[1].proposeConfig(call);
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(LzClient.ConfigNotReady.selector);
        db[1].applyConfig(call);
    }

    function test_settings_only_three_endpoint_calls_and_only_for_this_bridge() public {
        // naming a delegate would be a way round the delay
        vm.expectRevert(LzClient.ConfigNotAllowed.selector);
        db[1].proposeConfig(abi.encodeWithSignature("setDelegate(address)", address(this)));
        // dropping a message
        vm.expectRevert(LzClient.ConfigNotAllowed.selector);
        db[1].proposeConfig(abi.encodeWithSignature("skip(address,uint32,bytes32,uint64)", address(db[1]), uint32(2), bytes32(0), uint64(1)));
        // a settings call for another application
        vm.expectRevert(LzClient.ConfigNotAllowed.selector);
        db[1].proposeConfig(abi.encodeWithSignature("setSendLibrary(address,uint32,address)", address(db[2]), uint32(2), address(1)));
        vm.expectRevert(LzClient.ConfigNotAllowed.selector);
        db[1].proposeConfig(hex"");
    }

    function test_settings_the_guardian_can_drop_a_proposal() public {
        bytes memory call = _pinSendLibrary();
        bytes32 id = db[1].proposeConfig(call);
        vm.prank(bob);
        vm.expectRevert(bytes("DB/not-brake"));
        db[1].cancelConfig(id);
        vm.prank(guard);
        db[1].cancelConfig(id);
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(LzClient.ConfigNotReady.selector);
        db[1].applyConfig(call);
    }

    function test_settings_a_call_the_endpoint_refuses_reverts_and_can_be_retried() public {
        bytes memory bad = abi.encodeWithSignature("setSendLibrary(address,uint32,address)", address(db[1]), uint32(2), address(0xDEAD));
        db[1].proposeConfig(bad);
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(LzClient.ConfigFailed.selector);
        db[1].applyConfig(bad);
        assertGt(db[1].configReadyAt(keccak256(bad)), 0, "a failed call was consumed");
    }

    function test_verifiers_given_up_the_settings_are_fixed_for_good() public {
        bytes memory call = _pinSendLibrary();
        db[1].proposeConfig(call);
        db[1].renounce(db[1].POWER_VERIFIERS());
        vm.warp(block.timestamp + DELAY);
        vm.expectRevert(GONE);
        db[1].applyConfig(call); // a proposal still waiting never applies
        vm.expectRevert(GONE);
        db[1].proposeConfig(call);
        // and a later owner cannot bring the power back
        db[1].transferOwnership(alice);
        vm.prank(alice);
        db[1].acceptOwnership();
        vm.prank(alice);
        vm.expectRevert(GONE);
        db[1].proposeConfig(call);
        assertEq(IEndpointView(endpoints[1]).delegates(address(db[1])), address(0));
    }

    function test_options_given_up_delivery_gas_is_fixed() public {
        db[1].setEnforcedOptions(_gasOption(2));
        db[1].renounce(db[1].POWER_OPTIONS());
        EnforcedOptionParam[] memory e = _gasOption(2);
        vm.expectRevert(GONE);
        db[1].setEnforcedOptions(e);
        assertEq(db[1].enforcedOptions(2, 1), e[0].options, "the option set before stays");
    }

    function test_guardian_given_up_the_guardian_stays() public {
        db[1].renounce(db[1].POWER_GUARDIAN());
        vm.expectRevert(GONE);
        db[1].setGuardian(address(0)); // the owner can no longer remove the brake
        vm.prank(guard);
        db[1].freezeLane(2);
        (,,, bool frozen) = db[1].lanes(2);
        assertTrue(frozen);
    }

    // ── for good ────────────────────────────────────────────────────────────────────────────────────────────────
    function test_a_power_given_up_stays_gone_for_the_next_owner() public {
        db[1].renounce(db[1].POWER_LANES() + db[1].POWER_GUARDIAN());
        db[1].transferOwnership(alice);
        vm.prank(alice);
        db[1].acceptOwnership();
        vm.startPrank(alice);
        vm.expectRevert(GONE);
        db[1].proposeLane(3, _peer(3));
        vm.expectRevert(GONE);
        db[1].setGuardian(alice);
        db[1].renounce(db[1].POWER_LANES()); // giving it up twice changes nothing
        vm.stopPrank();
        assertEq(db[1].renounced(), 17);
    }

    function test_powers_kept_still_work() public {
        db[1].renounce(db[1].POWER_LANES());
        db[1].setGuardian(alice);
        db[1].setEnforcedOptions(_gasOption(2));
        db[1].setLimits(2, 200 ether, 200 ether, 1 days);
        vm.warp(block.timestamp + DELAY);
        db[1].applyLimits(2);
        (uint128 limit,,,) = db[1].outLimits(2);
        assertEq(limit, 200 ether);
    }

    function test_giving_up_ownership_gives_up_every_power() public {
        db[1].renounceOwnership();
        assertEq(db[1].owner(), address(0));
        assertEq(db[1].renounced(), 31);
        assertEq(IEndpointView(endpoints[1]).delegates(address(db[1])), address(0));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        db[1].proposeLane(3, _peer(3));
        vm.prank(guard);
        db[1].lowerLimits(2, 1 ether, 1 ether); // the brake outlives the owner
    }

    // ── the owner changes in two steps ──────────────────────────────────────────────────────────────────────────
    function test_ownership_moves_only_when_accepted() public {
        db[1].transferOwnership(alice);
        assertEq(db[1].owner(), address(this));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, bob));
        db[1].acceptOwnership(); // only the offered address
        db[1].transferOwnership(bob); // the owner changes its mind
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        db[1].acceptOwnership();
        vm.prank(bob);
        db[1].acceptOwnership();
        assertEq(db[1].owner(), bob);
    }

    /// Any sum of powers: exactly those are gone, and bits are only ever added.
    function testFuzz_renounce_only_adds(uint8 first, uint8 second) public {
        uint256 a = bound(first, 1, 31);
        uint256 b = bound(second, 1, 31);
        db[1].renounce(a);
        assertEq(db[1].renounced(), a);
        db[1].renounce(b);
        assertEq(db[1].renounced(), a | b);
    }
}
