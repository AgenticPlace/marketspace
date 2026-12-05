// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// CreditWell: USDC -> PAI credit on the well chain, bridged to a chain with no well and back (new work, 2026-12-03).
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {Drawbridge} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";
import {PAI} from "../src/pai.sol";
import {CreditWell} from "../src/credit_well.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

contract CreditWellTest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint32 constant BASE = 1; // the well chain (USDC)
    uint32 constant HEDERA = 2; // no well: PAI arrives only by bridge
    MockUSDC usdc;
    Drawbridge[3] db;
    PAI[3] pai;
    CreditWell[3] well;
    address agent = address(0x8004);
    bytes opts;

    function _side(uint32 e, address usdcAddr) internal {
        Treasury royal = new Treasury(address(0x0BE7));
        uint256 n = vm.getNonce(address(this));
        address wellAddr = vm.computeCreateAddress(address(this), n);
        address paiAddr = vm.computeCreateAddress(address(this), n + 1);
        address trollAddr = vm.computeCreateAddress(address(this), n + 2);
        address dbAddr = vm.computeCreateAddress(address(this), n + 3);
        well[e] = new CreditWell(usdcAddr, paiAddr);
        pai[e] = e == BASE ? new PAI(wellAddr, dbAddr, "PYTHAI PAI", "PAI") : new PAI(wellAddr, dbAddr, "PYTHAI hPAI (Hedera)", "hPAI"); // gate = the well
        Troll t = new Troll(dbAddr, payable(address(royal)));
        db[e] = new Drawbridge(endpoints[e], address(pai[e]), address(t), address(this), 0);
        assertEq(address(db[e]), dbAddr);
        assertEq(address(t), trollAddr);
        (bool ok,) = payable(address(t)).call{value: 10 ether}("");
        require(ok);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        usdc = new MockUSDC();
        _side(BASE, address(usdc));
        _side(HEDERA, address(0));
        db[BASE].proposeLane(HEDERA, bytes32(uint256(uint160(address(db[HEDERA])))));
        db[BASE].setLimits(HEDERA, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[HEDERA].proposeLane(BASE, bytes32(uint256(uint160(address(db[BASE])))));
        db[HEDERA].setLimits(BASE, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[BASE].activateLane(HEDERA);
        db[HEDERA].activateLane(BASE);
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0);
        usdc.mint(agent, 1_000e6); // the agent's x402 revenue on Base
        vm.deal(agent, 10 ether);
        vm.prank(agent);
        usdc.approve(address(well[BASE]), type(uint256).max);
    }

    function _backed() internal view {
        uint256 circulating = pai[BASE].totalSupply() + pai[HEDERA].totalSupply() + db[BASE].inFlight() + db[HEDERA].inFlight();
        assertEq(usdc.balanceOf(address(well[BASE])) * 1e12, circulating, "backing != circulating + in flight");
    }

    function test_deposit_mintsOneToOne_redeem_returnsExactly() public {
        vm.prank(agent);
        assertEq(well[BASE].deposit(250e6, agent), 250 ether);
        assertEq(pai[BASE].balanceOf(agent), 250 ether);
        _backed();
        vm.prank(agent);
        assertEq(well[BASE].redeem(100 ether, agent), 100e6);
        assertEq(usdc.balanceOf(agent), 850e6);
        _backed();
    }

    function test_redeem_refusesDust() public {
        vm.prank(agent);
        well[BASE].deposit(1e6, agent);
        vm.prank(agent);
        vm.expectRevert(bytes("WELL/bad-args"));
        well[BASE].redeem(1 ether + 1, agent); // not a multiple of 1e12: would destroy or create dust
    }

    function test_noWellChain_refusesDepositAndRedeem() public {
        vm.expectRevert(bytes("WELL/none-here"));
        well[HEDERA].deposit(1e6, agent);
        vm.expectRevert(bytes("WELL/none-here"));
        well[HEDERA].redeem(1 ether, agent);
    }

    /// Naming: PAI on the well chain, a small-letter prefix elsewhere (bridge/DESIGN.md).
    function test_symbols_prefixPerChain() public view {
        assertEq(pai[BASE].symbol(), "PAI");
        assertEq(pai[HEDERA].symbol(), "hPAI");
    }

    function test_onlyWellAndBridgeMint() public {
        vm.expectRevert(PAI.NotMinter.selector);
        pai[BASE].mint(agent, 1);
    }

    function test_cannotRedeemOthersCredit() public {
        vm.prank(agent);
        well[BASE].deposit(10e6, agent);
        vm.prank(address(0xBAD));
        vm.expectRevert(); // solmate ERC20 _burn underflows: 0xBAD holds nothing
        well[BASE].redeem(10 ether, address(0xBAD));
    }

    /// The whole option-(b) path: x402 USDC on Base -> PAI -> bridge to Hedera -> (swap there) ... -> back -> USDC.
    function test_depositBridgeOutBridgeBackRedeem_staysFullyBacked() public {
        vm.startPrank(agent);
        well[BASE].deposit(500e6, agent);
        db[BASE].raise{value: 0.05 ether}(HEDERA, agent, 300 ether, opts);
        vm.stopPrank();
        _backed(); // 300 PAI in flight, still backed
        verifyPackets(HEDERA, address(db[HEDERA]));
        verifyPackets(BASE, address(db[BASE]));
        assertEq(pai[HEDERA].balanceOf(agent), 300 ether, "credit arrived on Hedera");
        _backed();

        vm.prank(agent);
        db[HEDERA].raise{value: 0.05 ether}(BASE, agent, 120 ether, opts);
        verifyPackets(BASE, address(db[BASE]));
        verifyPackets(HEDERA, address(db[HEDERA]));
        _backed();

        vm.prank(agent);
        well[BASE].redeem(320 ether, agent); // 200 never left + 120 came back
        assertEq(usdc.balanceOf(agent), 820e6);
        assertEq(pai[HEDERA].balanceOf(agent), 180 ether);
        _backed();
    }

    function testFuzz_depositRedeem_neverBreaksBacking(uint64 inUsdc, uint64 outUsdc) public {
        uint256 d = bound(inUsdc, 1, 1_000e6);
        uint256 r = bound(outUsdc, 1, d);
        vm.startPrank(agent);
        well[BASE].deposit(d, agent);
        well[BASE].redeem(r * 1e12, agent);
        vm.stopPrank();
        assertEq(usdc.balanceOf(agent), 1_000e6 - d + r);
        _backed();
    }
}
