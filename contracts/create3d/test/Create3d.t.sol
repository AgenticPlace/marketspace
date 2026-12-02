// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {Create3d} from "../src/Create3d.sol";

/// A token whose ADDRESS under CREATE2 would depend on its ctor arg — used to prove create3d makes
/// the address independent of that arg.
contract Tok {
    address public overlord;
    uint256 public supply;
    constructor(address overlord_, uint256 supply_) { overlord = overlord_; supply = supply_; }
}

/// Different bytecode entirely — to prove the address is independent of the code too.
contract Other {
    uint256 public x;
    constructor(uint256 x_) payable { x = x_; }
    receive() external payable {}
}

contract Create3dTest is Test {
    Create3d c3;
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");
    bytes32 constant SALT = keccak256("deltaverse.scientific.v1");

    function setUp() public { c3 = new Create3d(); }

    function _code(address ov, uint256 sup) internal pure returns (bytes memory) {
        return abi.encodePacked(type(Tok).creationCode, abi.encode(ov, sup));
    }

    // THE core property: same (deployer, salt) → same address, regardless of ctor args.
    function test_address_independent_of_ctor_args() public {
        address predicted = c3.addressOf(alice, SALT);

        vm.prank(alice);
        address a = c3.deploy(SALT, _code(address(0x1111), 111));
        assertEq(a, predicted, "deployed at predicted address");
        assertEq(Tok(a).overlord(), address(0x1111));

        // a DIFFERENT deployer with the SAME salt but DIFFERENT ctor args lands at a DIFFERENT
        // address (namespaced) — but critically, alice's address did not depend on her ctor args:
        // re-predict for alice is stable no matter what code she would have passed.
        assertEq(c3.addressOf(alice, SALT), predicted, "alice's address is ctor/code-independent");
    }

    // same salt, DIFFERENT bytecode (Other vs Tok) → still the deployer's one deterministic address.
    function test_address_independent_of_bytecode() public {
        bytes32 salt2 = keccak256("x");
        address predicted = c3.addressOf(bob, salt2);
        vm.prank(bob);
        address o = c3.deploy(salt2, abi.encodePacked(type(Other).creationCode, abi.encode(uint256(7))));
        assertEq(o, predicted);
        assertEq(Other(payable(o)).x(), 7);
    }

    // namespacing: same salt, different deployers → different addresses (no collision/griefing).
    function test_namespaced_by_deployer() public {
        assertTrue(c3.addressOf(alice, SALT) != c3.addressOf(bob, SALT), "different deployers, different addr");
    }

    // redeploy the same (deployer, salt) reverts — address is single-use per chain.
    function test_redeploy_reverts() public {
        vm.startPrank(alice);
        c3.deploy(SALT, _code(address(0x1), 1));
        vm.expectRevert(abi.encodeWithSelector(Create3d.AlreadyDeployed.selector, c3.addressOf(alice, SALT)));
        c3.deploy(SALT, _code(address(0x2), 2));
        vm.stopPrank();
    }

    // value is forwarded to a payable constructor.
    function test_forwards_value() public {
        bytes32 salt3 = keccak256("v");
        address predicted = c3.addressOf(alice, salt3);
        vm.deal(alice, 5 ether);
        vm.prank(alice);
        c3.deploy{value: 3 ether}(salt3, abi.encodePacked(type(Other).creationCode, abi.encode(uint256(0))));
        assertEq(predicted.balance, 3 ether, "ctor received the value");
    }

    // isDeployed reflects on-chain occupancy.
    function test_isDeployed() public {
        assertFalse(c3.isDeployed(alice, SALT));
        vm.prank(alice);
        c3.deploy(SALT, _code(address(0x1), 1));
        assertTrue(c3.isDeployed(alice, SALT));
    }

    // cross-chain intuition: with the SAME factory address, the SAME (deployer,salt) predicts the
    // SAME address — independent of chainid. addressOf is pure of block context, so this holds.
    function test_prediction_is_chain_independent() public {
        address p1 = c3.addressOf(alice, SALT);
        vm.chainId(137);
        assertEq(c3.addressOf(alice, SALT), p1, "same factory+deployer+salt = same address on any chain");
    }
}
