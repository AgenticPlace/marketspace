// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// Porter: the Drawbridge's own LayerZero executor (new work, 2026-12-08). Unit tests against a stand-in send library.
import {Test} from "forge-std/Test.sol";
import {Porter} from "../src/porter.sol";

contract SendLibStub {
    mapping(address => uint256) public fees;

    function send(Porter p, uint32 eid, address sender, bytes calldata options)
        external
        payable
        returns (uint256 fee)
    {
        fee = p.assignJob(eid, sender, 160, options);
        require(msg.value >= fee, "underpaid");
        fees[address(p)] += fee;
    }

    function withdrawFee(address to, uint256 amount) external {
        fees[msg.sender] -= amount;
        (bool ok,) = to.call{value: amount}("");
        require(ok);
    }
}

contract PorterTest is Test {
    Porter p;
    SendLibStub lib;
    address owner = address(0xA11CE);
    address keeper = address(0xBEEF);
    address client = address(0xD0);
    address purse = address(0xCAFE);
    uint32 constant EID = 30184;
    uint256 constant MAX = 1 ether;

    function setUp() public {
        lib = new SendLibStub();
        p = new Porter(owner, address(lib), client, purse, MAX);
        vm.prank(owner);
        p.setPrice(EID, Porter.Price(350, 3e12, 200_000, 1e15));
    }

    function gasOpt(uint128 g) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(1), uint16(17), uint8(1), g);
    }

    function dropOpt(uint128 amt, address to) internal pure returns (bytes memory) {
        return abi.encodePacked(uint8(1), uint16(49), uint8(2), amt, bytes32(uint256(uint160(to))));
    }

    function test_fee_isGasPlusOverheadTimesPrice() public view {
        assertEq(p.getFee(EID, client, 160, gasOpt(700_000)), 900_000 * 350);
    }

    function test_fee_sumsGasOptionsAndDrops_roundedUp() public view {
        bytes memory o = bytes.concat(gasOpt(700_000), gasOpt(300_000), dropOpt(1e14, purse), dropOpt(1, purse));
        // drops: (1e14 + 1) × 3e12 / 1e18 = 300,000,000.000003, rounded up to 300,000,001
        assertEq(p.getFee(EID, client, 160, o), 1_200_000 * 350 + 300_000_001);
    }

    function test_refuses_anotherSender_unservedLane_noGas() public {
        vm.expectRevert(abi.encodeWithSelector(Porter.NotClient.selector, address(this)));
        p.getFee(EID, address(this), 160, gasOpt(1));
        vm.expectRevert(abi.encodeWithSelector(Porter.NotServed.selector, uint32(7)));
        p.getFee(7, client, 160, gasOpt(1));
        vm.expectRevert(Porter.NoGas.selector);
        p.getFee(EID, client, 160, dropOpt(1, purse));
        vm.expectRevert(Porter.NoGas.selector);
        p.getFee(EID, client, 160, "");
    }

    function test_refuses_valueWithDelivery_compose_ordered_andBrokenOptions() public {
        vm.expectRevert(abi.encodeWithSelector(Porter.Unsupported.selector, uint8(1)));
        p.getFee(EID, client, 160, abi.encodePacked(uint8(1), uint16(33), uint8(1), uint128(1), uint128(1)));
        vm.expectRevert(abi.encodeWithSelector(Porter.Unsupported.selector, uint8(3)));
        p.getFee(EID, client, 160, abi.encodePacked(uint8(1), uint16(19), uint8(3), uint16(0), uint128(1)));
        vm.expectRevert(abi.encodeWithSelector(Porter.Unsupported.selector, uint8(4)));
        p.getFee(EID, client, 160, abi.encodePacked(gasOpt(1), uint8(1), uint16(1), uint8(4)));
        vm.expectRevert(Porter.BadOptions.selector);
        p.getFee(EID, client, 160, abi.encodePacked(uint8(1), uint16(17), uint8(1), uint64(1)));
        vm.expectRevert(Porter.BadOptions.selector);
        p.getFee(EID, client, 160, abi.encodePacked(uint8(1), uint16(0), uint8(1)));
    }

    function test_drop_boundedByMaxDrop_andOffWhenNoRate() public {
        vm.expectRevert(abi.encodeWithSelector(Porter.DropTooLarge.selector, 1e15 + 1, 1e15));
        p.getFee(EID, client, 160, bytes.concat(gasOpt(1), dropOpt(1e15 + 1, purse)));
        vm.prank(owner);
        p.setPrice(EID, Porter.Price(350, 0, 200_000, 1e15));
        vm.expectRevert(abi.encodeWithSelector(Porter.DropTooLarge.selector, 1, 0));
        p.getFee(EID, client, 160, bytes.concat(gasOpt(1), dropOpt(1, purse)));
    }

    function test_maxFee_boundsAnyPrice() public {
        vm.prank(keeper);
        vm.expectRevert(Porter.NotPricer.selector);
        p.setPrice(EID, Porter.Price(type(uint128).max, 0, 0, 0));
        vm.prank(owner);
        p.setKeeper(keeper);
        vm.prank(keeper);
        p.setPrice(EID, Porter.Price(type(uint128).max, 0, 0, 0));
        vm.expectRevert(); // FeeAboveMax
        p.getFee(EID, client, 160, gasOpt(1));
        vm.prank(keeper);
        p.setPrice(EID, Porter.Price(1 ether, 0, 0, 0));
        assertEq(p.getFee(EID, client, 160, gasOpt(1)), MAX); // exactly the ceiling passes
        vm.expectRevert(abi.encodeWithSelector(Porter.FeeAboveMax.selector, 2 ether, MAX));
        p.getFee(EID, client, 160, gasOpt(2));
    }

    function test_assignJob_onlySendLib_andCollectPaysThePayee() public {
        vm.expectRevert(Porter.NotSendLib.selector);
        p.assignJob(EID, client, 160, gasOpt(700_000));
        uint256 fee = lib.send{value: 1 ether}(p, EID, client, gasOpt(700_000));
        assertEq(fee, 900_000 * 350);
        assertEq(lib.fees(address(p)), fee);
        vm.prank(address(0x5757)); // anyone
        assertEq(p.collect(), fee);
        assertEq(purse.balance, fee);
        assertEq(p.collect(), 0);
    }

    function test_keeperSetsPricesOnly_ownerSetsTheRest() public {
        vm.prank(owner);
        p.setKeeper(keeper);
        vm.startPrank(keeper);
        p.setPrice(EID, Porter.Price(1, 0, 0, 0));
        vm.expectRevert();
        p.setPayee(keeper);
        vm.expectRevert();
        p.setKeeper(keeper);
        vm.stopPrank();
        vm.prank(owner);
        vm.expectRevert(Porter.ZeroAddress.selector);
        p.setPayee(address(0));
    }

    function testFuzz_fee_neverAboveMax(uint128 gasPrice, uint128 rate, uint64 overhead, uint128 g, uint128 d) public {
        vm.prank(owner);
        p.setPrice(EID, Porter.Price(gasPrice, rate, overhead, type(uint128).max));
        try p.getFee(EID, client, 160, bytes.concat(gasOpt(g), dropOpt(d, purse))) returns (uint256 fee) {
            assertLe(fee, MAX);
        } catch {}
    }
}
