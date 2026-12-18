// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {ITHOTCommitmentRegistry} from "../src/interfaces/ITHOTCommitmentRegistry.sol";
// The REAL registry, vendored byte-for-byte from mindX (see src/vendor/mindX/README.md) — not a mock.
import {THOTCommitmentRegistry} from "../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";

/// @notice attachThotRoot — audit U2. No test called it before 2026-09-14.
///
/// Five cases: the happy path on an OPEN token (the genesis shape: zero sealedKeyHash, a THOT
/// attached), an unset registry, an unregistered root, a revoked root, and a second attach.
contract iNFT_7857_AttachTest is Test {
    iNFT_7857 internal nft;
    THOTCommitmentRegistry internal reg;

    address internal admin    = address(0xA11CE);
    address internal minter   = address(0xB0B);
    address internal gate     = address(0x6A7E);  // registry identity gate
    address internal censura  = address(0xCE5);   // registry DEFAULT_ADMIN_ROLE + CENSURA_ROLE
    address internal issuer   = address(0x1550);
    address internal alice    = address(0xA1);

    bytes32 internal constant CONTENT_ROOT = bytes32(uint256(0xC0DE));
    bytes32 internal constant THOT_ROOT    = bytes32(uint256(0x7407));
    bytes32 internal constant OTHER_ROOT   = bytes32(uint256(0x0743));
    bytes32 internal constant META         = bytes32(uint256(0xCCCC));

    /// Cached: evaluating `nft.MINTER_ROLE()` inside a pranked statement would consume the prank.
    bytes32 internal MINTER;

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, address(0xCAFE), 500, address(0), address(0xDEAD), 0);
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, minter);

        reg = new THOTCommitmentRegistry(gate, censura);
        vm.prank(gate);
        reg.authorizeIssuer(issuer);
        vm.startPrank(issuer);
        reg.issueTHOT4096(THOT_ROOT, bytes32(0), 0, "cid-thot", "");
        reg.issueTHOT4096(OTHER_ROOT, bytes32(0), 0, "cid-other", "");
        vm.stopPrank();
    }

    function _wire() internal {
        vm.prank(admin);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(reg)));
    }

    function _mintOpen() internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(alice, CONTENT_ROOT, "local://test", META, 768, 1, "");
        // Audit C2 (2026-11-28): attaching needs the holder's consent. Alice approves the minter for this token.
        vm.prank(alice);
        nft.approve(minter, id);
    }

    /// Audit C2 (2026-11-28): a minter alone cannot attach a permanent root to someone else's token.
    function test_Attach_C2_RefusesWithoutHolderConsent() public {
        _wire();
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(alice, CONTENT_ROOT, "local://test", META, 768, 1, "");
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, minter));
        nft.attachThotRoot(id, THOT_ROOT);
        assertEq(nft.thotRootOf(id), bytes32(0));
    }

    function test_Attach_HappyPath_OpenTokenCarriesThot() public {
        _wire();
        uint256 id = _mintOpen();

        vm.expectEmit(true, true, false, false);
        emit iNFT_7857.ThotRootAttached(id, THOT_ROOT);
        vm.prank(minter);
        nft.attachThotRoot(id, THOT_ROOT);

        assertEq(nft.thotRootOf(id), THOT_ROOT, "the attached root reads back");
        assertEq(nft.getPayload(id).sealedKeyHash, bytes32(0), "still claims no sealed key");
        assertTrue(nft.openMint(id), "still open");
        assertEq(nft.getPayload(id).contentRoot, CONTENT_ROOT, "attach is a separate root; contentRoot untouched");
    }

    function test_Attach_RevertsWhenRegistryUnset() public {
        uint256 id = _mintOpen();
        vm.prank(minter);
        vm.expectRevert(iNFT_7857.CommitmentRegistryUnset.selector);
        nft.attachThotRoot(id, THOT_ROOT);
        assertEq(nft.thotRootOf(id), bytes32(0));
    }

    /// The contentRoot is NOT a registered THOT root; passing it is the mistake this refusal catches.
    function test_Attach_RevertsWhenRootUnregistered() public {
        _wire();
        uint256 id = _mintOpen();
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootNotRegistered.selector, CONTENT_ROOT));
        nft.attachThotRoot(id, CONTENT_ROOT);
        assertEq(nft.thotRootOf(id), bytes32(0));
    }

    function test_Attach_RevertsWhenRootRevoked() public {
        _wire();
        uint256 id = _mintOpen();
        vm.prank(censura);
        reg.revoke(THOT_ROOT, "rehearsal");
        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.attachThotRoot(id, THOT_ROOT);
        assertEq(nft.thotRootOf(id), bytes32(0));
    }

    /// Once attached, the binding is immutable: neither the same root nor a different one re-attaches.
    function test_Attach_RevertsOnDoubleAttach() public {
        _wire();
        uint256 id = _mintOpen();
        vm.prank(minter);
        nft.attachThotRoot(id, THOT_ROOT);

        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootAlreadyAttached.selector, id));
        nft.attachThotRoot(id, THOT_ROOT);

        vm.prank(minter);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootAlreadyAttached.selector, id));
        nft.attachThotRoot(id, OTHER_ROOT);

        assertEq(nft.thotRootOf(id), THOT_ROOT, "the first root stands");
    }
}
