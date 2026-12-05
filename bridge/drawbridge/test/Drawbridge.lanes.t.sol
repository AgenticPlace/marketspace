// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// The append-only lane registry and the owner/delegate coupling (new work, 2026-12-03).
// Three mock endpoints: chain 3 joins after two chains are already live, without touching them.
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {ILayerZeroEndpointV2} from "@layerzerolabs/lz-evm-protocol-v2/contracts/interfaces/ILayerZeroEndpointV2.sol";
import {Drawbridge} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";
import {PAI} from "../src/pai.sol";

interface IDelegates {
    function delegates(address oapp) external view returns (address);
}

contract DrawbridgeLanesTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint64 constant DELAY = 2 days;
    Drawbridge[4] db; // index = eid (1..3)
    PAI[4] pai;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    bytes opts;

    function _side(uint32 e) internal {
        Treasury royal = new Treasury(address(0x0BE7));
        uint256 n = vm.getNonce(address(this));
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        pai[e] = new PAI(trollAddr, dbAddr, "PYTHAI PAI", "PAI");
        Troll t = new Troll(dbAddr, payable(address(royal)));
        db[e] = new Drawbridge(endpoints[e], address(pai[e]), address(t), address(this), DELAY);
        (bool ok,) = payable(address(t)).call{value: 10 ether}("");
        require(ok);
    }

    function _peer(uint32 e) internal view returns (bytes32) {
        return bytes32(uint256(uint160(address(db[e]))));
    }

    function _link(uint32 x, uint32 y) internal {
        db[x].proposeLane(y, _peer(y));
        db[x].setLimits(y, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[y].proposeLane(x, _peer(x));
        db[y].setLimits(x, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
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
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0);
        vm.prank(PAI(address(pai[1])).well());
        pai[1].mint(alice, 1_000 ether);
        vm.deal(alice, 10 ether);
    }

    /// There is no setPeer: a peer is set only by activating a lane.
    function test_setPeer_doesNotExist_useTheRegistry() public {
        (bool ok,) = address(db[1]).call(abi.encodeWithSignature("setPeer(uint32,bytes32)", uint32(2), _peer(2)));
        assertFalse(ok);
        assertEq(db[1].peers(2), bytes32(0));
    }

    function test_lane_waitsForTheDelay_thenAnyoneActivates() public {
        db[1].proposeLane(2, _peer(2));
        db[1].setLimits(2, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        vm.expectRevert(bytes("DB/lane-delay"));
        db[1].activateLane(2);
        vm.warp(block.timestamp + DELAY);
        vm.prank(address(0xC0FFEE)); // permissionless
        db[1].activateLane(2);
        assertEq(db[1].peers(2), _peer(2));
    }

    function test_onlyOwnerProposes() public {
        vm.prank(alice);
        vm.expectRevert();
        db[1].proposeLane(2, _peer(2));
    }

    function test_activeLane_canNeverBeRepointed() public {
        _link(1, 2);
        vm.expectRevert(bytes("DB/lane-active"));
        db[1].proposeLane(2, bytes32(uint256(0xBAD)));
        assertEq(db[1].peers(2), _peer(2));
    }

    function test_pendingProposal_canBeReplaced_andRestartsTheDelay() public {
        db[1].proposeLane(2, bytes32(uint256(0xBAD)));
        db[1].setLimits(2, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        vm.warp(block.timestamp + DELAY - 1);
        db[1].proposeLane(2, _peer(2)); // corrected before activation; the clock restarts
        db[1].setLimits(2, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        vm.warp(block.timestamp + 1);
        vm.expectRevert(bytes("DB/lane-delay"));
        db[1].activateLane(2);
        vm.warp(block.timestamp + DELAY);
        db[1].activateLane(2);
        assertEq(db[1].peers(2), _peer(2));
        assertEq(db[1].laneCount(), 1, "a replaced proposal is not a second lane");
    }

    function test_raise_needsAnActiveLane() public {
        vm.prank(alice);
        vm.expectRevert(bytes("DB/lane-closed"));
        db[1].raise{value: 0.05 ether}(2, bob, 1 ether, opts);
    }

    /// Extensibility: chain 3 joins while 1<->2 is live, and nothing on 1<->2 changes.
    function test_newChainJoins_withoutTouchingExistingLanes() public {
        _link(1, 2);
        vm.prank(alice);
        bytes32 id12 = db[1].raise{value: 0.05 ether}(2, bob, 100 ether, opts); // in flight while chain 3 joins
        _link(1, 3);
        assertEq(db[1].peers(2), _peer(2), "existing lane untouched");
        verifyPackets(2, address(db[2]));
        verifyPackets(1, address(db[1]));
        (address from,,,,,) = db[1].crossings(id12);
        assertEq(from, address(0), "the 1->2 crossing closed across the join");
        vm.prank(alice);
        db[1].raise{value: 0.05 ether}(3, bob, 50 ether, opts);
        verifyPackets(3, address(db[3]));
        verifyPackets(1, address(db[1]));
        assertEq(pai[2].balanceOf(bob), 100 ether);
        assertEq(pai[3].balanceOf(bob), 50 ether);
        assertEq(db[1].inFlight(), 0);
        assertEq(db[1].laneCount(), 2);
    }

    /// A frozen lane takes no new crossings and mints nothing, but in-flight crossings still settle.
    function test_frozenLane_refusesNewWork_butSettlesInFlight() public {
        _link(1, 2);
        vm.prank(alice);
        bytes32 id = db[1].raise{value: 0.05 ether}(2, bob, 100 ether, opts);
        db[2].freezeLane(1); // B stops trusting A before the transit lands
        db[1].freezeLane(2);
        vm.prank(alice);
        vm.expectRevert(bytes("DB/lane-closed"));
        db[1].raise{value: 0.05 ether}(2, bob, 1 ether, opts);
        verifyPackets(2, address(db[2])); // B refuses to mint from a frozen lane: bounce
        assertEq(pai[2].balanceOf(bob), 0);
        verifyPackets(1, address(db[1])); // the bounce still settles on A: alice refunded
        assertEq(pai[1].balanceOf(alice), 1_000 ether);
        assertEq(db[1].inFlight(), 0);
        (address from,,,,,) = db[1].crossings(id);
        assertEq(from, address(0));
    }

    /// The bridge never has a LayerZero delegate, whoever owns it, and has no function that could name one.
    function test_noDelegate_ever() public {
        IDelegates ep = IDelegates(endpoints[1]);
        assertEq(ep.delegates(address(db[1])), address(0));
        (bool ok,) = address(db[1]).call(abi.encodeWithSignature("setDelegate(address)", address(this)));
        assertFalse(ok, "setDelegate exists");
        db[1].transferOwnership(alice);
        assertEq(db[1].owner(), address(this), "an offer alone changes nothing");
        vm.prank(alice);
        db[1].acceptOwnership();
        assertEq(db[1].owner(), alice);
        assertEq(ep.delegates(address(db[1])), address(0));
        vm.prank(alice);
        db[1].renounceOwnership();
        assertEq(db[1].owner(), address(0));
        assertEq(ep.delegates(address(db[1])), address(0));
    }
}
