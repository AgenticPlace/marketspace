// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Hostile audit, angle C (privileged keys, operators, deploy environment), 2026-11-27.
// Shared fixture: the suite as it stands AFTER the production ceremony in OVERLORD_HANDOFF.md
// (OVERLORD-direct custody: bankon.eth holds every role on all three contracts, is the treasury,
// the fee recipient and the default royalty receiver; the oracle is a separate key; the Agency
// holds MINTER_ROLE). Every key here is vm-made. No real key, no live RPC.

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {THOT_v1} from "../../src/THOT_v1.sol";
import {ITHOTCommitmentRegistry} from "../../src/interfaces/ITHOTCommitmentRegistry.sol";
import {THOTCommitmentRegistry} from "../../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";
import {AgencyLaunch} from "../AgencyLaunch.sol";

/// A registry an attacker controls: says yes to every root, and "revoked" for any root it chooses.
contract EvilRegistry is ITHOTCommitmentRegistry {
    mapping(bytes32 => bool) public revoked;
    bool public revertAll;

    function setRevoked(bytes32 r, bool v) external { revoked[r] = v; }
    function setRevertAll(bool v) external { revertAll = v; }

    function isRegistered(bytes32) external view returns (bool) {
        require(!revertAll, "evil");
        return true;
    }

    function isRevoked(bytes32 r) external view returns (bool) {
        require(!revertAll, "evil");
        return revoked[r];
    }

    function ternaryHeadOf(bytes32) external pure returns (bytes32) { return bytes32(0); }

    function getPrefix(bytes32, uint16) external pure returns (bytes32, bool) { return (bytes32(0), false); }
}

/// A recipient that refuses ETH (a lost/broken contract wallet, a 7702 delegate with no receive, ...).
contract Refuser {
    receive() external payable { revert("no"); }
}

abstract contract C_Base is Test {
    iNFT_7857 internal nft;
    Agency internal agency;
    THOT_v1 internal thot;
    THOTCommitmentRegistry internal reg;

    address internal overlord = makeAddr("overlord.bankon.eth");
    uint256 internal oraclePk = 0x0C0FFEE; // vm-made
    address internal oracle;
    address internal gate = makeAddr("registry.gate");
    address internal censura = makeAddr("registry.censura");
    address internal issuer = makeAddr("registry.issuer");

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");
    address internal thief = makeAddr("thief");
    address internal creator = makeAddr("creator");

    bytes32 internal constant ROOT_A = keccak256("root.a");
    bytes32 internal constant ROOT_B = keccak256("root.b");
    bytes32 internal constant ROOT_C = keccak256("root.c");
    bytes32 internal constant THOT_ROOT = keccak256("thot.root");
    bytes32 internal constant SKEY = keccak256("alice-sealed-key");

    bytes32 internal MINTER;
    bytes32 internal PAUSER;
    bytes32 internal TREASURER;
    bytes32 internal ADMIN;
    bytes32 internal ORACLE_R;

    function setUp() public virtual {
        oracle = vm.addr(oraclePk);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", overlord, overlord, 500, oracle, overlord, 0.01 ether);
        thot = new THOT_v1("THOT", "THOT", overlord);
        agency = new Agency(address(nft), overlord, overlord, AgencyLaunch.open());
        MINTER = nft.MINTER_ROLE();
        PAUSER = nft.PAUSER_ROLE();
        TREASURER = nft.TREASURER_ROLE();
        ADMIN = nft.DEFAULT_ADMIN_ROLE();
        ORACLE_R = nft.ORACLE_ROLE();
        vm.startPrank(overlord);
        nft.grantRole(MINTER, address(agency)); // stage 5
        thot.grantRole(thot.PILLAR_ROLE(), overlord); // stage 6 (OVERLORD-direct completes PILLAR)
        vm.stopPrank();

        reg = new THOTCommitmentRegistry(gate, censura);
        vm.prank(gate);
        reg.authorizeIssuer(issuer);
        vm.prank(issuer);
        reg.issueTHOT4096(THOT_ROOT, bytes32(0), 0, "cid", "");
        vm.prank(overlord);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(address(reg)));

        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
        vm.deal(carol, 10 ether);
        vm.deal(thief, 10 ether);
        vm.txGasPrice(4_000_000_007); // the 0G preflight's observed gas price
    }

    function _mintSealed(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(overlord);
        id = nft.mintAgent(to, root, "0g://x", bytes32(0), 768, 1, SKEY, "");
    }

    function _mintOpen(address to, bytes32 root) internal returns (uint256 id) {
        vm.prank(overlord);
        id = nft.mintOpenAgent(to, root, "0g://x", bytes32(0), 768, 1, "");
    }

    function _mintOpenRoyalty(address to, bytes32 root, address receiver, uint96 fixedWei) internal returns (uint256 id) {
        vm.prank(overlord);
        id = nft.mintOpenAgentWithRoyalty(
            to, root, "0g://x", bytes32(0), 768, 1, "", iNFT_7857.RoyaltyTerms(receiver, fixedWei, 0)
        );
    }

    function _sign(uint256 pk, bytes32 d) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, d);
        return abi.encodePacked(r, s, v);
    }

    function _sigTransfer(uint256 pk, uint256 id, address from, address to, bytes memory k)
        internal view returns (bytes memory)
    {
        return _sign(pk, nft.sealedKeyDigest(id, from, to, nft.getPayload(id).contentRoot, keccak256(k), nft.oracleNonce(id)));
    }

    function _sigClone(uint256 pk, uint256 id, address to, bytes memory k) internal view returns (bytes memory) {
        return _sign(pk, nft.cloneDigest(id, to, nft.getPayload(id).contentRoot, keccak256(k), nft.oracleNonce(id)));
    }

    function _spec(bytes32 root) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = root;
        s.storageURI = "ar://agency";
        s.dimensions = 768;
        s.parallelUnits = 1;
    }

    function _createAgency(address who, bytes32 root) internal returns (uint256 agencyId, uint256 agentId) {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(root);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(who);
        uint256[] memory ids;
        (agencyId, ids) = agency.createAgency{value: total}(p, specs);
        agentId = ids[0];
    }
}
