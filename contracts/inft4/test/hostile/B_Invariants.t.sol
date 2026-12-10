// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {THOT_v1} from "../../src/THOT_v1.sol";
import {B_SuiteHandler} from "./handlers/B_SuiteHandler.sol";
import {AgencyLaunch} from "../AgencyLaunch.sol";

/// @title  B_Invariants — angle B: the whole suite under one stateful fuzzer
/// @notice iNFT_7857 + Agency + THOT_v1 (Fee inlined in Agency) on one deployment, driven by
///         B_SuiteHandler. Selectors are set deliberately with targetSelector; reverts are expected and
///         allowed. Each invariant below is derived from a sentence in the source or AUDIT.md; the
///         sentence is quoted next to it.
///
///         Run (the numbers in B_REPORT.md):
///           FOUNDRY_INVARIANT_RUNS=1024 FOUNDRY_INVARIANT_DEPTH=256 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false \
///             forge test --match-path 'test/hostile/B_Invariants.t.sol'
contract B_InvariantsTest is Test {
    iNFT_7857 internal nft;
    Agency internal agency;
    THOT_v1 internal thot;
    B_SuiteHandler internal h;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal treasury = address(0x7EA5);
    address internal bankon = address(0xBA0C0);
    address internal royaltyTo = address(0xCAFE);
    address internal pillar = address(0x9111);

    uint256 internal constant CLONE_FEE = 0.001 ether;

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, address(0xD00D), 500, vm.addr(oraclePk), treasury, CLONE_FEE);
        agency = new Agency(address(nft), admin, bankon, AgencyLaunch.open());
        thot = new THOT_v1("THOT", "THOT", admin);
        vm.startPrank(admin);
        nft.grantRole(nft.MINTER_ROLE(), minter);
        nft.grantRole(nft.MINTER_ROLE(), address(agency));
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        vm.stopPrank();

        h = new B_SuiteHandler(nft, agency, thot, oraclePk, minter, admin, treasury, bankon, royaltyTo, pillar);
        vm.txGasPrice(3 gwei);

        bytes4[] memory s = new bytes4[](24);
        s[0] = h.mintSealed.selector;
        s[1] = h.mintOpen.selector;
        s[2] = h.mintRoyalty.selector;
        s[3] = h.clone.selector;
        s[4] = h.sealedTransfer.selector;
        s[5] = h.openTransfer.selector;
        s[6] = h.payRoyalty.selector;
        s[7] = h.withdrawRoyalty.selector;
        s[8] = h.bindToken.selector;
        s[9] = h.grant.selector;
        s[10] = h.revoke.selector;
        s[11] = h.warp.selector;
        s[12] = h.burn.selector;
        s[13] = h.createAgency.selector;
        s[14] = h.releaseAgent.selector;
        s[15] = h.moveAgencyParent.selector;
        s[16] = h.thotCommit.selector;
        s[17] = h.thotTransfer.selector;
        s[18] = h.sweep.selector;
        s[19] = h.forceFeed.selector;
        s[20] = h.plainSendToNft.selector;
        s[21] = h.setGasPrice.selector;
        // weight the owner-changing paths, which are where grants and supply can drift
        s[22] = h.openTransfer.selector;
        s[23] = h.grant.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: s}));
        targetContract(address(h));
        // Senders are pinned to plain EOAs. Left to itself, forge 0.3.0 sometimes picks a contract under
        // test as the tx sender and, with a non-zero tx.gasprice, credits it the unused-gas refund
        // ((gas limit − gas used) × gasprice, ~3.22 ETH at 3 gwei) — ETH from nowhere that would break the
        // conservation invariants for a reason that is not on chain. The actors inside the handler are
        // chosen by the handler, not by the sender, so this narrows nothing.
        targetSender(address(0x5E1));
        targetSender(address(0x5E2));
        targetSender(address(0x5E3));
    }

    /* ═══ the handler is not vacuous ═════════════════════════════════ */

    /// A handler that swallows every revert can pass every invariant by doing nothing. This drives it with
    /// 3,000 pseudo-random calls and requires each action to have SUCCEEDED at least once, then checks the
    /// invariants on the resulting state.
    function test_B_handlerReachesEveryPath() public {
        for (uint256 i = 0; i < 3000; i++) {
            uint256 r = uint256(keccak256(abi.encode(i)));
            uint256 r2 = uint256(keccak256(abi.encode(r)));
            uint256 a = r % 22;
            if (a == 0) h.mintSealed(r2, r2 >> 8, r2 >> 16);
            else if (a == 1) h.mintOpen(r2, r2 >> 8);
            else if (a == 2) h.mintRoyalty(r2, r2 >> 8, uint96(r2 >> 16), uint16(r2 >> 128), (r2 >> 200) & 1 == 1);
            else if (a == 3) h.clone(r2, r2 >> 8, r2 >> 16, uint8(r2 >> 24), uint96(r2 >> 32));
            else if (a == 4) h.sealedTransfer(r2, r2 >> 8, r2 >> 16);
            else if (a == 5) h.openTransfer(r2, r2 >> 8);
            else if (a == 6) h.payRoyalty(r2, r2 >> 8);
            else if (a == 7) h.withdrawRoyalty();
            else if (a == 8 && i % 5 == 0) h.bindToken(r2);
            else if (a == 9) h.grant(r2, r2 >> 8, uint64(r2 >> 16));
            else if (a == 10) h.revoke(r2);
            else if (a == 11) h.warp(uint32(r2));
            else if (a == 12 && i % 3 == 0) h.burn(r2);
            else if (a == 13) {
                h.createAgency(r2, uint8(r2 >> 8), uint8(r2 >> 16) % 3 == 1 ? 0 : uint8(r2 >> 16), uint96(r2 >> 24),
                    uint8(r2 >> 120), uint8(r2 >> 128), uint8(r2 >> 136), r2 >> 144, (r2 >> 250) & 1 == 1);
            }
            else if (a == 14) h.releaseAgent(r2, r2 >> 8);
            else if (a == 15) h.moveAgencyParent(r2, r2 >> 8);
            else if (a == 16) h.thotCommit(r2, r2 >> 8, r2 >> 16, r2 >> 24, (r2 >> 32) & 1 == 1);
            else if (a == 17) h.thotTransfer(r2, r2 >> 8);
            else if (a == 18) h.sweep(r2, false);
            else if (a == 19) h.forceFeed(uint96(r2), uint8(r2 >> 100), (r2 >> 200) & 1 == 1);
            else if (a == 20) h.plainSendToNft(uint96(r2));
            else if (a == 21) h.setGasPrice(uint8(r2), r2 >> 8);
        }
        string[21] memory k = [
            "mintSealed", "mintOpen", "mintRoyalty", "clone", "sealedTransfer", "openTransfer", "payRoyalty",
            "withdrawRoyalty", "bind", "grant", "revoke", "burn", "createAgency", "createAgencyAtGp0",
            "releaseAgent", "moveAgencyParent", "thotCommit", "thotTransfer", "sweep", "forceFeed", "plainSendToNft"
        ];
        for (uint256 j = 0; j < k.length; j++) {
            emit log_named_uint(k[j], h.oks(bytes32(bytes(k[j]))));
            assertGt(h.oks(bytes32(bytes(k[j]))), 0, k[j]);
        }
        invariant_B_supplyEqualsSumOfBalances();
        invariant_B_noOrphanNoReuse();
        invariant_B_sealedOpenExclusive();
        invariant_B_grantOnlyUnderItsOwner();
        invariant_B_agencyFeeConservation();
        invariant_B_nftEthAccounting();
        invariant_B_agencyHoldsItsAgents();
        invariant_B_thotAnchorsImmutable();
        invariant_B_royaltyInfoBounded();
    }

    /* ═══ ownership and supply ═══════════════════════════════════════ */

    /// iNFT has no totalSupply(); minted − burned is the supply, and every token sits with a known
    /// holder (the handler only ever sends to its actors or to the Agency).
    function invariant_B_supplyEqualsSumOfBalances() public view {
        uint256 sum = nft.balanceOf(address(agency)) + nft.balanceOf(minter);
        for (uint256 i = 0; i < h.actorsLength(); i++) sum += nft.balanceOf(h.actors(i));
        assertEq(nft.totalMinted(), h.idsLength(), "every minted id is in the ghost ledger");
        assertEq(sum, nft.totalMinted() - h.burnedCount(), "supply = sum of balances");

        uint256 tsum;
        for (uint256 i = 0; i < h.actorsLength(); i++) tsum += thot.balanceOf(h.actors(i));
        assertEq(tsum, h.thotIdsLength(), "THOT supply = sum of balances");
    }

    /// "roots are one-shot" and ids come from a monotone counter: no id is ever reused, a burned id has no
    /// owner, and every live id has one.
    function invariant_B_noOrphanNoReuse() public view {
        assertFalse(h.bad_idReuse(), "an id was minted twice");
        for (uint256 i = 0; i < h.idsLength(); i++) {
            uint256 id = h.ids(i);
            assertEq(id, i + 1, "ids are dense and monotone");
            if (h.burned(id)) {
                assertFalse(nft.exists(id), "burned token still exists");
            } else {
                assertTrue(nft.ownerOf(id) != address(0), "live token without owner");
            }
        }
    }

    /* ═══ sealed vs open exclusivity ═════════════════════════════════ */

    /// "An OPEN agent asserts no key": open ⇔ sealedKeyHash == 0, for every live token, after any
    /// sequence; no clone of an open parent (F-1); a clone carries its parent's root; an open token's
    /// contentRoot is shared with no other token, so nothing sealed sits over an inspectable root.
    function invariant_B_sealedOpenExclusive() public view {
        assertFalse(h.bad_cloneOfOpen(), "an open token was cloned");
        assertFalse(h.bad_openGotKey(), "an open token went through a sealed handoff");
        for (uint256 i = 0; i < h.idsLength(); i++) {
            uint256 id = h.ids(i);
            if (h.burned(id)) continue;
            iNFT_7857.IntelligencePayload memory p = nft.getPayload(id);
            bool open = nft.openMint(id);
            assertEq(open, p.sealedKeyHash == bytes32(0), "open <=> no key");
            assertEq(p.contentRoot, h.rootOf(id), "contentRoot never changes");
            uint256 parent = nft.clonedFrom(id);
            if (parent != 0) {
                assertFalse(nft.openMint(parent), "sealed child of an open parent");
                assertFalse(open, "a clone is never open");
                assertEq(p.contentRoot, h.rootOf(parent), "clone carries the parent root");
            }
            if (open) assertEq(h.rootCount(p.contentRoot), 1, "open root shared with another token");
        }
    }

    /* ═══ grants ═════════════════════════════════════════════════════ */

    /// N-2's fix as written: "a grant from a previous owner is treated as absent". HELD: a live grant is
    /// only ever answered while the token sits with the owner it was made under, and never on a burned
    /// token.
    function invariant_B_grantOnlyUnderItsOwner() public view {
        for (uint256 i = 0; i < h.grantRecsLength(); i++) {
            (uint256 id, address exec) = h.grantRecs(i);
            if (!nft.isUsageAuthorized(id, exec)) continue;
            assertFalse(h.burned(id), "grant live on a burned token");
            assertEq(nft.ownerOf(id), h.grantOwnerGhost(id, exec), "grant live under another owner");
        }
    }

    /// The STRICT reading of the brief: "no live usage grant after an owner change". BROKEN (B1): A grants,
    /// A -> B, B -> A, and the grant answers true again. Skipped unless B_STRICT_GRANTS=1 so the suite
    /// stays green while B1 is open; the minimised counterexample is pinned as test_B1_* in
    /// B_Findings.t.sol. Run it with B_STRICT_GRANTS=1 to watch the fuzzer find B1 on its own.
    function invariant_B_strict_noGrantAcrossOwnerChange() public view {
        if (!vm.envOr("B_STRICT_GRANTS", false)) return;
        for (uint256 i = 0; i < h.grantRecsLength(); i++) {
            (uint256 id, address exec) = h.grantRecs(i);
            if (!nft.isUsageAuthorized(id, exec)) continue;
            assertEq(h.ownerChanges(id), h.grantEpoch(id, exec), "grant live after a change of owner");
        }
    }

    /* ═══ fee conservation ═══════════════════════════════════════════ */

    /// "forwards 100% of it to feeRecipient. It takes no cut of its own." and "Overpayment is refunded".
    function invariant_B_agencyFeeConservation() public view {
        assertFalse(h.bad_underpaidAccepted(), "createAgency accepted less than the quote");
        assertFalse(h.bad_agencySettlement(), "creator paid other than the quote");
        assertEq(bankon.balance, h.ghostAgencyFeeOut(), "feeRecipient got exactly the fees");
        assertEq(h.firstAdapterDrift(), "", "first action after which the adapter balance drifted");
        assertEq(address(h.adapter()).balance, h.ghostIdentityOut(), "adapter got exactly its quotes");
        // ETH in = out + refunds + balance  ⇒  the Agency's balance is exactly what was forced into it
        assertEq(h.firstAgencyDrift(), "", "first action after which the Agency balance drifted");
        assertEq(address(agency).balance, h.ghostForcedAgency(), "Agency keeps nothing of its own");
    }

    /// "totalRoyaltyHeld — excluded from sweepEth": the iNFT's balance is fully accounted for, royalties
    /// are always covered, and the treasurer never took a wei beyond surplus.
    function invariant_B_nftEthAccounting() public view {
        assertFalse(h.bad_sweepOverSurplus(), "sweep beyond surplus succeeded");
        assertEq(h.firstNftDrift(), "", "first action after which the iNFT balance drifted");
        uint256 held = nft.totalRoyaltyHeld();
        assertEq(held, nft.royaltyBalance(royaltyTo), "held = sum of receiver balances");
        assertEq(held, h.ghostRoyaltyIn() - h.ghostRoyaltyOut(), "held = credited - withdrawn");
        assertGe(address(nft).balance, held, "royalties are always covered");
        assertEq(
            address(nft).balance,
            h.ghostForcedNft() + h.ghostRoyaltyIn() - h.ghostRoyaltyOut() - h.ghostSwept(),
            "iNFT balance fully accounted"
        );
        assertEq(treasury.balance, h.ghostCloneToTreasury() + h.ghostSwept(), "treasury got clone fees + sweeps");
    }

    /* ═══ agency structure ═══════════════════════════════════════════ */

    /// "The parent stays put while it holds enforced agents, on every path", and an unreleased agent is
    /// always held by the Agency.
    function invariant_B_agencyHoldsItsAgents() public view {
        assertFalse(h.bad_frozenParentMoved(), "a frozen parent moved");
        for (uint256 a = 0; a < h.agencyIdsLength(); a++) {
            uint256 aId = h.agencyIds(a);
            assertEq(agency.royaltyAgentsHeld(aId), h.ghostRoyaltyHeld(aId), "royaltyAgentsHeld drift");
            uint256[] memory ag = agency.agentsOf(aId);
            for (uint256 i = 0; i < ag.length; i++) {
                assertEq(agency.agencyOfAgent(ag[i]), aId, "agent maps back to its agency");
                if (!h.agentReleased(ag[i])) assertEq(nft.ownerOf(ag[i]), address(agency), "unreleased agent left");
            }
        }
    }

    /* ═══ THOT ═══════════════════════════════════════════════════════ */

    /// THOT has no setter, no burn and no _setTokenURI call: an anchor is immutable once written, and
    /// rootIndex keeps the FIRST commit of a root.
    function invariant_B_thotAnchorsImmutable() public view {
        for (uint256 i = 0; i < h.thotIdsLength(); i++) {
            uint256 tid = h.thotIds(i);
            assertEq(h.thotHash(tid), h.thotSnap(tid), "anchor changed");
            assertTrue(thot.ownerOf(tid) != address(0), "anchor lost its owner");
            (bytes32 root,,,,,,) = thot.memories(tid);
            assertEq(thot.rootIndex(root), h.thotFirst(root), "rootIndex moved off the first commit");
        }
    }

    /* ═══ royalty ════════════════════════════════════════════════════ */

    /// ERC-2981 answer never exceeds the price or 25% of it (MAX_ROYALTY_BPS), enforced or not.
    function invariant_B_royaltyInfoBounded() public view {
        uint256[4] memory prices = [uint256(0), 1, 1 ether, type(uint128).max];
        for (uint256 i = 0; i < h.idsLength(); i++) {
            uint256 id = h.ids(i);
            for (uint256 k = 0; k < 4; k++) {
                (, uint256 amt) = nft.royaltyInfo(id, prices[k]);
                assertLe(amt, prices[k], "royalty above price");
                assertLe(amt, prices[k] * 2500 / 10_000, "royalty above 25%");
            }
        }
    }
}
