// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import {PaiMint} from "../src/PaiMint.sol";
import {PAIin} from "../src/PAIin.sol";
import {Pai6} from "./PAIin.t.sol";

contract SaysNo { function isValidSignature(bytes32, bytes calldata) external pure returns (bytes4) { return 0; } }
contract Yes { function verify(bytes32, bytes[] calldata, bytes[] calldata) external pure {} }

/// Everything anyone can do, in any order, with four payers and two services.
contract Hand is Test {
    PaiMint public pm; PAIin public into; Pai6 public pai; address overlord; uint256[4] keys = [uint256(11), 12, 13, 14]; bytes32[2] svc = [bytes32("one"), bytes32("two")]; uint256 n; uint256 public taken;
    mapping(address => mapping(bytes32 => uint256)) signedTotal;
    constructor(PaiMint p, PAIin i, Pai6 t, address o) { pm = p; into = i; pai = t; overlord = o; }
    function who(uint256 i) public view returns (address) { return vm.addr(keys[i % 4]); }
    function deposit(uint256 i, uint256 a) external { a = bound(a, 1, 1e12); pai.mint(address(this), a); pai.approve(address(pm), a); pm.depositFor(who(i), a); }
    function payAr(uint256 i, uint256 w, uint256 p) external { w = bound(w, 1e12, 100e12); p = bound(p, 1e6, 4e6); bytes[] memory none; try into.credit(bytes32(++n), who(i), w, p, uint64(block.timestamp), none, none) {} catch {} }
    function settle(uint256 i, uint256 s, uint256 more) external { bytes32 v = svc[s % 2]; address p = who(i); uint256 t = signedTotal[p][v] += bound(more, 1, 1e10); (uint8 a, bytes32 r, bytes32 b) = vm.sign(keys[i % 4], pm.voucherHash(p, v, t)); try pm.settle(p, v, t, abi.encodePacked(r, b, a)) {} catch {} assertLe(pm.settled(p, v), t); }
    function leave(uint256 i, uint256 a, uint256 wait_) external { vm.startPrank(who(i)); pm.askWithdraw(bound(a, 1, 1e13)); skip(bound(wait_, 0, 2 days)); try pm.withdraw() {} catch {} vm.stopPrank(); }
    function collect(uint256 s) external { try pm.collect(svc[s % 2]) {} catch {} try pm.collectFees() {} catch {} }
    function float(uint256 a, bool take) external { a = bound(a, 1, 1e9); if (take) { vm.prank(overlord); try into.takeFloat(a) {} catch {} } else pai.mint(address(into), a); }
    function owed() external view returns (uint256 t) { for (uint256 i; i < 4; i++) t += pm.balanceOf(who(i)); t += pm.earned(svc[0]) + pm.earned(svc[1]) + pm.fees(); }
}

contract ReadyTest is Test {
    Pai6 pai; PaiMint pm; PAIin into; Hand h; address overlord = address(0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169);
    function setUp() public {
        vm.warp(1_798_800_000); pai = new Pai6(); pm = new PaiMint(address(pai), overlord); into = new PAIin(address(pm), address(new Yes()), overlord, bytes32("ar"));
        vm.startPrank(overlord); pm.setService("one", address(0xBEE1), true, "one"); pm.setService("two", address(0xBEE2), true, "two"); into.setTerms(PAIin.Terms(1e12, 100e12, 1e6, 4e6, 500e6)); vm.stopPrank();
        h = new Hand(pm, into, pai, overlord); targetContract(address(h));
    }
    /// PaiMint holds exactly what it owes, whatever has happened
    function invariant_paimint_holds_what_it_owes() public view { assertEq(pai.balanceOf(address(pm)), h.owed()); }
    /// PAIin never credits more than the day's limit, and never keeps an approval open
    function invariant_paiin_day_limit_and_no_open_approval() public view { assertLe(into.creditedOn(block.timestamp / 1 days), 500e6); assertEq(pai.allowance(address(into), address(pm)), 0); }

    /// An ordinary account that turns on account code after signing cannot use it to refuse its own voucher
    function test_account_code_cannot_disown_a_signed_voucher() public {
        uint256 k = 0xA11CE; address a = vm.addr(k); pai.mint(address(this), 10e6); pai.approve(address(pm), 10e6); pm.depositFor(a, 10e6);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(k, pm.voucherHash(a, "one", 5e6)); vm.etch(a, address(new SaysNo()).code);
        assertEq(pm.settle(a, "one", 5e6, abi.encodePacked(r, s, v)), 5e6);
        (v, r, s) = vm.sign(k + 1, pm.voucherHash(a, "one", 6e6)); vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(a, "one", 6e6, abi.encodePacked(r, s, v));
    }
    function test_refusals() public {
        vm.expectRevert(PaiMint.ZeroAddress.selector); new PaiMint(address(0), overlord); vm.expectRevert(PaiMint.ZeroAddress.selector); new PaiMint(address(pai), address(0));
        vm.expectRevert(PaiMint.ZeroAmount.selector); pm.deposit(0); vm.expectRevert(PaiMint.ZeroAddress.selector); pm.depositFor(address(0), 1); vm.expectRevert(PaiMint.ZeroAmount.selector); pm.askWithdraw(0); vm.expectRevert(PaiMint.NoExit.selector); pm.withdraw();
        vm.expectRevert(PaiMint.UnknownService.selector); pm.settle(address(1), "none", 1, ""); vm.expectRevert(PaiMint.UnknownService.selector); pm.collect("none"); vm.expectRevert(PaiMint.ZeroAmount.selector); pm.collect("one"); vm.expectRevert(PaiMint.ZeroAmount.selector); pm.collectFees();
        pm.askWithdraw(5); vm.expectRevert(PaiMint.NotReady.selector); pm.withdraw(); pm.cancelWithdraw(); vm.expectRevert(PaiMint.NoExit.selector); pm.withdraw(); assertEq(pm.serviceCount(), 2);
        vm.prank(overlord); vm.expectRevert(PaiMint.ZeroAddress.selector); pm.setService("x", address(0), true, ""); bytes[] memory none; vm.expectRevert(PAIin.BadAddress.selector); into.credit(0, address(1), 1e12, 2e6, uint64(block.timestamp), none, none); vm.expectRevert(PAIin.BadAddress.selector); into.credit("t", address(0), 1e12, 2e6, uint64(block.timestamp), none, none);
    }
    function test_domain_changes_with_the_chain() public { bytes32 d = pm.domainSeparator(); vm.chainId(999); assertTrue(pm.domainSeparator() != d); }
}
