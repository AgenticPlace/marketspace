// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";

contract OwnedService is Ownable {
    uint256 public setting;
    constructor(address initialOwner) Ownable(initialOwner) {}
    function configure(uint256 v) external onlyOwner { setting = v; }
}

contract OwnedService2Step is Ownable2Step {
    constructor(address initialOwner) Ownable(initialOwner) {}
}

contract AdminService is AccessControl {
    constructor(address admin) { _grantRole(DEFAULT_ADMIN_ROLE, admin); }
}

/// Deployed by the account: its owner is whoever deployed it.
contract SelfOwned is Ownable {
    constructor() Ownable(msg.sender) {}
}

/// Hostile: when the account accepts ownership, it tries to turn the account against itself.
contract ReentrantOwned is Ownable2Step {
    bool public triedExecute;
    bool public triedAdopt;
    bool public triedRelease;
    constructor(address initialOwner) Ownable(initialOwner) {}
    function acceptOwnership() public override {
        super.acceptOwnership();
        iNFTAccount acct = iNFTAccount(payable(msg.sender));
        (triedExecute,) = address(acct).call(abi.encodeCall(acct.execute, (address(this), 0, "", 0)));
        (triedAdopt,) = address(acct).call(abi.encodeCall(acct.adoptContract, (address(this))));
        (triedRelease,) = address(acct).call(abi.encodeCall(acct.releaseContract, (address(this), address(0xBAD))));
    }
}

/// Hostile: reverts every ownership move with a huge payload, to blow up whoever copies it.
contract ReturnBomb is Ownable {
    constructor(address initialOwner) Ownable(initialOwner) {}
    function transferOwnership(address) public pure override {
        assembly { revert(0, 1000000) }
    }
}

/// Hostile: claims the account owns it, then ignores every attempt to move ownership.
contract Liar {
    address public owner;
    constructor(address o) { owner = o; }
    function transferOwnership(address) external {}
    function renounceOwnership() external {}
}

/// Hostile: owner() burns all the gas it is given.
contract GasBurner {
    function owner() external view returns (address) {
        uint256 i;
        while (gasleft() > 1000) { unchecked { ++i; } }
        return address(uint160(i));
    }
}

