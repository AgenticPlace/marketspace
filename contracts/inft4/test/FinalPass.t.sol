// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {Agency} from "../src/Agency.sol";
import {ITHOTCommitmentRegistry} from "../src/interfaces/ITHOTCommitmentRegistry.sol";
import {THOTCommitmentRegistry} from "../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {AgencyLaunch} from "./AgencyLaunch.sol";

/// A fee recipient that tries to re-enter the Agency while being paid.
contract ReenteringRecipient {
    Agency public agency;
    bool public reentered;
    bool public reentryReverted;

    function arm(Agency a) external {
        agency = a;
    }

    receive() external payable {
        if (address(agency) == address(0) || reentered) return;
        reentered = true;
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0].contentRoot = keccak256("reenter");
        specs[0].storageURI = "ar://x";
        specs[0].dimensions = 768;
        specs[0].parallelUnits = 1;
        Agency.AgencyParams memory p;
        try agency.createAgency{value: 0}(p, specs) {
            reentryReverted = false;
        } catch (bytes memory err) {
            reentryReverted = bytes4(err) == ReentrancyGuard.ReentrancyGuardReentrantCall.selector;
        }
    }
}

/// An agency owner that, while receiving the parent, tries to move the parent and release an agent.
contract HostileAgencyOwner {
    Agency public agency;
    bool public moveBlocked;
    bool public releaseBlocked;

    constructor(Agency a) {
        agency = a;
    }

    function onERC721Received(address, address, uint256 tokenId, bytes calldata) external returns (bytes4) {
        if (msg.sender == address(agency)) {
            uint256[] memory ids = agency.agentsOf(tokenId); // record not written yet: empty
            try agency.transferFrom(address(this), address(0xB0B0), tokenId) {} catch { moveBlocked = true; }
            try agency.releaseAgent(tokenId, tokenId) {} catch { releaseBlocked = true; }
            ids;
        }
        return this.onERC721Received.selector;
    }
}

