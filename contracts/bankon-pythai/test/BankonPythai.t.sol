// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import { Test } from "forge-std/Test.sol";
import { BankonPythai } from "../src/BankonPythai.sol";

interface ICreate3d {
    function deploy(bytes32 salt, bytes calldata creationCode) external payable returns (address);
    function addressOf(address deployer, bytes32 salt) external view returns (address);
}

/// stands in for an AMM pair: any contract (the token only needs to know it is one)
contract Pair { }

/// a plain ERC-20 sent to the token by mistake, for the rescue path
contract Stray {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 v) external { balanceOf[to] += v; }
    function transfer(address to, uint256 v) external returns (bool) { balanceOf[msg.sender] -= v; balanceOf[to] += v; return true; }
}

/// a DAIO-like holder of the deploy: it calls the factory, so the address is f(factory, this, salt)
contract Holder {
    function deploy(ICreate3d f, bytes32 salt, bytes memory code) external returns (address) { return f.deploy(salt, code); }
}

contract BankonPythaiTest is Test {
    address constant OV = address(0xBA0);
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    uint256 constant SUPPLY = 111111111111111111111111;
    BankonPythai t;
    address pair;

    function setUp() public {
        t = new BankonPythai(OV);
        pair = address(new Pair());
        vm.prank(OV); t.registerLiquidityPair(address(0xB7C), pair);
    }

    /* the mint */
    function test_supply_is_the_bankon_repunit() public view {
        assertEq(t.totalSupply(), SUPPLY);
        assertEq(t.TOTAL_SUPPLY(), 111_111 * 1e18 + 111111111111111111);   // 111111.111111111111111111
        assertEq(t.balanceOf(OV), SUPPLY);
        assertEq(t.name(), "BANKON"); assertEq(t.symbol(), "PYTHAI"); assertEq(t.decimals(), 18);
    }

    function test_no_way_to_mint_more() public {
        (bool ok,) = address(t).call(abi.encodeWithSignature("mint(address,uint256)", ALICE, 1));
        assertFalse(ok); assertEq(t.totalSupply(), SUPPLY);
    }

    function test_overlord_must_be_explicit() public {
        vm.expectRevert(bytes("PYTHAI: overlord required")); new BankonPythai(address(0));
    }

    /* the deploy path: create3d, held by a DAIO-like contract */
    function test_create3d_deploy_mints_to_the_named_overlord_not_the_proxy() public {
        bytes memory fc = vm.parseJsonBytes(vm.readFile("../artifacts/create3d/Create3d.json"), ".bytecode");
        address f; assembly { f := create(0, add(fc, 0x20), mload(fc)) }
        Holder h = new Holder();
        bytes32 salt = keccak256("bankon.pythai.v1");
        address predicted = ICreate3d(f).addressOf(address(h), salt);
        address got = h.deploy(ICreate3d(f), salt, abi.encodePacked(type(BankonPythai).creationCode, abi.encode(OV)));
        assertEq(got, predicted);
        BankonPythai m = BankonPythai(payable(got));
        assertEq(m.overlord(), OV); assertEq(m.balanceOf(OV), SUPPLY);
        assertEq(m.balanceOf(address(h)), 0); assertEq(m.balanceOf(f), 0);
    }

    function test_primary_pair_asset_is_wbtc_only_on_mainnet() public {
        vm.chainId(1);
        assertEq(new BankonPythai(OV).primaryPairAsset(), 0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599);
        vm.chainId(137);
        assertEq(new BankonPythai(OV).primaryPairAsset(), address(0));
    }

    /* ERC-20 */
    function testFuzz_erc20_conserves(uint96 amt) public {
        uint256 v = uint256(amt) % (SUPPLY + 1);
        vm.prank(OV); t.transfer(ALICE, v);
        vm.prank(ALICE); t.approve(BOB, v);
        vm.prank(BOB); t.transferFrom(ALICE, BOB, v / 3);
        assertEq(t.balanceOf(OV) + t.balanceOf(ALICE) + t.balanceOf(BOB), SUPPLY);
    }

    /* trade limits */
    function test_wallet_to_wallet_is_never_limited() public {
        vm.prank(OV); t.transfer(ALICE, 50_000e18);
        vm.prank(ALICE); t.transfer(BOB, 50_000e18);                     // far above the 1000 cap
        assertEq(t.balanceOf(BOB), 50_000e18);
    }

    function test_buys_and_sells_against_a_pair_are_capped() public {
        vm.prank(OV); t.transfer(pair, 10_000e18);
        vm.prank(OV); t.transfer(ALICE, 10_000e18);
        vm.prank(pair); vm.expectRevert(bytes("PYTHAI: max buy")); t.transfer(ALICE, 1_001e18);
        vm.prank(pair); t.transfer(ALICE, 1_000e18);
        vm.prank(ALICE); vm.expectRevert(bytes("PYTHAI: max sell")); t.transfer(pair, 1_001e18);
        vm.prank(ALICE); t.transfer(pair, 1_000e18);
        assertTrue(t.wouldBeLimited(ALICE, pair, 1_001e18));
        assertFalse(t.wouldBeLimited(ALICE, BOB, 1_000_000e18));
    }

    function test_caps_only_go_up_and_can_be_switched_off() public {
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: max can only increase")); t.raiseMaxBuy(999e18);
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: max can only increase")); t.raiseMaxSell(0);
        vm.prank(OV); t.raiseMaxSell(5_000e18);
        assertEq(t.maxSell(), 5_000e18);
        vm.prank(OV); t.transfer(ALICE, 10_000e18);
        vm.prank(OV); t.setLimitsEnabled(false);
        vm.prank(ALICE); t.transfer(pair, 10_000e18);                    // uncapped while off
        assertEq(t.balanceOf(pair), 10_000e18);
    }

    function test_a_wallet_can_never_be_marked_as_a_pair() public {
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: pair must be a contract")); t.setDEX(ALICE, true);
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: pair must be a contract")); t.registerLiquidityPair(address(0xB7C), BOB);
        vm.prank(OV); t.setDEX(pair, false);                              // unmarking needs no code check
        assertFalse(t.isDEX(pair));
    }

    function test_liquidity_pairs() public {
        assertEq(t.liquidityPairCount(), 1); assertEq(t.pairFor(address(0xB7C)), pair);
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: pair exists")); t.registerLiquidityPair(address(0xB7C), pair);
        vm.prank(OV); t.setLiquidityPairActive(pair, false);
        assertEq(t.pairFor(address(0xB7C)), address(0)); assertFalse(t.isDEX(pair));
        address p2 = address(new Pair());                                 // created first: `new` would consume the prank
        vm.prank(ALICE); vm.expectRevert(bytes("PYTHAI: only overlord")); t.registerLiquidityPair(address(1), p2);
    }

    /* the overlord role */
    function test_overlord_handover_is_two_step() public {
        vm.prank(ALICE); vm.expectRevert(bytes("PYTHAI: only overlord")); t.transferOverlord(ALICE);
        vm.prank(OV); t.transferOverlord(BOB);
        assertEq(t.overlord(), OV); assertEq(t.pendingOverlord(), BOB);
        vm.prank(ALICE); vm.expectRevert(bytes("PYTHAI: not the pending overlord")); t.acceptOverlord();
        vm.prank(BOB); t.acceptOverlord();
        assertEq(t.overlord(), BOB); assertTrue(t.isLimitExempt(BOB)); assertEq(t.pendingOverlord(), address(0));
        vm.prank(BOB); t.transferOverlord(address(0));                    // zero only cancels
        vm.prank(address(0)); vm.expectRevert(bytes("PYTHAI: not the pending overlord")); t.acceptOverlord();
        assertEq(t.balanceOf(OV), SUPPLY, "the role never moves balances");
    }

    /* rescue */
    function test_rescue_returns_what_was_misdirected() public {
        vm.prank(OV); t.transfer(address(t), 7e18);
        vm.prank(OV); t.rescueToken(address(t), ALICE, 7e18);
        assertEq(t.balanceOf(ALICE), 7e18);
        Stray s = new Stray(); s.mint(address(t), 5);
        vm.prank(OV); assertEq(t.rescueTokenAll(address(s), BOB), 5);
        assertEq(s.balanceOf(BOB), 5);
        vm.deal(address(t), 1 ether);
        vm.prank(OV); t.rescueETH(BOB, 0);
        assertEq(BOB.balance, 1 ether);
        vm.prank(OV); vm.expectRevert(bytes("PYTHAI: not a token")); t.rescueToken(address(0xDEAD), BOB, 1);
        vm.prank(ALICE); vm.expectRevert(bytes("PYTHAI: only overlord")); t.rescueETH(ALICE, 0);
    }
}
