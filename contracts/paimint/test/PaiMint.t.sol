// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

import "forge-std/Test.sol";
import {PaiMint, IPaiMintModule} from "../src/PaiMint.sol";

contract Pai {
    string public name = "BANKON PAI"; string public symbol = "PAI"; uint8 public decimals = 6;
    mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) { allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true; }
}
contract Taxed {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) { balanceOf[f] -= a; balanceOf[to] += a - a / 100; return true; }
}
contract Wallet1271 {
    address public key; constructor(address k) { key = k; }
    function isValidSignature(bytes32 h, bytes calldata sig) external view returns (bytes4) {
        (bytes32 r, bytes32 s, uint8 v) = abi.decode(sig, (bytes32, bytes32, uint8));
        return ecrecover(h, v, r, s) == key ? bytes4(0x1626ba7e) : bytes4(0);
    }
}

contract PaiMintTest is Test {
    Pai pai; PaiMint pm;
    address overlord = address(0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169);
    address payee = address(0xBEEF);
    uint256 pk = 0xA11CE; address alice;
    bytes32 constant PUBLISH = keccak256("arweave.publish");

    function setUp() public {
        alice = vm.addr(pk); pai = new Pai(); pm = new PaiMint(address(pai), overlord);
        vm.prank(overlord); pm.setService(PUBLISH, payee, true, "Publish to Arweave");
        pai.mint(alice, 100e6); vm.startPrank(alice); pai.approve(address(pm), type(uint256).max); pm.deposit(10e6); vm.stopPrank();
    }
    function sign(uint256 key, address payer, bytes32 service, uint256 total) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, pm.voucherHash(payer, service, total)); return abi.encodePacked(r, s, v);
    }

    function test_deposit_and_settle_splits_price_and_fee() public {
        assertEq(pm.balanceOf(alice), 10e6);
        uint256 paid = pm.settle(alice, PUBLISH, 1_161_800, sign(pk, alice, PUBLISH, 1_161_800));
        assertEq(paid, 1_161_800);
        assertEq(pm.earned(PUBLISH), 1_000_000);                 // the price
        assertEq(pm.fees(), 161_800);                            // the phi fee, all of it the OVERLORD's
        assertEq(pm.balanceOf(alice), 10e6 - 1_161_800);
    }
    function test_many_uses_one_settlement_and_no_replay() public {
        // three uses, three vouchers, only the last is sent
        bytes memory v3 = sign(pk, alice, PUBLISH, 300_000);
        assertEq(pm.settle(alice, PUBLISH, 300_000, v3), 300_000);
        vm.expectRevert(PaiMint.NothingNew.selector); pm.settle(alice, PUBLISH, 300_000, v3);
        bytes memory v1 = sign(pk, alice, PUBLISH, 100_000);     // an older voucher is worth nothing now
        vm.expectRevert(PaiMint.NothingNew.selector); pm.settle(alice, PUBLISH, 100_000, v1);
        assertEq(pm.settle(alice, PUBLISH, 450_000, sign(pk, alice, PUBLISH, 450_000)), 150_000);
    }
    function test_wrong_signer_wrong_service_wrong_total() public {
        bytes memory v = sign(pk, alice, PUBLISH, 500_000);
        vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(alice, PUBLISH, 500_001, v);
        vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(address(0xB0B), PUBLISH, 500_000, v);
        bytes memory forged = sign(0xBAD, alice, PUBLISH, 500_000);
        vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(alice, PUBLISH, 500_000, forged);
        bytes32 other = keccak256("names.desk");
        vm.prank(overlord); pm.setService(other, payee, true, "Name desk");
        vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(alice, other, 500_000, v);
    }
    function test_short_balance_pays_what_there_is_then_the_rest() public {
        bytes memory v = sign(pk, alice, PUBLISH, 15e6);
        assertEq(pm.settle(alice, PUBLISH, 15e6, v), 10e6);
        assertEq(pm.balanceOf(alice), 0);
        vm.prank(alice); pm.deposit(20e6);
        assertEq(pm.settle(alice, PUBLISH, 15e6, v), 5e6);
        assertEq(pm.balanceOf(alice), 15e6);
    }
    function test_withdraw_waits_and_vouchers_come_first() public {
        vm.prank(alice); pm.askWithdraw(10e6);
        vm.prank(alice); vm.expectRevert(PaiMint.NotReady.selector); pm.withdraw();
        pm.settle(alice, PUBLISH, 4e6, sign(pk, alice, PUBLISH, 4e6));        // settled during the wait
        vm.warp(block.timestamp + 1 days);
        uint256 had = pai.balanceOf(alice);
        vm.prank(alice); pm.withdraw();
        assertEq(pai.balanceOf(alice) - had, 6e6); assertEq(pm.balanceOf(alice), 0);
        vm.prank(alice); vm.expectRevert(PaiMint.NoExit.selector); pm.withdraw();
    }
    function test_collection_goes_only_to_payee_and_overlord() public {
        pm.settle(alice, PUBLISH, 1_161_800, sign(pk, alice, PUBLISH, 1_161_800));
        vm.prank(address(0xCAFE)); pm.collect(PUBLISH);                         // a stranger calls: the payee is paid
        assertEq(pai.balanceOf(payee), 1_000_000);
        vm.prank(address(0xCAFE)); pm.collectFees();
        assertEq(pai.balanceOf(overlord), 161_800); assertEq(pm.fees(), 0);
        assertEq(pai.balanceOf(address(pm)), pm.balanceOf(alice));            // what is left is exactly the deposits
        vm.expectRevert(PaiMint.ZeroAmount.selector); pm.collect(PUBLISH);
    }
    function test_registry_is_the_overlords_and_a_service_can_be_switched_off() public {
        vm.expectRevert(PaiMint.NotOverlord.selector); pm.setService(keccak256("x"), payee, true, "x");
        bytes memory v = sign(pk, alice, PUBLISH, 1e6);
        vm.prank(overlord); pm.setService(PUBLISH, payee, false, "Publish to Arweave");
        vm.expectRevert(PaiMint.ServiceOff.selector); pm.settle(alice, PUBLISH, 1e6, v);
        vm.expectRevert(PaiMint.UnknownService.selector); pm.settle(alice, keccak256("none"), 1e6, v);
        assertEq(pm.serviceCount(), 1);
    }
    function test_contract_wallet_signs_by_erc1271() public {
        Wallet1271 w = new Wallet1271(alice);
        pai.mint(address(this), 5e6); pai.approve(address(pm), 5e6); pm.depositFor(address(w), 5e6);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, pm.voucherHash(address(w), PUBLISH, 2e6));
        assertEq(pm.settle(address(w), PUBLISH, 2e6, abi.encode(r, s, v)), 2e6);
        (v, r, s) = vm.sign(0xBAD, pm.voucherHash(address(w), PUBLISH, 3e6));
        vm.expectRevert(PaiMint.BadSignature.selector); pm.settle(address(w), PUBLISH, 3e6, abi.encode(r, s, v));
    }
    function test_fee_on_transfer_token_is_refused() public {
        Taxed t = new Taxed(); PaiMint p2 = new PaiMint(address(t), overlord);
        t.mint(address(this), 1e6);
        vm.expectRevert(PaiMint.TokenTookAFee.selector); p2.deposit(1e6);
    }
    function test_module_face() public view {
        assertEq(pm.moduleId(), keccak256("pythai.paimint")); assertEq(pm.moduleVersion(), 1);
        assertTrue(pm.supportsInterface(type(IPaiMintModule).interfaceId)); assertTrue(pm.supportsInterface(0x01ffc9a7));
        assertFalse(pm.supportsInterface(0xffffffff));
    }
    function testFuzz_money_is_conserved(uint96 dep, uint96 total) public {
        dep = uint96(bound(dep, 1, 50e6)); total = uint96(bound(total, 1, 80e6));
        vm.prank(alice); pm.deposit(dep);
        uint256 paid = pm.settle(alice, PUBLISH, total, sign(pk, alice, PUBLISH, total));
        assertEq(pm.earned(PUBLISH) + pm.fees(), paid);
        assertEq(pai.balanceOf(address(pm)), pm.balanceOf(alice) + paid);
        assertLe(paid, total);
    }
}
