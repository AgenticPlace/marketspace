// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// Watch: the Drawbridge's own LayerZero verifier (new work, 2026-12-08). Unit tests against stand-in libraries.
import {Test} from "forge-std/Test.sol";
import {Watch} from "../src/watch.sol";

contract LibStub {
    mapping(address => uint256) public fees;
    mapping(bytes32 => mapping(bytes32 => mapping(address => uint64))) public seen; // confirmations + 1

    function send(Watch w, Watch.AssignJobParam calldata p) external payable returns (uint256 fee) {
        fee = w.assignJob(p, "");
        fees[address(w)] += fee;
    }

    function withdrawFee(address to, uint256 amount) external {
        fees[msg.sender] -= amount;
        (bool ok,) = to.call{value: amount}("");
        require(ok);
    }

    function verify(bytes calldata h, bytes32 p, uint64 c) external {
        seen[keccak256(h)][p][msg.sender] = c + 1;
    }
}

contract WatchTest is Test {
    Watch w;
    LibStub lib;
    address owner = address(0xA11CE);
    address client = address(0xD0);
    address purse = address(0xCAFE);
    uint256[3] keys = [uint256(0xA1), 0xB2, 0xC3];
    address[] ws;
    bytes32 constant PAYLOAD = keccak256("payload");

    function setUp() public {
        lib = new LibStub();
        vm.deal(address(lib), 1 ether);
        w = new Watch(owner, address(lib), address(lib), client, purse, 1 ether);
        for (uint256 i; i < 3; ++i) {
            ws.push(vm.addr(keys[i]));
        }
        vm.startPrank(owner);
        w.setWatchers(ws, 2);
        w.setFee(30184, 1000);
        vm.stopPrank();
    }

    function header(address from, address to) internal pure returns (bytes memory) {
        return abi.encodePacked(
            uint8(1),
            uint64(7),
            uint32(30316),
            bytes32(uint256(uint160(from))),
            uint32(30184),
            bytes32(uint256(uint160(to)))
        );
    }

    function sign(uint256 k, bytes32 d) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(k, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", d)));
        return abi.encodePacked(r, s, v);
    }

    /// two signatures over the digest, in ascending order of signer
    function sigs(bytes32 d, uint256 a, uint256 b) internal view returns (bytes[] memory out) {
        out = new bytes[](2);
        (uint256 lo, uint256 hi) = vm.addr(keys[a]) < vm.addr(keys[b]) ? (a, b) : (b, a);
        out[0] = sign(keys[lo], d);
        out[1] = sign(keys[hi], d);
    }

    function test_attest_withQuorum_recordsTheWatchAsVerifier() public {
        bytes memory h = header(client, client);
        w.attest(h, PAYLOAD, 20, sigs(w.digest(h, PAYLOAD, 20), 0, 2));
        assertEq(lib.seen(keccak256(h), PAYLOAD, address(w)), 21);
    }

    function test_attest_refuses_tooFew_strangers_repeats_andWrongOrder() public {
        bytes memory h = header(client, client);
        bytes32 d = w.digest(h, PAYLOAD, 20);
        bytes[] memory one = new bytes[](1);
        one[0] = sign(keys[0], d);
        vm.expectRevert(abi.encodeWithSelector(Watch.TooFewSignatures.selector, 1, 2));
        w.attest(h, PAYLOAD, 20, one);
        bytes[] memory s = sigs(d, 0, 1);
        (s[0], s[1]) = (s[1], s[0]);
        vm.expectRevert(); // out of order
        w.attest(h, PAYLOAD, 20, s);
        s[1] = s[0];
        vm.expectRevert(); // the same watcher twice
        w.attest(h, PAYLOAD, 20, s);
        s = sigs(d, 0, 1);
        s[0] = sign(0xDEAD, d);
        vm.expectRevert(); // not a watcher
        w.attest(h, PAYLOAD, 20, s);
    }

    function test_attest_signaturesBindPayloadConfirmationsChainAndContract() public {
        bytes memory h = header(client, client);
        bytes[] memory s = sigs(w.digest(h, PAYLOAD, 20), 0, 1);
        vm.expectRevert();
        w.attest(h, keccak256("other"), 20, s);
        vm.expectRevert();
        w.attest(h, PAYLOAD, 21, s);
        vm.chainId(999);
        vm.expectRevert();
        w.attest(h, PAYLOAD, 20, s);
        vm.chainId(31337);
        Watch w2 = new Watch(owner, address(lib), address(lib), client, purse, 1 ether);
        vm.prank(owner);
        w2.setWatchers(ws, 2);
        vm.expectRevert();
        w2.attest(h, PAYLOAD, 20, s);
    }

    function test_attest_onlyBetweenTheBridgeAndItsPeer() public {
        bytes memory h = header(address(0xBAD), client);
        bytes[] memory s = sigs(w.digest(h, PAYLOAD, 20), 0, 1);
        vm.expectRevert(abi.encodeWithSelector(Watch.NotClient.selector, address(0xBAD)));
        w.attest(h, PAYLOAD, 20, s);
        h = header(client, address(0xBAD));
        s = sigs(w.digest(h, PAYLOAD, 20), 0, 1);
        vm.expectRevert(abi.encodeWithSelector(Watch.NotClient.selector, address(0xBAD)));
        w.attest(h, PAYLOAD, 20, s);
        vm.expectRevert(Watch.BadHeader.selector);
        w.attest(hex"01", PAYLOAD, 20, s);
    }

    function test_attest_refusesAMalleatedSignature() public {
        bytes memory h = header(client, client);
        bytes32 d = w.digest(h, PAYLOAD, 20);
        bytes[] memory s = sigs(d, 0, 1);
        uint256 lo = vm.addr(keys[0]) < vm.addr(keys[1]) ? 0 : 1;
        (uint8 y, bytes32 r, bytes32 v) =
            vm.sign(keys[lo], keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", d)));
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        s[0] = abi.encodePacked(r, bytes32(n - uint256(v)), y == 27 ? uint8(28) : uint8(27)); // the same signer, the other form
        vm.expectRevert(Watch.BadSignature.selector);
        w.attest(h, PAYLOAD, 20, s);
    }

    function test_fee_onlyForTheBridge_onlySendLibAssigns_collectPays() public {
        assertEq(w.getFee(30184, 20, client, ""), 1000);
        vm.expectRevert(abi.encodeWithSelector(Watch.NotClient.selector, address(this)));
        w.getFee(30184, 20, address(this), "");
        vm.expectRevert(abi.encodeWithSelector(Watch.NotServed.selector, uint32(5)));
        w.getFee(5, 20, client, "");
        Watch.AssignJobParam memory p = Watch.AssignJobParam(30184, header(client, client), PAYLOAD, 20, client);
        vm.expectRevert(Watch.NotSendLib.selector);
        w.assignJob(p, "");
        assertEq(lib.send(w, p), 1000);
        assertEq(w.collect(), 1000);
        assertEq(purse.balance, 1000);
    }

    function test_owner_setsWatchersQuorumAndFee_withinBounds() public {
        vm.expectRevert();
        w.setWatchers(ws, 1); // not the owner
        vm.startPrank(owner);
        vm.expectRevert(Watch.BadQuorum.selector);
        w.setWatchers(ws, 4);
        vm.expectRevert(Watch.BadQuorum.selector);
        w.setWatchers(ws, 0);
        vm.expectRevert(abi.encodeWithSelector(Watch.FeeAboveMax.selector, 2 ether, 1 ether));
        w.setFee(30184, 2 ether);
        address[] memory two = new address[](2);
        (two[0], two[1]) = (ws[0], ws[0]);
        vm.expectRevert(); // listed twice
        w.setWatchers(two, 1);
        two[1] = ws[1];
        w.setWatchers(two, 2);
        vm.stopPrank();
        assertEq(w.watchers().length, 2);
        assertFalse(w.isWatcher(ws[2])); // the removed watcher no longer counts
        bytes memory h = header(client, client);
        bytes[] memory s = sigs(w.digest(h, PAYLOAD, 20), 0, 2);
        vm.expectRevert();
        w.attest(h, PAYLOAD, 20, s);
    }

    function test_noWatchers_noAttestation() public {
        Watch w2 = new Watch(owner, address(lib), address(lib), client, purse, 1 ether);
        vm.expectRevert(Watch.BadQuorum.selector);
        w2.attest(header(client, client), PAYLOAD, 20, new bytes[](0));
    }
}
