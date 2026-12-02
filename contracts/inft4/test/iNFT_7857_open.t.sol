// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test, console} from "forge-std/Test.sol";
import {iNFT_7857, IERC7857} from "../src/iNFT_7857.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable}       from "@openzeppelin/contracts/utils/Pausable.sol";

/// @notice iNFT2's one new capability: an honest mint for an intelligence that seals nothing.
///
/// The matrix below exists to pin four things that are easy to break later — that an open token
/// really carries a ZERO sealed-key hash, that the sealed path is completely unchanged, that an
/// open token can move by ordinary transfer, and that nothing can quietly convert an open token
/// into a sealed one.
contract iNFT_7857_OpenMintTest is Test {

    iNFT_7857 internal nft;

    address internal admin     = address(0xA11CE);
    address internal minter    = address(0xB0B);
    uint256 internal oraclePk  = 0xBEEF;
    address internal oracle;
    address internal alice     = address(0xA1);
    address internal bob       = address(0xB1);
    address internal treasury  = address(0xDEAD);
    address internal royaltyTo = address(0xCAFE);

    bytes32 internal constant ROOT_OPEN   = bytes32(uint256(0x0BE0));
    bytes32 internal constant ROOT_SEALED = bytes32(uint256(0x5EA1));
    bytes32 internal constant META        = bytes32(uint256(0xCCCC));
    bytes32 internal constant SKEY        = keccak256("alice-key-v1");

    string internal constant URI  = "0g://galileo/test";
    string internal constant TURI = "https://mindx.pythai.net/inft/test";

    /// Cached deliberately: `nft.MINTER_ROLE()` is an external call, so evaluating it inside a
    /// pranked statement CONSUMES the prank and the call that follows runs as the test contract.
    bytes32 internal MINTER;

    function setUp() public {
        oracle = vm.addr(oraclePk);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, royaltyTo, 500, oracle, treasury, 0.01 ether);
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, minter);
    }

    function _mintOpen(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(to, root, URI, META, 2048, 8, TURI);
    }

    function _mintSealed(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintAgent(to, root, URI, META, 2048, 8, SKEY, TURI);
    }

    /* ── the open mint states the truth on chain ────────────────────── */

    function test_OpenMint_CarriesZeroSealedKeyHashAndFlag() public {
        uint256 id = _mintOpen(alice, ROOT_OPEN);
        assertEq(nft.ownerOf(id), alice, "owner");
        assertEq(nft.getPayload(id).sealedKeyHash, bytes32(0), "an open token must claim NO sealed key");
        assertTrue(nft.openMint(id), "openMint flag");
        assertEq(nft.getPayload(id).contentRoot, ROOT_OPEN, "content root");
        assertEq(nft.getPayload(id).dimensions, 2048, "dimensions survive the shared _mintCore");
    }

    function test_OpenMint_EmitsOpenAgentMinted() public {
        vm.expectEmit(true, true, true, false);
        emit iNFT_7857.OpenAgentMinted(1, ROOT_OPEN, alice);
        _mintOpen(alice, ROOT_OPEN);
    }

    function test_SealedMint_IsUnchanged_AndStillRejectsZeroHash() public {
        uint256 id = _mintSealed(alice, ROOT_SEALED);
        assertEq(nft.getPayload(id).sealedKeyHash, SKEY, "sealed token keeps its key hash");
        assertFalse(nft.openMint(id), "a sealed token is not open");

        vm.prank(minter);
        vm.expectRevert(iNFT_7857.ZeroBytes32.selector);
        nft.mintAgent(bob, bytes32(uint256(0xFEED)), URI, META, 2048, 8, bytes32(0), TURI);
    }

    /* ── transfers: the gate protects a key handoff, and only that ──── */

    function test_OpenToken_MovesByOrdinaryTransfer() public {
        uint256 id = _mintOpen(alice, ROOT_OPEN);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.ownerOf(id), bob, "an open token has no key to hand over, so it just moves");
    }

    function test_SealedToken_PlainTransferStillReverts() public {
        uint256 id = _mintSealed(alice, ROOT_SEALED);
        vm.prank(alice);
        vm.expectRevert(iNFT_7857.TransferRequiresSealedKey.selector);
        nft.transferFrom(alice, bob, id);
    }

    function test_TransferWithSealedKey_RevertsOnOpenToken() public {
        uint256 id = _mintOpen(alice, ROOT_OPEN);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.TokenIsOpen.selector, id));
        nft.transferWithSealedKey(alice, bob, id, hex"", hex"");
    }

    /// Openness is one-way: there is no entry point that seals an open token, so the only way to
    /// change what a holder bought is a new contract — which is a new folder, not an edit.
    function test_OpenToken_CannotBeConvertedToSealed() public {
        uint256 id = _mintOpen(alice, ROOT_OPEN);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.TokenIsOpen.selector, id));
        nft.transferWithSealedKey(alice, bob, id, abi.encodePacked("a-key-that-was-never-agreed"), hex"");
        assertEq(nft.getPayload(id).sealedKeyHash, bytes32(0), "still unsealed after the refusal");
        assertTrue(nft.openMint(id), "still open after the refusal");
    }

    /// Cloning is the other sealed-key door. If it accepted an open parent it would mint a child
    /// carrying keccak256(sealedKey) over the parent's inspectable contentRoot — a sealed token
    /// manufactured out of an unsealed one, which would make the transfer guard cosmetic.
    function test_CloneAgent_RevertsOnOpenToken() public {
        uint256 id = _mintOpen(alice, ROOT_OPEN);
        uint256 mintedBefore = nft.totalMinted();
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.TokenIsOpen.selector, id));
        nft.cloneAgent{value: 0.01 ether}(id, bob, abi.encodePacked("child-key"), hex"");
        assertEq(nft.totalMinted(), mintedBefore, "no child was created");
        assertTrue(nft.openMint(id), "the parent is untouched and still open");
    }

    /// The refusal is specific to open tokens: a sealed parent reaches the oracle check as before,
    /// so the guard narrows nothing that already worked.
    function test_CloneAgent_OnSealedToken_ReachesTheOracleCheck() public {
        uint256 id = _mintSealed(alice, ROOT_SEALED);
        vm.deal(alice, 1 ether);
        vm.prank(alice);
        // Empty proof: ECDSA rejects it. The point is that it got PAST the open-token guard.
        vm.expectRevert();
        nft.cloneAgent{value: 0.01 ether}(id, bob, abi.encodePacked("child-key"), hex"");
    }

    /* ── the shared guards still apply to both paths ────────────────── */

    function test_ContentRootIsOneShot_AcrossBothMintPaths() public {
        _mintOpen(alice, ROOT_OPEN);
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, ROOT_OPEN));
        nft.mintAgent(bob, ROOT_OPEN, URI, META, 2048, 8, SKEY, TURI);

        _mintSealed(alice, ROOT_SEALED);
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, ROOT_SEALED));
        nft.mintOpenAgent(bob, ROOT_SEALED, URI, META, 2048, 8, TURI);
    }

    function test_OpenMint_IsRoleGated() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(
            IAccessControl.AccessControlUnauthorizedAccount.selector, alice, MINTER));
        nft.mintOpenAgent(alice, ROOT_OPEN, URI, META, 2048, 8, TURI);
    }

    function test_OpenMint_RespectsPause() public {
        vm.prank(admin);
        nft.pause();
        vm.prank(minter);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.mintOpenAgent(alice, ROOT_OPEN, URI, META, 2048, 8, TURI);
    }

    function test_OpenMint_RejectsZeroContentRootAndBadDimensions() public {
        vm.prank(minter);
        vm.expectRevert(iNFT_7857.ZeroBytes32.selector);
        nft.mintOpenAgent(alice, bytes32(0), URI, META, 2048, 8, TURI);

        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.InvalidDimension.selector, uint256(777)));
        nft.mintOpenAgent(alice, ROOT_OPEN, URI, META, 777, 8, TURI);
    }

    function test_OpenMint_RejectsEmptyStorageURI() public {
        vm.prank(minter);
        vm.expectRevert(iNFT_7857.EmptyString.selector);
        nft.mintOpenAgent(alice, ROOT_OPEN, "", META, 2048, 8, TURI);
    }

    function test_EveryWhitelistedDimensionMintsOpen() public {
        uint256[12] memory dims = nft.validDimensions();
        for (uint256 i = 0; i < dims.length; i++) {
            vm.prank(minter);
            uint256 id = nft.mintOpenAgent(
                alice, bytes32(uint256(0xD1_0000 + i)), URI, META, dims[i], 1, TURI);
            assertEq(nft.getPayload(id).dimensions, dims[i], "dimension round-trips");
            assertTrue(nft.openMint(id), "still open");
        }
    }
}
