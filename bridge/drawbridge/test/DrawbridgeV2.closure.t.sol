// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

// Closure falsification for DrawbridgeV2 on LayerZero mock endpoints (new work, 2026-12-03). It replaces the
// scaffold handler: real raise / deliver / warp / slam in any order, then a drain proves complete closure.
import {Vm} from "forge-std/Vm.sol";
import {TestHelperOz5} from "@layerzerolabs/test-devtools-evm-foundry/contracts/TestHelperOz5.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {DrawbridgeV2} from "../src/drawbridge.sol";
import {Troll} from "../src/troll.sol";
import {RoyalT} from "../src/royalt.sol";
import {PAIm} from "../src/pai_multichain.sol";

interface IDeliver {
    function deliver(uint32 dstEid, address dst) external;
}

/// The fuzzed actor. Not a Test contract, so Foundry targets it (IS_TEST contracts are excluded from fuzzing).
contract ClosureHandler {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IDeliver immutable net;
    DrawbridgeV2[2] public db;
    PAIm[2] public pai;
    uint32[2] eid = [uint32(1), uint32(2)];
    address[3] users = [address(0xA11CE), address(0xB0B), address(0xCA7)];
    bytes public opts;
    bytes32[] public ids;
    uint256 public raises;
    uint256 public slams;

    constructor(IDeliver _net, DrawbridgeV2[2] memory _db, PAIm[2] memory _pai, bytes memory _opts) {
        net = _net;
        db = _db;
        pai = _pai;
        opts = _opts;
    }

    function raise(uint256 side, uint256 who, uint256 to, uint256 amt) external {
        side %= 2;
        address u = users[who % 3];
        uint256 bal = pai[side].balanceOf(u);
        if (bal < 1e12) return;
        amt = (1 + (amt % (bal / 1e12))) * 1e12; // whole multiples of 1e12 (DB/dust)
        vm.deal(u, 1 ether);
        vm.prank(u);
        ids.push(db[side].raise{value: 0.05 ether}(eid[1 - side], users[to % 3], uint128(amt), opts));
        raises++;
    }

    /// deliver everything pending to one side (TRANSITs, CONFIRMs and BOUNCEs, in arrival order)
    function deliver(uint256 side) external {
        side %= 2;
        net.deliver(eid[side], address(db[side]));
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + (secs % (40 days)));
    }

    function slam(uint256 i) external {
        if (ids.length == 0) return;
        bytes32 id = ids[i % ids.length];
        for (uint256 s; s < 2; s++) {
            (,,,, uint64 openedAt, DrawbridgeV2.Gate g) = db[s].crossings(id);
            if (g == DrawbridgeV2.Gate.OPEN && block.timestamp > openedAt + db[s].RECLAIM_DELAY()) {
                vm.deal(address(this), 1 ether);
                db[s].slam{value: 0.05 ether}(id, opts);
                slams++;
            }
        }
    }

    function idCount() external view returns (uint256) {
        return ids.length;
    }
}

contract DrawbridgeV2ClosureTest is TestHelperOz5, IDeliver {
    using OptionsBuilder for bytes;

    uint256 constant TOTAL = 3_000 ether;
    ClosureHandler h;
    DrawbridgeV2[2] db;
    PAIm[2] pai;

    function deliver(uint32 dstEid, address dst) external {
        verifyPackets(dstEid, dst);
    }

    function _side(uint32 e) internal returns (DrawbridgeV2 d, PAIm p) {
        RoyalT royal = new RoyalT();
        uint256 n = vm.getNonce(address(this));
        address trollAddr = vm.computeCreateAddress(address(this), n + 1);
        address dbAddr = vm.computeCreateAddress(address(this), n + 2);
        p = new PAIm(trollAddr, dbAddr, "PYTHAI PAI", "PAI");
        Troll t = new Troll(dbAddr, payable(address(royal)));
        d = new DrawbridgeV2(endpoints[e], address(p), address(t), address(this), 0);
        (bool ok,) = payable(address(t)).call{value: 100 ether}(""); // the moat funds every ACK in the run
        require(ok);
    }

    function setUp() public override {
        super.setUp();
        setUpEndpoints(2, LibraryType.UltraLightNode);
        (db[0], pai[0]) = _side(1);
        (db[1], pai[1]) = _side(2);
        db[0].proposeLane(2, bytes32(uint256(uint160(address(db[1])))));
        db[0].setLimits(2, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[1].proposeLane(1, bytes32(uint256(uint160(address(db[0])))));
        db[1].setLimits(1, type(uint128).max, type(uint128).max, 1 days); // 2026-12-04: lanes are default-deny
        db[0].activateLane(2);
        db[1].activateLane(1);
        // the gate (Troll) mints the starting supply: 1000 per user, all on side 0
        address gate = PAIm(address(pai[0])).gate();
        vm.startPrank(gate);
        pai[0].mint(address(0xA11CE), 1_000 ether);
        pai[0].mint(address(0xB0B), 1_000 ether);
        pai[0].mint(address(0xCA7), 1_000 ether);
        vm.stopPrank();
        h = new ClosureHandler(this, db, pai, OptionsBuilder.newOptions().addExecutorLzReceiveOption(1_000_000, 0));
        targetContract(address(h));
    }

    function _supply() internal view returns (uint256) {
        return pai[0].totalSupply() + pai[1].totalSupply();
    }

    /// No inflation, ever: minted supply never exceeds what the gate issued.
    /// forge-config: default.invariant.runs = 48
    /// forge-config: default.invariant.depth = 24
    function invariant_noInflation() public view {
        assertLe(_supply(), TOTAL);
    }

    /// No loss: everything burned is either re-minted somewhere or still in flight on its source.
    /// forge-config: default.invariant.runs = 48
    /// forge-config: default.invariant.depth = 24
    function invariant_noLoss() public view {
        assertGe(_supply() + db[0].inFlight() + db[1].inFlight(), TOTAL);
    }

    /// Complete closure: drain every queue, warp past RECLAIM_DELAY, slam what is still open, drain again.
    /// After that nothing is open, nothing is in flight, and supply is exactly TOTAL (every crossing paid out exactly once).
    function afterInvariant() public {
        for (uint256 r; r < 3; r++) {
            verifyPackets(2, address(db[1]));
            verifyPackets(1, address(db[0]));
        }
        vm.warp(block.timestamp + 31 days);
        uint256 n = h.idCount();
        for (uint256 i; i < n; i++) {
            bytes32 id = h.ids(i);
            for (uint256 s; s < 2; s++) {
                (,,,,, DrawbridgeV2.Gate g) = db[s].crossings(id);
                if (g == DrawbridgeV2.Gate.OPEN) db[s].slam{value: 0.05 ether}(id, h.opts());
            }
        }
        for (uint256 r; r < 3; r++) { // deliver the RECLAIMs and their answers
            verifyPackets(2, address(db[1]));
            verifyPackets(1, address(db[0]));
        }
        for (uint256 i; i < n; i++) {
            bytes32 id = h.ids(i);
            for (uint256 s; s < 2; s++) {
                (address from,,,,,) = db[s].crossings(id);
                assertEq(from, address(0), "a crossing record survived closure");
            }
        }
        assertEq(db[0].inFlight() + db[1].inFlight(), 0, "in-flight not settled");
        assertEq(_supply(), TOTAL, "supply != issued after closure (double mint or loss)");
    }
}
