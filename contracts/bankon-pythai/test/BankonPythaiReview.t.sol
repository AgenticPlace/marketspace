// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {BankonPythai} from "../src/BankonPythai.sol";

interface ICreate3dR {
    function deploy(bytes32 salt, bytes calldata creationCode) external payable returns (address);
    function addressOf(address deployer, bytes32 salt) external view returns (address);
}

contract PairR {}

/// A token that answers transfer() with `false`.
contract Liar {
    function balanceOf(address) external pure returns (uint256) { return 9; }
    function transfer(address, uint256) external pure returns (bool) { return false; }
}

/// Moves PYTHAI between a fixed set of holders any way an ERC-20 can be moved.
contract Mover is Test {
    BankonPythai public t;
    address[] public who;

    constructor(BankonPythai t_, address[] memory who_) { t = t_; who = who_; }

    function move(uint8 a, uint8 b, uint96 v) external {
        address from = who[a % who.length];
        address to = who[b % who.length];
        v = uint96(bound(v, 0, t.balanceOf(from)));
        vm.prank(from);
        try t.transfer(to, v) {} catch {}
    }

    function pull(uint8 a, uint8 b, uint96 v) external {
        address from = who[a % who.length];
        address to = who[b % who.length];
        v = uint96(bound(v, 0, t.balanceOf(from)));
        vm.prank(from);
        t.approve(address(this), v);
        try t.transferFrom(from, to, v) {} catch {}
    }

    function count() external view returns (uint256) { return who.length; }
}

