// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {Agency} from "../src/Agency.sol";
import {AgencyLaunch} from "./AgencyLaunch.sol";

/// Tries to move the token onward from inside the safe-mint or safe-transfer callback.
contract EscapeArtist is IERC721Receiver {
    bool public attempted;
    bool public escaped;
    address public receiverSeen;
    bool public lockedSeen;

    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external returns (bytes4) {
        attempted = true;
        // What the recipient can observe during the callback: the terms must already be in force.
        receiverSeen = iNFT_7857(payable(msg.sender)).royaltyTermsOf(tokenId).receiver;
        lockedSeen = iNFT_7857(payable(msg.sender)).locked(tokenId);
        try iNFT_7857(payable(msg.sender)).transferFrom(address(this), address(0xdead), tokenId) {
            escaped = true;
        } catch {}
        return this.onERC721Received.selector;
    }
}

contract RejectsETH {
    function withdrawTo(iNFT_7857 nft, address payable to) external {
        nft.withdrawRoyalty(to);
    }
}

contract ReentrantReceiver {
    iNFT_7857 internal nft;
    uint256 public calls;

    function pull(iNFT_7857 nft_) external {
        nft = nft_;
        nft_.withdrawRoyalty(payable(address(this)));
    }

    receive() external payable {
        calls++;
        try nft.withdrawRoyalty(payable(address(this))) {} catch {}
    }
}

