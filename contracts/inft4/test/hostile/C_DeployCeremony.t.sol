// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployOps, ICreate3d} from "../../script/DeployOps.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {THOT_v1} from "../../src/THOT_v1.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {AgencyLaunch} from "../AgencyLaunch.sol";

/// Exposes the real DeployOps stages (no env reads), so the ceremony can be exercised without vm.setEnv,
/// which is process-wide and would race the existing DeployGuards test.
contract CeremonyHarness is DeployOps {
    function handoff(address target, address overlord, bytes32[] memory roles) external {
        stage6Handoff(target, overlord, roles, address(this));
    }

    function assertHanded(address target, address overlord, bytes32[] memory roles) external view {
        stage7Assert(target, overlord, roles, address(this));
    }

    function deploy3(bytes32 salt, bytes memory code) external returns (address) {
        return stage3Create3d(salt, code);
    }

    function predict(address deployer, string memory label) external view returns (bytes32, address) {
        return stage1Predict(deployer, label);
    }

    function addr3(address deployer, bytes32 salt) external pure returns (address) {
        return create3dAddress(deployer, salt);
    }

    function isPublic(address a) external pure returns (bool) {
        return _isPublicTestAccount(a);
    }

    function preflight(uint256 expected) external view {
        stage0Preflight(expected);
    }
}

/// Stand-in for anything a thief would rather have at the canonical address.
contract Impostor {
    string public constant name = "mindX iNFT-7857";
    function ownerOf(uint256) external view returns (address) { return tx.origin; }
}

