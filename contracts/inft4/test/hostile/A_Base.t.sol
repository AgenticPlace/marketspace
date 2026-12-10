// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Hostile audit, angle A (the attacker as an ordinary user or contract), 2026-11-27.
// Shared fixture for A_Findings.t.sol and A_Probes.t.sol. Same deployment shape as test/FinalPass.t.sol:
// a real oracle key, the Agency holding MINTER_ROLE, and the vendored THOTCommitmentRegistry wired in.

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {ITHOTCommitmentRegistry} from "../../src/interfaces/ITHOTCommitmentRegistry.sol";
import {THOTCommitmentRegistry} from "../../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {AgencyLaunch} from "../AgencyLaunch.sol";

/// @notice The simplest non-escrow marketplace: the seller approves it and lists a price; a buyer pays and
///         the market moves the token from the seller. This is how approval-based venues (Seaport-style
///         orders, OpenSea, Blur) settle: the item is NOT escrowed between listing and fill.
contract NaiveMarket {
    struct Listing {
        address seller;
        uint256 price;
    }

    mapping(address => mapping(uint256 => Listing)) public listings;

    function list(address token, uint256 id, uint256 price) external {
        listings[token][id] = Listing(msg.sender, price);
    }

    function buy(address token, uint256 id) external payable {
        Listing memory l = listings[token][id];
        require(l.seller != address(0) && msg.value == l.price, "bad fill");
        delete listings[token][id];
        IERC721(token).transferFrom(l.seller, msg.sender, id);
        (bool ok,) = l.seller.call{value: msg.value}("");
        require(ok, "pay");
    }
}

abstract contract A_Base is Test {
    iNFT_7857 internal nft;
    Agency internal agency;
    THOTCommitmentRegistry internal reg;
    NaiveMarket internal market;

    address internal admin = address(0xA11CE);
    address internal minter = address(0xB0B);
    uint256 internal oraclePk = 0xBEEF;
    address internal oracle;
    address internal alice = address(0xA1);
    address internal bob = address(0xB1);
    address internal carol = address(0xC1);
    address internal mallory = address(0x666);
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

    function setUp() public virtual {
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

        market = new NaiveMarket();

        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
        vm.deal(mallory, 10 ether);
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

    /// An agency of `n` OPEN agents, created by `who`, roots derived from `salt`.
    function _agency(address who, uint256 n, uint256 salt) internal returns (uint256 aid, uint256[] memory ids) {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](n);
        for (uint256 i = 0; i < n; i++) {
            specs[i] = _spec(keccak256(abi.encode(salt, i)));
        }
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(n, address(0));
        vm.prank(who);
        (aid, ids) = agency.createAgency{value: total}(p, specs);
    }
}