abstract contract RoyaltyBase is Test {
    iNFT_7857 internal nft;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal oracle;
    address internal creator = makeAddr("creator");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal market = makeAddr("market");
    address internal treasury = makeAddr("treasury");

    uint96 internal constant FIXED = 0.1 ether;
    uint16 internal constant BPS = 1000; // 10%
    bytes32 internal constant META = bytes32(uint256(0xCCCC));
    bytes32 internal constant SKEY = keccak256("alice-key-v1");
    string internal constant URI = "0g://galileo/test";
    string internal constant TURI = "https://mindx.pythai.net/inft/test";

    uint256 internal nextRoot = 1;

    function setUp() public virtual {
        oracle = vm.addr(oraclePk);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, oracle, treasury, 0);
        bytes32 role = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(role, minter);
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(market, 100 ether);
    }

    function _terms() internal view returns (iNFT_7857.RoyaltyTerms memory) {
        return iNFT_7857.RoyaltyTerms({receiver: creator, fixedWei: FIXED, bps: BPS});
    }

    function _open(address to) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgentWithRoyalty(to, bytes32(nextRoot++), URI, META, 2048, 8, TURI, _terms());
    }

    function _sealed(address to) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintAgentWithRoyalty(to, bytes32(nextRoot++), URI, META, 2048, 8, SKEY, TURI, _terms());
    }

    function _unpaid(uint256 id) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id);
    }

    function _handoff(uint256 id, address from, address to, bytes memory key) internal view returns (bytes memory) {
        bytes32 digest = nft.sealedKeyDigest(
            id, from, to, nft.getPayload(id).contentRoot, keccak256(key), nft.oracleNonce(id)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _cloneProof(uint256 id, address to, bytes memory key) internal view returns (bytes memory) {
        bytes32 digest = nft.cloneDigest(
            id, to, nft.getPayload(id).contentRoot, keccak256(key), nft.oracleNonce(id)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, digest);
        return abi.encodePacked(r, s, v);
    }
}

/// @notice iNFT4.2: mint from the original contract with a hard-enforced royalty.
contract iNFT_7857_RoyaltyTest is RoyaltyBase {
    /* ── optional: nothing changes for a token minted without terms ──── */

    function test_Optional_PlainOpenMintStaysTransferable() public {
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(alice, bytes32(uint256(999)), URI, META, 2048, 8, TURI);

        assertFalse(nft.locked(id));
        assertEq(nft.royaltyTermsOf(id).receiver, address(0));
        (address r, uint256 amount) = nft.royaltyInfo(id, 1 ether);
        assertEq(r, admin);
        assertEq(amount, 0.05 ether, "advisory ERC-2981 default still applies");

        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.ownerOf(id), bob);
    }

    function test_Optional_PlainTokenHasNoRoyaltyToPay() public {
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(alice, bytes32(uint256(999)), URI, META, 2048, 8, TURI);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyNotEnforced.selector, id));
        nft.payRoyalty{value: 0}(id, 0);
    }

    /* ── mint ────────────────────────────────────────────────────────── */

    function test_Mint_Open_IsLockedWithTerms() public {
        vm.expectEmit(true, true, true, true);
        emit iNFT_7857.RoyaltyEnforced(1, creator, FIXED, BPS);
        vm.expectEmit(true, true, true, true);
        emit iNFT_7857.Locked(1);
        uint256 id = _open(alice);

        assertTrue(nft.locked(id));
        assertTrue(nft.openMint(id));
        assertEq(nft.royaltyTermsOf(id).receiver, creator);
        assertEq(nft.royaltyTermsOf(id).fixedWei, FIXED);
        assertEq(nft.royaltyTermsOf(id).bps, BPS);
    }

    function test_Mint_Sealed_IsLockedWithTerms() public {
        uint256 id = _sealed(alice);
        assertTrue(nft.locked(id));
        assertFalse(nft.openMint(id));
    }

    function test_Mint_RequiresMinterRole() public {
        vm.prank(alice);
        vm.expectRevert();
        nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(5)), URI, META, 2048, 8, TURI, _terms());
    }

    function test_Mint_RefusesZeroReceiver() public {
        iNFT_7857.RoyaltyTerms memory t = _terms();
        t.receiver = address(0);
        vm.prank(minter);
        vm.expectRevert(iNFT_7857.ZeroAddress.selector);
        nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(5)), URI, META, 2048, 8, TURI, t);
    }

    function test_Mint_RefusesBpsAboveCap() public {
        iNFT_7857.RoyaltyTerms memory t = _terms();
        t.bps = 2501;
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyBpsTooHigh.selector, uint16(2501)));
        nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(5)), URI, META, 2048, 8, TURI, t);
    }

    function test_Mint_SealedStillRequiresRealKeyHash() public {
        vm.prank(minter);
        vm.expectRevert(iNFT_7857.ZeroBytes32.selector);
        nft.mintAgentWithRoyalty(alice, bytes32(uint256(5)), URI, META, 2048, 8, bytes32(0), TURI, _terms());
    }

    function test_Mint_CallbackCannotEscape() public {
        EscapeArtist artist = new EscapeArtist();
        uint256 id = _open(address(artist));
        assertTrue(artist.attempted());
        assertFalse(artist.escaped());
        assertEq(artist.receiverSeen(), creator, "terms are in force before the mint callback");
        assertTrue(artist.lockedSeen());
        assertEq(nft.ownerOf(id), address(artist));
    }

    function test_Mint_Sealed_TermsInForceBeforeCallback() public {
        EscapeArtist artist = new EscapeArtist();
        uint256 id = _sealed(address(artist));
        assertFalse(artist.escaped());
        assertEq(artist.receiverSeen(), creator);
        assertTrue(artist.lockedSeen());
        assertEq(nft.ownerOf(id), address(artist));
    }

    /* ── soulbound while unpaid ──────────────────────────────────────── */

    function test_Unpaid_EveryTransferPathReverts() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, bob, id);
        vm.expectRevert(_unpaid(id));
        nft.safeTransferFrom(alice, bob, id);
        vm.expectRevert(_unpaid(id));
        nft.safeTransferFrom(alice, bob, id, "data");
        vm.stopPrank();
    }

    function test_Unpaid_ApprovedOperatorCannotMoveIt() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        nft.approve(market, id);
        nft.setApprovalForAll(bob, true);
        vm.stopPrank();

        vm.prank(market);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, market, id);
        vm.prank(bob);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, bob, id);
    }

    function test_Unpaid_SealedHandoffWithValidOracleProofReverts() public {
        uint256 id = _sealed(alice);
        bytes memory key = "bob-key";
        bytes memory proof = _handoff(id, alice, bob, key);
        vm.prank(alice);
        vm.expectRevert(_unpaid(id));
        nft.transferWithSealedKey(alice, bob, id, key, proof);
    }

    function testFuzz_Unpaid_NoCallerCanMoveIt(address caller, address to) public {
        vm.assume(to != address(0));
        uint256 id = _open(alice);
        vm.prank(caller);
        vm.expectRevert();
        nft.transferFrom(alice, to, id);
        assertEq(nft.ownerOf(id), alice);
    }

    /* ── pay, move once, relock ──────────────────────────────────────── */

    function test_Pay_BuysExactlyOneMove_ThenNextOwnerIsLocked() public {
        uint256 id = _open(alice);

        vm.expectEmit(true, true, true, true);
        emit iNFT_7857.RoyaltyPaid(id, alice, 0, FIXED);
        vm.expectEmit(true, true, true, true);
        emit iNFT_7857.Unlocked(id);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        assertFalse(nft.locked(id));

        vm.expectEmit(true, true, true, true);
        emit iNFT_7857.Locked(id);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);

        assertEq(nft.ownerOf(id), bob);
        assertTrue(nft.locked(id));
        vm.prank(bob);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(bob, alice, id);
    }

    function test_Pay_DeclaredPriceUsesGreaterOfFixedAndPercent() public {
        uint256 id = _open(alice);
        assertEq(nft.royaltyDue(id, 0), FIXED);
        assertEq(nft.royaltyDue(id, 0.5 ether), FIXED, "10% of 0.5 is below the floor");
        assertEq(nft.royaltyDue(id, 5 ether), 0.5 ether);

        vm.prank(alice);
        nft.payRoyalty{value: 0.5 ether}(id, 5 ether);
        assertEq(nft.royaltyBalance(creator), 0.5 ether);
        assertEq(nft.totalRoyaltyHeld(), 0.5 ether);
    }

    function test_Pay_EveryResalePaysTheOriginalReceiver() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.transferFrom(alice, bob, id);
        vm.stopPrank();

        vm.startPrank(bob);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.transferFrom(bob, alice, id);
        vm.stopPrank();

        assertEq(nft.royaltyBalance(creator), 2 * uint256(FIXED));
    }

    function test_Pay_RefusesWrongAmount() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyPaymentMismatch.selector, FIXED - 1, FIXED));
        nft.payRoyalty{value: FIXED - 1}(id, 0);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyPaymentMismatch.selector, FIXED + 1, FIXED));
        nft.payRoyalty{value: FIXED + 1}(id, 0);
        vm.stopPrank();
    }

    function test_Pay_StrangerCannotUnlock() public {
        uint256 id = _open(alice);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, bob));
        nft.payRoyalty{value: FIXED}(id, 0);
    }

    function test_Pay_CannotPayTwiceForOneMove() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyNotDue.selector, id));
        nft.payRoyalty{value: FIXED}(id, 0);
        vm.stopPrank();
    }

    function test_Paid_StrangerStillCannotTakeIt_AndClearanceSurvives() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);

        vm.prank(bob);
        vm.expectRevert();
        nft.transferFrom(alice, bob, id);

        assertEq(nft.ownerOf(id), alice);
        assertFalse(nft.locked(id));
    }

    function test_Pay_MarketplaceSettlesAsApprovedOperator() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.setApprovalForAll(market, true);

        vm.startPrank(market);
        nft.payRoyalty{value: 0.5 ether}(id, 5 ether);
        nft.transferFrom(alice, bob, id);
        vm.stopPrank();

        assertEq(nft.ownerOf(id), bob);
        assertTrue(nft.locked(id));
        assertEq(nft.royaltyBalance(creator), 0.5 ether);
    }

    function test_Paid_SafeTransferCallbackCannotReuseClearance() public {
        EscapeArtist artist = new EscapeArtist();
        uint256 id = _open(alice);
        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.safeTransferFrom(alice, address(artist), id);
        vm.stopPrank();

        assertTrue(artist.attempted());
        assertFalse(artist.escaped());
        assertEq(nft.ownerOf(id), address(artist));
        assertTrue(nft.locked(id));
    }

    /* ── sealed: payment and key handoff are both required ───────────── */

    function test_Sealed_PaidStillNeedsHandoff_ThenBothMoveIt() public {
        uint256 id = _sealed(alice);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);

        vm.prank(alice);
        vm.expectRevert(iNFT_7857.TransferRequiresSealedKey.selector);
        nft.transferFrom(alice, bob, id);

        bytes memory key = "bob-key";
        bytes memory proof = _handoff(id, alice, bob, key);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, key, proof);

        assertEq(nft.ownerOf(id), bob);
        assertTrue(nft.locked(id));
        assertEq(nft.getPayload(id).sealedKeyHash, keccak256(key));
    }

    /* ── clones cannot be the way out ────────────────────────────────── */

    function test_Clone_ChargesFloorOnTopOfFee_AndChildInheritsLock() public {
        vm.prank(admin);
        nft.setCloneFee(0.01 ether);
        uint256 id = _sealed(alice);
        bytes memory key = "child-key";

        bytes memory proof = _cloneProof(id, bob, key);
        vm.prank(alice);
        vm.expectRevert(
            abi.encodeWithSelector(iNFT_7857.CloneFeeUnderpaid.selector, 0.01 ether, 0.11 ether)
        );
        nft.cloneAgent{value: 0.01 ether}(id, bob, key, proof);

        vm.prank(alice);
        uint256 child = nft.cloneAgent{value: 0.11 ether}(id, bob, key, proof);

        assertEq(nft.royaltyBalance(creator), FIXED);
        assertEq(treasury.balance, 0.01 ether, "treasury gets the fee and not the royalty");
        assertEq(nft.royaltyTermsOf(child).receiver, creator);
        assertTrue(nft.locked(child));

        bytes memory key2 = "carol-key";
        bytes memory proof2 = _handoff(child, bob, alice, key2);
        vm.prank(bob);
        vm.expectRevert(_unpaid(child));
        nft.transferWithSealedKey(bob, alice, child, key2, proof2);
    }

    /* ── admin cannot override the terms or take the money ───────────── */

    function test_Admin_CannotChangeEnforcedTerms() public {
        uint256 id = _open(alice);
        vm.startPrank(admin);
        nft.setTokenRoyalty(id, admin, 0);
        nft.setDefaultRoyalty(admin, 0);
        vm.stopPrank();

        assertEq(nft.royaltyTermsOf(id).receiver, creator);
        assertEq(nft.royaltyDue(id, 0), FIXED);
        vm.prank(alice);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, bob, id);
    }

    function test_RoyaltyInfo_ReportsZeroSoVenuesDoNotChargeTwice() public {
        uint256 id = _open(alice);
        (address r, uint256 amount) = nft.royaltyInfo(id, 100 ether);
        assertEq(r, creator);
        assertEq(amount, 0);
    }

    function test_Sweep_CannotTouchRoyalties_ButTakesSurplus() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(nft).call{value: 1 ether}("");
        assertTrue(ok);

        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.SweepExceedsSurplus.selector, 1 ether + 1, 1 ether));
        nft.sweepEth(1 ether + 1);
        nft.sweepEth(1 ether);
        vm.stopPrank();

        assertEq(treasury.balance, 1 ether);
        assertEq(address(nft).balance, FIXED);
        vm.prank(creator);
        nft.withdrawRoyalty(payable(creator));
        assertEq(creator.balance, FIXED);
    }

    function test_Pause_BlocksMovesButNeverWithdrawals() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        vm.prank(admin);
        nft.pause();

        vm.prank(alice);
        vm.expectRevert();
        nft.transferFrom(alice, bob, id);

        vm.prank(creator);
        nft.withdrawRoyalty(payable(creator));
        assertEq(creator.balance, FIXED);
    }

    /* ── bond and burn ───────────────────────────────────────────────── */

    function test_Bond_SoulboundTokenRefusesPayment() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.bind(id);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.payRoyalty{value: FIXED}(id, 0);
    }

    function test_Bond_PaidThenBoundStaysPut() public {
        uint256 id = _open(alice);
        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.bind(id);
        assertTrue(nft.locked(id));
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.transferFrom(alice, bob, id);
        vm.stopPrank();
    }

    function test_Burn_StaysOpenWhileLocked() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.burn(id);
        assertFalse(nft.exists(id));
    }

    /* ── delivery: one free move, only for a token minted to its minter ─ */

    function test_Delivery_MinterMintedToSelf_OneFreeMoveThenLocked() public {
        uint256 id = _open(minter);
        assertFalse(nft.locked(id));

        vm.prank(minter);
        nft.transferFrom(minter, alice, id);
        assertEq(nft.ownerOf(id), alice);
        assertTrue(nft.locked(id));

        vm.prank(alice);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, minter, id);
    }

    function test_Delivery_NotOfferedWhenMintedToSomeoneElse() public {
        uint256 id = _open(alice);
        vm.prank(minter);
        vm.expectRevert(_unpaid(id));
        nft.transferFrom(alice, minter, id);
    }

    function test_Delivery_NothingIsDueBeforeIt() public {
        uint256 id = _open(minter);
        vm.deal(minter, FIXED);
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyNotDue.selector, id));
        nft.payRoyalty{value: FIXED}(id, 0);
    }

    /* ── pull payments ───────────────────────────────────────────────── */

    function test_Withdraw_PaysOutAndZeroes() public {
        uint256 id = _open(alice);
        vm.prank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);

        vm.startPrank(creator);
        nft.withdrawRoyalty(payable(creator));
        assertEq(creator.balance, FIXED);
        assertEq(nft.royaltyBalance(creator), 0);
        assertEq(nft.totalRoyaltyHeld(), 0);
        vm.expectRevert(iNFT_7857.NothingToWithdraw.selector);
        nft.withdrawRoyalty(payable(creator));
        vm.stopPrank();
    }

    function test_Withdraw_RefusesZeroAddress() public {
        vm.prank(creator);
        vm.expectRevert(iNFT_7857.ZeroAddress.selector);
        nft.withdrawRoyalty(payable(address(0)));
    }

    function test_Withdraw_ReceiverRejectingETHCannotBlockAMove() public {
        RejectsETH hostile = new RejectsETH();
        iNFT_7857.RoyaltyTerms memory t = _terms();
        t.receiver = address(hostile);
        vm.prank(minter);
        uint256 id = nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(77)), URI, META, 2048, 8, TURI, t);

        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.transferFrom(alice, bob, id);
        vm.stopPrank();
        assertEq(nft.ownerOf(id), bob);

        vm.expectRevert(iNFT_7857.EthTransferFailed.selector);
        hostile.withdrawTo(nft, payable(address(hostile)));
        assertEq(nft.royaltyBalance(address(hostile)), FIXED, "a failed withdrawal keeps the balance");

        uint256 before = bob.balance;
        hostile.withdrawTo(nft, payable(bob));
        assertEq(bob.balance, before + FIXED);
    }

    function test_Withdraw_ReentryGetsNothingExtra() public {
        ReentrantReceiver attacker = new ReentrantReceiver();
        iNFT_7857.RoyaltyTerms memory t = _terms();
        t.receiver = address(attacker);
        vm.prank(minter);
        uint256 id = nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(77)), URI, META, 2048, 8, TURI, t);
        uint256 other = _open(alice);

        vm.startPrank(alice);
        nft.payRoyalty{value: FIXED}(id, 0);
        nft.payRoyalty{value: FIXED}(other, 0);
        vm.stopPrank();

        attacker.pull(nft);

        assertEq(attacker.calls(), 1);
        assertEq(address(attacker).balance, FIXED);
        assertEq(address(nft).balance, FIXED, "the other receiver's royalty is intact");
    }

    function testFuzz_Due_IsGreaterOfFixedAndPercent(uint128 price, uint96 fixedWei, uint16 bps) public {
        bps = uint16(bound(bps, 0, 2500));
        iNFT_7857.RoyaltyTerms memory t = iNFT_7857.RoyaltyTerms(creator, fixedWei, bps);
        vm.prank(minter);
        uint256 id = nft.mintOpenAgentWithRoyalty(alice, bytes32(uint256(77)), URI, META, 2048, 8, TURI, t);
        uint256 byBps = (uint256(price) * bps) / 10_000;
        assertEq(nft.royaltyDue(id, price), fixedWei > byBps ? fixedWei : byBps);
    }
}

