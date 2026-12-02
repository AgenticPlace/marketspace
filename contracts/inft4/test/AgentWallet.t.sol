// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v2} from "../src/THOT_v2.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {IERC6551Account, IERC6551Executable} from "../src/interfaces/IERC6551.sol";

contract MockToken is ERC20 {
    constructor() ERC20("Mock", "MOCK") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockMulti is ERC1155 {
    constructor() ERC1155("") {}
    function mint(address to, uint256 id, uint256 amount) external { _mint(to, id, amount, ""); }
}

/// A read-only extension served through the account's fallback.
contract GreetingHandler {
    function greet() external pure returns (string memory) { return "hello from the agent"; }
}

/// A handler that tries to write: the account's staticcall must make it fail.
contract WritingHandler {
    uint256 public counter;
    function bump() external returns (uint256) { return ++counter; }
}

/// The iNFT as a wallet (ERC-6551) and the evolution companion, against the real iNFT_7857 and THOT_v2.
contract AgentWalletTest is Test {
    uint256 internal constant ORACLE_PK = 0xA11CE0;
    address internal admin = address(0xAD);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal pillar = address(0x9111A2);
    address internal runtime = address(0x2047); // the agent's runtime key, a module
    address internal oracle;

    bytes32 internal constant META = bytes32(uint256(0xCCCC));
    bytes32 internal constant SKEY = keccak256("alice-key-v1");
    string internal constant URI = "0g://aristotle/genesis";
    string internal constant TURI = "https://mindx.pythai.net/inft/test";

    iNFT_7857 internal nft;
    THOT_v2 internal thot;
    ERC6551Registry internal registry;
    iNFTAccount internal impl;
    iNFTEvolution internal evo;
    MockToken internal erc20;
    MockMulti internal erc1155;

    uint256 internal sealedId;
    uint256 internal openId;
    iNFTAccount internal acct;      // the sealed agent's account
    iNFTAccount internal openAcct;  // the open agent's account

    function setUp() public {
        vm.warp(1_800_000_000);
        oracle = vm.addr(ORACLE_PK);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, oracle, admin, 0);
        thot = new THOT_v2("THOT", "THOT", admin);
        registry = new ERC6551Registry();
        impl = new iNFTAccount();
        evo = new iNFTEvolution(address(nft), address(thot), address(registry), address(impl));
        erc20 = new MockToken();
        erc1155 = new MockMulti();

        vm.startPrank(admin);
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        sealedId = nft.mintAgent(alice, keccak256("genesis-sealed"), URI, META, 2048, 8, SKEY, TURI);
        openId = nft.mintOpenAgent(alice, keccak256("genesis-open"), URI, META, 2048, 8, TURI);
        vm.stopPrank();

        acct = iNFTAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), sealedId)));
        openAcct = iNFTAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), openId)));
    }

    // ───────────── helpers ─────────────

    function _sign(bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(ORACLE_PK, digest);
        return abi.encodePacked(r, s, v);
    }

    function _evolution(bytes32 root, bytes32 key, uint256 thotId) internal pure returns (iNFTEvolution.Evolution memory e) {
        e = iNFTEvolution.Evolution({contentRoot: root, storageURI: "0g://aristotle/v-next", sealedKeyHash: key,
            thotTokenId: thotId, attestation: keccak256("tee-attestation")});
    }

    function _evolveSigned(address by, uint256 tokenId, iNFTEvolution.Evolution memory e) internal returns (uint256) {
        address holder = nft.ownerOf(tokenId);
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 d = evo.evolveDigest(tokenId, holder, evo.versionCount(tokenId) + 1, e, evo.nonces(tokenId), deadline);
        vm.prank(by);
        return evo.evolve(tokenId, e, deadline, _sign(d));
    }

    /// THOT mints the reference to its author: author = the agent's account, so the account holds it.
    function _memory(address author, bytes32 root) internal returns (uint256 id) {
        vm.prank(pillar);
        id = thot.commit(author, THOT_v2.Anchor({hash: root, kind: THOT_v2.Kind.DATASET, dim: 1024, bound: false,
            parentId: 0, runId: 0, provenance: keccak256(abi.encode("chat", root)), node: address(0xC0), locator: ""}));
    }

    function _sealedTransfer(uint256 tokenId, address from, address to) internal {
        bytes memory sealedKey = abi.encode("sealed-for", to);
        bytes32 d = nft.sealedKeyDigest(tokenId, from, to, nft.getPayload(tokenId).contentRoot, keccak256(sealedKey), nft.oracleNonce(tokenId));
        vm.prank(from);
        nft.transferWithSealedKey(from, to, tokenId, sealedKey, _sign(d));
    }

    // ───────────── registry ─────────────

    function test_registry_is_deterministic_and_idempotent() public {
        address predicted = registry.account(address(impl), bytes32(0), block.chainid, address(nft), sealedId);
        assertEq(address(acct), predicted);
        assertEq(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), sealedId), predicted);
        (uint256 chainId, address tc, uint256 tid) = acct.token();
        assertEq(chainId, block.chainid); assertEq(tc, address(nft)); assertEq(tid, sealedId);
        assertEq(evo.accountOf(sealedId), predicted, "the companion finds the same account");
    }

    /// The same vector the builder page and `cast create2` compute: iNFT #1 on 0G Aristotle, through the
    /// registry and implementation at their predicted create3d addresses for bankon.eth.
    function test_registry_matches_the_builder_vector() public {
        address reg = 0x6B7C4e362f814D1C5e8255ceEBe241A81494B6A4;
        vm.etch(reg, address(registry).code);
        address got = ERC6551Registry(reg).account(
            0x61040045822C8A6E245d972811403300c5873BDC, bytes32(0), 16661, 0x78574539373cbCA9B2BfbF9df15C97A6e3BD5d88, 1);
        assertEq(got, 0xFC3F397600325F1d3F7c3a9A63132E16A94d449B);
    }

    function test_account_interfaces() public view {
        assertTrue(acct.supportsInterface(0x6faff5f1), "IERC6551Account");
        assertTrue(acct.supportsInterface(0x51945447), "IERC6551Executable");
        assertTrue(acct.supportsInterface(0x150b7a02), "IERC721Receiver");
    }

    // ───────────── the iNFT as a wallet ─────────────

    function test_the_agent_holds_and_moves_erc20_erc721_erc1155_eth_and_thot() public {
        erc20.mint(address(acct), 1000);
        erc1155.mint(address(acct), 7, 3);
        vm.deal(address(acct), 1 ether);
        vm.prank(alice); nft.safeTransferFrom(alice, address(acct), openId);   // another iNFT, held by this one
        uint256 mem = _memory(address(acct), keccak256("dataset-cid-1"));     // a THOT memory, held by the agent

        assertEq(thot.ownerOf(mem), address(acct), "the agent's intelligence is the THOT it holds");
        assertEq(nft.ownerOf(openId), address(acct));

        vm.startPrank(alice);
        acct.execute(address(erc20), 0, abi.encodeCall(erc20.transfer, (bob, 400)), 0);
        acct.execute(address(nft), 0, abi.encodeWithSignature("safeTransferFrom(address,address,uint256)", address(acct), bob, openId), 0);
        acct.execute(bob, 0.25 ether, "", 0);
        vm.stopPrank();
        assertEq(erc20.balanceOf(bob), 400);
        assertEq(nft.ownerOf(openId), bob);
        assertEq(bob.balance, 0.25 ether);
        assertEq(erc1155.balanceOf(address(acct), 7), 3);
    }

    function test_only_the_holder_executes_and_only_call() public {
        erc20.mint(address(acct), 10);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotHolder.selector, bob));
        acct.execute(address(erc20), 0, abi.encodeCall(erc20.transfer, (bob, 10)), 0);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.OnlyCallOperation.selector, uint8(1)));
        acct.execute(address(erc20), 0, "", 1);
    }

    function test_control_moves_with_the_sealed_token() public {
        erc20.mint(address(acct), 10);
        vm.prank(alice); acct.setModulePermission(runtime, address(erc20), erc20.transfer.selector, uint64(block.timestamp + 1 days));
        _sealedTransfer(sealedId, alice, bob);

        assertEq(acct.owner(), bob);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotHolder.selector, alice));
        acct.execute(address(erc20), 0, abi.encodeCall(erc20.transfer, (alice, 10)), 0);
        assertFalse(acct.isModulePermitted(runtime, address(erc20), erc20.transfer.selector), "the old holder's module is gone");
        vm.prank(bob); acct.execute(address(erc20), 0, abi.encodeCall(erc20.transfer, (bob, 10)), 0);
        assertEq(erc20.balanceOf(bob), 10);
    }

    function test_signatures_are_the_holders() public {
        bytes32 h = keccak256("message");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(0xA1A1, h);
        address signer = vm.addr(0xA1A1);
        vm.prank(alice); nft.approve(signer, openId);   // irrelevant approval: only the holder signs
        assertEq(acct.isValidSignature(h, abi.encodePacked(r, s, v)), bytes4(0xffffffff));
        assertEq(acct.isValidSigner(alice, ""), IERC6551Account.isValidSigner.selector);
        assertEq(acct.isValidSigner(bob, ""), bytes4(0));
    }

    function test_state_changes_with_every_action() public {
        uint256 s0 = acct.state();
        vm.prank(alice); acct.execute(bob, 0, "", 0);
        vm.prank(alice); acct.setModuleEthAllowance(runtime, 1);
        assertEq(acct.state(), s0 + 2);
    }

    function test_own_token_is_refused() public {
        // An open iNFT moves by ordinary transfer, so its receiver hook runs.
        vm.prank(alice);
        vm.expectRevert(iNFTAccount.OwnTokenRefused.selector);
        nft.safeTransferFrom(alice, address(openAcct), openId);
    }

    function test_the_implementation_cannot_be_used() public {
        vm.expectRevert(iNFTAccount.ImplementationOnly.selector);
        impl.execute(bob, 0, "", 0);
    }

    function test_batch_is_capped() public {
        iNFTAccount.Call[] memory calls = new iNFTAccount.Call[](33);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.BatchTooLong.selector, uint256(33)));
        acct.executeBatch(calls);
    }

    // ───────────── modules ─────────────

    function test_a_module_acts_only_within_its_grant() public {
        erc20.mint(address(acct), 100);
        vm.prank(alice); acct.setModulePermission(runtime, address(erc20), erc20.transfer.selector, uint64(block.timestamp + 1 days));

        vm.prank(runtime); acct.executeFromModule(address(erc20), 0, abi.encodeCall(erc20.transfer, (bob, 30)));
        assertEq(erc20.balanceOf(bob), 30);

        vm.prank(runtime);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotPermitted.selector, runtime, address(erc20), erc20.approve.selector));
        acct.executeFromModule(address(erc20), 0, abi.encodeCall(erc20.approve, (bob, 1)));

        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(runtime);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NotPermitted.selector, runtime, address(erc20), erc20.transfer.selector));
        acct.executeFromModule(address(erc20), 0, abi.encodeCall(erc20.transfer, (bob, 1)));
    }

    function test_module_eth_is_an_allowance_and_wildcards_are_explicit() public {
        vm.deal(address(acct), 1 ether);
        vm.startPrank(alice);
        acct.setModulePermission(runtime, bob, acct.NO_SELECTOR(), uint64(block.timestamp + 1 days));
        acct.setModuleEthAllowance(runtime, 0.1 ether);
        vm.stopPrank();
        vm.prank(runtime); acct.executeFromModule(bob, 0.1 ether, "");
        assertEq(bob.balance, 0.1 ether);
        vm.prank(runtime);
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.EthAllowanceExceeded.selector, runtime, 1, 0));
        acct.executeFromModule(bob, 1, "");

        assertFalse(acct.isModulePermitted(runtime, address(erc20), erc20.transfer.selector));
        address anyTarget = acct.ANY_TARGET();
        bytes4 anySelector = acct.ANY_SELECTOR();
        vm.prank(alice); acct.setModulePermission(runtime, anyTarget, anySelector, uint64(block.timestamp + 1 days));
        assertTrue(acct.isModulePermitted(runtime, address(erc20), erc20.transfer.selector));
    }

    function test_a_module_cannot_call_the_account_itself() public {
        address anyTarget = acct.ANY_TARGET();
        bytes4 anySelector = acct.ANY_SELECTOR();
        vm.prank(alice); acct.setModulePermission(runtime, anyTarget, anySelector, uint64(block.timestamp + 1 days));
        vm.prank(runtime);
        vm.expectRevert(iNFTAccount.SelfCall.selector);
        acct.executeFromModule(address(acct), 0, abi.encodeCall(acct.setModuleEthAllowance, (runtime, 1 ether)));
    }

    // ───────────── handlers ─────────────

    function test_handlers_extend_the_account_read_only() public {
        GreetingHandler greeting = new GreetingHandler();
        WritingHandler writing = new WritingHandler();
        vm.startPrank(alice);
        acct.setHandler(GreetingHandler.greet.selector, address(greeting));
        acct.setHandler(WritingHandler.bump.selector, address(writing));
        acct.declareInterface(0x12345678, true);
        vm.stopPrank();

        assertEq(GreetingHandler(address(acct)).greet(), "hello from the agent");
        assertTrue(acct.supportsInterface(0x12345678));
        vm.expectRevert();
        WritingHandler(address(acct)).bump();
        vm.expectRevert(abi.encodeWithSelector(iNFTAccount.NoHandler.selector, bytes4(keccak256("nothing()"))));
        (bool ok,) = address(acct).call(abi.encodeWithSignature("nothing()"));
        ok;
    }

    // ───────────── evolution ─────────────

    function test_a_sealed_agent_evolves_with_the_oracle() public {
        uint256 mem = _memory(address(acct), keccak256("dataset-cid-2"));
        iNFTEvolution.Evolution memory e = _evolution(keccak256("v1"), keccak256("key-v1"), mem);
        assertEq(_evolveSigned(alice, sealedId, e), 1);

        (uint256 v, bytes32 root,, bytes32 key, bool keyCurrent) = evo.current(sealedId);
        assertEq(v, 1); assertEq(root, keccak256("v1")); assertEq(key, keccak256("key-v1")); assertTrue(keyCurrent);
        iNFTEvolution.Version memory got = evo.versionAt(sealedId, 1);
        assertEq(got.thotRoot, keccak256("dataset-cid-2"));
        assertEq(got.evolvedBy, alice);
        assertEq(nft.getPayload(sealedId).contentRoot, keccak256("genesis-sealed"), "the genesis identity never moves");
    }

    function test_genesis_is_version_zero() public view {
        (uint256 v, bytes32 root,,, bool keyCurrent) = evo.current(sealedId);
        assertEq(v, 0); assertEq(root, keccak256("genesis-sealed")); assertTrue(keyCurrent);
    }

    function test_an_open_agent_evolves_without_the_oracle_and_stays_open() public {
        iNFTEvolution.Evolution memory e = _evolution(keccak256("open-v1"), bytes32(0), 0);
        vm.prank(alice); evo.evolve(openId, e, 0, "");
        assertEq(evo.versionCount(openId), 1);
        e = _evolution(keccak256("open-v2"), keccak256("k"), 0);
        vm.prank(alice);
        vm.expectRevert(iNFTEvolution.OpenStaysOpen.selector);
        evo.evolve(openId, e, 0, "");
    }

    function test_intelligent_action_the_agent_evolves_itself() public {
        // The holder lets the agent's runtime call evolve through the agent's own account.
        vm.prank(alice); acct.setModulePermission(runtime, address(evo), evo.evolve.selector, uint64(block.timestamp + 1 days));
        uint256 mem = _memory(address(acct), keccak256("learned"));
        iNFTEvolution.Evolution memory e = _evolution(keccak256("self-v1"), keccak256("key-self"), mem);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(evo.evolveDigest(sealedId, alice, 1, e, 0, deadline));

        vm.prank(runtime);
        acct.executeFromModule(address(evo), 0, abi.encodeCall(evo.evolve, (sealedId, e, deadline, sig)));
        assertEq(evo.versionAt(sealedId, 1).evolvedBy, address(acct), "the agent's own account evolved it");
    }

    function test_evolution_refusals() public {
        uint256 deadline = 1_800_000_000 + 1 hours;   // a literal: via_ir would re-read block.timestamp after the warp
        iNFTEvolution.Evolution memory e = _evolution(keccak256("x"), keccak256("k"), 0);
        bytes memory sig = _sign(evo.evolveDigest(sealedId, alice, 1, e, 0, deadline));

        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.NotAuthorized.selector, bob));
        evo.evolve(sealedId, e, deadline, sig);

        vm.prank(alice);
        vm.expectRevert(iNFTEvolution.BadOracleSignature.selector);
        evo.evolve(sealedId, e, deadline, hex"0011");

        vm.warp(deadline + 1);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.Expired.selector, deadline));
        evo.evolve(sealedId, e, deadline, sig);
    }

    function test_a_signature_cannot_be_replayed() public {
        iNFTEvolution.Evolution memory e = _evolution(keccak256("r1"), keccak256("k"), 0);
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _sign(evo.evolveDigest(sealedId, alice, 1, e, 0, deadline));
        vm.prank(alice); evo.evolve(sealedId, e, deadline, sig);
        e.contentRoot = keccak256("r2");
        vm.prank(alice);
        vm.expectRevert(iNFTEvolution.BadOracleSignature.selector);
        evo.evolve(sealedId, e, deadline, sig);
    }

    function test_roots_are_never_reused() public {
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.RootAlreadyUsed.selector, keccak256("genesis-open")));
        evo.evolve(sealedId, _evolution(keccak256("genesis-open"), keccak256("k"), 0), 0, "");
        _evolveSigned(alice, sealedId, _evolution(keccak256("once"), keccak256("k"), 0));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.RootAlreadyUsed.selector, keccak256("once")));
        evo.evolve(openId, _evolution(keccak256("once"), bytes32(0), 0), 0, "");
    }

    function test_thot_must_be_held_by_the_agent() public {
        uint256 elsewhere = _memory(bob, keccak256("bobs-dataset"));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.ThotNotHeldByAgent.selector, elsewhere, bob, address(acct)));
        evo.evolve(sealedId, _evolution(keccak256("t"), keccak256("k"), elsewhere), 0, "");
    }

    function test_unset_oracle_means_no_sealed_evolution() public {
        vm.prank(admin); nft.setOracle(address(0));
        vm.prank(alice);
        vm.expectRevert(iNFTEvolution.OracleUnset.selector);
        evo.evolve(sealedId, _evolution(keccak256("u"), keccak256("k"), 0), block.timestamp + 1, "");
    }

    function test_the_inft_pause_applies() public {
        vm.prank(admin); nft.pause();
        vm.prank(alice);
        vm.expectRevert(iNFTEvolution.InftPaused.selector);
        evo.evolve(openId, _evolution(keccak256("p"), bytes32(0), 0), 0, "");
    }

    function test_after_a_transfer_the_new_holder_reseals() public {
        _evolveSigned(alice, sealedId, _evolution(keccak256("v1"), keccak256("key-alice"), 0));
        _sealedTransfer(sealedId, alice, bob);
        (,,,, bool keyCurrent) = evo.current(sealedId);
        assertFalse(keyCurrent, "the latest key is still sealed for alice");

        uint256 deadline = block.timestamp + 1 hours;
        bytes32 d = evo.resealDigest(sealedId, bob, 1, keccak256("v1"), keccak256("key-bob"), evo.nonces(sealedId), deadline);
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFTEvolution.NotAuthorized.selector, alice));
        evo.reseal(sealedId, keccak256("key-bob"), deadline, _sign(d));
        vm.prank(bob); evo.reseal(sealedId, keccak256("key-bob"), deadline, _sign(d));
        (,,, bytes32 key, bool nowCurrent) = evo.current(sealedId);
        assertEq(key, keccak256("key-bob")); assertTrue(nowCurrent);
    }

    function test_an_agent_owned_by_another_agent_is_evolved_through_it() public {
        // alice's sealed agent's account takes custody of the open agent; alice evolves it through the account.
        vm.prank(alice); nft.safeTransferFrom(alice, address(acct), openId);
        iNFTEvolution.Evolution memory e = _evolution(keccak256("nested"), bytes32(0), 0);
        vm.prank(alice);
        acct.execute(address(evo), 0, abi.encodeCall(evo.evolve, (openId, e, 0, "")), 0);
        assertEq(evo.versionAt(openId, 1).evolvedBy, address(acct));
    }
}
