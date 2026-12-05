// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import "forge-std/Test.sol";
import {Treasury} from "../src/treasury.sol";

interface ITrollView {
    function treasury() external view returns (address);
    function drawbridge() external view returns (address);
    function moat() external view returns (uint256);
}

/// The live Treasury on a fork of each testnet: what the Troll paid in is there, the OVERLORD redeems all of it,
/// no one else can, and the right passes on only by offer and acceptance. Skipped unless the RPC is set:
///   BASE_SEPOLIA_RPC=https://sepolia.base.org HEDERA_TESTNET_RPC=https://testnet.hashio.io/api forge test --match-contract TreasuryForkTest
contract TreasuryForkTest is Test {
    Treasury constant T = Treasury(payable(0xa1cA102D17D5Deb5636bfD85D76432BeaD2B9BF3));
    address constant TROLL = 0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0;
    address constant DRAWBRIDGE = 0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa;
    address constant OVERLORD = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169; // bankon.eth

    function _live(string memory env) internal {
        string memory rpc = vm.envOr(env, string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);

        // wiring: the Troll pays this Treasury, and this Treasury answers to bankon.eth
        assertEq(ITrollView(TROLL).treasury(), address(T), "troll.treasury");
        assertEq(ITrollView(TROLL).drawbridge(), DRAWBRIDGE, "troll.drawbridge");
        assertEq(T.overlord(), OVERLORD, "overlord");
        assertEq(T.pendingOverlord(), address(0), "an offer is standing");
        uint256 held = address(T).balance;
        assertGt(held, 0, "nothing collected yet");

        // no one else redeems, offers or accepts
        address stranger = makeAddr("stranger");
        vm.startPrank(stranger);
        vm.expectRevert(Treasury.NotOverlord.selector);
        T.redeem(payable(stranger), held);
        vm.expectRevert(Treasury.NotOverlord.selector);
        T.offerOverlord(stranger);
        vm.expectRevert(Treasury.NotOffered.selector);
        T.acceptOverlord();
        vm.stopPrank();

        // the OVERLORD redeems half; the books move with it
        address payable out = payable(makeAddr("out"));
        uint256 redeemedBefore = T.redeemed();
        vm.prank(OVERLORD);
        T.redeem(out, held / 2);
        assertEq(out.balance, held / 2, "paid out");
        assertEq(T.redeemed() - redeemedBefore, held / 2, "redeemed counter");

        // a new fee from the Troll's side still lands and is counted
        uint256 receivedBefore = T.received();
        vm.deal(TROLL, TROLL.balance + 1 ether);
        vm.prank(TROLL);
        (bool ok,) = address(T).call{value: 12345}("");
        assertTrue(ok, "pay-in failed");
        assertEq(T.received() - receivedBefore, 12345, "received counter");

        // hand the right to a DAIO: offer, accept, and the old OVERLORD is out
        address daio = makeAddr("daio");
        vm.prank(OVERLORD);
        T.offerOverlord(daio);
        vm.prank(daio);
        T.acceptOverlord();
        vm.prank(OVERLORD);
        vm.expectRevert(Treasury.NotOverlord.selector);
        T.redeem(out, 1);
        uint256 rest = address(T).balance;
        vm.prank(daio);
        T.redeem(out, rest);
        assertEq(address(T).balance, 0, "all redeemed");
    }

    function test_base_sepolia_treasury_collects_and_only_the_overlord_redeems() public {
        _live("BASE_SEPOLIA_RPC");
    }

    function test_hedera_testnet_treasury_collects_and_only_the_overlord_redeems() public {
        _live("HEDERA_TESTNET_RPC");
    }
}
