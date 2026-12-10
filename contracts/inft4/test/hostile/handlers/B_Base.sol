// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../../../src/iNFT_7857.sol";
import {Agency} from "../../../src/Agency.sol";
import {THOT_v1} from "../../../src/THOT_v1.sol";
import {AgencyLaunch} from "../../AgencyLaunch.sol";

/// Shared deployment for the angle-B unit tests: same shape as FinalPass.t.sol, with a real oracle key,
/// a treasury, a non-zero clone fee and THOT wired to one pillar.
abstract contract B_Base is Test {
    iNFT_7857 internal nft;
    Agency internal agency;
    THOT_v1 internal thot;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal treasury = address(0x7EA5);
    address internal bankon = address(0xBA0C0);
    address internal royaltyTo = address(0xCAFE);
    address internal pillar = address(0x9111);
    address internal alice = address(0xA1);
    address internal bob = address(0xB1);
    address internal mallory = address(0x6666);
    address internal executor = address(0xE0);
    address internal operator = address(0x0909);

    uint256 internal constant CLONE_FEE = 0.001 ether;
    uint256 internal rootNonce;

    function setUp() public virtual {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, address(0xD00D), 500, vm.addr(oraclePk), treasury, CLONE_FEE);
        agency = new Agency(address(nft), admin, bankon, AgencyLaunch.open());
        thot = new THOT_v1("THOT", "THOT", admin);
        vm.startPrank(admin);
        nft.grantRole(nft.MINTER_ROLE(), minter);
        nft.grantRole(nft.MINTER_ROLE(), address(agency));
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        vm.stopPrank();
        vm.deal(alice, 1000 ether);
        vm.deal(bob, 1000 ether);
        vm.deal(mallory, 1000 ether);
        vm.txGasPrice(3 gwei);
    }

    function _root() internal returns (bytes32) {
        return keccak256(abi.encode("B-unit", ++rootNonce));
    }

    function _mintOpen(address to) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintOpenAgent(to, _root(), "0g://b", bytes32(0), 768, 1, "");
    }

    function _mintSealed(address to, string memory uri) internal returns (uint256 id) {
        vm.prank(minter);
        id = nft.mintAgent(to, _root(), uri, bytes32(0), 768, 1, keccak256("k0"), uri);
    }

    function _sign(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _sealedMove(uint256 id, address from, address to, bytes memory sk) internal {
        bytes memory sig = _sign(
            nft.sealedKeyDigest(id, from, to, nft.getPayload(id).contentRoot, keccak256(sk), nft.oracleNonce(id))
        );
        vm.prank(from);
        nft.transferWithSealedKey(from, to, id, sk, sig);
    }

    function _cloneSig(uint256 id, address to, bytes memory sk) internal view returns (bytes memory) {
        return _sign(nft.cloneDigest(id, to, nft.getPayload(id).contentRoot, keccak256(sk), nft.oracleNonce(id)));
    }

    function _spec(bytes32 root) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = root;
        s.storageURI = "ar://agency";
        s.dimensions = 768;
        s.parallelUnits = 1;
    }

    function _specs(uint256 n) internal returns (Agency.AgentSpec[] memory a) {
        a = new Agency.AgentSpec[](n);
        for (uint256 i = 0; i < n; i++) a[i] = _spec(_root());
    }

    function _str(uint256 len, bytes1 c) internal pure returns (string memory) {
        bytes memory b = new bytes(len);
        for (uint256 i = 0; i < len; i++) b[i] = c;
        return string(b);
    }

    function _fatSpec(bytes32 root) internal pure returns (Agency.AgentSpec memory s) {
        s = _spec(root);
        s.storageURI = _str(2048, "s");
        s.tokenURI = _str(2048, "t");
    }
}