/// @notice iNFT4.2: the same royalty, minted through the factory.
contract Agency_RoyaltyTest is RoyaltyBase {
    Agency internal agency;
    address internal feeRecipient = makeAddr("feeRecipient");

    function setUp() public override {
        super.setUp();
        agency = new Agency(address(nft), admin, feeRecipient, AgencyLaunch.open());
        bytes32 role = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(role, address(agency));
    }

    function _spec(bool sealed_, bool soulbound) internal returns (Agency.AgentSpec memory) {
        return Agency.AgentSpec({
            contentRoot: bytes32(nextRoot++),
            storageURI: URI,
            metadataRoot: META,
            dimensions: 2048,
            parallelUnits: 8,
            tokenURI: TURI,
            sealed_: sealed_,
            sealedKeyHash: sealed_ ? SKEY : bytes32(0),
            identityData: "",
            soulbound: soulbound
        });
    }

    function _params() internal view returns (Agency.AgencyParams memory) {
        return Agency.AgencyParams({owner: alice, identity: address(0), royaltyPolicy: address(0), label: "a"});
    }

    /// Two open agents: the first enforced, the second not.
    function _mixed() internal returns (uint256 agencyId, uint256[] memory ids) {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
        specs[0] = _spec(false, false);
        specs[1] = _spec(false, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](2);
        terms[0] = _terms();
        (agencyId, ids) = agency.createAgencyWithRoyalty(_params(), specs, terms);
    }

    function test_Factory_EachAgentChoosesForItself() public {
        (uint256 agencyId, uint256[] memory ids) = _mixed();
        assertEq(nft.royaltyTermsOf(ids[0]).receiver, creator);
        assertEq(nft.royaltyTermsOf(ids[1]).receiver, address(0));
        assertEq(agency.royaltyAgentsHeld(agencyId), 1);
        assertEq(agency.ownerOf(agencyId), alice);
    }

    function test_Factory_PlainCreateAgencyIsUnchanged_AndParentSells() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(false, false);
        (uint256 agencyId, uint256[] memory ids) = agency.createAgency(_params(), specs);

        assertEq(nft.royaltyTermsOf(ids[0]).receiver, address(0));
        assertEq(agency.royaltyAgentsHeld(agencyId), 0);
        vm.prank(alice);
        agency.transferFrom(alice, bob, agencyId);
        assertEq(agency.ownerOf(agencyId), bob);
    }

    function test_Factory_RefusesCountMismatch() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
        specs[0] = _spec(false, false);
        specs[1] = _spec(false, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](1);
        terms[0] = _terms();
        vm.expectRevert(abi.encodeWithSelector(Agency.RoyaltyCountMismatch.selector, 1, 2));
        agency.createAgencyWithRoyalty(_params(), specs, terms);
    }

    function test_Factory_RefusesSealedEnforcedAgent() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(true, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](1);
        terms[0] = _terms();
        vm.expectRevert(abi.encodeWithSelector(Agency.SealedRoyaltyNotDeliverable.selector, 0));
        agency.createAgencyWithRoyalty(_params(), specs, terms);
    }

    function test_Factory_SealedWithoutRoyaltyStillMints() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(true, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](1);
        (, uint256[] memory ids) = agency.createAgencyWithRoyalty(_params(), specs, terms);
        assertEq(nft.royaltyTermsOf(ids[0]).receiver, address(0));
    }

    function test_Factory_ReleaseIsFreeAndLocksInOwnersHands() public {
        (uint256 agencyId, uint256[] memory ids) = _mixed();
        assertFalse(nft.locked(ids[0]), "not locked until delivered");

        vm.prank(alice);
        agency.releaseAgent(agencyId, ids[0]);

        assertEq(nft.ownerOf(ids[0]), alice);
        assertTrue(nft.locked(ids[0]));
        assertEq(agency.royaltyAgentsHeld(agencyId), 0);
        assertEq(nft.royaltyBalance(creator), 0, "delivery is not a sale");

        vm.startPrank(alice);
        vm.expectRevert(_unpaid(ids[0]));
        nft.transferFrom(alice, bob, ids[0]);
        nft.payRoyalty{value: FIXED}(ids[0], 0);
        nft.transferFrom(alice, bob, ids[0]);
        vm.stopPrank();
        assertEq(nft.ownerOf(ids[0]), bob);
        assertEq(nft.royaltyBalance(creator), FIXED);
    }

    function test_Factory_ParentCannotBeSoldWhileHoldingEnforcedAgents() public {
        (uint256 agencyId, uint256[] memory ids) = _mixed();
        bytes memory held = abi.encodeWithSelector(Agency.AgencyHoldsRoyaltyAgents.selector, agencyId, 1);

        vm.startPrank(alice);
        vm.expectRevert(held);
        agency.transferFrom(alice, bob, agencyId);
        vm.expectRevert(held);
        agency.safeTransferFrom(alice, bob, agencyId);

        agency.releaseAgent(agencyId, ids[0]);
        agency.transferFrom(alice, bob, agencyId);
        vm.stopPrank();
        assertEq(agency.ownerOf(agencyId), bob);
    }

    function test_Factory_ReleasingUnenforcedAgentDoesNotFreeTheParent() public {
        (uint256 agencyId, uint256[] memory ids) = _mixed();
        vm.startPrank(alice);
        agency.releaseAgent(agencyId, ids[1]);
        assertEq(agency.royaltyAgentsHeld(agencyId), 1);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyHoldsRoyaltyAgents.selector, agencyId, 1));
        agency.transferFrom(alice, bob, agencyId);
        vm.stopPrank();
    }

    function test_Factory_SecondReleaseCannotUnderCount() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
        specs[0] = _spec(false, false);
        specs[1] = _spec(false, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](2);
        terms[0] = _terms();
        terms[1] = _terms();
        (uint256 agencyId, uint256[] memory ids) = agency.createAgencyWithRoyalty(_params(), specs, terms);

        vm.startPrank(alice);
        agency.releaseAgent(agencyId, ids[0]);
        vm.expectRevert();
        agency.releaseAgent(agencyId, ids[0]);
        vm.stopPrank();
        assertEq(agency.royaltyAgentsHeld(agencyId), 1);
    }

    function test_Factory_OnlyParentOwnerCanRelease() public {
        (uint256 agencyId, uint256[] memory ids) = _mixed();
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, agencyId));
        agency.releaseAgent(agencyId, ids[0]);
    }

    function test_Factory_SoulboundAndRoyaltyLocksForeverOnDelivery() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(false, true);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](1);
        terms[0] = _terms();
        (uint256 agencyId, uint256[] memory ids) = agency.createAgencyWithRoyalty(_params(), specs, terms);

        vm.startPrank(alice);
        agency.releaseAgent(agencyId, ids[0]);
        assertEq(nft.bondOf(ids[0]), 2);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, ids[0]));
        nft.payRoyalty{value: FIXED}(ids[0], 0);
        vm.stopPrank();
    }

    function test_Factory_FeeIsUnchangedByRoyalty() public {
        vm.txGasPrice(1 gwei);
        (,,, uint256 total) = agency.quote(2, address(0));
        assertGt(total, 0);

        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
        specs[0] = _spec(false, false);
        specs[1] = _spec(false, false);
        iNFT_7857.RoyaltyTerms[] memory terms = new iNFT_7857.RoyaltyTerms[](2);
        terms[0] = _terms();
        vm.prank(bob);
        agency.createAgencyWithRoyalty{value: total}(_params(), specs, terms);

        assertEq(feeRecipient.balance, total);
        assertEq(nft.royaltyBalance(creator), 0);
    }
}