/// @notice Final pre-production pass, 2026-11-27. Each N-* test was written against main at ac99a3a and
///         FAILED there before the matching fix landed (N-1, N-2), or pins an open finding (N-3). The P-*
///         tests are probes of the review checklist: they passed first time and are kept as regression.
contract FinalPassTest is Test {
    iNFT_7857 internal nft;
    Agency internal agency;
    THOTCommitmentRegistry internal reg;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal oracle;
    address internal alice = address(0xA1);
    address internal bob = address(0xB1);
    address internal carol = address(0xC1);
    address internal executor = address(0xE0);
    address internal treasury = address(0xDEAD);
    address internal bankon = address(0xBA0C0);
    address internal royaltyTo = address(0xCAFE);
    address internal gate = address(0x6A7E);
    address internal censura = address(0xCE5);
    address internal issuer = address(0x1550);

    bytes32 internal constant ROOT_A = bytes32(uint256(0x11AA));
    bytes32 internal constant ROOT_B = bytes32(uint256(0x22BB));
    bytes32 internal constant THOT_ROOT = bytes32(uint256(0x7407));
    bytes32 internal constant SKEY = keccak256("alice-key-v1");
    bytes32 internal MINTER;

    function setUp() public {
        oracle = vm.addr(oraclePk);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, royaltyTo, 500, oracle, treasury, 0);
        MINTER = nft.MINTER_ROLE();
        agency = new Agency(address(nft), admin, bankon, AgencyLaunch.open());
        vm.startPrank(admin);
        nft.grantRole(MINTER, minter);
        nft.grantRole(MINTER, address(agency));
        vm.stopPrank();

        reg = new THOTCommitmentRegistry(gate, censura);
        vm.prank(gate);
        reg.authorizeIssuer(issuer);
        vm.prank(issuer);
        reg.issueTHOT4096(THOT_ROOT, bytes32(0), 0, "cid-thot", "");
        vm.prank(admin);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(reg)));

        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
        vm.txGasPrice(3 gwei);
    }

    /* ── helpers ─────────────────────────────────────────────────── */

    function _mintSealed(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintAgent(to, root, "0g://t", bytes32(0), 768, 1, SKEY, "");
    }

    function _mintOpen(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(to, root, "0g://t", bytes32(0), 768, 1, "");
    }

    function _mintOpenRoyalty(address to, bytes32 root, uint96 fixedWei, uint16 bps) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgentWithRoyalty(
            to, root, "0g://t", bytes32(0), 768, 1, "", iNFT_7857.RoyaltyTerms(royaltyTo, fixedWei, bps)
        );
    }

    function _sigTransfer(uint256 id, address from, address to, bytes memory sealedKey)
        internal
        view
        returns (bytes memory)
    {
        bytes32 d = nft.sealedKeyDigest(
            id, from, to, nft.getPayload(id).contentRoot, keccak256(sealedKey), nft.oracleNonce(id)
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        return abi.encodePacked(r, s, v);
    }

    function _sigClone(uint256 id, address to, bytes memory sealedKey) internal view returns (bytes memory) {
        bytes32 d = nft.cloneDigest(id, to, nft.getPayload(id).contentRoot, keccak256(sealedKey), nft.oracleNonce(id));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        return abi.encodePacked(r, s, v);
    }

    function _spec(bytes32 root) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = root;
        s.storageURI = "ar://agency";
        s.dimensions = 768;
        s.parallelUnits = 1;
    }

    /* ═══ N-1 · cloneAgent ignored the THOT revoke gate ════════════ */

    /// transferWithSealedKey refuses to move a token whose attached THOT root was censura-revoked.
    /// cloneAgent — the other sealed-key door — did not check, so a revoked intelligence could be
    /// replicated to a new owner under a fresh sealed key, and the child (with no thotRootOf) then moved
    /// freely. Failed on ac99a3a (the clone succeeded); passes with the check added to cloneAgent.
    function test_N1_CloneAgent_RefusesARevokedThotRoot() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(minter, id); // audit C2: attaching needs the holder's consent
        vm.prank(minter);
        nft.attachThotRoot(id, THOT_ROOT);
        vm.prank(censura);
        reg.revoke(THOT_ROOT, "censura");

        // The existing gate, for contrast.
        bytes memory k = "bob-key";
        bytes memory tsig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.transferWithSealedKey(alice, bob, id, k, tsig);

        bytes memory csig = _sigClone(id, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.cloneAgent(id, bob, k, csig);
        assertEq(nft.totalMinted(), 1, "no child was minted");
    }

    /// The fix narrows nothing legitimate: an attached, unrevoked root still clones.
    function test_N1_CloneAgent_UnrevokedAttachedRootStillClones() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(minter, id); // audit C2: attaching needs the holder's consent
        vm.prank(minter);
        nft.attachThotRoot(id, THOT_ROOT);
        bytes memory k = "bob-key";
        bytes memory csig = _sigClone(id, bob, k);
        vm.prank(alice);
        uint256 child = nft.cloneAgent(id, bob, k, csig);
        assertEq(nft.ownerOf(child), bob);
    }

    /* ═══ N-2 · usage grants survived a change of owner ════════════ */

    /// The source said "Clear all delegations on transfer — new owner starts clean", and nothing did.
    /// A seller could authorizeUsage an executor of their own with a far expiry, sell, and
    /// isUsageAuthorized kept answering true for the buyer's token. Failed on ac99a3a; passes with the
    /// grant bound to the owner who made it.
    function test_N2_UsageGrant_DiesWithAChangeOfOwner() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 0xff, uint64(block.timestamp + 365 days));
        assertTrue(nft.isUsageAuthorized(id, executor));

        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertFalse(nft.isUsageAuthorized(id, executor), "the seller's grant must not survive the sale");
        assertEq(nft.getUsageGrant(id, executor).expiresAt, 0, "and must not read back as live");

        // The new owner's own grants work as before.
        vm.prank(bob);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 1 days));
        assertTrue(nft.isUsageAuthorized(id, executor));
    }

    /// The same through the sealed-key handoff, and after a burn.
    function test_N2_UsageGrant_DiesOnSealedTransferAndOnBurn() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 1 days));
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        assertFalse(nft.isUsageAuthorized(id, executor));

        uint256 id2 = _mintOpen(carol, ROOT_B);
        vm.prank(carol);
        nft.authorizeUsage(id2, executor, 1, uint64(block.timestamp + 1 days));
        vm.prank(carol);
        nft.burn(id2);
        assertFalse(nft.isUsageAuthorized(id2, executor), "a burned token authorizes nobody");
    }

    /// Unchanged behaviour: a grant made by an approved operator stays valid while the owner is unchanged.
    function test_N2_OperatorGrant_ValidWhileOwnerUnchanged() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(alice);
        nft.approve(carol, id);
        vm.prank(carol);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 1 days));
        assertTrue(nft.isUsageAuthorized(id, executor));
        assertEq(nft.getUsageGrant(id, executor).grantor, carol);
    }

    /* ═══ N-3 · the permissionless Agency can squat any contentRoot ═ */

    /// OPEN, not fixed. contentRoot is one-shot per deployment and Agency holds MINTER_ROLE for anyone who
    /// pays the fee, so whoever learns a canonical contentRoot first (from a published manifest, e.g.
    /// savante's identity.contentRoot, or from the mempool) can mint it inside an agency of their own,
    /// and the canonical mint then reverts ContentRootAlreadyMinted forever on this deployment. This test
    /// PASSES because it asserts the squat succeeds. Mitigation is operational (mint canonical roots before
    /// Agency is granted MINTER_ROLE or before the manifest is published; use a private relay) or a code
    /// change that is an operator decision (namespacing Agency-minted roots, or a reserved-root list).
    function test_N3_AgencyLetsAnyoneSquatACanonicalContentRoot() public {
        bytes32 canonical = keccak256("savante.manifest.canonical.bytes");
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(canonical);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(carol); // a stranger with no role
        agency.createAgency{value: total}(p, specs);

        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, canonical));
        nft.mintOpenAgent(admin, canonical, "ar://canonical", bytes32(0), 768, 1, "");
    }

    /* ═══ P · royalty enforcement probes (v4.2) ════════════════════ */

    function test_P_Royalty_ApprovedOperatorCannotMoveUnpaid_AnyVariant() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 0.1 ether, 500);
        vm.startPrank(alice);
        nft.approve(carol, id);
        nft.setApprovalForAll(carol, true);
        vm.stopPrank();
        vm.startPrank(carol);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.transferFrom(alice, bob, id);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.safeTransferFrom(alice, bob, id);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.safeTransferFrom(alice, bob, id, "data");
        vm.stopPrank();
    }

    function test_P_Royalty_OnePaymentBuysExactlyOneMove() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 0.1 ether, 0);
        vm.prank(alice);
        nft.payRoyalty{value: 0.1 ether}(id, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.transferFrom(bob, carol, id);
        // A self-transfer spends the clearance too; it cannot be "parked".
        vm.prank(bob);
        nft.payRoyalty{value: 0.1 ether}(id, 0);
        vm.prank(bob);
        nft.transferFrom(bob, bob, id);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.transferFrom(bob, carol, id);
    }

    function test_P_Royalty_StrangerCannotPay_AndWrongAmountRefused() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 0.1 ether, 1000);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, carol));
        nft.payRoyalty{value: 0.1 ether}(id, 0);
        // 10% of 2 ether = 0.2 > fixed 0.1
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyPaymentMismatch.selector, 0.1 ether, 0.2 ether));
        nft.payRoyalty{value: 0.1 ether}(id, 2 ether);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyPaymentMismatch.selector, 0.3 ether, 0.2 ether));
        nft.payRoyalty{value: 0.3 ether}(id, 2 ether);
    }

    function test_P_Royalty_SealedEnforced_NeedsBothPaymentAndHandoff() public {
        vm.prank(minter);
        uint256 id = nft.mintAgentWithRoyalty(
            alice, ROOT_A, "0g://t", bytes32(0), 768, 1, SKEY, "", iNFT_7857.RoyaltyTerms(royaltyTo, 1 ether, 0)
        );
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, id));
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        // paid, but a plain transfer is still gated
        vm.prank(alice);
        vm.expectRevert(iNFT_7857.TransferRequiresSealedKey.selector);
        nft.transferFrom(alice, bob, id);
        sig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        assertEq(nft.ownerOf(id), bob);
        assertTrue(nft.locked(id), "locked again for the next owner");
    }

    function test_P_Royalty_CloneChargesFloor_ChildIsLocked() public {
        vm.prank(minter);
        uint256 id = nft.mintAgentWithRoyalty(
            alice, ROOT_A, "0g://t", bytes32(0), 768, 1, SKEY, "", iNFT_7857.RoyaltyTerms(royaltyTo, 1 ether, 0)
        );
        bytes memory k = "bob-key";
        bytes memory sig = _sigClone(id, bob, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.CloneFeeUnderpaid.selector, 0, 1 ether));
        nft.cloneAgent(id, bob, k, sig);
        vm.prank(alice);
        uint256 child = nft.cloneAgent{value: 1 ether}(id, bob, k, sig);
        assertTrue(nft.locked(child));
        assertEq(nft.royaltyBalance(royaltyTo), 1 ether);
        assertEq(nft.royaltyTermsOf(child).receiver, royaltyTo);
    }

    function test_P_Royalty_SweepCannotTakeRoyalties() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 1 ether, 0);
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        vm.deal(address(nft), address(nft).balance + 0.5 ether);
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.SweepExceedsSurplus.selector, 1 ether, 0.5 ether));
        nft.sweepEth(1 ether);
        vm.prank(admin);
        nft.sweepEth(0.5 ether);
        vm.prank(royaltyTo);
        nft.withdrawRoyalty(payable(royaltyTo));
        assertEq(royaltyTo.balance, 1 ether);
    }

    function test_P_Royalty_AgencyDeliveryIsFree_ThenLocked_ParentFrozenUntilReleased() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_A);
        iNFT_7857.RoyaltyTerms[] memory r = new iNFT_7857.RoyaltyTerms[](1);
        r[0] = iNFT_7857.RoyaltyTerms(royaltyTo, 1 ether, 0);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        (uint256 aid, uint256[] memory ids) = agency.createAgencyWithRoyalty{value: total}(p, specs, r);
        assertFalse(nft.locked(ids[0]), "delivery state while inside the agency");
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyHoldsRoyaltyAgents.selector, aid, 1));
        agency.transferFrom(alice, bob, aid);
        vm.prank(alice);
        agency.releaseAgent(aid, ids[0]);
        assertTrue(nft.locked(ids[0]));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.RoyaltyUnpaid.selector, ids[0]));
        nft.transferFrom(alice, bob, ids[0]);
        vm.prank(alice);
        agency.transferFrom(alice, bob, aid); // parent free once empty of enforced agents
        assertEq(agency.ownerOf(aid), bob);
    }

    /* ═══ P · signature probes ═════════════════════════════════════ */

    function test_P_Sig_ReplayAfterUseIsRefused() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, sig);
        // bob → alice → bob would need fresh signatures; the old one is dead even on the same tuple.
        bytes memory back = _sigTransfer(id, bob, alice, k);
        vm.prank(bob);
        nft.transferWithSealedKey(bob, alice, id, k, back);
        vm.prank(alice);
        vm.expectRevert(); // WrongOracleSigner: nonce moved on
        nft.transferWithSealedKey(alice, bob, id, k, sig);
    }

    function test_P_Sig_HighSMalleableFormIsRefused() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "bob-key";
        bytes32 d = nft.sealedKeyDigest(id, alice, bob, ROOT_A, keccak256(k), 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        bytes32 s2 = bytes32(n - uint256(s));
        uint8 v2 = v == 27 ? 28 : 27;
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(ECDSA.ECDSAInvalidSignatureS.selector, s2));
        nft.transferWithSealedKey(alice, bob, id, k, abi.encodePacked(r, s2, v2));
    }

    function test_P_Sig_OtherChainIdIsRefused() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k); // signed under chain 31337's domain
        vm.chainId(8453);
        vm.prank(alice);
        vm.expectRevert();
        nft.transferWithSealedKey(alice, bob, id, k, sig);
    }

    function test_P_Sig_TransferSignatureCannotAuthoriseAClone() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        vm.expectRevert();
        nft.cloneAgent(id, bob, k, sig);
    }

    function test_P_Sig_OtherDeploymentIsRefused() public {
        iNFT_7857 twin = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, royaltyTo, 500, oracle, treasury, 0);
        vm.prank(admin);
        twin.grantRole(MINTER, minter);
        vm.prank(minter);
        uint256 tid = twin.mintAgent(alice, ROOT_A, "0g://t", bytes32(0), 768, 1, SKEY, "");
        uint256 id = _mintSealed(alice, ROOT_A);
        assertEq(tid, id);
        bytes memory k = "bob-key";
        bytes memory sig = _sigTransfer(id, alice, bob, k); // for `nft`
        vm.prank(alice);
        vm.expectRevert();
        twin.transferWithSealedKey(alice, bob, tid, k, sig);
    }

    /* ═══ P · Agency fee / reentrancy probes ═══════════════════════ */

    function test_P_Agency_FeeRecipientReentryIsBlocked() public {
        ReenteringRecipient rr = new ReenteringRecipient();
        vm.prank(admin);
        agency.setFeeRecipient(address(rr));
        rr.arm(agency);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_A);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        agency.createAgency{value: total}(p, specs);
        assertTrue(rr.reentered());
        assertTrue(rr.reentryReverted(), "the nested createAgency hit the reentrancy guard");
        assertEq(address(rr).balance, total, "100% forwarded");
        assertEq(address(agency).balance, 0, "the agency keeps nothing");
    }

    /// Slither reentrancy-no-eth / reentrancy-benign on _createAgency: the only attacker code that runs mid-
    /// create is the owner's onERC721Received for the parent, after royaltyAgentsHeld is written. Both
    /// cross-function paths it names are closed: the parent cannot move, releaseAgent is nonReentrant.
    function test_P_Agency_OwnerCallbackCannotMoveParentOrRelease() public {
        HostileAgencyOwner h = new HostileAgencyOwner(agency);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_A);
        iNFT_7857.RoyaltyTerms[] memory r = new iNFT_7857.RoyaltyTerms[](1);
        r[0] = iNFT_7857.RoyaltyTerms(royaltyTo, 1 ether, 0);
        Agency.AgencyParams memory p;
        p.owner = address(h);
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        (uint256 aid, uint256[] memory ids) = agency.createAgencyWithRoyalty{value: total}(p, specs, r);
        assertTrue(h.moveBlocked(), "parent frozen while it holds an enforced agent");
        assertTrue(h.releaseBlocked(), "releaseAgent is nonReentrant");
        assertEq(agency.ownerOf(aid), address(h));
        assertEq(nft.ownerOf(ids[0]), address(agency));
    }

    function testFuzz_P_Agency_ExactSettlement(uint8 seats, uint96 extra, uint64 gp) public {
        uint256 n = bound(seats, 1, 5);
        uint256 gasPrice = bound(gp, 1, 500 gwei);
        vm.txGasPrice(gasPrice);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](n);
        for (uint256 i = 0; i < n; i++) specs[i] = _spec(keccak256(abi.encode("fz", i)));
        (uint256 c, uint256 s,, uint256 total) = agency.quote(n, address(0));
        assertEq(total, c + s);
        uint256 send = total + uint256(extra);
        vm.deal(alice, send);
        uint256 before = bankon.balance;
        Agency.AgencyParams memory p;
        vm.prank(alice);
        agency.createAgency{value: send}(p, specs);
        assertEq(bankon.balance - before, total, "fee forwarded exactly");
        assertEq(alice.balance, uint256(extra), "overpayment refunded exactly");
        assertEq(address(agency).balance, 0);
    }

    /// Informational: quote() prices at tx.gasprice, so an eth_call made with gasPrice 0 (the default in
    /// most clients) quotes zero and the real transaction then reverts Underpaid. Clients must pass the
    /// gas price they will sign with.
    function test_P_Agency_QuoteAtZeroGasPriceIsZero() public {
        vm.txGasPrice(0);
        (,,, uint256 total) = agency.quote(3, address(0));
        assertEq(total, 0);
    }

    /// Recorded: a SEALED agent minted through createAgency can never leave the agency, because the agency
    /// never approves anyone and never performs the sealed-key handoff. It is held, not deliverable.
    function test_P_Agency_SealedAgentCannotBeReleased() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_A);
        specs[0].sealed_ = true;
        specs[0].sealedKeyHash = SKEY;
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(alice);
        (uint256 aid, uint256[] memory ids) = agency.createAgency{value: total}(p, specs);
        vm.prank(alice);
        vm.expectRevert(iNFT_7857.TransferRequiresSealedKey.selector);
        agency.releaseAgent(aid, ids[0]);
    }

    /* ═══ P · access control probes ════════════════════════════════ */

    function test_P_Access_AgencyMinterCannotAttachThotForAStranger() public {
        // Agency holds MINTER_ROLE, but exposes no path to attachThotRoot; a stranger cannot reach it.
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(carol);
        vm.expectRevert();
        nft.attachThotRoot(id, THOT_ROOT);
    }

    function test_P_Access_RenouncedAdminLeavesRolesUngrantable() public {
        vm.startPrank(admin);
        nft.renounceRole(nft.DEFAULT_ADMIN_ROLE(), admin);
        vm.expectRevert();
        nft.grantRole(MINTER, carol);
        vm.expectRevert();
        nft.setOracle(address(0));
        vm.stopPrank();
    }

    function test_P_Access_SetOracleZeroReEntersDevMode() public {
        // Recorded (F-7 sibling): the ADMIN can still put the deployed contract into dev mode at any
        // time. The deploy guard only covers the constructor argument.
        vm.prank(admin);
        nft.setOracle(address(0));
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, "k", "");
        assertEq(nft.ownerOf(id), bob, "empty proof accepted once the oracle is unset");
    }
}
