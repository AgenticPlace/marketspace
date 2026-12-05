// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// hPAI: PAI on Hedera as an HTS token, against a mock 0x167 precompile (new work, 2026-12-03).
// Base (eid 1): PAI "PAI" + CreditWell (USDC). Hedera (eid 2): hPAI behind the same bridge interface.
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {Drawbridge} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {Treasury} from "../src/treasury.sol";
import {PAI} from "../src/pai.sol";
import {CreditWell} from "../src/credit_well.sol";
import {hbarPAI} from "../src/hbar_pai.sol";
import {IHTS} from "../src/hedera/IHTS.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";
import {MockHTS, MockHTSToken} from "./mocks/MockHTS.sol";

/// A contract recipient on Hedera that must associate before it can hold an HTS token. The same holds for any account
/// whose maxAutoAssociations is 0 (docs.hedera.com/learn/core-concepts/accounts/account-properties); accounts with
/// free auto-association slots (-1 for auto-created and hollow accounts) take the first token without it.
contract Holder {
    function associate(address token) external {
        MockHTS(address(0x167)).associate(token);
    }
}

contract HPAITest is TestHelperOz5 {
    using OptionsBuilder for bytes;

    uint32 constant BASE = 1;
    uint32 constant HEDERA = 2;
    address constant HTS = address(0x167);

    MockUSDC usdc;
    PAI pai; // Base
    CreditWell well; // Base
    hbarPAI hpai; // Hedera
    Drawbridge[3] db;
    address agent = address(0x8004);
    bytes opts;

    function _troll(address dbAddr) internal returns (Troll t) {
        t = new Troll(dbAddr, payable(address(new Treasury(address(0x0BE7)))));
        (bool ok,) = payable(address(t)).call{value: 10 ether}("");
        require(ok);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        vm.etch(HTS, address(new MockHTS()).code);
        usdc = new MockUSDC();

        // Base: well -> PAI -> troll -> bridge
        uint256 n = vm.getNonce(address(this));
        address wellAddr = vm.computeCreateAddress(address(this), n);
        address paiAddr = vm.computeCreateAddress(address(this), n + 1);
        address baseDb = vm.computeCreateAddress(address(this), n + 4); // troll = n+3, its Treasury = n+2
        well = new CreditWell(address(usdc), paiAddr);
        pai = new PAI(wellAddr, baseDb, "PYTHAI PAI", "PAI");
        Troll tb = _troll(baseDb);
        db[BASE] = new Drawbridge(endpoints[BASE], address(pai), address(tb), address(this), 0);
        assertEq(address(db[BASE]), baseDb);

        // Hedera: hPAI -> troll -> bridge, then init() creates the HTS token
        n = vm.getNonce(address(this));
        address hDb = vm.computeCreateAddress(address(this), n + 3);
        hpai = new hbarPAI(hDb, "PYTHAI hPAI (Hedera)", "hPAI");
        Troll th = _troll(hDb);
        db[HEDERA] = new Drawbridge(endpoints[HEDERA], address(hpai), address(th), address(this), 0);
        assertEq(address(db[HEDERA]), hDb);
        hpai.init{value: 1 ether}();

        db[BASE].proposeLane(HEDERA, bytes32(uint256(uint160(address(db[HEDERA])))));
        db[BASE].setLimits(HEDERA, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[HEDERA].proposeLane(BASE, bytes32(uint256(uint160(address(db[BASE])))));
        db[HEDERA].setLimits(BASE, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[BASE].activateLane(HEDERA);
        db[HEDERA].activateLane(BASE);
        opts = OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0);

        usdc.mint(agent, 1_000e6);
        vm.deal(agent, 10 ether);
        vm.prank(agent);
        usdc.approve(address(well), type(uint256).max);
    }

    function _deliver(uint32 dst) internal {
        verifyPackets(dst, address(db[dst]));
        uint32 src = dst == BASE ? HEDERA : BASE;
        verifyPackets(src, address(db[src])); // the CONFIRM / BOUNCE ack
    }

    /// well USDC x 1e12 == PAI + hPAI x 1e12 + xPAI (in flight on either bridge)
    function _backed() internal view {
        uint256 total = pai.totalSupply() + hpai.supplyAsPAI() + db[BASE].inFlight() + db[HEDERA].inFlight();
        assertEq(usdc.balanceOf(address(well)) * 1e12, total, "backing != PAI + hPAI + xPAI");
    }

    // ── the token ─────────────────────────────────────────────────────────────────────────────────────────────────
    function test_init_createsHtsToken_6dp_hPAIisTreasuryAndOnlyKey() public view {
        MockHTSToken t = MockHTSToken(hpai.token());
        assertEq(t.decimals(), 6);
        assertEq(t.symbol(), "hPAI");
        (bool exists, address treasury, address supplyKey, address wipeKey) = MockHTS(HTS).info(address(t));
        assertTrue(exists);
        assertEq(treasury, address(hpai));
        assertEq(supplyKey, address(hpai));
        assertEq(wipeKey, address(hpai));
    }

    /// HTS token rules (docs.hedera.com/learn/core-concepts/tokens/properties): name and symbol 1..100, no NUL.
    function test_constructor_refusesTextHTSWouldRefuse() public {
        bytes memory long = new bytes(101);
        for (uint256 i; i < 101; ++i) long[i] = "a";
        vm.expectRevert(hbarPAI.BadText.selector);
        new hbarPAI(address(db[HEDERA]), string(long), "hPAI");
        vm.expectRevert(hbarPAI.BadText.selector);
        new hbarPAI(address(db[HEDERA]), "PYTHAI hPAI (Hedera)", "");
        vm.expectRevert(hbarPAI.BadText.selector);
        new hbarPAI(address(db[HEDERA]), "PYTHAI hPAI (Hedera)", string(abi.encodePacked("hP", bytes1(0), "AI")));
        bytes memory max = new bytes(100);
        for (uint256 i; i < 100; ++i) max[i] = "a";
        new hbarPAI(address(db[HEDERA]), string(max), "hPAI"); // exactly 100 fits
    }

    function test_init_isOneShot() public {
        vm.expectRevert(hbarPAI.AlreadyInitialized.selector);
        hpai.init();
    }

    function test_init_refusesWhenHtsRefuses() public {
        hbarPAI fresh = new hbarPAI(address(db[HEDERA]), "x", "x");
        MockHTS(HTS).setCreateFee(5 ether);
        vm.expectRevert(abi.encodeWithSelector(hbarPAI.HTSFailed.selector, IHTS.createFungibleToken.selector, int64(9)));
        fresh.init{value: 1 ether}();
        assertEq(fresh.token(), address(0));
    }

    function test_mintBurn_bridgeOnly_andNeedInit() public {
        vm.expectRevert(hbarPAI.NotBridge.selector);
        hpai.mint(agent, 1 ether);
        vm.expectRevert(hbarPAI.NotBridge.selector);
        hpai.burn(agent, 1 ether);
        hbarPAI fresh = new hbarPAI(address(this), "x", "x");
        vm.expectRevert(hbarPAI.NotInitialized.selector);
        fresh.mint(agent, 1 ether);
    }

    function test_units_refuseDust_andTheInt64Bound() public {
        vm.startPrank(address(db[HEDERA]));
        vm.expectRevert(abi.encodeWithSelector(hbarPAI.Dust.selector, 1 ether + 1));
        hpai.mint(agent, 1 ether + 1);
        uint256 max = uint256(uint64(type(int64).max)) * 1e12;
        vm.expectRevert(abi.encodeWithSelector(hbarPAI.TooLarge.selector, max + 1e12));
        hpai.mint(agent, max + 1e12); // a raw int64 cast would have wrapped to a negative amount
        hpai.mint(agent, max); // exactly the cap fits
        vm.expectRevert(abi.encodeWithSelector(hbarPAI.HTSFailed.selector, IHTS.mintToken.selector, int64(182)));
        hpai.mint(agent, 1e12); // HTS refuses supply past int64.max
        vm.stopPrank();
    }

    function test_burn_wipesOnlyWhatIsHeld() public {
        vm.startPrank(address(db[HEDERA]));
        hpai.mint(agent, 5 ether);
        vm.expectRevert(abi.encodeWithSelector(hbarPAI.HTSFailed.selector, IHTS.wipeTokenAccount.selector, int64(192)));
        hpai.burn(agent, 6 ether);
        hpai.burn(agent, 5 ether);
        vm.stopPrank();
        assertEq(hpai.balanceAsPAI(agent), 0);
        assertEq(hpai.supplyAsPAI(), 0, "wipe lowers supply");
    }

    // ── through the bridge ────────────────────────────────────────────────────────────────────────────────────────
    function test_raise_refusesDust() public {
        vm.startPrank(agent);
        well.deposit(10e6, agent);
        vm.expectRevert(bytes("DB/dust"));
        db[BASE].raise{value: 0.05 ether}(HEDERA, agent, 1 ether + 1, opts);
        vm.stopPrank();
    }

    /// x402 USDC on Base -> PAI -> hPAI on Hedera (HTS, what SaucerSwap pools) -> back -> USDC, backed at every step.
    function test_baseToHederaAndBack_staysFullyBacked() public {
        vm.startPrank(agent);
        well.deposit(500e6, agent);
        db[BASE].raise{value: 0.05 ether}(HEDERA, agent, 300 ether, opts);
        vm.stopPrank();
        _backed(); // 300 xPAI
        _deliver(HEDERA);
        assertEq(MockHTSToken(hpai.token()).balanceOf(agent), 300e6, "300 hPAI, 6 decimals");
        assertEq(db[BASE].inFlight(), 0);
        _backed();

        vm.prank(agent);
        db[HEDERA].raise{value: 0.05 ether}(BASE, agent, 120 ether, opts); // hPAI wiped from the agent
        assertEq(hpai.balanceAsPAI(agent), 180 ether);
        _backed();
        _deliver(BASE);
        assertEq(pai.balanceOf(agent), 320 ether);
        _backed();

        vm.prank(agent);
        well.redeem(320 ether, agent);
        assertEq(usdc.balanceOf(agent), 820e6);
        _backed();
    }

    /// An HTS rule refuses the mint on Hedera: the crossing bounces and the source refunds; nothing is stuck.
    function test_unassociatedContractRecipient_bounces_thenWorksOnceAssociated() public {
        Holder h = new Holder();
        vm.startPrank(agent);
        well.deposit(100e6, agent);
        bytes32 id = db[BASE].raise{value: 0.05 ether}(HEDERA, address(h), 40 ether, opts);
        vm.stopPrank();
        _deliver(HEDERA);
        assertEq(hpai.balanceAsPAI(address(h)), 0);
        assertEq(hpai.supplyAsPAI(), 0, "the failed mint left nothing behind");
        assertEq(pai.balanceOf(agent), 100 ether, "refunded on Base");
        assertEq(db[BASE].inFlight(), 0);
        (address from,,,,,) = db[BASE].crossings(id);
        assertEq(from, address(0), "crossing closed");
        assertEq(db[HEDERA].landed(id), 2, "cancelled: can never mint later");
        _backed();

        h.associate(hpai.token());
        vm.prank(agent);
        db[BASE].raise{value: 0.05 ether}(HEDERA, address(h), 40 ether, opts);
        _deliver(HEDERA);
        assertEq(hpai.balanceAsPAI(address(h)), 40 ether);
        _backed();
    }

    function testFuzz_roundTrip_backed(uint32 outWhole, uint32 backWhole) public {
        uint256 o = bound(outWhole, 1, 1_000) * 1 ether; // whole PAI: multiples of 1e12 by construction
        uint256 b = bound(backWhole, 1, o / 1 ether) * 1 ether;
        vm.startPrank(agent);
        well.deposit(o / 1e12, agent);
        db[BASE].raise{value: 0.05 ether}(HEDERA, agent, uint128(o), opts);
        vm.stopPrank();
        _deliver(HEDERA);
        vm.prank(agent);
        db[HEDERA].raise{value: 0.05 ether}(BASE, agent, uint128(b), opts);
        _deliver(BASE);
        assertEq(pai.balanceOf(agent), b);
        assertEq(hpai.balanceAsPAI(agent), o - b);
        _backed();
    }
}
