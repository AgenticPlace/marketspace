// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {Agency} from "../src/Agency.sol";
import {Fee} from "../src/Fee.sol";
import {IIdentityAdapter} from "../src/interfaces/IIdentityAdapter.sol";
import {AgencyLaunch} from "./AgencyLaunch.sol";

/// A minimal adapter: charges a flat price per identity and records what it was asked to attach.
contract MockIdentityAdapter is IIdentityAdapter {
    uint256 public immutable price;
    uint256 public attached;
    bool public shouldRevert;

    constructor(uint256 price_) {
        price = price_;
    }

    function setShouldRevert(bool v) external {
        shouldRevert = v;
    }

    function attach(uint256 tokenId, address, bytes calldata) external payable returns (bytes32) {
        if (shouldRevert) revert("adapter down");
        attached++;
        return keccak256(abi.encodePacked("id", tokenId));
    }

    function quote(uint256 count) external view returns (uint256) {
        return price * count;
    }

    function adapterKind() external pure returns (string memory) {
        return "mock";
    }

    receive() external payable {}
}

/// @notice The agency: one parent token that owns N agents, priced before it is signed.
contract AgencyTest is Test {
    iNFT_7857 internal nft;
    Agency internal agency;

    address internal admin = address(0xA11CE);
    address internal participant = address(0xBEEF01);
    address internal bankon = address(0xBA0C0);

    bytes32 internal MINTER;
    uint256 internal constant GAS_PRICE = 3 gwei;

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, address(0), admin, 0);
        agency = new Agency(address(nft), admin, bankon, AgencyLaunch.open());
        MINTER = nft.MINTER_ROLE();
        vm.prank(admin);
        nft.grantRole(MINTER, address(agency));
        vm.deal(participant, 100 ether);
        // Forge defaults tx.gasprice to ZERO, which would make every fee zero and every assertion
        // below vacuously true. The fee is a function of real gas, so the test must price gas.
        vm.txGasPrice(GAS_PRICE);
    }

    function _spec(uint256 i, bool sealed_) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = keccak256(abi.encodePacked("root", i));
        s.storageURI = "ar://agency-demo";
        s.metadataRoot = keccak256(abi.encodePacked("meta", i));
        s.dimensions = 768;
        s.parallelUnits = 1;
        s.tokenURI = "";
        s.sealed_ = sealed_;
        s.sealedKeyHash = sealed_ ? keccak256(abi.encodePacked("key", i)) : bytes32(0);
        s.identityData = "";
    }

    function _specs(uint256 n, bool sealed_) internal pure returns (Agency.AgentSpec[] memory a) {
        a = new Agency.AgentSpec[](n);
        for (uint256 i = 0; i < n; i++) {
            a[i] = _spec(i, sealed_);
        }
    }

    function _params(address adapter) internal view returns (Agency.AgencyParams memory p) {
        p.owner = participant;
        p.identity = adapter;
        p.royaltyPolicy = address(0);
        p.label = "test agency";
    }

    /* ── quote before you sign ──────────────────────────────────────── */

    function test_Quote_IsAvailableBeforeAnyStateChange() public view {
        (uint256 creation, uint256 seats, uint256 identity, uint256 total) = agency.quote(5, address(0));
        assertGt(creation, 0, "a creation fee exists");
        assertGt(seats, 0, "seat fees exist");
        assertEq(identity, 0, "no adapter, no identity cost");
        assertEq(total, creation + seats, "total is the sum, nothing hidden");
    }

    function test_Quote_MatchesTheFeeLibraryExactly() public view {
        uint256 n = 7;
        (, uint256 seats,,) = agency.quote(n, address(0));
        uint256 expected = Fee.agencyFeePerSeatSum(agency.SEAT_GAS_UNITS() * GAS_PRICE, n);
        assertEq(seats, expected, "seat fees are the per-seat sum, not the batch rounding");
    }

    /* ── creating an agency ─────────────────────────────────────────── */

    function test_CreateAgency_ParentOwnsTheAgents() public {
        (,,, uint256 total) = agency.quote(3, address(0));
        vm.prank(participant);
        (uint256 agencyId, uint256[] memory ids) =
            agency.createAgency{value: total}(_params(address(0)), _specs(3, false));

        assertEq(agency.ownerOf(agencyId), participant, "participant owns the agency");
        assertEq(ids.length, 3, "three agents");
        for (uint256 i = 0; i < ids.length; i++) {
            assertEq(nft.ownerOf(ids[i]), address(agency), "the AGENCY holds each agent");
            assertEq(agency.agencyOfAgent(ids[i]), agencyId, "each agent knows its agency");
            assertTrue(nft.openMint(ids[i]), "unsealed specs mint OPEN agents");
            assertEq(nft.getPayload(ids[i]).sealedKeyHash, bytes32(0), "and claim no key");
        }
    }

    function test_CreateAgency_SendsTheWholeFeeToBankon() public {
        (uint256 creation, uint256 seats,, uint256 total) = agency.quote(4, address(0));
        uint256 before = bankon.balance;
        vm.prank(participant);
        agency.createAgency{value: total}(_params(address(0)), _specs(4, false));
        assertEq(bankon.balance - before, creation + seats, "100% of the fee, no cut retained");
        assertEq(address(agency).balance, 0, "the factory keeps nothing");
    }

    function test_CreateAgency_RefundsOverpayment() public {
        (,,, uint256 total) = agency.quote(2, address(0));
        uint256 before = participant.balance;
        vm.prank(participant);
        agency.createAgency{value: total + 5 ether}(_params(address(0)), _specs(2, false));
        assertEq(before - participant.balance, total, "charged the quote, not what was sent");
    }

    function test_CreateAgency_RevertsOnUnderpayment() public {
        (,,, uint256 total) = agency.quote(2, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.Underpaid.selector, total - 1, total));
        agency.createAgency{value: total - 1}(_params(address(0)), _specs(2, false));
    }

    /* ── sealed vs open, refused in both directions ─────────────────── */

    function test_SealedSpec_MintsSealed_AndOpenSpecMintsOpen() public {
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        (, uint256[] memory ids) = agency.createAgency{value: total}(_params(address(0)), _specs(1, true));
        assertFalse(nft.openMint(ids[0]), "a sealed spec is not an open token");
        assertTrue(nft.getPayload(ids[0]).sealedKeyHash != bytes32(0), "and it names its key");
    }

    function test_OpenSpecCarryingAKeyHash_IsRefused() public {
        Agency.AgentSpec[] memory a = _specs(1, false);
        a[0].sealedKeyHash = keccak256("smuggled"); // open, yet claims a key
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.SealedKeyMismatch.selector, 0));
        agency.createAgency{value: total}(_params(address(0)), a);
    }

    function test_SealedSpecWithoutAKeyHash_IsRefused() public {
        Agency.AgentSpec[] memory a = _specs(1, true);
        a[0].sealedKeyHash = bytes32(0); // sealed, yet names no key
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.SealedKeyMismatch.selector, 0));
        agency.createAgency{value: total}(_params(address(0)), a);
    }

    /* ── identity is optional, and never fatal ──────────────────────── */

    function test_IdentityAdapter_IsPaidAndAttached() public {
        MockIdentityAdapter ad = new MockIdentityAdapter(0.001 ether);
        (,, uint256 identityCost, uint256 total) = agency.quote(3, address(ad));
        assertEq(identityCost, 0.003 ether, "the adapter quotes itself");
        vm.prank(participant);
        agency.createAgency{value: total}(_params(address(ad)), _specs(3, false));
        assertEq(ad.attached(), 3, "every agent got an identity");
        assertEq(address(ad).balance, 0.003 ether, "the adapter was paid its own quote");
    }

    function test_AFailingAdapter_DoesNotDestroyTheAgency() public {
        MockIdentityAdapter ad = new MockIdentityAdapter(0);
        ad.setShouldRevert(true);
        (,,, uint256 total) = agency.quote(2, address(ad));
        vm.prank(participant);
        (uint256 agencyId, uint256[] memory ids) =
            agency.createAgency{value: total}(_params(address(ad)), _specs(2, false));
        assertEq(ids.length, 2, "the agents still exist");
        assertEq(agency.ownerOf(agencyId), participant, "the agency still exists");
        assertEq(ad.attached(), 0, "and nothing pretended an identity was attached");
    }

    function test_NoAdapter_MeansNoIdentityAndNoCost() public {
        (,, uint256 identityCost,) = agency.quote(9, address(0));
        assertEq(identityCost, 0, "address(0) is a legal, free choice");
    }

    /* ── bounds and access ──────────────────────────────────────────── */

    function test_EmptyAgency_IsRefused() public {
        vm.prank(participant);
        vm.expectRevert(Agency.EmptyAgency.selector);
        agency.createAgency{value: 0}(_params(address(0)), _specs(0, false));
    }

    function test_OversizeAgency_IsRefused() public {
        uint256 max = agency.MAX_AGENCY_SIZE();
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyTooLarge.selector, max + 1, max));
        agency.createAgency{value: 10 ether}(_params(address(0)), _specs(max + 1, false));
    }

    function test_ReleaseAgent_OnlyByTheAgencyOwner() public {
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        (uint256 agencyId, uint256[] memory ids) =
            agency.createAgency{value: total}(_params(address(0)), _specs(1, false));

        vm.prank(address(0xD00D));
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, agencyId));
        agency.releaseAgent(agencyId, ids[0]);

        vm.prank(participant);
        agency.releaseAgent(agencyId, ids[0]);
        assertEq(nft.ownerOf(ids[0]), participant, "an OPEN agent can leave the agency");
    }
}
