// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {THOT_v1} from "../src/THOT_v1.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

/// A contract author that cannot receive ERC-721 tokens.
contract NoReceiver {}

/// A contract author that can.
contract GoodReceiver is IERC721Receiver {
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }
}

/// @notice THOT_v1's dedicated suite (final pre-production pass, 2026-11-27). Before this file THOT_v1
///         was covered only by compiling and deploying in the rehearsal. Every public function is here:
///         the constructor, the PILLAR_ROLE gate, commit's three refusals, idempotency, the parent DAG,
///         rootIndex / tokenOfRoot, the mint receiver check, ERC-721 / AccessControl surface.
contract THOT_v1_Test is Test {
    THOT_v1 internal thot;

    address internal admin = address(0xA11CE);
    address internal pillar = address(0x9111A);
    address internal author = address(0xA07);
    address internal provider = address(0x0601);
    address internal stranger = address(0x5157);

    bytes32 internal constant ROOT_A = bytes32(uint256(0xA));
    bytes32 internal constant ROOT_B = bytes32(uint256(0xB));
    bytes32 internal constant CHAT_1 = bytes32(uint256(0xC1));
    bytes32 internal constant CHAT_2 = bytes32(uint256(0xC2));

    bytes32 internal PILLAR;

    event MemoryCommitted(
        uint256 indexed tokenId,
        address indexed pillar,
        address indexed author,
        bytes32 rootHash,
        bytes32 chatID,
        address provider,
        bytes32 parentRootHash
    );

    function setUp() public {
        thot = new THOT_v1("THOT", "THOT", admin);
        PILLAR = thot.PILLAR_ROLE();
        vm.prank(admin);
        thot.grantRole(PILLAR, pillar);
    }

    function _id(address a, bytes32 r, bytes32 c) internal pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(a, r, c)));
    }

    function _commit(bytes32 root, bytes32 chat, bytes32 parent) internal returns (uint256) {
        vm.prank(pillar);
        return thot.commit(author, root, chat, provider, parent);
    }

    /* ── constructor ─────────────────────────────────────────────── */

    function test_Constructor_GrantsAdminOnly_NotPillar() public {
        THOT_v1 t = new THOT_v1("N", "S", admin);
        assertTrue(t.hasRole(t.DEFAULT_ADMIN_ROLE(), admin));
        // The known gap the stage-7 custody assertion caught (CHANGELOG v4.1.0): nobody can commit
        // until an admin grants PILLAR_ROLE.
        assertFalse(t.hasRole(t.PILLAR_ROLE(), admin));
        assertEq(t.name(), "N");
        assertEq(t.symbol(), "S");
    }

    function test_Constructor_RevertsOnZeroAdmin() public {
        vm.expectRevert(THOT_v1.ZeroAddress.selector);
        new THOT_v1("N", "S", address(0));
    }

    /* ── access control ──────────────────────────────────────────── */

    function test_Commit_RequiresPillarRole() public {
        vm.prank(stranger);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, stranger, PILLAR)
        );
        thot.commit(author, ROOT_A, CHAT_1, provider, bytes32(0));
    }

    function test_Commit_AdminIsNotAPillarByDefault() public {
        vm.prank(admin);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, admin, PILLAR)
        );
        thot.commit(author, ROOT_A, CHAT_1, provider, bytes32(0));
    }

    function test_PillarRole_RevokeAndRenounce_CloseTheDoor() public {
        _commit(ROOT_A, CHAT_1, bytes32(0));
        vm.prank(admin);
        thot.revokeRole(PILLAR, pillar);
        vm.prank(pillar);
        vm.expectRevert();
        thot.commit(author, ROOT_B, CHAT_1, provider, bytes32(0));

        vm.prank(admin);
        thot.grantRole(PILLAR, pillar);
        vm.prank(pillar);
        thot.renounceRole(PILLAR, pillar);
        vm.prank(pillar);
        vm.expectRevert();
        thot.commit(author, ROOT_B, CHAT_1, provider, bytes32(0));
    }

    function test_OnlyAdminGrantsPillar() public {
        vm.prank(stranger);
        vm.expectRevert();
        thot.grantRole(PILLAR, stranger);
    }

    /* ── commit refusals ─────────────────────────────────────────── */

    function test_Commit_RefusesZeroAuthor() public {
        vm.prank(pillar);
        vm.expectRevert(THOT_v1.ZeroAddress.selector);
        thot.commit(address(0), ROOT_A, CHAT_1, provider, bytes32(0));
    }

    function test_Commit_RefusesZeroRoot() public {
        vm.prank(pillar);
        vm.expectRevert(THOT_v1.ZeroBytes32.selector);
        thot.commit(author, bytes32(0), CHAT_1, provider, bytes32(0));
    }

    function test_Commit_RefusesZeroChat() public {
        vm.prank(pillar);
        vm.expectRevert(THOT_v1.ZeroBytes32.selector);
        thot.commit(author, ROOT_A, bytes32(0), provider, bytes32(0));
    }

    function test_Commit_ZeroProviderIsAccepted() public {
        vm.prank(pillar);
        uint256 id = thot.commit(author, ROOT_A, CHAT_1, address(0), bytes32(0));
        (,, address p,,,,) = thot.memories(id);
        assertEq(p, address(0));
    }

    function test_Commit_RefusesUnknownParent() public {
        vm.prank(pillar);
        vm.expectRevert(abi.encodeWithSelector(THOT_v1.UnknownParent.selector, ROOT_B));
        thot.commit(author, ROOT_A, CHAT_1, provider, ROOT_B);
    }

    /* ── the happy path ──────────────────────────────────────────── */

    function test_Commit_MintsToAuthor_StoresMemory_Emits() public {
        uint256 expected = _id(author, ROOT_A, CHAT_1);
        vm.warp(1_800_000_000);
        vm.expectEmit(true, true, true, true);
        emit MemoryCommitted(expected, pillar, author, ROOT_A, CHAT_1, provider, bytes32(0));
        uint256 id = _commit(ROOT_A, CHAT_1, bytes32(0));

        assertEq(id, expected, "tokenId = keccak(author, rootHash, chatID)");
        assertEq(thot.ownerOf(id), author, "minted to the author, not the pillar");
        assertEq(thot.balanceOf(author), 1);
        (bytes32 r, bytes32 c, address p, bytes32 parent, uint40 ts, address pl, address au) = thot.memories(id);
        assertEq(r, ROOT_A);
        assertEq(c, CHAT_1);
        assertEq(p, provider);
        assertEq(parent, bytes32(0));
        assertEq(ts, uint40(1_800_000_000));
        assertEq(pl, pillar);
        assertEq(au, author);
        assertEq(thot.rootIndex(ROOT_A), id);
        assertEq(thot.tokenOfRoot(ROOT_A), id);
    }

    function test_Commit_IsIdempotent_NoSecondMint_NoEvent_NoOverwrite() public {
        uint256 id = _commit(ROOT_A, CHAT_1, bytes32(0));
        // Same triple from a different pillar with different provider/parent: returns the original
        // tokenId and changes nothing — the first commit's record stands.
        address pillar2 = address(0x9222);
        vm.prank(admin);
        thot.grantRole(PILLAR, pillar2);
        vm.recordLogs();
        vm.prank(pillar2);
        uint256 again = thot.commit(author, ROOT_A, CHAT_1, address(0xDEAD), ROOT_A);
        assertEq(again, id);
        assertEq(vm.getRecordedLogs().length, 0, "no event, no mint");
        assertEq(thot.balanceOf(author), 1);
        (,, address p, bytes32 parent,, address pl,) = thot.memories(id);
        assertEq(p, provider, "first provider stands");
        assertEq(parent, bytes32(0), "first parent stands");
        assertEq(pl, pillar, "first pillar stands");
    }

    function test_Commit_SameRootDifferentChat_IsANewToken_ButRootIndexKeepsTheFirst() public {
        uint256 first = _commit(ROOT_A, CHAT_1, bytes32(0));
        uint256 second = _commit(ROOT_A, CHAT_2, bytes32(0));
        assertTrue(first != second);
        assertEq(thot.tokenOfRoot(ROOT_A), first, "parent lookups resolve to the first commit");
    }

    function test_Commit_SameTripleDifferentAuthor_IsIndependent() public {
        uint256 a = _commit(ROOT_A, CHAT_1, bytes32(0));
        vm.prank(pillar);
        uint256 b = thot.commit(stranger, ROOT_A, CHAT_1, provider, bytes32(0));
        assertTrue(a != b);
        assertEq(thot.ownerOf(b), stranger);
    }

    /* ── the parent DAG ──────────────────────────────────────────── */

    function test_Parent_ChainOfThree() public {
        _commit(ROOT_A, CHAT_1, bytes32(0));
        uint256 child = _commit(ROOT_B, CHAT_1, ROOT_A);
        bytes32 rootC = bytes32(uint256(0xCC));
        uint256 grandchild = _commit(rootC, CHAT_1, ROOT_B);
        (,,, bytes32 p1,,,) = thot.memories(child);
        (,,, bytes32 p2,,,) = thot.memories(grandchild);
        assertEq(p1, ROOT_A);
        assertEq(p2, ROOT_B);
    }

    /// Documented: lineage is not same-author. Any pillar's commit can be anyone's parent.
    function test_Parent_CrossAuthorIsAllowed() public {
        vm.prank(pillar);
        thot.commit(stranger, ROOT_A, CHAT_1, provider, bytes32(0));
        uint256 id = _commit(ROOT_B, CHAT_1, ROOT_A);
        (,,, bytes32 p,,,) = thot.memories(id);
        assertEq(p, ROOT_A);
    }

    /// A commit may name its own rootHash as parent once that root has been seen under another chatID.
    /// Harmless (the DAG resolves parents to the FIRST commit), recorded so nobody reads it as a cycle.
    function test_Parent_SelfRootParent_OnlyAfterTheRootExists() public {
        vm.prank(pillar);
        vm.expectRevert(abi.encodeWithSelector(THOT_v1.UnknownParent.selector, ROOT_A));
        thot.commit(author, ROOT_A, CHAT_1, provider, ROOT_A);

        uint256 first = _commit(ROOT_A, CHAT_1, bytes32(0));
        uint256 second = _commit(ROOT_A, CHAT_2, ROOT_A);
        assertEq(thot.tokenOfRoot(ROOT_A), first);
        (,,, bytes32 p,,,) = thot.memories(second);
        assertEq(p, ROOT_A);
    }

    function testFuzz_Commit_IdMatchesFormula(address a, bytes32 r, bytes32 c) public {
        vm.assume(a != address(0) && a.code.length == 0 && r != bytes32(0) && c != bytes32(0));
        vm.prank(pillar);
        uint256 id = thot.commit(a, r, c, provider, bytes32(0));
        assertEq(id, _id(a, r, c));
        assertEq(thot.ownerOf(id), a);
        assertEq(thot.tokenOfRoot(r), id);
    }

    /* ── the mint receiver check ─────────────────────────────────── */

    function test_Commit_ToAContractAuthorWithoutReceiver_Reverts() public {
        NoReceiver nr = new NoReceiver();
        vm.prank(pillar);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721InvalidReceiver.selector, address(nr)));
        thot.commit(address(nr), ROOT_A, CHAT_1, provider, bytes32(0));
        assertEq(thot.tokenOfRoot(ROOT_A), 0, "rolled back with the mint");
    }

    function test_Commit_ToAContractAuthorWithReceiver_Works() public {
        GoodReceiver gr = new GoodReceiver();
        vm.prank(pillar);
        uint256 id = thot.commit(address(gr), ROOT_A, CHAT_1, provider, bytes32(0));
        assertEq(thot.ownerOf(id), address(gr));
    }

    /* ── ERC-721 / ERC-165 surface ───────────────────────────────── */

    /// THOT memories are ordinary transferable ERC-721s. The idempotency key does not move with them:
    /// re-committing the triple after a transfer still returns the same id and mints nothing.
    function test_Memory_IsTransferable_AndIdempotencySurvivesTransfer() public {
        uint256 id = _commit(ROOT_A, CHAT_1, bytes32(0));
        vm.prank(author);
        thot.transferFrom(author, stranger, id);
        assertEq(thot.ownerOf(id), stranger);
        uint256 again = _commit(ROOT_A, CHAT_1, bytes32(0));
        assertEq(again, id);
        assertEq(thot.ownerOf(id), stranger);
        (,,,,,, address au) = thot.memories(id);
        assertEq(au, author, "the logical author is a record, not the holder");
    }

    function test_TokenURI_IsEmpty_NoSetterExists() public {
        uint256 id = _commit(ROOT_A, CHAT_1, bytes32(0));
        assertEq(thot.tokenURI(id), "");
    }

    function test_TokenURI_RevertsForNonexistent() public {
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721NonexistentToken.selector, 123));
        thot.tokenURI(123);
    }

    function test_SupportsInterface() public view {
        assertTrue(thot.supportsInterface(0x80ac58cd), "ERC-721");
        assertTrue(thot.supportsInterface(0x5b5e139f), "ERC-721 metadata");
        assertTrue(thot.supportsInterface(0x49064906), "ERC-4906");
        assertTrue(thot.supportsInterface(type(IAccessControl).interfaceId), "AccessControl");
        assertTrue(thot.supportsInterface(0x01ffc9a7), "ERC-165");
        assertFalse(thot.supportsInterface(0xffffffff));
    }

    function test_TokenOfRoot_UnknownIsZero() public view {
        assertEq(thot.tokenOfRoot(ROOT_B), 0);
    }
}
