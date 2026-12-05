// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {Create3d} from "../src/Create3d.sol";

contract Plain {
    uint256 public x;
    constructor(uint256 x_) payable { x = x_; }
}

contract RevertsInConstructor {
    constructor() payable { revert("no"); }
}

/// What the published artifact is, and the properties of Create3d.sol that Create3d.t.sol leaves untested.
///
/// The factory sits at one address on every chain because it was placed through Nick's CREATE2 proxy from
/// the creation code in ../artifacts/create3d/Create3d.json. That address depends on every byte of the
/// creation code, including the compiler's metadata hash, so the artifact is the thing deployed and a fresh
/// compile of src/Create3d.sol is not. These tests hold the artifact to the recorded address and runtime
/// hash, and hold the source to the artifact up to the metadata hash.
contract Create3dCanonicalTest is Test {
    address internal constant NICK_CREATE2 = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address internal constant CANONICAL = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    bytes32 internal constant FACTORY_SALT = keccak256("deltaverse.create3d.v1");
    bytes32 internal constant RUNTIME_HASH = 0xf037271d4209e2a2207589c8f7029da6ef29a4c7f833190d4d936e91d3f663a7;
    bytes internal constant PROXY_INITCODE = hex"67363d3d37363d34f03d5260086018f3";
    /// solc appends CBOR metadata to the runtime: 51 bytes of data and a 2-byte length. The 32-byte IPFS
    /// hash inside it is the only part that differs between two compiles of the same code.
    uint256 internal constant METADATA_TAIL = 53;

    event Deployed(address indexed deployer, bytes32 indexed salt, address deployed);

    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function _artifact() internal view returns (bytes memory) {
        return vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
    }

    function _fromArtifact() internal returns (Create3d c3) {
        bytes memory init = _artifact();
        address at;
        assembly {
            at := create(0, add(init, 0x20), mload(init))
        }
        require(at != address(0), "artifact did not deploy");
        c3 = Create3d(at);
    }

    function _strip(bytes memory code) internal pure returns (bytes32) {
        uint256 n = code.length - METADATA_TAIL;
        bytes32 h;
        assembly {
            h := keccak256(add(code, 0x20), n)
        }
        return h;
    }

    // ------------------------------------------------------------------ the artifact

    function test_Artifact_landsAtTheCanonicalAddressThroughNicksProxy() public view {
        address lands = address(uint160(uint256(keccak256(
            abi.encodePacked(bytes1(0xff), NICK_CREATE2, FACTORY_SALT, keccak256(_artifact()))
        ))));
        assertEq(lands, CANONICAL);
    }

    function test_Artifact_runtimeHasTheRecordedHash() public {
        assertEq(address(_fromArtifact()).codehash, RUNTIME_HASH);
    }

    /// src/Create3d.sol compiled by this project is the artifact's code: the two runtimes are equal byte for
    /// byte before the metadata, and the same length. Their full hashes differ, which is why a recompile
    /// must never be used to place the factory.
    function test_Source_isTheArtifactUpToTheMetadataHash() public {
        bytes memory published = address(_fromArtifact()).code;
        bytes memory compiled = address(new Create3d()).code;
        assertEq(compiled.length, published.length, "same length");
        assertEq(_strip(compiled), _strip(published), "same code before the metadata");
    }

    function test_Artifact_behavesAsTheSource() public {
        Create3d c3 = _fromArtifact();
        bytes32 salt = keccak256("artifact");
        address predicted = c3.addressOf(alice, salt);
        vm.prank(alice);
        address at = c3.deploy(salt, abi.encodePacked(type(Plain).creationCode, abi.encode(uint256(9))));
        assertEq(at, predicted);
        assertEq(Plain(at).x(), 9);
        assertTrue(c3.isDeployed(alice, salt));
    }

    // ------------------------------------------------------------------ the address formula

    /// addressOf is CREATE2 of the fixed proxy at keccak256(deployer ++ salt), then CREATE from that proxy
    /// at nonce 1. Computed here independently of the contract's own arithmetic.
    function testFuzz_AddressOf_matchesTheStatedFormula(address deployer, bytes32 salt) public {
        Create3d c3 = new Create3d();
        bytes32 ns = keccak256(abi.encodePacked(deployer, salt));
        address proxy = address(uint160(uint256(keccak256(
            abi.encodePacked(bytes1(0xff), address(c3), ns, keccak256(PROXY_INITCODE))
        ))));
        assertEq(c3.addressOf(deployer, salt), vm.computeCreateAddress(proxy, 1));
    }

    /// The address is a function of the factory too: two factories give two addresses for one
    /// (deployer, salt). One address on every chain therefore needs the factory at one address on every chain.
    function test_AddressOf_dependsOnTheFactoryAddress() public {
        Create3d a = new Create3d();
        Create3d b = new Create3d();
        bytes32 salt = keccak256("s");
        assertTrue(a.addressOf(alice, salt) != b.addressOf(alice, salt));
    }

    function test_AddressOf_differsBySalt() public {
        Create3d c3 = new Create3d();
        assertTrue(c3.addressOf(alice, keccak256("one")) != c3.addressOf(alice, keccak256("two")));
    }

    /// One deployer and one salt, two different contracts, each deployed through the factory at the same
    /// address: the same target address. The state is rolled back between the two deploys, which stands in
    /// for a second chain that has the factory at that address.
    function test_SameFactoryAddress_sameTarget_whateverTheCode() public {
        Create3d c3 = new Create3d();
        bytes32 salt = keccak256("x");
        uint256 snap = vm.snapshotState();
        vm.prank(alice);
        address first = c3.deploy(salt, abi.encodePacked(type(Plain).creationCode, abi.encode(uint256(1))));
        bytes32 firstCode = first.codehash;
        vm.revertToState(snap);
        vm.prank(alice);
        address second = c3.deploy(salt, abi.encodePacked(type(Create3d).creationCode));
        assertEq(second, first, "same address");
        assertTrue(second.codehash != firstCode, "different code");
    }

    // ------------------------------------------------------------------ deploy

    function test_Deploy_emitsDeployed() public {
        Create3d c3 = new Create3d();
        bytes32 salt = keccak256("e");
        address predicted = c3.addressOf(alice, salt);
        vm.expectEmit(true, true, false, true, address(c3));
        emit Deployed(alice, salt, predicted);
        vm.prank(alice);
        c3.deploy(salt, abi.encodePacked(type(Plain).creationCode, abi.encode(uint256(1))));
    }

    function test_Deploy_revertsInitFailed_whenTheConstructorReverts() public {
        Create3d c3 = new Create3d();
        vm.prank(alice);
        vm.expectRevert(Create3d.InitFailed.selector);
        c3.deploy(keccak256("r"), type(RevertsInConstructor).creationCode);
    }

    function test_Deploy_revertsInitFailed_onEmptyCreationCode() public {
        Create3d c3 = new Create3d();
        vm.prank(alice);
        vm.expectRevert(Create3d.InitFailed.selector);
        c3.deploy(keccak256("empty"), "");
    }

    /// A failed deploy reverts as a whole: the value comes back, the factory holds nothing, and the salt
    /// is still free for a second attempt at the same address.
    function test_Deploy_failureKeepsNoValueAndDoesNotSpendTheSalt() public {
        Create3d c3 = new Create3d();
        bytes32 salt = keccak256("retry");
        address predicted = c3.addressOf(alice, salt);
        vm.deal(alice, 1 ether);

        vm.prank(alice);
        vm.expectRevert(Create3d.InitFailed.selector);
        c3.deploy{value: 1 ether}(salt, type(RevertsInConstructor).creationCode);
        assertEq(alice.balance, 1 ether);
        assertEq(address(c3).balance, 0);
        assertFalse(c3.isDeployed(alice, salt));

        vm.prank(alice);
        address at = c3.deploy{value: 1 ether}(salt, abi.encodePacked(type(Plain).creationCode, abi.encode(uint256(2))));
        assertEq(at, predicted);
        assertEq(at.balance, 1 ether);
        assertEq(address(c3).balance, 0, "the factory keeps nothing");
    }

    /// Salts are namespaced by msg.sender: bob cannot take the address alice's salt predicts.
    function test_Deploy_anotherSenderCannotOccupyTheAddress() public {
        Create3d c3 = new Create3d();
        bytes32 salt = keccak256("mine");
        address alices = c3.addressOf(alice, salt);
        vm.prank(bob);
        address bobs = c3.deploy(salt, abi.encodePacked(type(Plain).creationCode, abi.encode(uint256(1))));
        assertTrue(bobs != alices);
        assertEq(alices.code.length, 0);
        assertFalse(c3.isDeployed(alice, salt));
    }
}
