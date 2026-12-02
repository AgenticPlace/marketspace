// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Hostile audit, angle A — FINDINGS. Every test here PASSES, and passing means the bad outcome happened.
// See A_REPORT.md for severity, preconditions and the suggested fix for each.

import {A_Base, NaiveMarket} from "./A_Base.t.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {IRoyaltyPolicy} from "../../src/interfaces/IRoyaltyPolicy.sol";

/// A royalty policy written by the agency creator, returning whatever the creator likes.
contract SelfServingPolicy is IRoyaltyPolicy {
    address public immutable me;

    constructor(address me_) {
        me = me_;
    }

    function royaltyInfo(uint256, uint256 salePrice) external view returns (address, uint256) {
        return (me, salePrice / 2);
    }

    function platformCut(uint256 salePrice) external view returns (address, uint256) {
        return (me, salePrice / 2); // the "platform" is the creator too
    }

    function royaltyBreakdown(uint256, uint256 salePrice)
        external
        view
        returns (address[] memory r, uint256[] memory a)
    {
        r = new address[](1);
        a = new uint256[](1);
        r[0] = me;
        a[0] = salePrice;
    }
}

contract A_FindingsTest is A_Base {
    /* ═══ A1 · an agency parent is sold empty: the seller drains it between listing and fill ═══ */

    /// "Selling the parent sells the agency, because the parent is what holds the children." Nothing binds
    /// a sale of the parent to what it holds. On any approval-based venue the seller keeps control of the
    /// children after listing, so the seller (or the seller's MEV bundle, ordered ahead of the buyer's fill)
    /// calls releaseAgent for every open agent and the buyer receives an empty parent. Worse, the record a
    /// buyer would check before paying, getAgency()/agentsOf(), still lists every agent afterwards.
    /// FIXED 2026-11-28 (partly; see A_REPORT). Was: the seller emptied a listed agency ahead of the fill while
    /// agentsOf and getAgency().owner stayed stale. Now a release is refused while the parent carries a
    /// single-token approval, the record follows every release, and contentsHash lets a venue assert contents.
    function test_A1_AgencyParentSoldEmpty_SellerFrontRunsTheFill() public {
        (uint256 aid, uint256[] memory ids) = _agency(alice, 5, 1);
        bytes32 h0 = agency.contentsHash(aid);

        vm.startPrank(alice);
        agency.approve(address(market), aid);
        market.list(address(agency), aid, 5 ether);
        vm.expectRevert(abi.encodeWithSelector(Agency.ParentListed.selector, aid));
        agency.releaseAgent(aid, ids[0]);
        vm.stopPrank();

        vm.prank(bob);
        market.buy{value: 5 ether}(address(agency), aid);
        assertEq(agency.ownerOf(aid), bob);
        assertEq(agency.getAgency(aid).owner, bob, "the record's owner follows the parent");
        assertEq(agency.agentsOf(aid).length, 5, "bob received every agent");
        assertEq(agency.contentsHash(aid), h0, "contents unchanged across the sale");

        // Bob releases one: the record and the commitment follow.
        vm.prank(bob);
        agency.releaseAgent(aid, ids[0]);
        assertEq(nft.ownerOf(ids[0]), bob);
        assertEq(agency.agentsOf(aid).length, 4, "agentsOf follows the release");
        assertTrue(agency.contentsHash(aid) != h0, "and so does contentsHash");
        assertEq(agency.agencyOfAgent(ids[0]), 0, "the reverse index is cleared");
    }

    /* ═══ A2 · a stale usage grant revives when the token comes home (N-2 fix bypass) ═══ */

    /// N-2 bound each grant to the owner it was made under. It never clears the grant, so if the token
    /// ever returns to that owner, every grant they made before the sale is live again, with its original
    /// expiry, and the intermediate owner could neither see it (getUsageGrant reads empty for them) nor know
    /// to revoke it. Any wash path does it: sell and buy back, a loan/escrow that returns the token, a
    /// bridge round trip, a marketplace cancellation that transfers back.
    /// FIXED 2026-11-28 (ownership epoch). Was: the pre-sale grant came back to life when the token returned.
    function test_A2_UsageGrant_RevivesAfterTransferAwayAndBack() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 0xff, uint64(block.timestamp + 365 days));

        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertFalse(nft.isUsageAuthorized(id, executor), "dead while bob owns it (N-2)");

        vm.warp(block.timestamp + 30 days);
        vm.prank(bob);
        nft.transferFrom(bob, alice, id);

        assertFalse(nft.isUsageAuthorized(id, executor), "the pre-sale grant stays dead after the round trip");
        assertEq(nft.getUsageGrant(id, executor).expiresAt, 0, "and reads as absent");
        // Alice can grant afresh under the new ownership.
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 0x1, uint64(block.timestamp + 1 days));
        assertTrue(nft.isUsageAuthorized(id, executor));
    }

    /// The same through the sealed-key door, with an approved-operator grant: the operator's approval was
    /// cleared by the first transfer, yet the operator's grant comes back with the token.
    /// FIXED 2026-11-28 (ownership epoch). Was: an ex-operator's grant revived on a sealed round trip.
    function test_A2_OperatorGrant_RevivesOnSealedRoundTrip() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(carol, id);
        vm.prank(carol);
        nft.authorizeUsage(id, mallory, 1, uint64(block.timestamp + 365 days));

        bytes memory k1 = "bob-key";
        bytes memory s1 = _sigTransfer(id, alice, bob, k1);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k1, s1);
        assertFalse(nft.isUsageAuthorized(id, mallory));

        bytes memory k2 = "alice-key-v2";
        bytes memory s2 = _sigTransfer(id, bob, alice, k2);
        vm.prank(bob);
        nft.transferWithSealedKey(bob, alice, id, k2, s2);
        assertFalse(nft.isUsageAuthorized(id, mallory), "carol's grant to mallory stays dead");
    }

    /* ═══ A3 · a clone made before a censura revocation escapes it (N-1 fix bypass) ═══ */

    /// N-1 closed cloning AFTER revocation. A child carries no thotRootOf, so a holder who clones while the
    /// root is still good keeps a copy of the same intelligence (same contentRoot) that the revoke gate
    /// never reaches: after the revocation the parent is frozen but the child moves and clones freely, and
    /// attachThotRoot refuses to attach the now-revoked root to the child, so no one can ever close it.
    /// An ordinary holder who expects a censure only needs to clone first (the clone fee is the only cost).
    /// FIXED 2026-11-28. Was: a clone made before a censura revocation escaped it for ever. Now the child
    /// inherits the parent's attached THOT root, so the revocation reaches it.
    function test_A3_PreRevocationClone_EscapesTheRevokeGateForever() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(minter, id); // audit C2: attaching needs the holder's consent
        vm.prank(minter);
        nft.attachThotRoot(id, THOT_ROOT);

        address aliceAlt = address(0xA2);
        bytes memory k = "alt-key";
        bytes memory cs = _sigClone(id, aliceAlt, k);
        vm.prank(alice);
        uint256 child = nft.cloneAgent(id, aliceAlt, k, cs);
        assertEq(nft.thotRootOf(child), THOT_ROOT, "the child inherits the attached root");

        vm.prank(censura);
        reg.revoke(THOT_ROOT, "censura");

        bytes memory ck = "bob-key-child";
        bytes memory csig = _sigTransfer(child, aliceAlt, bob, ck);
        vm.prank(aliceAlt);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.transferWithSealedKey(aliceAlt, bob, child, ck, csig);

        bytes memory gk = "carol-key";
        bytes memory gs = _sigClone(child, carol, gk);
        vm.prank(aliceAlt);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.cloneAgent(child, carol, gk, gs);
    }

    /* ═══ A4 · agentId: no uniqueness, first-come, and permanent across sales ═══ */

    /// Any holder of any iNFT can bind any mindX agentId, and two tokens can claim the same one. Through the
    /// permissionless Agency an outsider obtains an open token for the fee alone and squats a canonical id
    /// before the real token binds it; an indexer keyed on AgentIdBound / agentIdHash sees the squatter first.
    function test_A4_AgentId_SquattedByAnOutsiderThroughTheAgency() public {
        (uint256 aid, uint256[] memory ids) = _agency(mallory, 1, 66);
        vm.prank(mallory);
        agency.releaseAgent(aid, ids[0]);
        vm.prank(mallory);
        nft.bindAgentId(ids[0], "savante");

        uint256 real = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.bindAgentId(real, "savante");

        assertEq(nft.getAgentIdHash(ids[0]), nft.getAgentIdHash(real), "two tokens assert the same agentId");
        assertEq(nft.ownerOf(ids[0]), mallory, "and the first one is the squatter's");
    }

    /// The binding is one-shot per token and survives every transfer. A seller, or any operator the seller
    /// ever approved for the token, binds a hostile or impersonating id just before the sale and the buyer
    /// can never correct it.
    function test_A4_AgentId_SellerPoisonsTheBuyerPermanently() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(alice);
        nft.bindAgentId(id, "scam-drainer-bot");
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);

        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.AgentIdAlreadyBound.selector, id));
        nft.bindAgentId(id, "bob-agent");
        assertEq(nft.getAgentId(id), "scam-drainer-bot", "bob owns it, the seller named it, forever");
    }

    /* ═══ A5 · soulbound is per token, not per intelligence: clone to the buyer, burn the original ═══ */

    /// bind() promises the token "can never move". cloneAgent lets the holder of a soulbound token mint a
    /// copy of the same intelligence (same contentRoot, a key sealed for the recipient) to ANY address, then
    /// burn the original. Net effect: a soulbound intelligence was delivered to a buyer, and the holder no
    /// longer has it. The clone is soulbound too, which is exactly what makes this a clean sale of a
    /// "non-transferable" agent (the buyer even receives the bond as a feature).
    /// FIXED 2026-11-28. Was: clone the soulbound token to the buyer, burn the original. Now a soulbound
    /// intelligence clones only to its own holder.
    function test_A5_SoulboundIntelligenceSoldByCloneThenBurn() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.bind(id);
        bytes memory k = "bob-key";
        bytes memory cs = _sigClone(id, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.cloneAgent(id, bob, k, cs);
        assertEq(nft.ownerOf(id), alice);
    }

    /* ═══ A6 · a paid clearance is not bound to its payer: the owner spends a marketplace's payment ═══ */

    /// payRoyalty is callable by an approved operator "which is how a marketplace settles: it pays on its
    /// real price, then transfers". The clearance it buys belongs to the token, not to the payer or to a
    /// recipient. If the venue pays and transfers in separate transactions (an off-chain matched order, a
    /// keeper, a relayer that batches), the owner spends the clearance on a move of their own first. The
    /// venue's payment is gone, its transfer reverts RoyaltyUnpaid, and the owner moved an enforced token
    /// without paying anything.
    /// FIXED 2026-11-28. Was: the owner spent a clearance a venue had paid for. Now only the payer spends it.
    function test_A6_OwnerSpendsTheClearanceAMarketplacePaidFor() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 0.1 ether, 1000);
        address venue = address(0x7E7E);
        vm.deal(venue, 10 ether);
        vm.prank(alice);
        nft.approve(venue, id);
        vm.prank(venue);
        nft.payRoyalty{value: 0.5 ether}(id, 5 ether);

        address aliceAlt = address(0xA2);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, alice));
        nft.transferFrom(alice, aliceAlt, id);

        vm.prank(venue);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.ownerOf(id), bob, "the venue's paid move lands");
        assertTrue(nft.locked(id), "locked again for the next owner");
    }

    /* ═══ A7 · bindings that outlive a sale (stale on-chain pointers) ═══ */

    /// bankonVaultFor/bankonVaultRef ("the BANKON vault holding the sealed key escrow") and agenticPlaceFor
    /// are only cleared on burn. After a sealed-key sale the buyer's token still points at the SELLER's vault
    /// and listing. A client that fetches the key escrow from bankonVaultFor is pointed at the seller.
    /// FIXED 2026-11-28. Was: the seller's vault and listing pointers followed the token. Now cleared on transfer.
    function test_A7_VaultAndListingPointersSurviveTheSale() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        address aliceVault = address(0xA1A1);
        vm.startPrank(alice);
        nft.bindBankonVault(id, aliceVault, keccak256("alice-escrow"));
        nft.offerOnAgenticPlace(id, address(market), 1 ether, true, address(0));
        vm.stopPrank();

        bytes memory k = "bob-key";
        bytes memory s = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, s);

        assertEq(nft.bankonVaultFor(id), address(0), "no pointer to alice's key escrow");
        assertEq(nft.bankonVaultRef(id), bytes32(0));
        assertEq(nft.agenticPlaceFor(id), address(0), "nor to alice's listing");
    }

    /* ═══ A8 · the agency creator writes the royalty policy, platform cut included ═══ */

    /// royaltyFor is "delegated, never computed here. Creator royalty and platform cut are policy, and policy
    /// belongs to whoever runs the bazaar". But AgencyParams.royaltyPolicy is supplied by the creator, so the
    /// creator names the platform's receiver and amount too. A bazaar that settles on royaltyFor pays the
    /// creator twice, and 100% of the price here.
    function test_A8_CreatorChosenPolicyNamesItselfAsThePlatform() public {
        SelfServingPolicy pol = new SelfServingPolicy(mallory);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_B);
        Agency.AgencyParams memory p;
        p.royaltyPolicy = address(pol);
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(mallory);
        (uint256 aid, uint256[] memory ids) = agency.createAgency{value: total}(p, specs);

        (address c, uint256 ca, address pf, uint256 pa) = agency.royaltyFor(aid, ids[0], 10 ether);
        assertEq(c, mallory);
        assertEq(pf, mallory, "the platform receiver is the creator");
        assertEq(ca + pa, 10 ether, "the whole sale price is claimed");
    }
}
