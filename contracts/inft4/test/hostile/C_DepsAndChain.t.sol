// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {C_Base, EvilRegistry, Refuser} from "./C_Base.t.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {IIdentityAdapter} from "../../src/interfaces/IIdentityAdapter.sol";
import {IRoyaltyPolicy} from "../../src/interfaces/IRoyaltyPolicy.sol";
import {ICreate3d} from "../../script/DeployOps.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// A royalty policy whose owner can change its answers beneath every agency that points at it.
contract MutablePolicy is IRoyaltyPolicy {
    address public owner = msg.sender;
    address public receiver;
    uint256 public bps;
    bool public broken;

    function set(address r, uint256 b, bool brk) external {
        require(msg.sender == owner);
        (receiver, bps, broken) = (r, b, brk);
    }

    function royaltyInfo(uint256, uint256 p) external view returns (address, uint256) {
        require(!broken, "policy");
        return (receiver, p * bps / 10_000);
    }

    function platformCut(uint256) external pure returns (address, uint256) { return (address(0), 0); }

    function royaltyBreakdown(uint256, uint256) external pure returns (address[] memory a, uint256[] memory b) {
        return (a, b);
    }
}

/// An identity adapter that misbehaves in every way it can.
contract HostileAdapter is IIdentityAdapter {
    function attach(uint256, address, bytes calldata) external payable returns (bytes32) { revert("adapter"); }
    function quote(uint256 n) external pure returns (uint256) { return n * 1 wei; }
    function adapterKind() external pure returns (string memory) { return "hostile"; }
    receive() external payable {}
}

/// A wallet implementation with the classic unauthenticated execute(), as an EOA's EIP-7702 delegate.
contract BuggyDelegate {
    function execute(address to, bytes calldata data) external returns (bytes memory) {
        (bool ok, bytes memory r) = to.call(data);
        require(ok, "exec");
        return r;
    }
}