/// Owned contracts: the agent expands and contracts, and no owned contract can corrupt its owner.
contract AgentOwnershipTest is Test {
    uint256 internal constant ORACLE_PK = 0xA11CE0;
    address internal admin = address(0xAD);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal runtime = address(0x2047);

    iNFT_7857 internal nft;
    ERC6551Registry internal registry;
    iNFTAccount internal acct;
    uint256 internal agentId;

    function setUp() public {
        vm.warp(1_800_000_000);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, vm.addr(ORACLE_PK), admin, 0);
        registry = new ERC6551Registry();
        iNFTAccount impl = new iNFTAccount();
        vm.prank(admin);
        agentId = nft.mintAgent(alice, keccak256("agent"), "0g://a", bytes32(uint256(1)), 2048, 8, keccak256("k"), "uri");
        acct = iNFTAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), agentId)));
    }

    function _sign(bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ORACLE_PK, digest);
        return abi.encodePacked(r, s, v);
    }

    function _sealedTransfer(address from, address to) internal {
        bytes memory sealedKey = abi.encode("sealed-for", to);
        bytes32 d = nft.sealedKeyDigest(agentId, from, to, nft.getPayload(agentId).contentRoot, keccak256(sealedKey), nft.oracleNonce(agentId));
        vm.prank(from);
        nft.transferWithSealedKey(from, to, agentId, sealedKey, _sign(d));
    }

    // ───────────── expand ─────────────

    function test_adopt_an_ownable_and_control_it() public {
        OwnedService svc = new OwnedService(address(acct));
        vm.prank(alice); acct.adoptContract(address(svc));
        assertEq(uint8(acct.ownershipOf(address(svc))), uint8(iNFTAccount.OwnershipKind.OWNABLE));
        assertEq(acct.ownedContracts().length, 1);
        vm.prank(alice); acct.execute(address(svc), 0, abi.encodeCall(svc.configure, (42)), 0);
        assertEq(svc.setting(), 42);
    }

    function test_adopt_accepts_an_ownable2step_handoff() public {
        OwnedService2Step svc = new OwnedService2Step(address(this));
        svc.transferOwnership(address(acct));
        vm.prank(alice); acct.adoptContract(address(svc));
        assertEq(svc.owner(), address(acct), "the account accepted ownership itself");
    }

    function test_adopt_an_access_control_admin() public {
        AdminService svc = new AdminService(address(acct));
        vm.prank(alice); acct.adoptContract(address(svc));
        assertEq(uint8(acct.ownershipOf(address(svc))), uint8(iNFTAccount.OwnershipKind.ACCESS_CONTROL));
    }

    function test_deploy_a_contract_the_agent_owns() public {
        vm.prank(alice);
        address deployed = acct.deployContract(keccak256("first"), type(SelfOwned).creationCode, 0);
        assertEq(Ownable(deployed).owner(), address(acct));
        assertEq(acct.ownedContracts()[0], deployed, "on record at once");
    }

    function test_adopt_refusals() public {
        OwnedService notMine = new OwnedService(bob);
        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotOwnedByAccount.selector, address(notMine)));
        acct.adoptContract(address(notMine));
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.BadOwnedTarget.selector, address(acct)));
        acct.adoptContract(address(acct));
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.BadOwnedTarget.selector, address(nft)));
        acct.adoptContract(address(nft));
        vm.stopPrank();

        OwnedService svc = new OwnedService(address(acct));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotHolder.selector, bob));
        acct.adoptContract(address(svc));
        vm.prank(alice); acct.adoptContract(address(svc));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.AlreadyOwnedOnRecord.selector, address(svc)));
        acct.adoptContract(address(svc));
    }

    // ───────────── contract ─────────────

    function test_release_an_ownable() public {
        OwnedService svc = new OwnedService(address(acct));
        vm.startPrank(alice);
        acct.adoptContract(address(svc));
        acct.releaseContract(address(svc), bob);
        vm.stopPrank();
        assertEq(svc.owner(), bob);
        assertEq(acct.ownedContracts().length, 0);
    }

    function test_release_an_ownable2step_waits_for_acceptance_then_sync_clears() public {
        OwnedService2Step svc = new OwnedService2Step(address(acct));
        vm.startPrank(alice);
        acct.adoptContract(address(svc));
        acct.releaseContract(address(svc), bob);
        vm.stopPrank();
        assertEq(acct.ownedContracts().length, 1, "still the account's until bob accepts");
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.StillOwned.selector, address(svc)));
        acct.sync(address(svc));
        vm.prank(bob); svc.acceptOwnership();
        acct.sync(address(svc));   // anyone may clear a record the chain no longer supports
        assertEq(acct.ownedContracts().length, 0);
    }

    function test_release_an_access_control_admin() public {
        AdminService svc = new AdminService(address(acct));
        vm.startPrank(alice);
        acct.adoptContract(address(svc));
        acct.releaseContract(address(svc), bob);
        vm.stopPrank();
        assertTrue(svc.hasRole(bytes32(0), bob));
        assertFalse(svc.hasRole(bytes32(0), address(acct)));
    }

    function test_renounce_and_forget() public {
        OwnedService a = new OwnedService(address(acct));
        OwnedService b = new OwnedService(address(acct));
        vm.startPrank(alice);
        acct.adoptContract(address(a));
        acct.adoptContract(address(b));
        acct.renounceContract(address(a));
        acct.forgetContract(address(b));
        vm.stopPrank();
        assertEq(a.owner(), address(0));
        assertEq(b.owner(), address(acct), "forget drops the record, not the ownership");
        assertEq(acct.ownedContracts().length, 0);
    }

    // ───────────── ownership moves with the iNFT ─────────────

    function test_owned_contracts_move_with_the_inft() public {
        OwnedService svc = new OwnedService(address(acct));
        vm.prank(alice); acct.adoptContract(address(svc));
        _sealedTransfer(alice, bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotHolder.selector, alice));
        acct.execute(address(svc), 0, abi.encodeCall(svc.configure, (1)), 0);
        vm.prank(bob); acct.execute(address(svc), 0, abi.encodeCall(svc.configure, (7)), 0);
        assertEq(svc.setting(), 7);
        assertEq(acct.ownedContracts()[0], address(svc), "the record belongs to the agent, not the holder");
    }

    function test_a_wildcard_module_cannot_move_ownership_of_an_owned_contract() public {
        OwnedService svc = new OwnedService(address(acct));
        address anyTarget = acct.ANY_TARGET();
        bytes4 anySelector = acct.ANY_SELECTOR();
        vm.startPrank(alice);
        acct.adoptContract(address(svc));
        acct.setModulePermission(runtime, anyTarget, anySelector, uint64(block.timestamp + 1 days));
        vm.stopPrank();

        vm.prank(runtime); acct.executeFromModule(address(svc), 0, abi.encodeCall(svc.configure, (5)));
        assertEq(svc.setting(), 5, "the wildcard still runs the service");
        vm.prank(runtime);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.OwnershipSelectorNeedsExactGrant.selector, address(svc), Ownable.transferOwnership.selector));
        acct.executeFromModule(address(svc), 0, abi.encodeCall(svc.transferOwnership, (runtime)));

        vm.prank(alice); acct.setModulePermission(runtime, address(svc), Ownable.transferOwnership.selector, uint64(block.timestamp + 1 days));
        vm.prank(runtime); acct.executeFromModule(address(svc), 0, abi.encodeCall(svc.transferOwnership, (bob)));
        assertEq(svc.owner(), bob, "an exact grant is the holder's explicit choice");
    }

    // ───────────── an owned contract cannot corrupt its owner ─────────────

    function test_a_reentrant_owned_contract_gets_nothing() public {
        ReentrantOwned evil = new ReentrantOwned(address(this));
        evil.transferOwnership(address(acct));
        vm.prank(alice); acct.adoptContract(address(evil));
        assertFalse(evil.triedExecute(), "execute from inside the call failed");
        assertFalse(evil.triedAdopt(), "adopt from inside the call failed");
        assertFalse(evil.triedRelease(), "release from inside the call failed");
        assertEq(evil.owner(), address(acct));
        assertEq(acct.ownedContracts().length, 1);
    }

    function test_a_return_bomb_cannot_exhaust_the_account() public {
        ReturnBomb bomb = new ReturnBomb(address(acct));
        vm.prank(alice); acct.adoptContract(address(bomb));
        uint256 before = gasleft();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.OwnershipCallFailed.selector, address(bomb), Ownable.transferOwnership.selector));
        acct.releaseContract(address(bomb), bob);
        // The bomb pays about 2.0M gas to build its own 1 MB payload. Copying it into the account would cost the
        // account about as much again in memory growth, so a total under 3M proves the account never copied it.
        assertLt(before - gasleft(), 3_000_000, "the payload was never copied");
    }

    function test_a_liar_cannot_fake_a_release() public {
        Liar liar = new Liar(address(acct));
        vm.prank(alice); acct.adoptContract(address(liar));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.OwnershipNotMoved.selector, address(liar)));
        acct.releaseContract(address(liar), bob);
        vm.prank(alice); acct.forgetContract(address(liar));
        assertEq(acct.ownedContracts().length, 0, "the holder can always drop it");
    }

    function test_a_gas_burner_cannot_stall_adoption() public {
        GasBurner burner = new GasBurner();
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotOwnedByAccount.selector, address(burner)));
        acct.adoptContract{gas: 2_000_000}(address(burner));
    }
}