/// @notice Angle C, part 2: the deploy ceremony under hostility. Factory placement, salt front-running, the
///         window between deploy and handoff, wrong handoffs, the receipt's custody claim, the N-4 guard.
contract C_DeployCeremonyTest is Test {
    address internal constant NICK = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address internal constant FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    address internal constant BANKON_ETH = 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169;
    address internal constant INFT_VANITY = 0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88;
    address internal constant THOT_VANITY = 0x88877Da0d977536504375DC79c9b36b3465ab888;
    string internal constant INFT_LABEL = "deltaverse.inft7857.pisfuu8j";
    string internal constant THOT_LABEL = "deltaverse.thot.pisd1vol";
    // Nick's deterministic-deployment proxy runtime (the same bytes anvil pre-deploys).
    bytes internal constant NICK_RUNTIME =
        hex"7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3";

    CeremonyHarness internal h;
    address internal thief = makeAddr("thief");

    function setUp() public {
        h = new CeremonyHarness();
    }

    function _placeFactory(address bootstrapper) internal {
        vm.etch(NICK, NICK_RUNTIME);
        bytes memory init = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        vm.prank(bootstrapper);
        (bool ok,) = NICK.call(abi.encodePacked(keccak256("deltaverse.create3d.v1"), init));
        require(ok && FACTORY.code.length != 0, "factory not placed");
    }

    function _nftRoles(iNFT_7857 nft) internal view returns (bytes32[] memory r) {
        r = new bytes32[](4);
        r[0] = nft.MINTER_ROLE();
        r[1] = nft.PAUSER_ROLE();
        r[2] = nft.TREASURER_ROLE();
        r[3] = nft.DEFAULT_ADMIN_ROLE();
    }

    /* ═══ factory bootstrap and salt front-running (probes) ═══ */

    /// Anyone may bootstrap the factory on a new chain, but it is ownerless and lands with identical code.
    function test_C_probe_HostileFactoryBootstrapIsHarmless() public {
        uint256 snap = vm.snapshot();
        _placeFactory(thief);
        bytes32 h1 = keccak256(FACTORY.code);
        vm.revertTo(snap);
        _placeFactory(BANKON_ETH);
        assertEq(keccak256(FACTORY.code), h1);
    }

    /// Copying bankon.eth's create3d calldata from the mempool lands at the copier's own namespaced address.
    function test_C_probe_FrontRunningTheSaltLandsElsewhere() public {
        _placeFactory(thief);
        bytes32 salt = keccak256(bytes(INFT_LABEL));
        vm.prank(thief);
        address got = ICreate3d(FACTORY).deploy(salt, type(Impostor).creationCode);
        assertTrue(got != INFT_VANITY);
        assertEq(INFT_VANITY.code.length, 0);
        assertEq(ICreate3d(FACTORY).addressOf(BANKON_ETH, salt), INFT_VANITY);
    }

    /// The CREATE3 proxy stays callable by anyone after a deploy; it creates at nonce 2+, never over the target.
    function test_C_probe_LeftoverProxyCannotOverwriteTheTarget() public {
        _placeFactory(thief);
        bytes32 salt = keccak256("probe.proxy");
        vm.prank(BANKON_ETH);
        address target = ICreate3d(FACTORY).deploy(salt, type(Impostor).creationCode);
        bytes32 codeHash = keccak256(target.code);
        bytes32 ns = keccak256(abi.encodePacked(BANKON_ETH, salt));
        address proxy = address(uint160(uint256(keccak256(abi.encodePacked(
            bytes1(0xff), FACTORY, ns, keccak256(hex"67363d3d37363d34f03d5260086018f3")
        )))));
        vm.prank(thief);
        (bool ok,) = proxy.call(type(Impostor).creationCode);
        assertTrue(ok);
        address second = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), proxy, bytes1(0x02))))));
        assertTrue(second.code.length != 0, "the proxy made a second contract");
        assertEq(keccak256(target.code), codeHash, "the target is untouched");
    }

    /// Constructors take their admin explicitly; nothing is left for a first caller between deploy and handoff.
    function test_C_probe_NoUninitialisedSlotForAFirstCaller() public {
        _placeFactory(thief);
        address n = h.deploy3(keccak256("u.nft"), abi.encodePacked(type(iNFT_7857).creationCode,
            abi.encode("n", "N", address(h), address(h), uint96(500), address(0xCAFE), address(h), uint256(0))));
        address t = h.deploy3(keccak256("u.thot"), abi.encodePacked(type(THOT_v1).creationCode, abi.encode("T", "T", address(h))));
        address a = h.deploy3(keccak256("u.agency"), abi.encodePacked(type(Agency).creationCode, abi.encode(n, address(h), address(h), AgencyLaunch.open())));
        iNFT_7857 nft = iNFT_7857(payable(n));
        bytes32 minterRole = nft.MINTER_ROLE();
        vm.startPrank(thief);
        vm.expectRevert();
        nft.grantRole(minterRole, thief);
        vm.expectRevert();
        nft.setOracle(thief);
        vm.expectRevert();
        Agency(payable(a)).setFeeRecipient(thief);
        vm.expectRevert();
        THOT_v1(t).commit(thief, bytes32(uint256(1)), bytes32(uint256(2)), thief, bytes32(0));
        vm.stopPrank();
        // Before stage 5 the Agency cannot mint at all, so the window before the grant leaks nothing.
        assertFalse(nft.hasRole(minterRole, a));
    }

    /* ═══ C12 · a handoff to an address that cannot act passes stage 7 ═══ */

    function test_C12_HandoffToAnAddressThatCannotSign_PassesStage7AndLocksTheSuite() public {
        // A typo / burn address, a Safe that exists only on another chain, and a contract (the iNFT itself).
        for (uint256 i = 0; i < 3; i++) {
            iNFT_7857 nft = new iNFT_7857("n", "N", address(h), address(h), 500, address(0xCAFE), address(h), 0);
            bytes32[] memory roles = _nftRoles(nft);
            bytes32 adminRole = nft.DEFAULT_ADMIN_ROLE();
            address wrong = i == 0 ? address(0x000000000000000000000000000000000000dEaD)
                : (i == 1 ? address(0x5AFE) : address(nft));
            h.handoff(address(nft), wrong, roles);
            h.assertHanded(address(nft), wrong, roles); // "deployer holds nothing; OVERLORD holds every role"
            assertTrue(nft.hasRole(adminRole, wrong));
            assertFalse(nft.hasRole(adminRole, address(h)));
            // Nobody can ever administer it again.
            vm.prank(address(h));
            vm.expectRevert();
            nft.grantRole(adminRole, address(h));
        }
    }

    /* ═══ C13 · stage 7 and the receipt ignore the oracle, the treasury, the fee and ORACLE_ROLE ═══ */

    function test_C13_DeployerKeepsOracleTreasuryAndFee_ButStage7SaysItHoldsNothing() public {
        address deployer = address(h);
        // ORACLE, TREASURY, ROYALTY_RECEIVER and FEE_RECIPIENT all equal to the deployer: none is refused by run().
        iNFT_7857 nft = new iNFT_7857("n", "N", deployer, deployer, 500, deployer, deployer, 0);
        Agency agency = new Agency(address(nft), deployer, deployer, AgencyLaunch.open());
        address overlord = makeAddr("overlord");
        h.handoff(address(nft), overlord, _nftRoles(nft));
        h.assertHanded(address(nft), overlord, _nftRoles(nft)); // passes: the receipt would say deployer_holds_none
        bytes32[] memory ar = new bytes32[](2);
        ar[0] = agency.AGENCY_ADMIN_ROLE();
        ar[1] = agency.DEFAULT_ADMIN_ROLE();
        h.handoff(address(agency), overlord, ar);
        h.assertHanded(address(agency), overlord, ar);

        assertEq(nft.oracle(), deployer, "the deployer is still the oracle: it signs every sealed handoff");
        assertTrue(nft.hasRole(nft.ORACLE_ROLE(), deployer), "and still holds ORACLE_ROLE, never checked");
        assertEq(nft.treasury(), deployer, "and still receives every clone fee");
        assertEq(agency.feeRecipient(), deployer, "and every Agency fee");
        (address rcv,) = nft.royaltyInfo(1, 1);
        assertEq(rcv, deployer, "and the default royalty");
    }

    /* ═══ C14 · the N-4 stand-in guard misses published keys ═══ */

    /// FIXED 2026-11-28. Was: the N-4 guard listed only the first ten anvil accounts. Now it covers the mnemonic's
    /// first twenty (hardhat), ganache's deterministic ten, and private keys 1-3.
    function test_C14_StandInGuard_MissesPublishedKeys() public view {
        string memory m = "test test test test test test test test test test test junk";
        for (uint32 i = 0; i < 20; i++) {
            assertTrue(h.isPublic(vm.addr(vm.deriveKey(m, i))), "every published hardhat key is refused");
        }
        address g = vm.addr(0x4f3edf983ac636a65a842ce7c78d9aa706d3b113bce9c46f30d7d21715b23b1d); // ganache #0
        assertEq(g, 0x90F8bf6A479f320ead074411a4B0e7944Ea8c9C1);
        assertTrue(h.isPublic(g));
        string memory gm = "myth like bonus scare over problem client lizard pioneer submit female collect";
        for (uint32 i = 0; i < 10; i++) assertTrue(h.isPublic(vm.addr(vm.deriveKey(gm, i))), "ganache keys refused");
        for (uint256 k = 1; k <= 3; k++) assertTrue(h.isPublic(vm.addr(k)), "private keys 1-3 refused");
        assertFalse(h.isPublic(address(0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169)), "bankon.eth is not a test key");
    }

    /* ═══ C15 · a stolen deployer key squats the vanity addresses on every chain not yet deployed ═══ */

    function test_C15_StolenDeployerKey_SquatsVanityAddressesWithAnyCodeOnEveryUndeployedChain() public {
        uint256 snap = vm.snapshot();
        uint256[3] memory chains = [uint256(1), 8453, 16661];
        for (uint256 i = 0; i < 3; i++) {
            vm.revertTo(snap);
            vm.chainId(chains[i]);
            _placeFactory(thief);
            // The handoff moved every role; it did not, and cannot, retire the deployer key's create3d namespace.
            vm.startPrank(BANKON_ETH);
            address a = ICreate3d(FACTORY).deploy(keccak256(bytes(INFT_LABEL)), type(Impostor).creationCode);
            address b = ICreate3d(FACTORY).deploy(keccak256(bytes(THOT_LABEL)), type(Impostor).creationCode);
            vm.stopPrank();
            assertEq(a, INFT_VANITY, "an impostor at the canonical iNFT address");
            assertEq(b, THOT_VANITY);
            // ...and the genuine deployment is denied there forever.
            vm.prank(BANKON_ETH);
            vm.expectRevert(abi.encodeWithSignature("AlreadyDeployed(address)", INFT_VANITY));
            ICreate3d(FACTORY).deploy(keccak256(bytes(INFT_LABEL)), type(iNFT_7857).creationCode);
        }
    }

    /* ═══ C16 · EXPECTED_CHAIN_ID defaults to "any chain" ═══ */

    function test_C16_PreflightAcceptsAnyChainByDefault() public {
        vm.chainId(1);
        h.preflight(0); // the script's default: _envUintOr("EXPECTED_CHAIN_ID", 0)
        vm.chainId(56);
        h.preflight(0);
        vm.expectRevert(bytes("DeployOps: wrong chain - refusing to deploy"));
        h.preflight(16661);
    }

    /* ═══ C17 · a half-finished run cannot be resumed by the script ═══ */

    function test_C17_HalfFinishedRun_IsRefusedOnRerun_AndDeployerKeepsEverything() public {
        _placeFactory(thief);
        vm.chainId(16661);
        string memory label = "c17.unrecorded.label";
        (bytes32 salt, address predicted) = h.predict(address(h), label);
        vm.prank(address(h));
        address n = h.deploy3(salt, abi.encodePacked(type(iNFT_7857).creationCode,
            abi.encode("n", "N", address(h), address(h), uint96(500), address(0xCAFE), address(h), uint256(0))));
        assertEq(n, predicted);
        // The run dies here (RPC drop, Ctrl-C, out of gas on tx 3 of 12). Rerunning refuses at stage 1:
        vm.expectRevert(bytes("DeployOps: predicted address already occupied - this deployer has used this salt on this chain"));
        h.predict(address(h), label);
        // ...while the live contract sits with the deployer holding every role and no receipt exists.
        iNFT_7857 nft = iNFT_7857(payable(n));
        assertTrue(nft.hasRole(nft.DEFAULT_ADMIN_ROLE(), address(h)));
        assertTrue(nft.hasRole(nft.MINTER_ROLE(), address(h)));
    }
}
