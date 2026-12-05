// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {RoyalT} from "../royalt.sol";

/// Destroys itself in its constructor and sends its balance to `to`, without calling `to`.
contract ForcedSender {
    constructor(address payable to) payable {
        selfdestruct(to);
    }
}

/// Every statement the header of royalt.sol makes, held to the code. No test assumes a particular CROWN:
/// each reads the constant, so the suite still passes after CROWN is set to the collecting address. The one
/// test about the placeholder is `test_Crown_readyForDeployment`, which fails on purpose when asked to.
contract RoyalTTest is Test {
    RoyalT internal royalt;
    address internal crown;
    address internal payer = makeAddr("payer");
    address internal anyone = makeAddr("anyone");

    address internal constant BURN = 0x000000000000000000000000000000000000dEaD;
    uint256 internal constant RATE = 16180339887498948;

    event Tribute(address indexed source, uint256 amount);
    event Rendered(address indexed caller, uint256 amount);

    function setUp() public {
        royalt = new RoyalT();
        crown = royalt.CROWN();
        vm.deal(payer, 100 ether);
    }

    function _pay(uint256 amount) internal {
        vm.prank(payer);
        (bool ok,) = address(royalt).call{value: amount}("");
        assertTrue(ok, "RoyalT accepts plain ETH");
    }

    // ------------------------------------------------------------------ receiving

    function test_Receive_accruesAndEmitsTribute() public {
        vm.expectEmit(true, false, false, true, address(royalt));
        emit Tribute(payer, 1 ether);
        _pay(1 ether);
        assertEq(royalt.accrued(), 1 ether);
        assertEq(address(royalt).balance, 1 ether);
        assertEq(royalt.renderedTotal(), 0);
    }

    function test_Receive_sumsSeveralPayments() public {
        _pay(1 ether);
        _pay(2 ether);
        _pay(3 wei);
        assertEq(royalt.accrued(), 3 ether + 3 wei);
    }

    function test_Receive_zeroValueIsAcceptedAndChangesNothing() public {
        _pay(0);
        assertEq(royalt.accrued(), 0);
    }

    /// There is no fallback: a call that carries data is refused, so a payment cannot arrive unaccounted
    /// through a mistyped function call.
    function test_CallWithDataIsRefused() public {
        vm.prank(payer);
        (bool ok,) = address(royalt).call{value: 1 ether}(hex"deadbeef");
        assertFalse(ok);
        assertEq(address(royalt).balance, 0);
    }

    // ------------------------------------------------------------------ render

    function test_Render_sendsEverythingAccruedToCrown_calledByAnyone() public {
        _pay(5 ether);
        uint256 before = crown.balance;

        vm.expectEmit(true, false, false, true, address(royalt));
        emit Rendered(anyone, 5 ether);
        vm.prank(anyone);
        royalt.render();

        assertEq(crown.balance - before, 5 ether, "CROWN received all of it");
        assertEq(address(royalt).balance, 0, "RoyalT keeps nothing");
        assertEq(royalt.accrued(), 0);
        assertEq(royalt.renderedTotal(), 5 ether);
        assertEq(anyone.balance, 0, "the caller is paid nothing");
    }

    function test_Render_revertsWhenNothingAccrued() public {
        vm.expectRevert(bytes("ROYALT/empty"));
        royalt.render();
    }

    function test_Render_twiceInARowTheSecondReverts() public {
        _pay(1 ether);
        royalt.render();
        vm.expectRevert(bytes("ROYALT/empty"));
        royalt.render();
    }

    function test_Render_totalsAcrossCycles() public {
        uint256 before = crown.balance;
        _pay(1 ether);
        royalt.render();
        _pay(2 ether);
        _pay(4 ether);
        royalt.render();
        assertEq(royalt.renderedTotal(), 7 ether);
        assertEq(crown.balance - before, 7 ether);
        assertEq(royalt.accrued(), 0);
    }

    /// If CROWN is a contract that refuses ETH, render reverts and the accrued amount is still owed.
    function test_Render_revertsAndKeepsAccruedWhenCrownRefuses() public {
        _pay(1 ether);
        vm.etch(crown, hex"60006000fd"); // PUSH1 0 PUSH1 0 REVERT
        vm.expectRevert(bytes("ETH_TRANSFER_FAILED"));
        royalt.render();
        assertEq(royalt.accrued(), 1 ether);
        assertEq(royalt.renderedTotal(), 0);
        assertEq(address(royalt).balance, 1 ether);
    }

    function testFuzz_Accounting_receivedEqualsAccruedPlusRendered(uint96 a, uint96 b, bool renderBetween) public {
        vm.deal(payer, uint256(a) + uint256(b));
        _pay(a);
        if (renderBetween && a > 0) royalt.render();
        _pay(b);
        assertEq(royalt.accrued() + royalt.renderedTotal(), uint256(a) + uint256(b));
        assertEq(address(royalt).balance, royalt.accrued(), "the balance is exactly what is owed to CROWN");
    }

    // ------------------------------------------------------------------ ERC-2981 royaltyInfo

    function test_RoyaltyInfo_rateConstant() public view {
        assertEq(royalt.GOLDEN_ROYALTY_WAD(), RATE);
    }

    function test_RoyaltyInfo_onOneEther() public view {
        (address receiver, uint256 amount) = royalt.royaltyInfo(1, 1 ether);
        assertEq(receiver, crown);
        assertEq(amount, RATE, "1.6180339887498948% of 1 ether");
    }

    function test_RoyaltyInfo_roundsDown_smallPrices() public view {
        (, uint256 zero) = royalt.royaltyInfo(1, 61); // 61 * 0.01618... = 0.98
        assertEq(zero, 0);
        (, uint256 one) = royalt.royaltyInfo(1, 62); // 62 * 0.01618... = 1.003
        assertEq(one, 1);
        (, uint256 none) = royalt.royaltyInfo(1, 0);
        assertEq(none, 0);
    }

    function testFuzz_RoyaltyInfo_sameForEveryTokenId(uint256 tokenA, uint256 tokenB, uint128 price) public view {
        (address ra, uint256 a) = royalt.royaltyInfo(tokenA, price);
        (address rb, uint256 b) = royalt.royaltyInfo(tokenB, price);
        assertEq(ra, crown);
        assertEq(rb, crown);
        assertEq(a, b);
        assertEq(a, uint256(price) * RATE / 1e18);
        assertLe(a, price, "a royalty never exceeds the price");
    }

    /// The multiplication is not widened: a sale price above type(uint256).max / GOLDEN_ROYALTY_WAD
    /// (about 7.15e60 wei) makes royaltyInfo revert with an arithmetic panic instead of answering.
    function test_RoyaltyInfo_revertsAboveTheOverflowBoundary() public {
        uint256 last = type(uint256).max / RATE;
        (, uint256 amount) = royalt.royaltyInfo(1, last);
        assertEq(amount, last * RATE / 1e18);
        vm.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        royalt.royaltyInfo(1, last + 1);
    }

    // ------------------------------------------------------------------ what RoyalT does not do

    /// ETH that arrives without running receive() (here from a contract destroying itself; a block reward
    /// address does the same) is not counted in `accrued`. render() sends `accrued` only, and no other
    /// function moves ETH, so that amount stays in the contract for good.
    function test_ForcedEthIsNotAccruedAndNeverLeaves() public {
        _pay(1 ether);
        new ForcedSender{value: 2 ether}(payable(address(royalt)));
        assertEq(address(royalt).balance, 3 ether);
        assertEq(royalt.accrued(), 1 ether);

        royalt.render();
        assertEq(address(royalt).balance, 2 ether, "the forced ETH is left behind");
        vm.expectRevert(bytes("ROYALT/empty"));
        royalt.render();
    }

    // ------------------------------------------------------------------ CROWN

    /// CROWN must be set to the collecting address before this file is compiled for deployment. As written
    /// it is the burn address. This test passes either way unless ROYALT_REQUIRE_CROWN=true is set, which a
    /// deployment run must set: then it fails while CROWN is still the burn address or zero.
    function test_Crown_readyForDeployment() public {
        bool placeholder = crown == BURN || crown == address(0);
        if (vm.envOr("ROYALT_REQUIRE_CROWN", false)) {
            assertFalse(placeholder, "CROWN is still the placeholder: set it in royalt.sol before deploying");
        } else {
            emit log_named_address("CROWN", crown);
            emit log_named_string("CROWN is", placeholder ? "the placeholder (not deployable)" : "set");
        }
    }
}
