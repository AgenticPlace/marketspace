// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";

contract Mock721 {
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;
    mapping(uint256 => bytes32) public rootOf;

    function mint(address to, uint256 id) external {
        ownerOf[id] = to;
        rootOf[id] = keccak256(abi.encode("root", id));
    }

    function approve(address who, uint256 id) external {
        getApproved[id] = who;
    }

    function setApprovalForAll(address holder, address op, bool ok) external {
        isApprovedForAll[holder][op] = ok;
    }
}

contract Mock1155 {
    mapping(address => mapping(uint256 => uint256)) public balanceOf;

    function mint(address to, uint256 id, uint256 n) external {
        balanceOf[to][id] = n;
    }
}

contract MockOwned {
    address public owner;
    mapping(bytes32 => mapping(address => bool)) public hasRole;

    function setOwner(address o) external {
        owner = o;
    }

    function setAdmin(address a, bool on) external {
        hasRole[bytes32(0)][a] = on;
    }
}

contract MockEvolution {
    mapping(uint256 => uint256) public versionCount;

    function evolve(uint256 tokenId) external {
        ++versionCount[tokenId];
    }
}

/// A contract that answers every call by burning gas and returning a huge blob.
contract Hostile {
    fallback() external {
        assembly {
            return(0, 0x100000)
        }
    }
}

contract OldThot {
    mapping(uint256 => address) public ownerOf;

    function mint(address to, uint256 id) external {
        ownerOf[id] = to;
    }
}

contract MockRegistry {
    function account(address, bytes32, uint256, address, uint256 tokenId) external pure returns (address) {
        return address(uint160(0xACC0000 + tokenId));
    }
}

