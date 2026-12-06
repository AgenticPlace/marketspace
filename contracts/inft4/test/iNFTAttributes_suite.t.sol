// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v2} from "../src/THOT_v2.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";
import {dNFTEvolution} from "../src/dNFTEvolution.sol";

contract SelfOwnedCollection is Ownable {
    constructor() Ownable(msg.sender) {}
}

contract AdminTool is AccessControl {
    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }
}

contract OutsideBadge is ERC1155 {
    constructor() ERC1155("") {}

    function mint(address to, uint256 id, uint256 n) external {
        _mint(to, id, n, "");
    }
}

contract OutsideDnft is ERC721 {
    constructor() ERC721("dNFT", "DNFT") {}

    function mint(address to, uint256 id) external {
        _mint(to, id);
    }
}

/// iNFTAttributes against the real iNFT_7857, THOT_v2, ERC6551Registry, iNFTAccount and iNFTEvolution.
contract iNFTAttributesSuiteTest is Test {
    address internal admin = address(0xAD);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal pillar = address(0x9111A2);
    address internal runtime = address(0x2047);

    iNFT_7857 internal nft;
    THOT_v2 internal thot;
    ERC6551Registry internal registry;
    iNFTAccount internal impl;
    iNFTEvolution internal evo;
    iNFTAttributes internal attrs;
    dNFTEvolution internal dnft;
    iNFTAccount internal acct;
    uint256 internal id;

    iNFTAttributes.Kind internal constant VALUE = iNFTAttributes.Kind.Value;
    iNFTAttributes.Kind internal constant THOT = iNFTAttributes.Kind.Thot;
    iNFTAttributes.Kind internal constant OWNED = iNFTAttributes.Kind.Owned;
    iNFTAttributes.Kind internal constant VERSION = iNFTAttributes.Kind.Version;

    function setUp() public {
        vm.warp(1_800_000_000);
        nft = new iNFT_7857("mindX iNFT-7857", "MINFT", admin, admin, 500, vm.addr(0xA11CE0), admin, 0);
        thot = new THOT_v2("THOT", "THOT", admin);
        registry = new ERC6551Registry();
        impl = new iNFTAccount();
        evo = new iNFTEvolution(address(nft), address(thot), address(registry), address(impl));
        attrs = new iNFTAttributes(address(nft), address(thot), address(registry), address(impl), evo.ACCOUNT_SALT(), address(evo));
        dnft = new dNFTEvolution(address(nft), address(evo));
        vm.startPrank(admin);
        thot.grantRole(thot.PILLAR_ROLE(), pillar);
        id = nft.mintOpenAgent(alice, keccak256("genesis-open"), "0g://aristotle/genesis", bytes32(uint256(0xCCCC)), 2048, 8, "https://example.org/inft");
        vm.stopPrank();
        acct = iNFTAccount(payable(registry.createAccount(address(impl), bytes32(0), block.chainid, address(nft), id)));
    }

    function _memory(bytes32 root) internal returns (uint256 t) {
        vm.prank(pillar);
        t = thot.commit(address(acct), THOT_v2.Anchor({hash: root, kind: THOT_v2.Kind.DATASET, dim: 1024, bound: false,
            parentId: 0, runId: 0, provenance: keccak256(abi.encode("chat", root)), node: address(0xC0), locator: ""}));
    }

    function _evolve(bytes32 root, uint256 thotId) internal returns (uint256) {
        iNFTEvolution.Evolution memory e = iNFTEvolution.Evolution({contentRoot: root, storageURI: "0g://aristotle/v-next",
            sealedKeyHash: bytes32(0), thotTokenId: thotId, attestation: keccak256("tee")});
        vm.prank(alice);
        return evo.evolve(id, e, 0, "");
    }

    function test_the_registry_finds_the_same_account_as_the_suite() public view {
        assertEq(attrs.accountOf(id), address(acct));
        assertEq(attrs.accountOf(id), evo.accountOf(id));
    }

    function test_a_real_thot_and_the_version_grown_from_it() public {
        bytes32 root = keccak256("memory-1");
        uint256 t = _memory(root);
        uint256 v = _evolve(keccak256("intelligence-2"), t);
        vm.startPrank(alice);
        attrs.set(id, "memory", THOT, address(0), t, "");
        attrs.set(id, "learned-pricing", VERSION, address(0), v, "");
        vm.stopPrank();
        (bool counts,, bytes memory cur) = attrs.get(id, "memory");
        assertTrue(counts);
        assertEq(abi.decode(cur, (bytes32)), thot.rootOf(t));
        (counts,, cur) = attrs.get(id, "learned-pricing");
        (uint256 n, bool latest) = abi.decode(cur, (uint256, bool));
        assertTrue(counts);
        assertEq(n, 1);
        assertTrue(latest);
        _evolve(keccak256("intelligence-3"), t);
        (,, cur) = attrs.get(id, "learned-pricing");
        (, latest) = abi.decode(cur, (uint256, bool));
        assertFalse(latest);
        // the THOT leaves the account: the attribute stops counting, with nothing sent to the registry
        vm.prank(alice);
        acct.execute(address(thot), 0, abi.encodeWithSignature("transferFrom(address,address,uint256)", address(acct), bob, t), 0);
        assertFalse(attrs.has(id, "memory"));
    }

    function test_the_agent_names_a_contract_it_deployed_and_releasing_it_ends_the_attribute() public {
        vm.startPrank(alice);
        address collection = acct.deployContract(keccak256("dnft"), type(SelfOwnedCollection).creationCode, 0);
        // the account itself writes the attribute: the agent acting for itself
        acct.execute(address(attrs), 0, abi.encodeCall(attrs.set, (id, "dnft", OWNED, collection, 0, "")), 0);
        vm.stopPrank();
        (bool counts, iNFTAttributes.Attribute memory a,) = attrs.get(id, "dnft");
        assertTrue(counts);
        assertEq(a.setBy, address(acct));
        assertTrue(attrs.hasFromHolder(id, "dnft"));
        assertEq(uint8(acct.ownershipOf(collection)), uint8(iNFTAccount.OwnershipKind.OWNABLE));
        vm.prank(alice);
        acct.releaseContract(collection, bob);
        assertFalse(attrs.has(id, "dnft"));
    }

    function test_an_access_control_contract_counts_as_owned() public {
        AdminTool tool = new AdminTool(address(acct));
        vm.prank(alice);
        attrs.set(id, "tool", OWNED, address(tool), 0, "");
        assertTrue(attrs.has(id, "tool"));
        AdminTool notMine = new AdminTool(bob);
        vm.prank(alice);
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(id, "other", OWNED, address(notMine), 0, "");
    }

    function test_a_module_cannot_name_attributes_without_a_grant_and_can_with_one() public {
        bytes memory call = abi.encodeCall(attrs.set, (id, "note", VALUE, address(0), 0, bytes("by the runtime")));
        vm.prank(runtime);
        vm.expectRevert();
        acct.executeFromModule(address(attrs), 0, call);
        vm.prank(alice);
        acct.setModulePermission(runtime, address(attrs), attrs.set.selector, uint64(block.timestamp + 1 days));
        vm.prank(runtime);
        acct.executeFromModule(address(attrs), 0, call);
        assertTrue(attrs.has(id, "note"));
        vm.prank(runtime);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.set(id, "direct", VALUE, address(0), 0, "x"); // the runtime itself is nobody to the registry
    }

    function test_outside_tokens_held_by_the_real_account() public {
        OutsideBadge badge = new OutsideBadge();
        OutsideDnft dnft = new OutsideDnft();
        badge.mint(address(acct), 5, 1);
        dnft.mint(address(acct), 42);
        vm.startPrank(alice);
        attrs.set(id, "licence", iNFTAttributes.Kind.Token1155, address(badge), 5, "");
        attrs.set(id, "reputation", iNFTAttributes.Kind.Token721, address(dnft), 42, "");
        acct.execute(address(badge), 0, abi.encodeWithSignature("safeTransferFrom(address,address,uint256,uint256,bytes)", address(acct), bob, 5, 1, ""), 0);
        vm.stopPrank();
        assertFalse(attrs.has(id, "licence"));
        assertTrue(attrs.has(id, "reputation"));
    }

    function test_everything_follows_the_inft_when_it_is_sold() public {
        uint256 t = _memory(keccak256("memory-1"));
        vm.startPrank(alice);
        address collection = acct.deployContract(keccak256("dnft"), type(SelfOwnedCollection).creationCode, 0);
        attrs.set(id, "memory", THOT, address(0), t, "");
        attrs.set(id, "dnft", OWNED, collection, 0, "");
        attrs.set(id, "ens", VALUE, address(0), 0, bytes("agent8004.bankon.eth"));
        nft.safeTransferFrom(alice, bob, id);
        vm.stopPrank();
        assertEq(acct.owner(), bob);
        assertTrue(attrs.has(id, "memory"));
        assertTrue(attrs.has(id, "dnft"));
        assertTrue(attrs.has(id, "ens"));
        assertFalse(attrs.hasFromHolder(id, "ens")); // set by the seller: a reader can tell
        vm.prank(alice);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.set(id, "ens", VALUE, address(0), 0, bytes("mine.eth"));
        vm.prank(bob);
        attrs.set(id, "ens", VALUE, address(0), 0, bytes("bob.bankon.eth"));
        assertTrue(attrs.hasFromHolder(id, "ens"));
    }

    function _json(uint256 tokenId) internal view returns (string memory) {
        bytes memory uri = bytes(dnft.tokenURI(tokenId));
        bytes memory b64 = new bytes(uri.length - 29);
        for (uint256 i; i < b64.length; ++i) b64[i] = uri[i + 29];
        return string(_b64decode(b64));
    }

    function _b64val(bytes1 ch) private pure returns (uint8) {
        uint8 x = uint8(ch);
        if (x >= 65 && x <= 90) return x - 65;
        if (x >= 97 && x <= 122) return x - 71;
        if (x >= 48 && x <= 57) return x + 4;
        return x == 43 ? 62 : 63;
    }

    function _b64decode(bytes memory d) private pure returns (bytes memory out) {
        uint256 pad = d.length > 1 && d[d.length - 1] == "=" ? (d[d.length - 2] == "=" ? 2 : 1) : 0;
        out = new bytes(d.length / 4 * 3 - pad);
        uint256 n;
        for (uint256 i; i + 3 < d.length; i += 4) {
            uint256 w = (uint256(_b64val(d[i])) << 18) | (uint256(_b64val(d[i + 1])) << 12)
                | (d[i + 2] == "=" ? 0 : uint256(_b64val(d[i + 2])) << 6) | (d[i + 3] == "=" ? 0 : uint256(_b64val(d[i + 3])));
            if (n < out.length) out[n++] = bytes1(uint8(w >> 16));
            if (n < out.length) out[n++] = bytes1(uint8(w >> 8));
            if (n < out.length) out[n++] = bytes1(uint8(w));
        }
    }

    function _has(string memory hay, string memory needle) internal pure returns (bool) {
        bytes memory h = bytes(hay);
        bytes memory n = bytes(needle);
        if (n.length > h.length) return false;
        for (uint256 i; i <= h.length - n.length; ++i) {
            bool ok = true;
            for (uint256 j; j < n.length; ++j) {
                if (h[i + j] != n[j]) {
                    ok = false;
                    break;
                }
            }
            if (ok) return true;
        }
        return false;
    }

    function test_the_evolution_dnft_changes_as_the_agent_evolves_and_is_an_attribute() public {
        vm.prank(bob); // anyone may mint it; it always goes to the iNFT's own account
        dnft.mint(id);
        assertEq(dnft.ownerOf(id), address(acct));
        assertTrue(dnft.locked(id));
        assertTrue(_has(_json(id), '"trait_type":"version","display_type":"number","value":0'));
        string memory genesis = dnft.tokenURI(id);
        _evolve(keccak256("intelligence-2"), 0);
        assertTrue(_has(_json(id), '"trait_type":"version","display_type":"number","value":1'));
        assertTrue(keccak256(bytes(dnft.tokenURI(id))) != keccak256(bytes(genesis)));
        assertEq(dnft.versionOf(id), 1);
        vm.prank(alice);
        attrs.set(id, "evolution", iNFTAttributes.Kind.Token721, address(dnft), id, "");
        assertTrue(attrs.has(id, "evolution"));
        // sold: the account still holds the dNFT, so the buyer holds the agent's history
        vm.prank(alice);
        nft.safeTransferFrom(alice, bob, id);
        assertTrue(attrs.has(id, "evolution"));
        assertEq(dnft.ownerOf(id), address(acct));
    }

    function test_the_evolution_dnft_cannot_leave_the_account_or_be_minted_twice() public {
        dnft.mint(id);
        vm.expectRevert();
        dnft.mint(id);
        vm.prank(alice);
        vm.expectRevert(dNFTEvolution.Bound.selector);
        acct.execute(address(dnft), 0, abi.encodeWithSignature("transferFrom(address,address,uint256)", address(acct), bob, id), 0);
        vm.expectRevert();
        dnft.mint(999); // no such iNFT
        vm.expectRevert();
        dnft.tokenURI(999);
        assertTrue(dnft.supportsInterface(0x49064906));
        assertTrue(dnft.supportsInterface(0xb45a3c0e));
    }

    function test_a_storage_address_cannot_break_the_dnft_metadata() public {
        dnft.mint(id);
        iNFTEvolution.Evolution memory e = iNFTEvolution.Evolution({contentRoot: keccak256("x"), storageURI: 'a"},{"trait_type":"version","value":"999\\',
            sealedKeyHash: bytes32(0), thotTokenId: 0, attestation: bytes32(0)});
        vm.prank(alice);
        evo.evolve(id, e, 0, "");
        string memory j = _json(id);
        assertTrue(_has(j, 'a\\"},{\\"trait_type\\"'));
        assertFalse(_has(j, '"storage","value":"a"}'));
    }

    function test_owned_refuses_the_suite_itself() public {
        vm.startPrank(alice);
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(id, "x", OWNED, address(nft), 0, "");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(id, "x", OWNED, address(acct), 0, "");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(id, "x", OWNED, address(attrs), 0, "");
        vm.stopPrank();
    }

    function test_naming_attributes_changes_nothing_in_the_inft_or_its_account() public {
        iNFT_7857.IntelligencePayload memory before = nft.getPayload(id);
        string memory uri = nft.tokenURI(id);
        uint256 state = acct.state();
        uint256 versions = evo.versionCount(id);
        uint256 t = _memory(keccak256("memory-1"));
        vm.startPrank(alice);
        attrs.set(id, "memory", THOT, address(0), t, "");
        attrs.set(id, "ens", VALUE, address(0), 0, bytes("agent8004.bankon.eth"));
        attrs.clear(id, "ens");
        vm.stopPrank();
        iNFT_7857.IntelligencePayload memory afterwards = nft.getPayload(id);
        assertEq(keccak256(abi.encode(before)), keccak256(abi.encode(afterwards)));
        assertEq(nft.tokenURI(id), uri);
        assertEq(nft.ownerOf(id), alice);
        assertEq(acct.state(), state);
        assertEq(evo.versionCount(id), versions);
    }

    function testFuzz_only_the_holder_side_can_write(address who, string calldata key) public {
        vm.assume(who != alice && who != address(acct) && who != address(0));
        vm.assume(bytes(key).length > 0 && bytes(key).length <= 64);
        vm.prank(who);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.set(id, key, VALUE, address(0), 0, "x");
        vm.prank(alice);
        attrs.set(id, key, VALUE, address(0), 0, "x");
        vm.prank(who);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.clear(id, key);
        assertTrue(attrs.has(id, key));
    }
}