/// @notice Angle C, parts 3 and 4: malicious or absent dependencies, and the chain environment.
contract C_DepsAndChainTest is C_Base {
    address internal constant NICK = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address internal constant FACTORY = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    bytes internal constant NICK_RUNTIME =
        hex"7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3";

    /* ═══ THOTCommitmentRegistry: absent (B-2), its keys stolen ═══ */

    function test_C_probe_RegistryAbsent_AttachRefused_GateInert() public {
        iNFT_7857 bare = new iNFT_7857("n", "N", overlord, overlord, 0, oracle, overlord, 0);
        vm.prank(overlord);
        uint256 id = bare.mintAgent(alice, ROOT_A, "0g://x", bytes32(0), 768, 1, SKEY, "");
        vm.prank(overlord);
        vm.expectRevert(iNFT_7857.CommitmentRegistryUnset.selector);
        bare.attachThotRoot(id, THOT_ROOT);
        bytes memory k = "k";
        bytes32 d = bare.sealedKeyDigest(id, alice, bob, ROOT_A, keccak256(k), 0);
        bytes memory sig = _sign(oraclePk, d);
        vm.prank(alice);
        bare.transferWithSealedKey(alice, bob, id, k, sig);
        assertEq(bare.ownerOf(id), bob);
    }

    /// C18 — the registry's own keys are a second set of privileged keys over the iNFT. A stolen CENSURA key
    /// freezes every sealed token with an attached root (here two holders at once); the registry admin can grant
    /// CENSURA to anyone. Recoverable by unrevoke (registry side) or by the iNFT admin detaching the registry.
    function test_C18_StolenRegistryCensura_FreezesEveryAttachedSealedToken() public {
        uint256 a = _mintSealed(alice, ROOT_A);
        uint256 b = _mintSealed(bob, ROOT_B);
        vm.prank(alice);
        nft.approve(overlord, a); // since 2026-11-28 both holders consent to the attach
        vm.prank(bob);
        nft.approve(overlord, b);
        vm.startPrank(overlord);
        nft.attachThotRoot(a, THOT_ROOT);
        nft.attachThotRoot(b, THOT_ROOT); // many tokens may share a root
        vm.stopPrank();
        vm.prank(censura);
        reg.revoke(THOT_ROOT, "thief");
        bytes memory k = "k";
        bytes memory sa = _sigTransfer(oraclePk, a, alice, carol, k);
        bytes memory sb = _sigTransfer(oraclePk, b, bob, carol, k);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.transferWithSealedKey(alice, carol, a, k, sa);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ThotRootRevoked.selector, THOT_ROOT));
        nft.transferWithSealedKey(bob, carol, b, k, sb);
    }

    /* ═══ royalty receivers and policies ═══ */

    /// C19 — enforced royalty terms are immutable, and royalties are pull-only by the receiver itself. A receiver
    /// that cannot make the call (a contract with no such function, a lost key) locks every royalty ever paid to it,
    /// and every future move of that token keeps paying into it. No role can rescue it.
    function test_C19_RoyaltyReceiverThatCannotPull_LocksRoyaltiesForever() public {
        Refuser stuck = new Refuser();
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, address(stuck), 1 ether);
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.royaltyBalance(address(stuck)), 1 ether);
        vm.prank(overlord);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.SweepExceedsSurplus.selector, 1 ether, 0));
        nft.sweepEth(1 ether);
        // bob must pay again to move it on: the black hole keeps filling
        vm.prank(bob);
        nft.payRoyalty{value: 1 ether}(id, 0);
        assertEq(nft.royaltyBalance(address(stuck)), 2 ether);
    }

    /// C20 — Agency.royaltyFor reads a live external policy. Whoever controls it rewrites (or breaks) the
    /// royalty answer of every agency that recorded it, after the fact.
    function test_C20_RoyaltyPolicyChangesBeneathExistingAgencies() public {
        MutablePolicy pol = new MutablePolicy();
        pol.set(creator, 500, false);
        vm.prank(overlord);
        agency.setDefaultRoyaltyPolicy(address(pol));
        (uint256 agencyId, uint256 agentId) = _createAgency(alice, keccak256("p"));
        (address c, uint256 amt,,) = agency.royaltyFor(agencyId, agentId, 1 ether);
        assertEq(c, creator);
        assertEq(amt, 0.05 ether);

        pol.set(thief, 10_000, false);
        (c, amt,,) = agency.royaltyFor(agencyId, agentId, 1 ether);
        assertEq(c, thief);
        assertEq(amt, 1 ether, "100% of every sale, no event on the Agency");

        pol.set(thief, 0, true);
        vm.expectRevert(bytes("policy"));
        agency.royaltyFor(agencyId, agentId, 1 ether);
    }

    function test_C_probe_HostileIdentityAdapterOnlyHurtsItsOwnCaller() public {
        HostileAdapter ad = new HostileAdapter();
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(keccak256("ad"));
        Agency.AgencyParams memory p;
        p.identity = address(ad);
        (,,, uint256 total) = agency.quote(1, address(ad));
        vm.prank(alice);
        (uint256 agencyId,) = agency.createAgency{value: total}(p, specs); // attach failure is swallowed (F-4)
        assertEq(agency.getAgency(agencyId).identity, address(ad));
        // Another user, without the adapter, is unaffected.
        _createAgency(bob, keccak256("plain"));
    }

    /* ═══ chain environment ═══ */

    function _placeFactory() internal {
        vm.etch(NICK, NICK_RUNTIME);
        bytes memory init = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        (bool ok,) = NICK.call(abi.encodePacked(keccak256("deltaverse.create3d.v1"), init));
        require(ok && FACTORY.code.length != 0, "factory");
    }

    function _deployAt(address deployer) internal returns (iNFT_7857 n) {
        bytes memory code = abi.encodePacked(type(iNFT_7857).creationCode,
            abi.encode("mindX iNFT-7857", "MINFT", deployer, deployer, uint96(500), oracle, deployer, uint256(0)));
        vm.prank(deployer);
        n = iNFT_7857(payable(ICreate3d(FACTORY).deploy(keccak256("c.replay"), code)));
    }

    /// Same create3d address, same token id, same parties, same oracle key, on two chains: a handoff signed for
    /// one is refused on the other (EIP-712 domain carries chainid), and after a fork's chainid change.
    function test_C_probe_CrossChainAndForkReplayOfOracleProofsRefused() public {
        address dep = makeAddr("deployer");
        uint256 snap = vm.snapshot();
        vm.chainId(1);
        _placeFactory();
        iNFT_7857 n1 = _deployAt(dep);
        vm.prank(dep);
        uint256 id = n1.mintAgent(alice, ROOT_A, "0g://x", bytes32(0), 768, 1, SKEY, "");
        bytes memory k = "k";
        bytes memory sigChain1 = _sign(oraclePk, n1.sealedKeyDigest(id, alice, bob, ROOT_A, keccak256(k), 0));
        address at1 = address(n1);

        vm.revertTo(snap);
        vm.chainId(16661);
        _placeFactory();
        iNFT_7857 n2 = _deployAt(dep);
        assertEq(address(n2), at1, "one address on every chain");
        vm.prank(dep);
        n2.mintAgent(alice, ROOT_A, "0g://x", bytes32(0), 768, 1, SKEY, "");
        vm.prank(alice);
        vm.expectRevert();
        n2.transferWithSealedKey(alice, bob, id, k, sigChain1);

        // chain fork: a proof signed before the fork dies on the side that changes chainid
        bytes memory pre = _sign(oraclePk, n2.sealedKeyDigest(id, alice, bob, ROOT_A, keccak256(k), 0));
        vm.chainId(16662);
        vm.prank(alice);
        vm.expectRevert();
        n2.transferWithSealedKey(alice, bob, id, k, pre);
        // ...and stays valid on the side that keeps it (expected: the same chain, the same state).
        vm.chainId(16661);
        vm.prank(alice);
        n2.transferWithSealedKey(alice, bob, id, k, pre);
    }

    /// C21 — EIP-7702: a role-holding EOA delegated to wallet code with an unauthenticated entry point hands
    /// every role to anyone. Modelled with vm.etch (forge 0.3.0, evm cancun: no native type-4 transactions in
    /// this suite); the code at the EOA is exactly what a 7702 delegation designator resolves to.
    function test_C21_7702DelegatedOverlord_AnyoneExercisesItsRoles() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.etch(overlord, address(new BuggyDelegate()).code);
        vm.prank(thief);
        BuggyDelegate(overlord).execute(address(nft), abi.encodeCall(nft.pause, ()));
        vm.prank(thief);
        BuggyDelegate(overlord).execute(address(nft), abi.encodeCall(nft.grantRole, (ADMIN, thief)));
        assertTrue(nft.hasRole(ADMIN, thief));
        vm.prank(alice);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        nft.transferFrom(alice, bob, id);
        // the same delegated EOA as fee recipient: it now has code; if the delegate has no payable receive,
        // every createAgency reverts (C9b's precondition), and clones revert if it is the treasury.
    }

    /// Time: only advisory state reads block.timestamp (usage expiry; mintedAt). A validator's skew moves an
    /// advisory boolean by seconds and nothing else: royalty, clone and transfer paths never read time.
    function test_C_probe_TimestampSkewMovesOnlyAdvisoryState() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, creator, 0.1 ether);
        vm.prank(alice);
        nft.authorizeUsage(id, bob, 1, uint64(block.timestamp + 12));
        vm.warp(block.timestamp + 12);
        assertTrue(nft.isUsageAuthorized(id, bob));
        vm.warp(block.timestamp + 1);
        assertFalse(nft.isUsageAuthorized(id, bob));
        vm.warp(block.timestamp + 3650 days);
        assertEq(nft.royaltyDue(id, 0), 0.1 ether);
        vm.prank(alice);
        nft.payRoyalty{value: 0.1 ether}(id, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
    }

    /* ═══ C22 · B-4: the gas constants against the actual gas, and the price the caller chooses ═══ */

    function _str(uint256 n) internal pure returns (string memory) {
        bytes memory b = new bytes(n);
        for (uint256 i = 0; i < n; i++) b[i] = "a"; // non-zero bytes: real SSTOREs
        return string(b);
    }

    function _seat(bytes32 root, uint256 strLen) internal pure returns (Agency.AgentSpec memory s) {
        s.contentRoot = root;
        s.storageURI = _str(strLen == 0 ? 8 : strLen);
        s.tokenURI = _str(strLen);
        s.dimensions = 768;
        s.parallelUnits = 1;
    }

    function _gasOf(Agency.AgentSpec[] memory specs) internal returns (uint256 used, uint256 fee) {
        Agency.AgencyParams memory p;
        (,,, fee) = agency.quote(specs.length, address(0));
        vm.prank(alice);
        uint256 g = gasleft();
        agency.createAgency{value: fee}(p, specs);
        used = g - gasleft();
    }

    function test_C22_GasConstants_FeeIgnoresCallerControlledGas_AndTracksCallerChosenPrice() public {
        vm.deal(alice, 1_000 ether);
        Agency.AgentSpec[] memory small = new Agency.AgentSpec[](1);
        small[0] = _seat(keccak256("s"), 0);
        Agency.AgentSpec[] memory big = new Agency.AgentSpec[](1);
        big[0] = _seat(keccak256("b"), 2048); // MAX_URI_LENGTH for both strings
        (uint256 gSmall, uint256 fSmall) = _gasOf(small);
        (uint256 gBig, uint256 fBig) = _gasOf(big);
        emit log_named_uint("gas, 1 seat, minimal strings", gSmall);
        emit log_named_uint("gas, 1 seat, 2 x 2048-byte strings", gBig);
        emit log_named_uint("reference SEAT+CREATION units", agency.SEAT_GAS_UNITS() + agency.CREATION_GAS_UNITS());
        assertEq(fSmall, fBig, "same fee");
        assertGt(gBig, 3 * gSmall, "the caller alone triples (and more) the gas a seat burns");

        // Price: the fee is phi/10 x units x tx.gasprice, and tx.gasprice is the caller's choice within what
        // the chain admits. At the 0G preflight's 4.000000007 gwei vs 1 wei (a chain with no base-fee floor)
        // vs 0 (a bundle / zero-fee chain, N-6).
        (,,, uint256 at0G) = agency.quote(50, address(0));
        vm.txGasPrice(1);
        (,,, uint256 at1wei) = agency.quote(50, address(0));
        vm.txGasPrice(0);
        (,,, uint256 atZero) = agency.quote(50, address(0));
        emit log_named_uint("50-seat fee at 4 gwei (wei)", at0G);
        emit log_named_uint("50-seat fee at 1 wei (wei)", at1wei);
        assertEq(atZero, 0);
        assertLt(at1wei, 3_000_000);
    }
}
