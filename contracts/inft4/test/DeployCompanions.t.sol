// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployINFT4} from "../script/DeployINFT4.s.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v3} from "../src/THOT_v3.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {dNFTEvolution} from "../src/dNFTEvolution.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";
import {THOTCommitmentRegistry} from "../src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol";
import {ITHOTCommitmentRegistry} from "../src/interfaces/ITHOTCommitmentRegistry.sol";

/// Exposes the v4.4.0 stages without env: vm.setEnv is process-wide and tests run in parallel.
contract DeployCompanionsHarness is DeployINFT4 {
    function predictTba(address deployer, string memory r, string memory i, address[3] memory suite) external {
        _predictTba(deployer, r, i, suite);
    }

    function claimSuite(address[3] memory suite) external {
        for (uint256 i = 0; i < 3; i++) _claim(suite[i]);
        if (_tbaOn) {
            _claim(_tbaRegistryAt);
            _claim(_tbaImplAt);
        }
    }

    function deployTba(uint256 pk, address deployer, address nft) external {
        _deployTba(pk, deployer, nft);
    }

    function predictCompanions(address deployer, string memory e, string memory d, string memory a) external {
        _predictCompanions(deployer, e, d, a);
    }

    function predictThlnk(address deployer, string memory label) external {
        _predictThlnk(deployer, label);
    }

    function predictRegistry(address deployer, string memory label, address existing) external {
        _predictRegistry(deployer, label, existing);
    }

    function deployCompanions(uint256 pk, address deployer, address nft, address thot) external {
        _deployCompanions(pk, deployer, nft, thot);
    }

    function deployRegistry(uint256 pk, address deployer, address gate) external {
        _deployRegistry(pk, deployer, gate);
    }

    function custodyRegistry(uint256 pk, address deployer, address overlord, bool direct) external {
        _custodyRegistry(pk, deployer, overlord, direct);
    }

    function thotArgs(address deployer, address payee, bool localChain) external view returns (bytes memory) {
        return _thotArgs(deployer, payee, localChain);
    }

    function companions() external view returns (bool on, address evo, address dnft, address attr) {
        return (_companionsOn, _companionAt[0], _companionAt[1], _companionAt[2]);
    }

    function registry() external view returns (bool on, address at) {
        return (_registryOn, _registryAt);
    }
}

