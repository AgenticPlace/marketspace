// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {C_Base, EvilRegistry, Refuser} from "./C_Base.t.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {ITHOTCommitmentRegistry} from "../../src/interfaces/ITHOTCommitmentRegistry.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

/// @notice Angle C, part 1: the privileged-role blast-radius matrix. Each test is "a thief holds this key
///         alone" (or "this key is lost", or "these two keys collude") and asserts what it can and cannot do
///         to holders. Production custody is OVERLORD-direct, so one key (bankon.eth) holds DEFAULT_ADMIN,
///         MINTER, PAUSER and TREASURER on the iNFT, both admin roles on the Agency, and admin + PILLAR on
///         THOT: in practice the per-role rows below add up to one row for that key.
contract C_BlastRadiusTest is C_Base {
    /* ═══ C1 · stolen admin (or PAUSER+admin): pause, renounce, and every token is frozen forever ═══ */

    function test_C1_StolenAdmin_PauseThenRenounce_FreezesEveryTokenForever() public {
        uint256 sealedId = _mintSealed(alice, ROOT_A);
        uint256 openId = _mintOpen(bob, ROOT_B);
        uint256 royaltyId = _mintOpenRoyalty(carol, ROOT_C, creator, 0.1 ether);
        vm.prank(carol);
        nft.payRoyalty{value: 0.1 ether}(royaltyId, 0); // royalty paid before the theft
        assertEq(nft.royaltyBalance(creator), 0.1 ether);

        // The thief holds bankon.eth's key (OVERLORD-direct). Two kinds of call, then gone.
        vm.startPrank(overlord);
        nft.pause();
        nft.renounceRole(PAUSER, overlord);
        nft.renounceRole(MINTER, overlord);
        nft.renounceRole(TREASURER, overlord);
        nft.renounceRole(ADMIN, overlord);
        vm.stopPrank();

        // Nobody can ever unpause: no PAUSER, and no admin to grant one.
        vm.expectRevert();
        vm.prank(overlord);
        nft.unpause();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, alice, ADMIN));
        nft.grantRole(PAUSER, alice);

        // Every holder is frozen: open transfer, sealed handoff, clone, burn, royalty payment, usage grants.
        vm.prank(bob);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.transferFrom(bob, carol, openId);

        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(oraclePk, sealedId, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.transferWithSealedKey(alice, bob, sealedId, k, sig);

        bytes memory csig = _sigClone(oraclePk, sealedId, bob, k);
        vm.prank(alice);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.cloneAgent{value: 0.01 ether}(sealedId, bob, k, csig);

        // MITIGATED 2026-11-28: a burn is no longer pause-gated, so every holder can still leave. The freeze of
        // moves, clones and grants remains: that is the power of a pause plus a renounce, kept on the custody side.
        vm.prank(alice);
        nft.burn(sealedId);
        assertEq(nft.balanceOf(alice), 0, "alice could leave");

        vm.prank(carol);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.transferFrom(carol, bob, royaltyId); // paid for, and still cannot use the move

        vm.prank(bob);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.authorizeUsage(openId, carol, 1, uint64(block.timestamp + 1 days));

        // The Agency is bricked too: it mints through the paused iNFT.
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(keccak256("new"));
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        agency.createAgency{value: total}(p, specs);

        // What survives: royalty withdrawal is not pause-gated, so receivers keep their money.
        vm.prank(creator);
        nft.withdrawRoyalty(payable(creator));
        assertEq(creator.balance, 0.1 ether);
    }

    /* ═══ C2 · stolen admin+minter: swap in an attacker registry and censor chosen sealed tokens ═══ */

    /// FIXED 2026-11-28 (the attach half). Was: a stolen admin + minter key swapped in an evil registry and
    /// attached a revoked root to a chosen victim's token without consent. Now attaching needs the holder.
    function test_C2_StolenAdmin_EvilRegistry_CensorsChosenSealedTokensForever() public {
        uint256 victim = _mintSealed(alice, ROOT_A);
        EvilRegistry evil = new EvilRegistry();
        bytes32 tag = keccak256("any-root-the-thief-likes");
        vm.startPrank(overlord);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(evil)));
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.attachThotRoot(victim, tag);
        vm.stopPrank();
        evil.setRevoked(tag, true);
        assertEq(nft.thotRootOf(victim), bytes32(0), "no root was forced onto the victim");
        bytes memory k = "k";
        bytes memory sig = _sigTransfer(oraclePk, victim, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, victim, k, sig);
        assertEq(nft.ownerOf(victim), bob, "the victim's token still moves");
    }

    /// C2b — a registry swap freezes tokens that were attached honestly, and a reverting registry is enough.
    function test_C2b_StolenAdmin_RegistrySwapFreezesHonestlyAttachedTokens() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(overlord, id); // since 2026-11-28 attaching needs the holder's consent: alice agrees
        vm.prank(overlord);
        nft.attachThotRoot(id, THOT_ROOT); // the honest registry: registered, not revoked

        EvilRegistry evil = new EvilRegistry();
        evil.setRevertAll(true);
        vm.prank(overlord);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(evil)));

        bytes memory k = "k";
        bytes memory sig = _sigTransfer(oraclePk, id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(bytes("evil"));
        nft.transferWithSealedKey(alice, bob, id, k, sig);

        // Recoverable only while an admin exists: unsetting the registry disables the gate for everyone.
        vm.prank(overlord);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(0)));
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        assertEq(nft.ownerOf(id), bob);
    }

    /* ═══ C3 · stolen admin: the oracle is the admin's to replace ═══ */

    function test_C3_StolenAdmin_ReplacesOracle_FreezesOrUnverifiesEverySealedHandoff() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "k";
        bytes memory honest = _sigTransfer(oraclePk, id, alice, bob, k);

        // (a) point the oracle at a key nobody holds: every sealed handoff and clone is now impossible.
        vm.prank(overlord);
        nft.setOracle(address(0xdead));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.WrongOracleSigner.selector, oracle, address(0xdead)));
        nft.transferWithSealedKey(alice, bob, id, k, honest);

        // (b) point it at the thief's own key: the thief now issues every attestation.
        uint256 thiefPk = 0x7417;
        vm.prank(overlord);
        nft.setOracle(vm.addr(thiefPk));
        bytes memory forged = _sigTransfer(thiefPk, id, alice, bob, k);
        // ...but still cannot move alice's token: the caller gate holds.
        vm.prank(thief);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, thief));
        nft.transferWithSealedKey(alice, thief, id, k, forged);

        // (c) N-7: back to dev mode, any bytes are a valid proof.
        vm.prank(overlord);
        nft.setOracle(address(0));
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, "unsealed-garbage", "");
        assertEq(nft.ownerOf(id), bob);
    }

    /* ═══ C4 · stolen oracle: alone harmless, with an approved operator it moves sealed tokens ═══ */

    function test_C_probe_StolenOracleAloneCannotMoveAnyToken() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "k";
        bytes memory sig = _sigTransfer(oraclePk, id, alice, thief, k);
        vm.prank(thief);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, thief));
        nft.transferWithSealedKey(alice, thief, id, k, sig);
        bytes memory csig = _sigClone(oraclePk, id, thief, k);
        vm.prank(thief);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, thief));
        nft.cloneAgent{value: 0.01 ether}(id, thief, k, csig);
        // and the oracle key holds no role: ORACLE_ROLE gates nothing (see C10)
        assertFalse(nft.hasRole(ADMIN, oracle));
    }

    /// Two-key collusion: the oracle key + any operator the holder approved (a marketplace, a listing
    /// contract). The oracle is the only check that the new owner really received a re-sealed key; with it
    /// stolen, a compromised operator moves the token to itself with a key hash that seals nothing, and clones
    /// it as often as it likes (each clone pays the fee but is a fresh sealed token for the thief).
    function test_C4_StolenOraclePlusApprovedOperator_TakesAndClonesSealedTokens() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        address market = makeAddr("market");
        vm.prank(alice);
        nft.setApprovalForAll(market, true);

        bytes memory junk = "not-a-sealed-key";
        bytes memory csig = _sigClone(oraclePk, id, thief, junk);
        vm.deal(market, 1 ether);
        vm.prank(market);
        uint256 child = nft.cloneAgent{value: 0.01 ether}(id, thief, junk, csig);
        assertEq(nft.ownerOf(child), thief);
        bytes memory tsig = _sigTransfer(oraclePk, id, alice, thief, junk);
        vm.prank(market);
        nft.transferWithSealedKey(alice, thief, id, junk, tsig);
        assertEq(nft.ownerOf(id), thief);
        assertEq(nft.getPayload(id).sealedKeyHash, keccak256(junk));
    }

    /* ═══ C5 · stolen treasurer ═══ */

    /// PARTLY FIXED 2026-11-28. The overpayment half is closed (exact clone fee). The redirect stays: a stolen
    /// TREASURER_ROLE still points clone fees at itself.
    function test_C5_StolenTreasurer_RedirectsCloneFeesAndKeepsAnyOverpayment() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(overlord);
        nft.setTreasury(thief);
        uint256 before = thief.balance;
        bytes memory k = "k";
        bytes memory csig = _sigClone(oraclePk, id, alice, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.CloneFeeUnderpaid.selector, 1 ether, 0.01 ether));
        nft.cloneAgent{value: 1 ether}(id, alice, k, csig);
        vm.prank(alice);
        nft.cloneAgent{value: 0.01 ether}(id, alice, k, csig);
        assertEq(thief.balance - before, 0.01 ether, "the fee is redirected; no excess can be kept");
    }

    function test_C5b_StolenTreasurer_CensorsEveryClone() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "k";
        // a reverting treasury
        Refuser r = new Refuser();
        vm.prank(overlord);
        nft.setTreasury(address(r));
        bytes memory sig = _sigClone(oraclePk, id, alice, k);
        vm.prank(alice);
        vm.expectRevert(iNFT_7857.EthTransferFailed.selector);
        nft.cloneAgent{value: 0.01 ether}(id, alice, k, sig);
        // or an unpayable fee
        vm.prank(overlord);
        nft.setCloneFee(type(uint256).max);
        vm.prank(alice);
        vm.expectRevert();
        nft.cloneAgent{value: 10 ether}(id, alice, k, sig);
    }

    function test_C_probe_StolenTreasurerCannotSweepRoyaltiesOrUserTokens() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, creator, 1 ether);
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        vm.deal(address(nft), address(nft).balance + 0.5 ether); // stray ETH
        vm.prank(overlord);
        nft.setTreasury(thief);
        vm.prank(overlord);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.SweepExceedsSurplus.selector, 1.5 ether, 0.5 ether));
        nft.sweepEth(1.5 ether);
        vm.prank(overlord);
        nft.sweepEth(0.5 ether);
        assertEq(nft.royaltyBalance(creator), 1 ether);
    }

    /* ═══ C6 · stolen minter: binds foreign provenance to any token, and an honest revocation then freezes it ═══ */

    /// FIXED 2026-11-28. Was: a minter bound a root alice never chose to alice's token, for ever. Now attaching
    /// needs the holder's consent (owner or approved).
    function test_C6_StolenMinter_AttachesThotRootToAnyTokenWithoutConsent() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(overlord);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.attachThotRoot(id, THOT_ROOT);
        assertEq(nft.thotRootOf(id), bytes32(0));
        // With alice's consent the attach is her choice, and the censura risk that comes with it is hers (C18).
        vm.prank(alice);
        nft.approve(overlord, id);
        vm.prank(overlord);
        nft.attachThotRoot(id, THOT_ROOT);
        assertEq(nft.thotRootOf(id), THOT_ROOT);
    }

    function test_C6b_StolenMinter_ForgesProvenanceAndSquatsCanonicalRoots() public {
        bytes32 canonical = keccak256("savante.identity.contentRoot");
        vm.prank(overlord);
        uint256 fake = nft.mintAgent(thief, canonical, "0g://fake", bytes32(0), 4096, 1, keccak256("x"), "ipfs://fake");
        assertTrue(nft.getPayload(fake).verified, "the payload says verified: true");
        vm.prank(overlord);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, canonical));
        nft.mintAgent(alice, canonical, "0g://real", bytes32(0), 4096, 1, keccak256("y"), "");
    }

    function test_C_probe_MinterSpamWithRoyaltyLockIsBurnableByVictim() public {
        uint256 spam = _mintOpenRoyalty(alice, ROOT_A, thief, 1 ether);
        assertTrue(nft.locked(spam));
        vm.prank(alice);
        nft.burn(spam); // a royalty-locked token forced on a victim can always be discarded
        assertFalse(nft.exists(spam));
    }

    /* ═══ C7 · stolen Agency admin ═══ */

    function test_C7_StolenAgencyAdmin_TakesFeesOrBricksCreation() public {
        vm.prank(overlord);
        agency.setFeeRecipient(thief);
        uint256 before = thief.balance;
        _createAgency(alice, keccak256("one"));
        assertGt(thief.balance, before, "fees now flow to the thief");

        Refuser r = new Refuser();
        vm.prank(overlord);
        agency.setFeeRecipient(address(r));
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(keccak256("two"));
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        vm.expectRevert(Agency.FeeTransferFailed.selector);
        agency.createAgency{value: total}(p, specs);
    }

    function test_C_probe_StolenAgencyAdminCannotTouchHeldAgentsOrEscalate() public {
        (uint256 agencyId, uint256 agentId) = _createAgency(alice, keccak256("held"));
        vm.prank(overlord);
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, agencyId));
        agency.releaseAgent(agencyId, agentId);
        // The Agency's MINTER_ROLE is not reachable through any Agency admin function: its only mint path is
        // createAgency, open to all at the same price. No Agency role is an iNFT role.
        assertFalse(nft.hasRole(MINTER, makeAddr("agency.admin.successor")));
        assertEq(nft.ownerOf(agentId), address(agency));
    }

    /* ═══ C8 · stolen THOT pillar: forged memories and a poisoned root index ═══ */

    function test_C8_StolenPillar_ForgesMemoriesAndPoisonsRootIndexFirst() public {
        bytes32 canonicalRoot = keccak256("alice.memory.root");
        vm.prank(overlord); // PILLAR_ROLE holder
        uint256 forged = thot.commit(alice, canonicalRoot, keccak256("fake-tee-attestation"), thief, bytes32(0));
        assertEq(thot.ownerOf(forged), alice, "a forged memory lands in the victim's wallet");
        assertEq(thot.tokenOfRoot(canonicalRoot), forged);

        // The genuine commit later (same root, the real attestation) mints, but the index keeps the forgery.
        vm.prank(overlord);
        uint256 real = thot.commit(alice, canonicalRoot, keccak256("real-tee-attestation"), makeAddr("0g.provider"), bytes32(0));
        assertTrue(real != forged);
        assertEq(thot.tokenOfRoot(canonicalRoot), forged, "rootIndex is first-writer-wins and never corrected");
    }

    /* ═══ C9 · lost keys ═══ */

    function test_C9_LostAdminThenLostOracle_SealedTokensFrozenForever() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        // OVERLORD key lost (modelled as renounced: no one can sign as admin again).
        vm.startPrank(overlord);
        nft.renounceRole(ADMIN, overlord);
        vm.stopPrank();
        // Later the oracle key is lost too. No proof can ever verify, and setOracle is unreachable.
        uint256 replacementPk = 0xBEEF;
        bytes memory k = "k";
        bytes memory sig = _sigTransfer(replacementPk, id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.WrongOracleSigner.selector, vm.addr(replacementPk), oracle));
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, alice, ADMIN));
        nft.setOracle(vm.addr(replacementPk));
        // Only burn remains for every sealed token on the deployment.
        vm.prank(alice);
        nft.burn(id);
    }

    function test_C9b_LostAgencyAdmin_RevertingFeeRecipientBricksAgencyForever() public {
        // Fee recipient becomes a contract that refuses ETH (e.g. bankon.eth later 7702-delegated to code
        // with no payable receive), and the Agency admin is gone.
        Refuser r = new Refuser();
        vm.startPrank(overlord);
        agency.setFeeRecipient(address(r));
        agency.renounceRole(agency.AGENCY_ADMIN_ROLE(), overlord);
        agency.renounceRole(agency.DEFAULT_ADMIN_ROLE(), overlord);
        vm.stopPrank();
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(keccak256("x"));
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        vm.expectRevert(Agency.FeeTransferFailed.selector);
        agency.createAgency{value: total}(p, specs);
        // ...except at gas price 0, where the fee is 0 and nothing is sent (N-6).
        vm.txGasPrice(0);
        vm.prank(alice);
        agency.createAgency(p, specs);
    }

    /* ═══ C10 · ORACLE_ROLE is decorative ═══ */

    function test_C10_OracleRoleGatesNothing_RoleEventsMisleadWatchers() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        uint256 otherPk = 0xABCD;
        address other = vm.addr(otherPk);
        vm.prank(overlord);
        nft.grantRole(ORACLE_R, other); // emits RoleGranted(ORACLE_ROLE, other): looks like an oracle change
        assertTrue(nft.hasRole(ORACLE_R, other));
        bytes memory k = "k";
        bytes memory bad = _sigTransfer(otherPk, id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.WrongOracleSigner.selector, other, oracle));
        nft.transferWithSealedKey(alice, bob, id, k, bad);
        // And the real oracle renouncing its role keeps all its power.
        vm.prank(oracle);
        nft.renounceRole(ORACLE_R, oracle);
        bytes memory good = _sigTransfer(oraclePk, id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, good);
        assertEq(nft.ownerOf(id), bob);
    }

    /* ═══ C11 · exactly what the OVERLORD can still do to a holder's token ═══ */

    /// The CANNOT half, as one probe: with every role (and the oracle key as well) the OVERLORD cannot take,
    /// burn, re-root, re-key, unbind, or change enforced royalty terms on a holder's token, nor take a receiver's
    /// royalty balance. The CAN half is C1 (freeze all, forever), C2 (censor chosen sealed tokens), C3 (freeze or
    /// unverify sealed handoffs), C5 (reprice and capture clone fees), C6 (bind foreign provenance) and the
    /// silent ERC-2981 rewrite below.
    function test_C_probe_OverlordCannotTakeBurnOrRewriteAHolderToken() public {
        uint256 sealedId = _mintSealed(alice, ROOT_A);
        uint256 royaltyId = _mintOpenRoyalty(bob, ROOT_B, creator, 0.2 ether);
        vm.prank(bob);
        nft.payRoyalty{value: 0.2 ether}(royaltyId, 0);
        vm.prank(alice);
        nft.bind(sealedId); // soulbound by the holder's choice

        bytes memory k = "k";
        bytes memory osig = _sigTransfer(oraclePk, sealedId, alice, overlord, k); // even with the oracle's help
        vm.deal(overlord, 1 ether);
        vm.startPrank(overlord);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.transferWithSealedKey(alice, overlord, sealedId, k, osig);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.burn(sealedId);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.setTokenURI(sealedId, "ipfs://rewritten");
        vm.expectRevert();
        nft.transferFrom(bob, overlord, royaltyId);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, overlord));
        nft.cloneAgent{value: 0.21 ether}(royaltyId, overlord, k, "");
        vm.expectRevert(iNFT_7857.NothingToWithdraw.selector);
        nft.withdrawRoyalty(payable(overlord));
        vm.stopPrank();
        assertEq(nft.ownerOf(sealedId), alice);
        assertEq(nft.bondOf(sealedId), 2);
        assertEq(nft.royaltyTermsOf(royaltyId).receiver, creator);
        assertEq(nft.royaltyBalance(creator), 0.2 ether);
    }

    /// C11b — the admin silently rewrites the advisory ERC-2981 royalty of any token without enforced terms
    /// (setTokenRoyalty and setDefaultRoyalty emit no event).
    /// FIXED 2026-11-28 (the silence). The admin can still rewrite ERC-2981 royalties of tokens without
    /// enforced terms, but each rewrite now emits an event a watcher can alert on.
    function test_C11b_Admin_RewritesErc2981RoyaltyOfAnyTokenSilently() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.recordLogs();
        vm.prank(overlord);
        nft.setTokenRoyalty(id, thief, 2500);
        vm.prank(overlord);
        nft.setDefaultRoyalty(thief, 2500);
        assertEq(vm.getRecordedLogs().length, 2, "one event per royalty rewrite");
        (address rcv, uint256 amt) = nft.royaltyInfo(id, 1 ether);
        assertEq(rcv, thief);
        assertEq(amt, 0.25 ether);
    }

    /* ═══ escalation and rotation probes ═══ */

    function test_C_probe_NoRoleEscalatesWithoutAdmin() public {
        address m = makeAddr("minterOnly");
        address p = makeAddr("pauserOnly");
        address t = makeAddr("treasurerOnly");
        vm.startPrank(overlord);
        nft.grantRole(MINTER, m);
        nft.grantRole(PAUSER, p);
        nft.grantRole(TREASURER, t);
        vm.stopPrank();
        address[3] memory who = [m, p, t];
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(who[i]);
            vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, who[i], ADMIN));
            nft.grantRole(ADMIN, who[i]);
            vm.prank(who[i]);
            vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, who[i], ADMIN));
            nft.setOracle(who[i]);
        }
        // the Agency (a MINTER) cannot be made to grant anything either: it has no such function.
        assertFalse(nft.hasRole(ADMIN, address(agency)));
    }

    /// Rotation works and is one-step: the admin grants a successor and renounces in one breath; nothing checks the
    /// successor can sign (see C12 for the deploy-time version of this).
    function test_C_probe_AdminRotationIsOneStepAndUnconfirmed() public {
        address successor = address(0x5AFE); // e.g. a Safe address that does not exist on this chain
        vm.startPrank(overlord);
        nft.grantRole(ADMIN, successor);
        nft.renounceRole(ADMIN, overlord);
        vm.stopPrank();
        assertTrue(nft.hasRole(ADMIN, successor));
        assertEq(successor.code.length, 0, "the successor need not exist or be able to sign");
    }
}