contract iNFTAttributesTest is Test {
    Mock721 inft = new Mock721();
    Mock721 thot = new Mock721();
    Mock721 dnft = new Mock721();
    Mock1155 badge = new Mock1155();
    MockEvolution evo = new MockEvolution();
    iNFTAttributes attrs;
    address holder = address(0xA11CE);
    address buyer = address(0xB0B);
    address stranger = address(0xBAD);
    address account;
    iNFTAttributes.Kind constant VALUE = iNFTAttributes.Kind.Value;
    iNFTAttributes.Kind constant THOT = iNFTAttributes.Kind.Thot;
    iNFTAttributes.Kind constant T721 = iNFTAttributes.Kind.Token721;
    iNFTAttributes.Kind constant T1155 = iNFTAttributes.Kind.Token1155;

    function setUp() public {
        attrs = new iNFTAttributes(address(inft), address(thot), address(new MockRegistry()), address(0x1), bytes32(0), address(evo));
        inft.mint(holder, 1);
        account = attrs.accountOf(1);
    }

    function test_value_set_read_replace_clear() public {
        vm.prank(holder);
        attrs.set(1, "ens", VALUE, address(0xdead), 9, bytes("agent8004.bankon.eth"));
        (bool counts, iNFTAttributes.Attribute memory a, bytes memory cur) = attrs.get(1, "ens");
        assertTrue(counts);
        assertEq(string(cur), "agent8004.bankon.eth");
        assertEq(a.source, address(0));
        assertEq(a.setBy, holder);
        vm.prank(holder);
        attrs.set(1, "ens", VALUE, address(0), 0, bytes("other.eth"));
        (,, cur) = attrs.get(1, "ens");
        assertEq(string(cur), "other.eth");
        assertEq(attrs.keysOf(1).length, 1);
        vm.prank(holder);
        attrs.clear(1, "ens");
        assertFalse(attrs.has(1, "ens"));
        assertEq(attrs.keysOf(1).length, 0);
    }

    function test_only_holder_operator_or_account() public {
        vm.prank(stranger);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.set(1, "k", VALUE, address(0), 0, "x");
        inft.approve(address(0xAA), 1);
        vm.prank(address(0xAA));
        attrs.set(1, "a", VALUE, address(0), 0, "x");
        inft.setApprovalForAll(holder, address(0xBB), true);
        vm.prank(address(0xBB));
        attrs.set(1, "b", VALUE, address(0), 0, "x");
        vm.prank(account);
        attrs.set(1, "c", VALUE, address(0), 0, "x");
        assertEq(attrs.keysOf(1).length, 3);
        vm.prank(stranger);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.clear(1, "a");
    }

    function test_thot_counts_only_while_the_account_holds_it() public {
        thot.mint(holder, 7);
        vm.prank(holder);
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "memory", THOT, address(0), 7, "");
        thot.mint(account, 7);
        vm.prank(holder);
        attrs.set(1, "memory", THOT, address(0xdead), 7, "");
        (bool counts, iNFTAttributes.Attribute memory a, bytes memory cur) = attrs.get(1, "memory");
        assertTrue(counts);
        assertEq(a.source, address(thot));
        assertEq(abi.decode(cur, (bytes32)), thot.rootOf(7));
        thot.mint(stranger, 7); // the THOT leaves the account
        assertFalse(attrs.has(1, "memory"));
        (counts,,) = attrs.get(1, "memory");
        assertFalse(counts);
    }

    function test_external_dnft_and_1155() public {
        dnft.mint(account, 42);
        badge.mint(account, 5, 1);
        vm.startPrank(holder);
        attrs.set(1, "reputation", T721, address(dnft), 42, "");
        attrs.set(1, "licence", T1155, address(badge), 5, "");
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "nope", T1155, address(badge), 6, "");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "eoa", T721, address(0x1234), 1, "");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "mixed", T721, address(dnft), 42, "x");
        vm.stopPrank();
        assertTrue(attrs.has(1, "reputation"));
        assertTrue(attrs.has(1, "licence"));
        (,, bytes memory cur) = attrs.get(1, "reputation");
        (address s, uint256 id) = abi.decode(cur, (address, uint256));
        assertEq(s, address(dnft));
        assertEq(id, 42);
        badge.mint(account, 5, 0);
        dnft.mint(stranger, 42);
        assertFalse(attrs.has(1, "reputation"));
        assertFalse(attrs.has(1, "licence"));
    }

    function test_attributes_follow_the_inft_and_show_who_set_them() public {
        thot.mint(account, 7);
        vm.startPrank(holder);
        attrs.set(1, "memory", THOT, address(0), 7, "");
        attrs.set(1, "note", VALUE, address(0), 0, "from the first holder");
        vm.stopPrank();
        inft.mint(buyer, 1); // sold: the account, and what it holds, go with the iNFT
        assertTrue(attrs.has(1, "memory"));
        assertTrue(attrs.has(1, "note"));
        assertFalse(attrs.hasFromHolder(1, "note"));
        vm.prank(holder);
        vm.expectRevert(iNFTAttributes.NotAuthorized.selector);
        attrs.set(1, "note", VALUE, address(0), 0, "x");
        vm.prank(buyer);
        attrs.set(1, "note", VALUE, address(0), 0, "from the buyer");
        assertTrue(attrs.hasFromHolder(1, "note"));
    }

    function test_owned_contract_counts_only_while_the_account_owns_it() public {
        MockOwned collection = new MockOwned();
        vm.startPrank(holder);
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "dnft", iNFTAttributes.Kind.Owned, address(collection), 0, "");
        vm.stopPrank();
        collection.setOwner(account);
        vm.prank(account); // the agent names what it owns, itself
        attrs.set(1, "dnft", iNFTAttributes.Kind.Owned, address(collection), 77, "");
        (bool counts, iNFTAttributes.Attribute memory a,) = attrs.get(1, "dnft");
        assertTrue(counts);
        assertEq(a.id, 0);
        inft.mint(buyer, 1); // sold: the owned contract goes with the iNFT's account
        assertTrue(attrs.has(1, "dnft"));
        collection.setOwner(stranger); // released
        assertFalse(attrs.has(1, "dnft"));
        collection.setAdmin(account, true); // AccessControl's default admin counts too
        assertTrue(attrs.has(1, "dnft"));
    }

    function test_owned_cannot_name_the_inft_the_account_or_the_registry() public {
        vm.startPrank(holder);
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "x", iNFTAttributes.Kind.Owned, address(inft), 0, "");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "x", iNFTAttributes.Kind.Owned, address(attrs), 0, "");
        vm.etch(account, hex"00");
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "x", iNFTAttributes.Kind.Owned, account, 0, "");
        vm.stopPrank();
    }

    function test_version_names_an_evolutionary_action() public {
        vm.startPrank(holder);
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "learned-pricing", iNFTAttributes.Kind.Version, address(0), 1, "");
        evo.evolve(1);
        attrs.set(1, "learned-pricing", iNFTAttributes.Kind.Version, address(0xdead), 1, "");
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "future", iNFTAttributes.Kind.Version, address(0), 2, "");
        vm.expectRevert(iNFTAttributes.NotHeld.selector);
        attrs.set(1, "zero", iNFTAttributes.Kind.Version, address(0), 0, "");
        vm.stopPrank();
        (bool counts, iNFTAttributes.Attribute memory a, bytes memory cur) = attrs.get(1, "learned-pricing");
        (uint256 v, bool latest) = abi.decode(cur, (uint256, bool));
        assertTrue(counts);
        assertEq(a.source, address(evo));
        assertEq(v, 1);
        assertTrue(latest);
        evo.evolve(1);
        (,, cur) = attrs.get(1, "learned-pricing");
        (, latest) = abi.decode(cur, (uint256, bool));
        assertFalse(latest);
        assertTrue(attrs.has(1, "learned-pricing"));
    }

    function test_versions_are_off_without_an_evolution_contract() public {
        iNFTAttributes plain = new iNFTAttributes(address(inft), address(thot), address(new MockRegistry()), address(0x1), bytes32(0), address(0));
        vm.prank(holder);
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        plain.set(1, "v", iNFTAttributes.Kind.Version, address(0), 1, "");
    }

    function test_a_hostile_contract_only_loses_its_own_attribute() public {
        MockOwned good = new MockOwned();
        good.setOwner(account);
        vm.startPrank(holder);
        attrs.set(1, "good", iNFTAttributes.Kind.Owned, address(good), 0, "");
        attrs.set(1, "note", VALUE, address(0), 0, "kept");
        vm.stopPrank();
        vm.etch(address(good), address(new Hostile()).code); // the owned contract turns hostile
        uint256 before = gasleft();
        assertFalse(attrs.has(1, "good"));
        assertLt(before - gasleft(), 400_000);
        assertTrue(attrs.has(1, "note"));
        assertEq(attrs.keysOf(1).length, 2);
        vm.prank(holder);
        attrs.clear(1, "good");
        assertEq(attrs.keysOf(1).length, 1);
    }

    function test_a_thot_contract_without_rootOf_still_counts_while_held() public {
        OldThot old = new OldThot();
        iNFTAttributes onV1 = new iNFTAttributes(address(inft), address(old), address(new MockRegistry()), address(0x1), bytes32(0), address(0));
        old.mint(onV1.accountOf(1), 3);
        vm.prank(holder);
        onV1.set(1, "memory", THOT, address(0), 3, "");
        (bool counts,, bytes memory cur) = onV1.get(1, "memory");
        assertTrue(counts);
        (address src, uint256 tid) = abi.decode(cur, (address, uint256));
        assertEq(src, address(old));
        assertEq(tid, 3);
        old.mint(stranger, 3);
        assertFalse(onV1.has(1, "memory"));
    }

    function test_limits_and_key_bookkeeping() public {
        vm.startPrank(holder);
        vm.expectRevert(iNFTAttributes.BadKey.selector);
        attrs.set(1, "", VALUE, address(0), 0, "x");
        vm.expectRevert(iNFTAttributes.BadKey.selector);
        attrs.set(1, string(new bytes(65)), VALUE, address(0), 0, "x");
        vm.expectRevert(iNFTAttributes.ValueTooLong.selector);
        attrs.set(1, "big", VALUE, address(0), 0, new bytes(1025));
        vm.expectRevert(iNFTAttributes.BadAttribute.selector);
        attrs.set(1, "none", iNFTAttributes.Kind.None, address(0), 0, "");
        attrs.set(1, "a", VALUE, address(0), 0, "1");
        attrs.set(1, "b", VALUE, address(0), 0, "2");
        attrs.set(1, "c", VALUE, address(0), 0, "3");
        attrs.clear(1, "a");
        string[] memory keys = attrs.keysOf(1);
        assertEq(keys.length, 2);
        assertEq(keys[0], "c");
        attrs.clear(1, "c");
        attrs.clear(1, "b");
        vm.expectRevert(iNFTAttributes.NoSuchAttribute.selector);
        attrs.clear(1, "b");
        vm.stopPrank();
        (bool counts,,) = attrs.get(1, "missing");
        assertFalse(counts);
    }
}