/// Random actors drive both tokens; the invariants below must hold after every call.
contract RoyaltyHandler is Test {
    iNFT_7857 public nft;
    address[] public actors;
    uint256[] public ids;
    uint256 public payments;
    uint256 public moves;
    uint256 public unpaidMoves;
    uint256 internal root = 1_000_000;
    address internal minter;

    constructor(iNFT_7857 nft_, address[] memory actors_, address minter_) {
        nft = nft_;
        actors = actors_;
        minter = minter_;
    }

    function _actor(uint256 s) internal view returns (address) {
        return actors[s % actors.length];
    }

    function mint(uint256 who, uint96 fixedWei, uint16 bps) external {
        iNFT_7857.RoyaltyTerms memory t =
            iNFT_7857.RoyaltyTerms(_actor(who + 1), fixedWei % 1 ether, bps % 2501);
        vm.prank(minter);
        ids.push(nft.mintOpenAgentWithRoyalty(_actor(who), bytes32(root++), "u", "", 2048, 8, "", t));
    }

    function pay(uint256 which, uint96 declared) external {
        if (ids.length == 0) return;
        uint256 id = ids[which % ids.length];
        address owner = nft.ownerOf(id);
        uint256 due = nft.royaltyDue(id, declared);
        vm.deal(owner, due);
        vm.prank(owner);
        try nft.payRoyalty{value: due}(id, declared) {
            payments++;
        } catch {}
    }

    function tryMove(uint256 which, uint256 to) external {
        if (ids.length == 0) return;
        uint256 id = ids[which % ids.length];
        address owner = nft.ownerOf(id);
        bool wasLocked = nft.locked(id);
        vm.prank(owner);
        try nft.transferFrom(owner, _actor(to), id) {
            moves++;
            if (wasLocked) unpaidMoves++;
        } catch {}
    }

    function withdraw(uint256 who) external {
        address a = _actor(who);
        vm.prank(a);
        try nft.withdrawRoyalty(payable(a)) {} catch {}
    }
}

contract iNFT_7857_RoyaltyInvariantTest is Test {
    iNFT_7857 internal nft;
    RoyaltyHandler internal handler;
    address[] internal actors;

    function setUp() public {
        address admin = address(0xA11CE);
        address minter = address(0xB0B);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, address(0), makeAddr("t"), 0);
        bytes32 role = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(role, minter);
        actors.push(makeAddr("a"));
        actors.push(makeAddr("b"));
        actors.push(makeAddr("c"));
        handler = new RoyaltyHandler(nft, actors, minter);
        targetContract(address(handler));
    }

    function invariant_NoMoveWithoutPayment() public view {
        assertEq(handler.unpaidMoves(), 0);
    }

    function invariant_MovesNeverExceedPayments() public view {
        assertLe(handler.moves(), handler.payments());
    }

    function invariant_HeldEqualsBalanceAndSumOfReceivers() public view {
        uint256 owed;
        for (uint256 i; i < actors.length; i++) {
            owed += nft.royaltyBalance(actors[i]);
        }
        assertEq(owed, nft.totalRoyaltyHeld());
        assertEq(address(nft).balance, owed);
    }
}
