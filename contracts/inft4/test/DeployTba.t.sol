// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {DeployINFT4} from "../script/DeployINFT4.s.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";

/// Exposes the ERC-6551 stage (2026-12-03) without env: vm.setEnv is process-wide and tests run in parallel.
contract DeployTbaHarness is DeployINFT4 {
    function predictTba(address deployer, string memory r, string memory i, address[3] memory suite) external {
        _predictTba(deployer, r, i, suite);
    }

    function deployTba(uint256 pk, address deployer, address nft) external {
        _deployTba(pk, deployer, nft);
    }

    function tba() external view returns (bool on, address registry, address impl) {
        return (_tbaOn, _tbaRegistryAt, _tbaImplAt);
    }
}

contract DeployTbaTest is Test {
    address internal constant CREATE3D_FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    uint256 internal constant PK = 0xA11CE5; // not a published test key
    address internal deployer;
    DeployTbaHarness internal h;
    address[3] internal suite = [address(0x1001), address(0x1002), address(0x1003)];

    function setUp() public {
        bytes memory init = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address tmp;
        assembly { tmp := create(0, add(init, 32), mload(init)) }
        vm.etch(CREATE3D_FACTORY, tmp.code);
        assertEq(CREATE3D_FACTORY.codehash, 0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7);
        deployer = vm.addr(PK);
        h = new DeployTbaHarness();
    }

    function test_Tba_off_whenNeitherLabelIsSet() public {
        h.predictTba(deployer, "", "", suite);
        (bool on,,) = h.tba();
        assertFalse(on);
    }

    function test_Tba_refusesOneLabelAlone_andDuplicates() public {
        vm.expectRevert(bytes("DeployINFT4: set both ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT, or neither"));
        h.predictTba(deployer, "t.registry", "", suite);
        vm.expectRevert(bytes("DeployINFT4: set both ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT, or neither"));
        h.predictTba(deployer, "", "t.account", suite);
        vm.expectRevert(bytes("DeployINFT4: duplicate salt labels - ERC6551_REGISTRY_SALT and INFT_ACCOUNT_SALT must differ"));
        h.predictTba(deployer, "t.same", "t.same", suite);
        // A label that would land on one of the suite's addresses.
        DeployTbaHarness probe = new DeployTbaHarness();
        probe.predictTba(deployer, "t.nft", "t.other", suite);
        (, address clash,) = probe.tba();
        vm.expectRevert(bytes("DeployINFT4: duplicate salt labels - the ERC-6551 labels must differ from INFT_SALT, THOT_SALT and AGENCY_SALT"));
        h.predictTba(deployer, "t.nft", "t.account", [clash, suite[1], suite[2]]);
    }

    function test_Tba_deploysPredictedPair_andTheRegistryMakesWorkingAccounts() public {
        h.predictTba(deployer, "t.registry", "t.account", suite);
        (bool on, address regAt, address implAt) = h.tba();
        assertTrue(on);
        address nft = address(0x7857);
        h.deployTba(PK, deployer, nft);
        assertGt(regAt.code.length, 0);
        assertGt(implAt.code.length, 0);
        // A real account from the deployed registry and implementation: the address it predicts, and it knows its token.
        address predicted = ERC6551Registry(regAt).account(implAt, bytes32(0), block.chainid, nft, 1);
        address made = ERC6551Registry(regAt).createAccount(implAt, bytes32(0), block.chainid, nft, 1);
        assertEq(made, predicted);
        (uint256 chainId, address tokenContract, uint256 tokenId) = iNFTAccount(payable(made)).token();
        assertEq(chainId, block.chainid);
        assertEq(tokenContract, nft);
        assertEq(tokenId, 1);
    }
}
