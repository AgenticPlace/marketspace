// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {Agency} from "../src/Agency.sol";
import {IERC4906} from "@openzeppelin/contracts/interfaces/IERC4906.sol";
import {AgencyLaunch} from "./AgencyLaunch.sol";

/// @notice iNFT4.1: the bond (ERC-5192 soulbound, per token) and the dNFT path (ERC-4906).
///
/// Pinned here: transferable stays the default; one contract mints both kinds; a bond is one-way and
/// holds on every path (plain transfer, sealed-key handoff, clone); a factory-held token locks where
/// it is delivered; and a soulbound token can still evolve its presentation metadata.
contract iNFT_7857_BondTest is Test {
    iNFT_7857 internal nft;

    address internal admin    = address(0xA11CE);
    address internal minter   = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal oracle;
    address internal alice    = address(0xA1);
    address internal bob      = address(0xB1);
    address internal treasury = address(0xDEAD);

    bytes32 internal constant META = bytes32(uint256(0xCCCC));
    bytes32 internal constant SKEY = keccak256("alice-key-v1");
    string internal constant URI   = "0g://galileo/test";
    string internal constant TURI  = "https://mindx.pythai.net/inft/test";

    bytes32 internal MINTER;

    function setUp() public {
        oracle = vm.addr(oraclePk);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, oracle, treasury, 0);
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, minter);
    }

    function _open(address to, uint256 r) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(to, bytes32(r), URI, META, 2048, 8, TURI);
    }

    function _sealed(address to, uint256 r) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintAgent(to, bytes32(r), URI, META, 2048, 8, SKEY, TURI);
    }

    /* ── transferable stays the default ─────────────────────────────── */

    function test_Default_IsTransferable() public {
        uint256 id = _open(alice, 1);
        assertEq(nft.bondOf(id), 0);
        assertFalse(nft.locked(id));
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.ownerOf(id), bob);
    }

    /* ── the holder binds: locked now ───────────────────────────────── */

    function test_HolderBind_LocksNow_AndBlocksTransfer_ButNotBurn() public {
        uint256 id = _open(alice, 2);
        vm.expectEmit(false, false, false, true);
        emit iNFT_7857.Locked(id);
        vm.prank(alice);
        nft.bind(id);
        assertTrue(nft.locked(id));

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.transferFrom(alice, bob, id);

        vm.prank(alice);
        nft.burn(id);
        assertFalse(nft.exists(id));
    }

    function test_Bind_OnlyOwner_AndOnlyOnce() public {
        uint256 id = _open(alice, 3);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, bob));
        nft.bind(id);

        vm.prank(alice);
        nft.bind(id);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.AlreadyBound.selector, id));
        nft.bind(id);
    }

    /* ── from the factory: bound on delivery ────────────────────────── */

    function test_MinterHeld_BindsOnDelivery_AndLocksWhereItLands() public {
        uint256 id = _open(minter, 4);
        vm.prank(minter);
        nft.bind(id);
        assertEq(nft.bondOf(id), 1, "pending, not locked");
        assertFalse(nft.locked(id));

        vm.expectEmit(false, false, false, true);
        emit iNFT_7857.Locked(id);
        vm.prank(minter);
        nft.transferFrom(minter, alice, id);
        assertTrue(nft.locked(id), "locked at the recipient");

        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.transferFrom(alice, bob, id);
    }

    /* ── the bond holds on the sealed-key path and through clones ───── */

    function test_Locked_SealedKeyHandoff_IsRefused() public {
        uint256 id = _sealed(alice, 5);
        vm.prank(alice);
        nft.bind(id);

        bytes memory newKey = "bob-key";
        bytes32 d = nft.sealedKeyDigest(id, alice, bob, bytes32(uint256(5)), keccak256(newKey), 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.transferWithSealedKey(alice, bob, id, newKey, abi.encodePacked(r, s, v));
    }

    /// Audit A5 (2026-11-28): a soulbound intelligence clones only to its own holder, and the clone is
    /// soulbound too. Cloning it to anyone else would sell it (clone to the buyer, burn the original).
    function test_CloneOfLocked_IsLockedToItsReceiver() public {
        uint256 id = _sealed(alice, 6);
        vm.prank(alice);
        nft.bind(id);

        bytes memory bobKey = "bob-child-key";
        bytes32 db = nft.cloneDigest(id, bob, bytes32(uint256(6)), keccak256(bobKey), 0);
        (uint8 vb, bytes32 rb, bytes32 sb) = vm.sign(oraclePk, db);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, id));
        nft.cloneAgent(id, bob, bobKey, abi.encodePacked(rb, sb, vb));

        bytes memory childKey = "alice-child-key";
        bytes32 d = nft.cloneDigest(id, alice, bytes32(uint256(6)), keccak256(childKey), 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        vm.prank(alice);
        uint256 child = nft.cloneAgent(id, alice, childKey, abi.encodePacked(r, s, v));
        assertTrue(nft.locked(child), "a soulbound intelligence clones soulbound");
        assertEq(nft.ownerOf(child), alice);
    }

    function test_SealedTransferable_StillMovesByHandoff() public {
        uint256 id = _sealed(alice, 7);
        bytes memory newKey = "bob-key";
        bytes32 d = nft.sealedKeyDigest(id, alice, bob, bytes32(uint256(7)), keccak256(newKey), 0);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, d);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, newKey, abi.encodePacked(r, s, v));
        assertEq(nft.ownerOf(id), bob);
    }

    /* ── dNFT ───────────────────────────────────────────────────────── */

    function test_dNFT_HolderEvolvesTokenURI_EvenWhenSoulbound() public {
        uint256 id = _open(alice, 8);
        vm.prank(alice);
        nft.bind(id);
        bytes32 rootBefore = nft.getPayload(id).contentRoot;

        vm.expectEmit(false, false, false, true);
        emit IERC4906.MetadataUpdate(id);
        vm.prank(alice);
        nft.setTokenURI(id, "https://mindx.pythai.net/inft/evolved");
        assertEq(nft.tokenURI(id), "https://mindx.pythai.net/inft/evolved");
        assertEq(nft.getPayload(id).contentRoot, rootBefore, "the intelligence does not move");
        assertEq(nft.getPayload(id).storageURI, URI, "nor does its storage");
    }

    function test_dNFT_StrangerAndEmptyURI_AreRefused() public {
        uint256 id = _open(alice, 9);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, bob));
        nft.setTokenURI(id, "x");
        vm.prank(alice);
        vm.expectRevert(iNFT_7857.EmptyString.selector);
        nft.setTokenURI(id, "");
    }

    function test_Interfaces_5192_and_4906() public view {
        assertTrue(nft.supportsInterface(0xb45a3c0e), "ERC-5192");
        assertTrue(nft.supportsInterface(0x49064906), "ERC-4906");
    }
}

