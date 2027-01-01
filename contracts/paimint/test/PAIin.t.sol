// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import {PaiMint} from "../src/PaiMint.sol";
import {PAIin} from "../src/PAIin.sol";

contract Pai6 {
    uint8 public constant decimals = 6;
    mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) { allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true; }
}
/// The digest and the rule of the bridge's PAIVerifier, with one seat on each bench. The real one is used in paiin/e2e.mjs.
contract Benches {
    address a; address b; constructor(address a_, address b_) { a = a_; b = b_; }
    function digest(address asker, bytes32 s) public view returns (bytes32) { return keccak256(abi.encode("PAI Verifier v1", block.chainid, address(this), asker, s)); }
    function verify(bytes32 s, bytes[] calldata first, bytes[] calldata second) external view {
        require(first.length == 1 && second.length == 1, "few"); bytes32 h = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest(msg.sender, s)));
        require(who(h, first[0]) == a && who(h, second[0]) == b, "bench");
    }
    function who(bytes32 h, bytes calldata g) private pure returns (address) { return ecrecover(h, uint8(g[64]), bytes32(g[:32]), bytes32(g[32:64])); }
}

contract PAIinTest is Test {
    Pai6 pai; PaiMint pm; Benches v; PAIin on;
    address overlord = address(0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169); address client = address(0xC11E); uint256 ka = 0xA1; uint256 kb = 0xB2;
    bytes32 constant TX = keccak256("tx one"); uint128 constant AR = 1e12; uint256 constant P = 2_060_000;

    function setUp() public {
        vm.warp(1_798_800_000); pai = new Pai6(); pm = new PaiMint(address(pai), overlord); v = new Benches(vm.addr(ka), vm.addr(kb));
        on = new PAIin(address(pm), address(v), overlord, keccak256("ar address")); pai.mint(address(on), 1000e6);
        vm.prank(overlord); on.setTerms(PAIin.Terms(AR, 100 * AR, 1e6, 4e6, 500e6));
    }
    function sig(uint256 k, bytes32 s) internal view returns (bytes[] memory o) { (uint8 vv, bytes32 r, bytes32 ss) = vm.sign(k, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", v.digest(address(on), s)))); o = new bytes[](1); o[0] = abi.encodePacked(r, ss, vv); }
    function go(bytes32 t, address who, uint256 w, uint256 p, uint64 q) internal returns (uint256) { bytes32 s = on.statement(t, who, w, p, q); bytes[] memory a = sig(ka, s); bytes[] memory b = sig(kb, s); return on.credit(t, who, w, p, q, a, b); }
    function refuse(bytes4 e, bytes32 t, address who, uint256 w, uint256 p, uint64 q) internal { bytes32 s = on.statement(t, who, w, p, q); bytes[] memory a = sig(ka, s); bytes[] memory b = sig(kb, s); vm.expectRevert(e); on.credit(t, who, w, p, q, a, b); }
    function t0() internal view returns (uint64) { return uint64(block.timestamp); }

    function test_credits_paimint_and_client_can_withdraw() public {
        assertEq(go(TX, client, AR, P, t0()), 2_060_000); assertEq(pm.balanceOf(client), 2_060_000); assertEq(pai.balanceOf(address(pm)), 2_060_000);
        assertEq(pai.allowance(address(on), address(pm)), 0); assertEq(on.credited(TX), 2_060_000);
        vm.startPrank(client); pm.askWithdraw(2_060_000); skip(1 days); pm.withdraw(); assertEq(pai.balanceOf(client), 2_060_000);
    }
    function test_once_only_even_with_another_price_or_payer() public {
        go(TX, client, AR, P, t0()); refuse(PAIin.AlreadyCredited.selector, TX, client, AR, P, t0()); refuse(PAIin.AlreadyCredited.selector, TX, address(0xBAD), AR, P + 1, t0());
    }
    function test_needs_both_benches_and_the_exact_words() public {
        uint64 q = t0(); bytes32 s = on.statement(TX, client, AR, P, q); bytes[] memory a = sig(ka, s); bytes[] memory b = sig(kb, s); bytes[] memory none = new bytes[](0);
        vm.expectRevert(); on.credit(TX, client, AR, P, q, a, none); vm.expectRevert(); on.credit(TX, client, AR, P, q, a, a); vm.expectRevert(); on.credit(TX, client, AR, P, q, b, a);
        vm.expectRevert(); on.credit(TX, address(0xBAD), AR, P, q, a, b); vm.expectRevert(); on.credit(TX, client, 2 * AR, P, q, a, b); vm.expectRevert(); on.credit(TX, client, AR, P + 1, q, a, b); vm.expectRevert(); on.credit(keccak256("x"), client, AR, P, q, a, b); vm.expectRevert(); on.credit(TX, client, AR, P, q - 1, a, b);
        on.credit(TX, client, AR, P, q, a, b);
    }
    function test_signatures_do_not_work_on_a_second_contract() public {
        PAIin two = new PAIin(address(pm), address(v), overlord, keccak256("ar address")); pai.mint(address(two), 1000e6); vm.prank(overlord); two.setTerms(PAIin.Terms(AR, 100 * AR, 1e6, 4e6, 500e6));
        bytes32 s = on.statement(TX, client, AR, P, t0()); bytes[] memory a = sig(ka, s); bytes[] memory b = sig(kb, s); vm.expectRevert(); two.credit(TX, client, AR, P, t0(), a, b);
    }
    function test_size_price_age() public {
        uint64 q = t0(); refuse(PAIin.OutsideSize.selector, TX, client, AR - 1, P, q); refuse(PAIin.OutsideSize.selector, TX, client, 100 * uint256(AR) + 1, P, q);
        refuse(PAIin.OutsidePrice.selector, TX, client, AR, 1e6 - 1, q); refuse(PAIin.OutsidePrice.selector, TX, client, AR, 4e6 + 1, q);
        refuse(PAIin.StaleQuote.selector, TX, client, AR, P, q + 1); refuse(PAIin.StaleQuote.selector, TX, client, AR, P, q - 3601); go(TX, client, AR, P, q - 3600);
    }
    function test_day_limit_then_next_day() public {
        go(TX, client, 100 * uint256(AR), 4e6, t0()); refuse(PAIin.DayLimit.selector, keccak256("2"), client, 51 * uint256(AR), 2e6, t0()); skip(1 days); go(keccak256("2"), client, 51 * uint256(AR), 2e6, t0());
    }
    function test_float_short_waits_and_is_not_used_up() public {
        vm.prank(overlord); on.takeFloat(1000e6); assertEq(pai.balanceOf(overlord), 1000e6); bytes32 s = on.statement(TX, client, AR, P, t0()); bytes[] memory a = sig(ka, s); bytes[] memory b = sig(kb, s);
        vm.expectRevert(abi.encodeWithSelector(PAIin.FloatShort.selector, 0, P)); on.credit(TX, client, AR, P, t0(), a, b); pai.mint(address(on), P); on.credit(TX, client, AR, P, t0(), a, b); assertEq(pm.balanceOf(client), P);
    }
    function test_only_overlord_and_pause_and_closed_until_set() public {
        PAIin.Terms memory t = PAIin.Terms(AR, AR, 1, 2, 3); vm.expectRevert(PAIin.NotOverlord.selector); on.setTerms(t); vm.expectRevert(PAIin.NotOverlord.selector); on.setPaused(true); vm.expectRevert(PAIin.NotOverlord.selector); on.takeFloat(1);
        vm.startPrank(overlord); on.setPaused(true); vm.stopPrank(); refuse(PAIin.IsPaused.selector, TX, client, AR, P, t0());
        vm.startPrank(overlord); on.setPaused(false); vm.expectRevert(PAIin.BadTerms.selector); on.setTerms(PAIin.Terms(2, 1, 1, 2, 3)); vm.expectRevert(PAIin.BadTerms.selector); on.setTerms(PAIin.Terms(1, 2, 0, 2, 3)); on.setTerms(PAIin.Terms(0, 0, 0, 0, 0)); vm.stopPrank();
        refuse(PAIin.OutsideSize.selector, TX, client, AR, P, t0());
    }
    function test_constructor_refuses_empty_addresses() public {
        vm.expectRevert(PAIin.BadAddress.selector); new PAIin(address(1234), address(v), overlord, TX); vm.expectRevert(PAIin.BadAddress.selector); new PAIin(address(pm), address(1234), overlord, TX); vm.expectRevert(PAIin.BadAddress.selector); new PAIin(address(pm), address(v), address(0), TX); vm.expectRevert(PAIin.BadAddress.selector); new PAIin(address(pm), address(v), overlord, 0);
    }
    function testFuzz_books_balance(uint96 w, uint32 p) public {
        uint256 ww = bound(w, AR, 100 * uint256(AR)); uint256 pp = bound(p, 1e6, 4e6); uint256 amt = go(TX, client, ww, pp, t0());
        assertEq(amt, ww * pp / 1e12); assertEq(pai.balanceOf(address(on)) + pai.balanceOf(address(pm)), 1000e6); assertEq(pm.balanceOf(client), amt); assertEq(on.creditedOn(block.timestamp / 1 days), amt);
    }
}