/// @notice v4.4.0: the deploy run places the three agent companions and the THOT commitment registry (audit B-2).
contract DeployCompanionsTest is Test {
    address internal constant CREATE3D_FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    uint256 internal constant PK = 0xA11CE5; // not a published test key
    address internal deployer;
    address internal overlord = address(0x0E11);
    DeployCompanionsHarness internal h;
    iNFT_7857 internal nft;
    THOT_v3 internal thot;
    address[3] internal suite;

    string internal constant ALL = "DeployINFT4: set EVOLUTION_SALT, DNFT_EVOLUTION_SALT and ATTRIBUTES_SALT together, or none";
    string internal constant NEED_TBA =
        "DeployINFT4: the companions read the iNFT's account - set ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT too";
    string internal constant DUP = "DeployINFT4: duplicate salt labels - every contract of the run needs its own label";
    string internal constant ONE =
        "DeployINFT4: COMMITMENT_REGISTRY_SALT places a new registry and COMMITMENT_REGISTRY names an existing one - set one";

    function setUp() public {
        bytes memory init = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address tmp;
        assembly { tmp := create(0, add(init, 32), mload(init)) }
        vm.etch(CREATE3D_FACTORY, tmp.code);
        deployer = vm.addr(PK);
        h = new DeployCompanionsHarness();
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", deployer, deployer, 500, address(0), deployer, 0);
        thot = new THOT_v3("THOT", "THOT", deployer, deployer, 1);
        suite = [address(nft), address(thot), address(0x1003)];
    }

    function _withTba() internal {
        h.predictTba(deployer, "t.registry", "t.account", suite);
        h.claimSuite(suite);
        h.deployTba(PK, deployer, address(nft));
    }

    function test_Thlnk_needsTheCompanions() public {
        h.predictThlnk(deployer, "");
        vm.expectRevert(bytes("DeployINFT4: THLNK_SALT needs the companions' labels too"));
        h.predictThlnk(deployer, "t.thlnk");
    }

    /// THOT v3's gas-price floor is permanent: a live chain never takes a default for it. Reads no env of its own,
    /// because vm.setEnv is process-wide.
    function test_ThotFloor_hasNoDefaultOnALiveChain() public {
        vm.expectRevert(bytes("DeployINFT4: GAS_PRICE_FLOOR_WEI is unset on a non-local chain - THOT prices its fee by it for good"));
        h.thotArgs(deployer, overlord, false);
        (,, address admin, address payee, uint256 floor) = abi.decode(h.thotArgs(deployer, overlord, true), (string, string, address, address, uint256));
        assertEq(admin, deployer); assertEq(payee, overlord); assertEq(floor, 1);
    }

    function test_Companions_off_whenNoLabelIsSet() public {
        h.predictCompanions(deployer, "", "", "");
        (bool on,,,) = h.companions();
        assertFalse(on);
    }

    function test_Companions_refuseAPartialSet_andNeedTheAccountPair() public {
        vm.expectRevert(bytes(ALL));
        h.predictCompanions(deployer, "t.evo", "", "t.attr");
        vm.expectRevert(bytes(ALL));
        h.predictCompanions(deployer, "", "t.dnft", "");
        vm.expectRevert(bytes(NEED_TBA));
        h.predictCompanions(deployer, "t.evo", "t.dnft", "t.attr");
    }

    function test_Companions_refuseALabelAlreadyUsedInTheRun() public {
        _withTba();
        vm.expectRevert(bytes(DUP));
        h.predictCompanions(deployer, "t.evo", "t.evo", "t.attr");
        DeployCompanionsHarness h2 = new DeployCompanionsHarness();
        h2.predictTba(deployer, "u.registry", "u.account", suite); // labels not yet used on this chain
        h2.claimSuite(suite);
        vm.expectRevert(bytes(DUP));
        h2.predictCompanions(deployer, "t.evo", "t.dnft", "u.registry"); // the ERC-6551 registry's label
    }

    function test_Companions_landWherePredicted_andReadBackTheSuite() public {
        _withTba();
        h.predictCompanions(deployer, "t.evo", "t.dnft", "t.attr");
        (bool on, address evo, address dnft, address attr) = h.companions();
        assertTrue(on);
        h.deployCompanions(PK, deployer, address(nft), address(thot));
        assertGt(evo.code.length, 0);
        assertGt(dnft.code.length, 0);
        assertGt(attr.code.length, 0);
        assertEq(address(iNFTEvolution(evo).inft()), address(nft));
        assertEq(address(dNFTEvolution(dnft).evolution()), evo);
        assertEq(iNFTAttributes(attr).evolution(), evo);
        assertEq(address(iNFTAttributes(attr).thot()), address(thot));
    }

    function test_Registry_off_whenNoLabel_andRefusedBesideAnExistingOne() public {
        h.predictRegistry(deployer, "", address(0xBEEF));
        (bool on,) = h.registry();
        assertFalse(on);
        vm.expectRevert(bytes(ONE));
        h.predictRegistry(deployer, "t.commit", address(0xBEEF));
    }

    function test_Registry_landsWherePredicted_handsOff_andTheINFTCanUseIt() public {
        h.claimSuite(suite);
        h.predictRegistry(deployer, "t.commit", address(0));
        (bool on, address at) = h.registry();
        assertTrue(on);
        h.deployRegistry(PK, deployer, overlord);
        THOTCommitmentRegistry reg = THOTCommitmentRegistry(at);
        assertEq(reg.bankonIdentityGate(), overlord);
        bytes32 admin = reg.DEFAULT_ADMIN_ROLE();
        bytes32 censura = reg.CENSURA_ROLE();
        assertTrue(reg.hasRole(admin, deployer));

        h.custodyRegistry(PK, deployer, overlord, false);
        assertTrue(reg.hasRole(admin, overlord) && reg.hasRole(censura, overlord));
        assertFalse(reg.hasRole(admin, deployer) || reg.hasRole(censura, deployer), "the deployer kept a role");

        // B-2 closed end to end: the gate authorises an issuer, the issuer issues a root, the iNFT is pointed at
        // the registry and a token attaches that root.
        bytes32 root = keccak256("an issued THOT4096 root");
        vm.prank(overlord);
        reg.authorizeIssuer(overlord);
        vm.prank(overlord);
        reg.issueTHOT4096(root, keccak256("head"), 0, "ipfs://cid", "");
        assertTrue(reg.isRegistered(root));
        vm.startPrank(deployer);
        nft.setCommitmentRegistry(ITHOTCommitmentRegistry(at));
        nft.grantRole(nft.MINTER_ROLE(), deployer);
        uint256 id = nft.mintOpenAgent(deployer, keccak256("content"), "ar://x", bytes32(0), 768, 1, "");
        nft.attachThotRoot(id, root);
        vm.stopPrank();
        assertEq(address(nft.commitmentRegistry()), at);
    }

    function test_Registry_overlordDirect_assertsTheOverlordHoldsBothRoles() public {
        h.claimSuite(suite);
        h.predictRegistry(deployer, "t.commit", address(0));
        h.deployRegistry(PK, deployer, deployer);
        h.custodyRegistry(PK, deployer, deployer, true); // OVERLORD == deployer: nothing moves, both roles held
        (, address at) = h.registry();
        assertTrue(THOTCommitmentRegistry(at).hasRole(THOTCommitmentRegistry(at).CENSURA_ROLE(), deployer));
    }
}