/// @notice The factory mints either kind, or both in one agency.
contract AgencyBondTest is Test {
    iNFT_7857 internal nft;
    Agency internal agency;

    address internal admin       = address(0xA11CE);
    address internal participant = address(0xBEEF01);
    address internal stranger    = address(0xB1);

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, address(0), admin, 0);
        agency = new Agency(address(nft), admin, address(0xBA0C0), AgencyLaunch.open());
        bytes32 m = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(m, address(agency));
        vm.deal(participant, 100 ether);
        vm.txGasPrice(3 gwei);
    }

    function _spec(uint256 i, bool soulbound) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = keccak256(abi.encodePacked("root", i));
        s.storageURI = "0g://galileo/agent";
        s.metadataRoot = bytes32(uint256(0xCCCC));
        s.dimensions = 2048;
        s.parallelUnits = 8;
        s.tokenURI = "";
        s.soulbound = soulbound;
    }

    function test_OneAgency_BothKinds_SoulboundLocksOnRelease() public {
        Agency.AgentSpec[] memory a = new Agency.AgentSpec[](2);
        a[0] = _spec(0, true);
        a[1] = _spec(1, false);
        Agency.AgencyParams memory p;
        p.owner = participant;
        p.label = "both";
        (,,, uint256 total) = agency.quote(2, address(0));
        vm.prank(participant);
        (uint256 agencyId, uint256[] memory ids) = agency.createAgency{value: total}(p, a);

        assertEq(nft.bondOf(ids[0]), 1, "soulbound agent waits for delivery");
        assertEq(nft.bondOf(ids[1]), 0, "transferable agent is free");

        vm.startPrank(participant);
        agency.releaseAgent(agencyId, ids[0]);
        agency.releaseAgent(agencyId, ids[1]);
        vm.stopPrank();
        assertTrue(nft.locked(ids[0]), "locked to the participant");
        assertFalse(nft.locked(ids[1]));

        vm.startPrank(participant);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.Soulbound.selector, ids[0]));
        nft.transferFrom(participant, stranger, ids[0]);
        nft.transferFrom(participant, stranger, ids[1]);
        vm.stopPrank();
        assertEq(nft.ownerOf(ids[1]), stranger);
    }
}