/// @notice The 2026-12-09 review pass before the OVERLORD handoff (AUDIT.md). Each test pins one statement the
///         handoff makes about the token.
contract BankonPythaiReviewTest is Test {
    address constant OV = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; // bankon.eth
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    address constant ROUTER = address(0x7007);
    uint256 constant SUPPLY = 111111111111111111111111;

    BankonPythai t;
    address pair;
    Mover mover;

    function setUp() public {
        t = new BankonPythai(OV);
        pair = address(new PairR());
        vm.prank(OV);
        t.registerLiquidityPair(address(0xB7C), pair);
        vm.prank(OV);
        t.transfer(ALICE, 50_000e18);
        vm.prank(OV);
        t.transfer(pair, 20_000e18);

        address[] memory who = new address[](5);
        who[0] = OV; who[1] = ALICE; who[2] = BOB; who[3] = pair; who[4] = address(t);
        mover = new Mover(t, who);
        targetContract(address(mover));
    }

    /* ── placement ──────────────────────────────────────────────────── */

    /// One salt, one deployer: one address, whoever is named overlord. The supply follows the argument.
    function test_Place_AddressIgnoresTheOverlordArgument_SupplyFollowsIt() public {
        bytes memory fc = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address f;
        assembly { f := create(0, add(fc, 0x20), mload(fc)) }
        bytes32 salt = keccak256("bankon.pythai.review");
        address predicted = ICreate3dR(f).addressOf(OV, salt);
        uint256 snap = vm.snapshot();
        vm.prank(OV);
        address a = ICreate3dR(f).deploy(salt, abi.encodePacked(type(BankonPythai).creationCode, abi.encode(OV)));
        assertEq(a, predicted);
        assertEq(BankonPythai(payable(a)).balanceOf(OV), SUPPLY);
        vm.revertTo(snap);
        vm.prank(OV);
        address b = ICreate3dR(f).deploy(salt, abi.encodePacked(type(BankonPythai).creationCode, abi.encode(BOB)));
        assertEq(b, predicted, "the address does not depend on the constructor argument");
        assertEq(BankonPythai(payable(b)).balanceOf(BOB), SUPPLY);
        assertEq(BankonPythai(payable(b)).balanceOf(OV), 0);
    }

    /// Another account using the same label lands somewhere else, and the salt is spent for bankon.eth.
    function test_Place_AnotherDeployerLandsElsewhere_AndTheSaltIsSpentOnce() public {
        bytes memory fc = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address f;
        assembly { f := create(0, add(fc, 0x20), mload(fc)) }
        bytes32 salt = keccak256("bankon.pythai.review");
        bytes memory init = abi.encodePacked(type(BankonPythai).creationCode, abi.encode(OV));
        vm.prank(ALICE);
        address stranger = ICreate3dR(f).deploy(salt, init);
        assertTrue(stranger != ICreate3dR(f).addressOf(OV, salt));
        vm.prank(OV);
        ICreate3dR(f).deploy(salt, init);
        vm.prank(OV);
        vm.expectRevert();
        ICreate3dR(f).deploy(salt, init);
    }

    /* ── limits through a router ────────────────────────────────────── */

    /// A V2-style sell is a transferFrom(holder -> pair) by a router: capped like a direct sell.
    function test_Limits_SellThroughARouterIsCapped() public {
        vm.prank(ALICE);
        t.approve(ROUTER, type(uint256).max);
        vm.prank(ROUTER);
        vm.expectRevert(bytes("PYTHAI: max sell"));
        t.transferFrom(ALICE, pair, 1000e18 + 1);
        vm.prank(ROUTER);
        t.transferFrom(ALICE, pair, 1000e18);
        assertEq(t.allowance(ALICE, ROUTER), type(uint256).max, "an unlimited allowance is not counted down");
    }

    function test_Limits_ExactAllowanceIsSpent_AndOneWeiMoreIsRefused() public {
        vm.prank(ALICE);
        t.approve(ROUTER, 10e18);
        vm.prank(ROUTER);
        vm.expectRevert(bytes("PYTHAI: allowance"));
        t.transferFrom(ALICE, BOB, 10e18 + 1);
        vm.prank(ROUTER);
        t.transferFrom(ALICE, BOB, 10e18);
        assertEq(t.allowance(ALICE, ROUTER), 0);
    }

    /// A deactivated pair is no longer a DEX: the caps stop applying to it, and reactivating restores them.
    function test_Limits_FollowThePairsActiveFlag() public {
        vm.prank(OV);
        t.setLiquidityPairActive(pair, false);
        assertFalse(t.wouldBeLimited(ALICE, pair, 5000e18));
        vm.prank(OV);
        t.setLiquidityPairActive(pair, true);
        assertTrue(t.wouldBeLimited(ALICE, pair, 5000e18));
        vm.prank(ALICE);
        vm.expectRevert(bytes("PYTHAI: max sell"));
        t.transfer(pair, 5000e18);
    }

    function testFuzz_Limits_WouldBeLimitedAgreesWithTransfer(uint96 v, bool buy) public {
        v = uint96(bound(v, 0, 20_000e18));
        address from = buy ? pair : ALICE;
        address to = buy ? ALICE : pair;
        bool limited = t.wouldBeLimited(from, to, v);
        vm.prank(from);
        if (limited) vm.expectRevert();
        t.transfer(to, v);
    }

    /* ── the role ───────────────────────────────────────────────────── */

    /// R-1 (AUDIT.md, accepted): the outgoing overlord keeps its limit exemption until the new one clears it.
    function test_R1_OutgoingOverlordKeepsItsExemption_UntilTheNewOneClearsIt() public {
        vm.prank(OV);
        t.transferOverlord(BOB);
        vm.prank(BOB);
        t.acceptOverlord();
        assertTrue(t.isLimitExempt(OV), "R-1: the old overlord is still exempt");
        vm.prank(OV);
        vm.expectRevert(bytes("PYTHAI: only overlord"));
        t.setLimitExempt(OV, true);
        vm.prank(BOB);
        t.setLimitExempt(OV, false);
        assertFalse(t.isLimitExempt(OV));
        vm.prank(OV);
        vm.expectRevert(bytes("PYTHAI: max sell"));
        t.transfer(pair, 1001e18);
    }

    function test_Role_APendingHandoverCanBeCancelled() public {
        vm.prank(OV);
        t.transferOverlord(BOB);
        vm.prank(OV);
        t.transferOverlord(address(0));
        vm.prank(BOB);
        vm.expectRevert(bytes("PYTHAI: not the pending overlord"));
        t.acceptOverlord();
        assertEq(t.overlord(), OV);
    }

    /* ── rescue ─────────────────────────────────────────────────────── */

    function test_Rescue_ATokenThatAnswersFalseIsNotReportedAsRescued() public {
        Liar l = new Liar();
        vm.prank(OV);
        vm.expectRevert(bytes("PYTHAI: rescue failed"));
        t.rescueToken(address(l), BOB, 1);
    }

    /// The token holds nobody's balance on their behalf, so rescue can never reach a holder's PYTHAI.
    function test_Rescue_CannotTouchAHoldersBalance() public {
        uint256 before = t.balanceOf(ALICE);
        vm.prank(OV);
        vm.expectRevert(bytes("PYTHAI: balance"));
        t.rescueToken(address(t), OV, 1); // the contract itself holds none
        assertEq(t.balanceOf(ALICE), before);
    }

    /* ── supply ─────────────────────────────────────────────────────── */

    function invariant_SupplyIsConservedAndNeverMinted() public view {
        uint256 sum;
        for (uint256 i = 0; i < mover.count(); i++) sum += t.balanceOf(mover.who(i));
        assertEq(sum, SUPPLY);
        assertEq(t.totalSupply(), SUPPLY);
    }

    function invariant_CapsNeverBelowTheirDefault() public view {
        assertGe(t.maxBuy(), 1000e18);
        assertGe(t.maxSell(), 1000e18);
    }
}
