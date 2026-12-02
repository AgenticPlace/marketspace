// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";

/// @notice BROBOT, the pioneering iNFT: a REHEARSAL of the first mint candidate on forge's in-memory EVM.
///
/// Not a mint and not a deployment. The constants are examples/brobot/brobot.mint-candidate.json, derived by
/// examples/brobot/brobot_candidate.py from the persona bytes (contentRoot) and the example metadata (metadataRoot);
/// `brobot_candidate.py --check` fails if they drift from this file. audit.json is cleared:false, so the live mint
/// waits; the mint is the OVERLORD's signature, never an agent's.
contract BROBOT_ExampleTest is Test {

    iNFT_7857 internal nft;

    address internal admin    = address(0xA11CE);
    address internal minter   = address(0xB0B);
    address internal overlord = 0x70997970C51812dc3A010C7d01b50e0d17dc79C8;   // anvil #1, the rehearsal stand-in

    bytes32 internal constant CONTENT_ROOT  = 0x1797d912c4332679f808b7ae502187ba684e0ffeb64d7dc5ceee223dc8ac26be;
    bytes32 internal constant METADATA_ROOT = 0xbf0fb147aa8e98c974dc493c230db23f363f34de8a5bb9cb93285643a5af651e;
    string  internal constant STORAGE_URI   = "ar://<to-be-uploaded>";
    uint256 internal constant DIMENSIONS    = 768;
    uint8   internal constant UNITS         = 1;

    bytes32 internal MINTER;

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, address(0xCAFE), 500, vm.addr(0xBEEF), address(0xDEAD), 0.01 ether);
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, minter);
    }

    function test_BROBOT_FirstCandidate_MintsOpen() public {
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(overlord, CONTENT_ROOT, STORAGE_URI, METADATA_ROOT, DIMENSIONS, UNITS, "");
        assertEq(id, 1, "BROBOT is the first token of a fresh suite");
        assertEq(nft.ownerOf(id), overlord, "owner");
        assertTrue(nft.openMint(id), "open: BROBOT seals nothing");
        assertEq(nft.getPayload(id).sealedKeyHash, bytes32(0), "no sealed key is claimed");
        assertEq(nft.getPayload(id).contentRoot, CONTENT_ROOT, "contentRoot = keccak256(BROBOT.persona)");
        assertEq(nft.getPayload(id).metadataRoot, METADATA_ROOT, "metadataRoot = keccak256(canonical metadata)");
        assertEq(nft.getPayload(id).storageURI, STORAGE_URI, "the placeholder rides only in a rehearsal");
        assertEq(nft.getPayload(id).dimensions, DIMENSIONS, "dimensions");
    }

    /// The exact calldata the candidate file records, sent raw: proves the off-chain encoder matches the ABI.
    function test_BROBOT_CandidateCalldata_IsTheMint() public {
        bytes memory data = hex"493752e600000000000000000000000070997970c51812dc3a010c7d01b50e0d17dc79c81797d912c4332679f808b7ae502187ba684e0ffeb64d7dc5ceee223dc8ac26be00000000000000000000000000000000000000000000000000000000000000e0bf0fb147aa8e98c974dc493c230db23f363f34de8a5bb9cb93285643a5af651e000000000000000000000000000000000000000000000000000000000000030000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000120000000000000000000000000000000000000000000000000000000000000001561723a2f2f3c746f2d62652d75706c6f616465643e00000000000000000000000000000000000000000000000000000000000000000000000000000000000000";
        vm.prank(minter);
        (bool ok, bytes memory ret) = address(nft).call(data);
        assertTrue(ok, "the recorded calldata mints");
        assertEq(abi.decode(ret, (uint256)), 1, "token 1");
        assertEq(nft.getPayload(1).contentRoot, CONTENT_ROOT, "same root as the typed call");
    }

    /// One persona, one token: the same contentRoot can never be minted twice.
    function test_BROBOT_ContentRoot_CannotBeMintedTwice() public {
        vm.startPrank(minter);
        nft.mintOpenAgent(overlord, CONTENT_ROOT, STORAGE_URI, METADATA_ROOT, DIMENSIONS, UNITS, "");
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, CONTENT_ROOT));
        nft.mintOpenAgent(overlord, CONTENT_ROOT, STORAGE_URI, METADATA_ROOT, DIMENSIONS, UNITS, "");
        vm.stopPrank();
    }

    /// Only a MINTER can mint: an agent without the role (BROBOT itself, say) cannot mint itself.
    function test_BROBOT_CannotSelfMint() public {
        vm.prank(address(0xB12B07));
        vm.expectRevert();
        nft.mintOpenAgent(overlord, CONTENT_ROOT, STORAGE_URI, METADATA_ROOT, DIMENSIONS, UNITS, "");
    }
}
