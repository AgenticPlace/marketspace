// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v1} from "../src/THOT_v1.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";
import {dNFTEvolution} from "../src/dNFTEvolution.sol";

/// @notice The companions review of 2026-12-09, pinned. The other companion suites run against THOT_v2; the
///         handoff ships THOT_v1, so these run against THOT_v1: what is deployed is what is tested.
contract CompanionsReviewTest is Test {
    address internal admin = address(0xAD);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal pillar = address(0x9111A2);

    iNFT_7857 internal nft;
    THOT_v1 internal thot;
    ERC6551Registry internal registry;
    iNFTAccount internal impl;
    iNFTEvolution internal evo;
    iNFTAttributes internal attrs;
    dNFTEvolution internal dnft;
    iNFTAccount internal acct;
    uint256 internal id;

    function setUp() public {
        vm.warp(1_800_000_000);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, vm.addr(0xA11CE0), admin, 0);
        thot = new THOT_v1("THOT", "THOT", admin);
        registry = new ERC6551Registry();
        impl = new iNFTAccount();
        evo = new iNFTEvolution(address(nft), address(thot), address(registry), address(impl));
        attrs = new iNFTAttributes(address(nft), address(thot), address(registry), address(impl), bytes32(0), address(evo));
        dnft = new dNFTEvolution(address(nft), address(evo));
        vm.startPrank(admin);
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        id = nft.mintOpenAgent(alice, keccak256("genesis"), "ar://genesis", bytes32(0), 768, 1, "");
        vm.stopPrank();
        acct = iNFTAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), id)));
    }

    function _evolution(bytes32 root, uint256 thotId) internal pure returns (iNFTEvolution.Evolution memory) {
        return iNFTEvolution.Evolution({contentRoot: root, storageURI: "ar://next", sealedKeyHash: bytes32(0),
            thotTokenId: thotId, attestation: bytes32(0)});
    }

    /// K-1. iNFTEvolution reads thot.rootOf(id); THOT_v1 has no such function. With THOT_v1 an evolution can
    ///      never cite a THOT memory. Without one it works.
    function test_K1_WithThotV1_AnEvolutionCannotCiteAThot_ButEvolvesWithoutOne() public {
        vm.prank(pillar);
        uint256 memoryId = thot.commit(address(acct), keccak256("memory"), keccak256("chat"), address(0xC0), bytes32(0));
        assertEq(thot.ownerOf(memoryId), address(acct), "the agent's account holds the memory");
        vm.prank(alice);
        vm.expectRevert();
        evo.evolve(id, _evolution(keccak256("v1"), memoryId), 0, "");
        vm.prank(alice);
        assertEq(evo.evolve(id, _evolution(keccak256("v1"), 0), 0, ""), 1);
        // the attributes companion was written for this case: a THOT attribute counts, and reads as (contract, id)
        vm.prank(alice);
        attrs.set(id, "memory", iNFTAttributes.Kind.Thot, address(0), memoryId, "");
        assertTrue(attrs.has(id, "memory"));
        (, , bytes memory current) = attrs.get(id, "memory");
        assertEq(current, abi.encode(address(thot), memoryId));
    }

    /// K-2. A root used by an evolution is taken for every agent, and the iNFT does not know: the same root can
    ///      still be minted as a new iNFT. The two "used" records are separate.
    function test_K2_AnEvolutionRootIsTakenInTheCompanionOnly() public {
        bytes32 root = keccak256("somebody else's next version");
        vm.prank(alice);
        evo.evolve(id, _evolution(root, 0), 0, "");
        vm.prank(admin);
        uint256 other = nft.mintOpenAgent(bob, keccak256("bob"), "ar://bob", bytes32(0), 768, 1, "");
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.RootAlreadyUsed.selector, root));
        evo.evolve(other, _evolution(root, 0), 0, "");
        assertFalse(nft.isRootUsed(root));
        vm.prank(admin);
        nft.mintOpenAgent(bob, root, "ar://same-root", bytes32(0), 768, 1, ""); // not refused
    }

    /// K-3. A value written by a former holder stays, and has() still says yes. hasFromHolder() says no: a
    ///      reader that cares who wrote it must ask that one.
    function test_K3_AFormerHoldersValueSurvivesASale() public {
        vm.prank(alice);
        attrs.set(id, "endorsed-by", iNFTAttributes.Kind.Value, address(0), 0, "alice");
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertTrue(attrs.has(id, "endorsed-by"));
        assertFalse(attrs.hasFromHolder(id, "endorsed-by"));
        vm.prank(bob);
        attrs.clear(id, "endorsed-by"); // the new holder can remove it
        assertFalse(attrs.has(id, "endorsed-by"));
    }

    /// K-4. A plain transferFrom can put an iNFT into its own account (safeTransferFrom is refused). The token
    ///      then owns itself and nobody can act for the account again. The holder's own act, and final.
    function test_K4_ATokenSentToItsOwnAccountIsLostToEveryone() public {
        vm.prank(alice);
        vm.expectRevert(iNFTAccount.OwnTokenRefused.selector);
        nft.safeTransferFrom(alice, address(acct), id);
        vm.prank(alice);
        nft.transferFrom(alice, address(acct), id);
        assertEq(acct.owner(), address(acct));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotHolder.selector, alice));
        acct.execute(alice, 0, "", 0);
    }

    /// K-5. The holder can empty the account in the block before a sale. The account's state counter moves on
    ///      every act, which is what a buyer or a marketplace can pin.
    function test_K5_TheHolderCanEmptyTheAccountBeforeASale_AndTheStateCounterShowsIt() public {
        vm.deal(address(acct), 1 ether);
        uint256 before = acct.state();
        vm.prank(alice);
        acct.execute(alice, 1 ether, "", 0);
        assertEq(address(acct).balance, 0);
        assertEq(acct.state(), before + 1);
    }

    /// K-6. The dNFT is minted to the agent's account by anyone, once, and cannot leave it.
    function test_K6_TheEvolutionDnftIsBoundToTheAccount() public {
        vm.prank(bob);
        dnft.mint(id);
        assertEq(dnft.ownerOf(id), address(acct));
        bytes memory move = abi.encodeWithSignature("transferFrom(address,address,uint256)", address(acct), alice, id);
        vm.prank(alice);
        vm.expectRevert(dNFTEvolution.Bound.selector);
        acct.execute(address(dnft), 0, move, 0);
        vm.expectRevert();
        dnft.mint(id); // once
    }
}
