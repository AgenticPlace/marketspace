// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "inft4/iNFT_7857.sol";
import {RoyalT} from "../royalt.sol";

/// RoyalT is described as the royalty collector for iNFT sales. iNFT_7857 has two royalty paths, and this
/// file holds RoyalT against each:
///
///   advisory (ERC-2981)  a venue reads royaltyInfo and sends ETH to the receiver. RoyalT's receive()
///                        accrues it and render() forwards it. This works.
///   enforced (v4.2)      the token credits the receiver inside iNFT_7857 (royaltyBalance) and pays only
///                        when the receiver itself calls withdrawRoyalty. RoyalT has no function that
///                        makes that call, so a royalty credited to RoyalT cannot be collected.
contract RoyalT_iNFT_Test is Test {
    iNFT_7857 internal nft;
    RoyalT internal royalt;

    address internal admin = makeAddr("admin");
    address internal minter = makeAddr("minter");
    address internal treasury = makeAddr("treasury");
    address internal alice = makeAddr("alice");
    address internal venue = makeAddr("venue");
    address internal anyone = makeAddr("anyone");

    uint96 internal constant FIXED = 0.1 ether;

    function setUp() public {
        royalt = new RoyalT();
        // The advisory default: RoyalT as the ERC-2981 receiver at 162 basis points, the nearest whole
        // basis point to RoyalT's own 1.618...% (iNFT_7857 takes its rate in basis points).
        nft = new iNFT_7857("iNFT", "INFT", admin, address(royalt), 162, vm.addr(0xBEEF), treasury, 0);
        bytes32 role = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(role, minter);
        vm.deal(alice, 10 ether);
        vm.deal(venue, 10 ether);
    }

    function _mintEnforced() internal returns (uint256 id) {
        iNFT_7857.RoyaltyTerms memory terms =
            iNFT_7857.RoyaltyTerms({receiver: address(royalt), fixedWei: FIXED, bps: 162});
        vm.prank(minter);
        id = nft.mintOpenAgentWithRoyalty(
            alice, keccak256("root"), "0g://test", bytes32(uint256(1)), 2048, 8, "https://example.invalid/1", terms
        );
    }

    /// Advisory path: the venue pays the receiver the token names, and RoyalT forwards it to CROWN.
    function test_Advisory_venuePaysRoyalT_renderForwardsToCrown() public {
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(
            alice, keccak256("root"), "0g://test", bytes32(uint256(1)), 2048, 8, "https://example.invalid/1"
        );
        (address receiver, uint256 amount) = nft.royaltyInfo(id, 1 ether);
        assertEq(receiver, address(royalt));
        assertEq(amount, 0.0162 ether);

        vm.prank(venue);
        (bool ok,) = receiver.call{value: amount}("");
        assertTrue(ok);
        assertEq(royalt.accrued(), amount);

        address crown = royalt.CROWN();
        uint256 before = crown.balance;
        vm.prank(anyone);
        royalt.render();
        assertEq(crown.balance - before, amount);
    }

    /// The token's rate and RoyalT's own answer differ: 162 basis points against 1.6180339887498948%.
    /// A venue must read the token, not RoyalT, for a sale of that token.
    function test_Advisory_tokenRateIsWholeBasisPoints_RoyalTRateIsNot() public view {
        (, uint256 fromToken) = nft.royaltyInfo(1, 1 ether);
        (, uint256 fromRoyalT) = royalt.royaltyInfo(1, 1 ether);
        assertEq(fromToken, 0.0162 ether);
        assertEq(fromRoyalT, 16180339887498948);
        assertGt(fromToken, fromRoyalT);
    }

    /// Enforced path, as the code behaves: the royalty is held inside iNFT_7857 under RoyalT's address,
    /// RoyalT's own books show nothing, and no account other than RoyalT can withdraw it.
    function test_Enforced_royaltyCreditedToRoyalT_staysInsideTheToken() public {
        uint256 id = _mintEnforced();
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);

        assertEq(nft.royaltyBalance(address(royalt)), FIXED, "credited to RoyalT inside the token");
        assertEq(address(royalt).balance, 0);
        assertEq(royalt.accrued(), 0);

        vm.expectRevert(bytes("ROYALT/empty"));
        royalt.render();

        vm.prank(anyone);
        vm.expectRevert(iNFT_7857.NothingToWithdraw.selector);
        nft.withdrawRoyalty(payable(address(royalt)));
    }

    /// DEFECT, EXPECTED TO FAIL. The stated property is that RoyalT collects iNFT royalties and render()
    /// sends them to CROWN. For an enforced royalty that needs RoyalT to call
    /// iNFT_7857.withdrawRoyalty(RoyalT), and royalt.sol has no such call. This test tries every route
    /// open to an outside account and then asserts that CROWN was paid. It passes once RoyalT can pull
    /// what it is owed.
    function test_Defect_enforcedRoyaltyCreditedToRoyalT_reachesCrown() public {
        uint256 id = _mintEnforced();
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);

        address crown = royalt.CROWN();
        uint256 before = crown.balance;

        vm.startPrank(anyone);
        try nft.withdrawRoyalty(payable(address(royalt))) {} catch {}
        try royalt.render() {} catch {}
        vm.stopPrank();

        assertEq(crown.balance - before, FIXED, "an enforced royalty credited to RoyalT never reaches CROWN");
    }
}
