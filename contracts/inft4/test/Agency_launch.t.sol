// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {Agency} from "../src/Agency.sol";
import {Fee} from "../src/Fee.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";

/// @notice v4.4.0: what a copy of the Agency is told about its chain and its launch.
///         B-4  the reference gas is per chain, fixed at construction.
///         N-6  a quote is never zero: below the floor the fee is priced at the floor.
///         caps a launch starts capped and the caps only rise.
///         N-3  an Agency without MINTER_ROLE cannot mint, so roots minted before the grant cannot be squatted.
contract AgencyLaunchTest is Test {
    iNFT_7857 internal nft;
    Agency internal agency;

    address internal admin = address(0xA11CE);
    address internal participant = address(0xBEEF01);
    address internal bankon = address(0xBA0C0);

    uint256 internal constant SEAT = 1_234_567; // not the anvil figure, on purpose
    uint256 internal constant CREATION = 765_432;
    uint256 internal constant FLOOR = 2 gwei;

    function _launch() internal pure returns (Agency.Launch memory) {
        return Agency.Launch({
            seatGasUnits: SEAT,
            creationGasUnits: CREATION,
            gasPriceFloor: FLOOR,
            agenciesPerDay: 2,
            seatCap: 3
        });
    }

    function setUp() public {
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, address(0), admin, 0);
        agency = new Agency(address(nft), admin, bankon, _launch());
        vm.startPrank(admin);
        nft.grantRole(nft.MINTER_ROLE(), address(agency));
        vm.stopPrank();
        vm.deal(participant, 1_000 ether);
        vm.warp(1_800_000_000);
    }

    function _specs(uint256 n, uint256 seed) internal pure returns (Agency.AgentSpec[] memory a) {
        a = new Agency.AgentSpec[](n);
        for (uint256 i = 0; i < n; i++) {
            a[i].contentRoot = keccak256(abi.encodePacked("root", seed, i));
            a[i].storageURI = "ar://launch";
            a[i].metadataRoot = keccak256(abi.encodePacked("meta", seed, i));
            a[i].dimensions = 768;
            a[i].parallelUnits = 1;
        }
    }

    function _params() internal view returns (Agency.AgencyParams memory p) {
        p.owner = participant;
    }

    function _create(uint256 n, uint256 seed) internal returns (uint256 id) {
        (,,, uint256 total) = agency.quote(n, address(0));
        vm.prank(participant);
        (id,) = agency.createAgency{value: total}(_params(), _specs(n, seed));
    }

    /* ── B-4: per-chain reference gas ───────────────────────────────── */

    function test_B4_GasUnitsAreWhatTheConstructorWasTold() public view {
        assertEq(agency.SEAT_GAS_UNITS(), SEAT);
        assertEq(agency.CREATION_GAS_UNITS(), CREATION);
        assertEq(agency.GAS_PRICE_FLOOR(), FLOOR);
    }

    function test_B4_QuoteIsPricedFromThoseUnits() public {
        vm.txGasPrice(7 gwei);
        (uint256 creationFee, uint256 seatFees,, uint256 total) = agency.quote(3, address(0));
        assertEq(creationFee, Fee.goldenFee(CREATION * 7 gwei));
        assertEq(seatFees, Fee.agencyFeePerSeatSum(SEAT * 7 gwei, 3));
        assertEq(total, creationFee + seatFees);
    }

    function test_B4_ZeroGasUnitsAreRefused() public {
        Agency.Launch memory l = _launch();
        l.seatGasUnits = 0;
        vm.expectRevert(Agency.BadLaunch.selector);
        new Agency(address(nft), admin, bankon, l);
        l = _launch();
        l.creationGasUnits = 0;
        vm.expectRevert(Agency.BadLaunch.selector);
        new Agency(address(nft), admin, bankon, l);
    }

    /* ── N-6: the floor ─────────────────────────────────────────────── */

    function test_N6_QuoteAtZeroGasPriceIsTheFloorQuote_NotZero() public {
        vm.txGasPrice(0);
        (uint256 creationFee, uint256 seatFees,, uint256 total) = agency.quote(1, address(0));
        assertEq(creationFee, Fee.goldenFee(CREATION * FLOOR));
        assertEq(seatFees, Fee.agencyFeePerSeatSum(SEAT * FLOOR, 1));
        assertGt(total, 0, "a quote must never be zero");
    }

    function test_N6_AnAgencyIsNotFreeAtZeroGasPrice() public {
        vm.txGasPrice(0);
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.Underpaid.selector, 0, total));
        agency.createAgency{value: 0}(_params(), _specs(1, 1));
        uint256 before = bankon.balance;
        _create(1, 2);
        assertEq(bankon.balance - before, total, "the floor fee reaches the fee recipient");
    }

    function test_N6_AboveTheFloorTheRealGasPriceIsUsed() public {
        vm.txGasPrice(FLOOR + 1);
        (uint256 creationFee,,,) = agency.quote(1, address(0));
        assertEq(creationFee, Fee.goldenFee(CREATION * (FLOOR + 1)));
    }

    function testFuzz_N6_QuoteNeverBelowTheFloorQuote(uint64 gasPrice, uint8 seats) public {
        seats = uint8(bound(seats, 1, 50));
        vm.txGasPrice(0);
        (,,, uint256 floorTotal) = agency.quote(seats, address(0));
        vm.txGasPrice(gasPrice);
        (,,, uint256 total) = agency.quote(seats, address(0));
        assertGe(total, floorTotal);
        assertGt(total, 0);
    }

    /* ── launch caps ────────────────────────────────────────────────── */

    function test_Caps_SeatCapRefusesALargerAgency() public {
        vm.txGasPrice(3 gwei);
        (,,, uint256 total) = agency.quote(4, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyTooLarge.selector, 4, 3));
        agency.createAgency{value: total}(_params(), _specs(4, 1));
        _create(3, 2); // at the cap is allowed
    }

    function test_Caps_DailyCapStopsTheThirdAgencyAndTheNextDayOpensAgain() public {
        vm.txGasPrice(3 gwei);
        _create(1, 1);
        _create(1, 2);
        // vm.getBlockTimestamp, not block.timestamp: with the IR pipeline a local read of block.timestamp can be
        // evaluated again after vm.warp, which would move `day` with the clock.
        uint256 day = vm.getBlockTimestamp() / 1 days;
        assertEq(agency.agenciesOnDay(day), 2);
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.DailyCapReached.selector, day, 2));
        agency.createAgency{value: total}(_params(), _specs(1, 3));
        vm.warp((day + 1) * 1 days); // the first second of the next UTC day
        _create(1, 3);
        assertEq(agency.agenciesOnDay(day + 1), 1);
    }

    function test_Caps_ARefusedAgencyDoesNotCountAgainstTheDay() public {
        vm.txGasPrice(3 gwei);
        vm.prank(participant);
        vm.expectRevert(); // underpaid
        agency.createAgency{value: 0}(_params(), _specs(1, 1));
        assertEq(agency.agenciesOnDay(vm.getBlockTimestamp() / 1 days), 0);
    }

    function test_Caps_OnlyRise() public {
        vm.startPrank(admin);
        vm.expectRevert(Agency.CapsOnlyRise.selector);
        agency.raiseLaunchCaps(1, 3);
        vm.expectRevert(Agency.CapsOnlyRise.selector);
        agency.raiseLaunchCaps(2, 2);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyTooLarge.selector, 51, 50));
        agency.raiseLaunchCaps(2, 51);
        agency.raiseLaunchCaps(type(uint256).max, 50);
        vm.stopPrank();
        assertEq(agency.agenciesPerDay(), type(uint256).max);
        assertEq(agency.seatCap(), 50);
    }

    function test_Caps_OnlyTheAgencyAdminRaises() public {
        bytes32 role = agency.AGENCY_ADMIN_ROLE();
        vm.prank(participant);
        vm.expectRevert(
            abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, participant, role)
        );
        agency.raiseLaunchCaps(10, 10);
    }

    function test_Caps_ConstructorRefusesASeatCapOutOfRange() public {
        Agency.Launch memory l = _launch();
        l.seatCap = 0;
        vm.expectRevert(Agency.BadLaunch.selector);
        new Agency(address(nft), admin, bankon, l);
        l.seatCap = 51;
        vm.expectRevert(Agency.BadLaunch.selector);
        new Agency(address(nft), admin, bankon, l);
    }

    function test_Caps_ADailyCapOfZeroIsClosedUntilRaised() public {
        Agency.Launch memory l = _launch();
        l.agenciesPerDay = 0;
        Agency closed = new Agency(address(nft), admin, bankon, l);
        vm.startPrank(admin);
        nft.grantRole(nft.MINTER_ROLE(), address(closed));
        vm.stopPrank();
        vm.txGasPrice(3 gwei);
        (,,, uint256 total) = closed.quote(1, address(0));
        vm.prank(participant);
        vm.expectRevert(abi.encodeWithSelector(Agency.DailyCapReached.selector, block.timestamp / 1 days, 0));
        closed.createAgency{value: total}(_params(), _specs(1, 9));
        vm.prank(admin);
        closed.raiseLaunchCaps(1, 3);
        vm.prank(participant);
        closed.createAgency{value: total}(_params(), _specs(1, 9));
    }

    /* ── N-3: no MINTER_ROLE, no squat ──────────────────────────────── */

    /// The deploy run leaves the Agency without MINTER_ROLE (DEFER_AGENCY_MINTER). While that holds, a
    /// stranger cannot mint a canonical root through it; the OVERLORD mints it; after the grant the root
    /// is spent and the stranger's attempt reverts on the iNFT's own one-root-one-token rule.
    function test_N3_NoMinterRole_NoSquat_ThenCanonicalMint_ThenGrant() public {
        Agency fresh = new Agency(address(nft), admin, bankon, _launch()); // never granted MINTER_ROLE
        bytes32 canonical = keccak256("savante.identity.contentRoot");
        Agency.AgentSpec[] memory a = _specs(1, 77);
        a[0].contentRoot = canonical;
        vm.txGasPrice(3 gwei);
        (,,, uint256 total) = fresh.quote(1, address(0));

        vm.prank(participant);
        vm.expectRevert(); // AccessControlUnauthorizedAccount(fresh, MINTER_ROLE), raised by the iNFT
        fresh.createAgency{value: total}(_params(), a);

        bytes32 minterRole = nft.MINTER_ROLE();
        vm.startPrank(admin);
        nft.grantRole(minterRole, admin);
        uint256 id = nft.mintOpenAgent(admin, canonical, "ar://canon", bytes32(0), 768, 1, "");
        nft.grantRole(minterRole, address(fresh));
        vm.stopPrank();
        assertEq(nft.ownerOf(id), admin);

        vm.prank(participant);
        vm.expectRevert(); // ContentRootAlreadyMinted
        fresh.createAgency{value: total}(_params(), a);
    }
}
