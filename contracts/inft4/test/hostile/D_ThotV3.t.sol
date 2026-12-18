// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {Vm} from "forge-std/Vm.sol";
import {THOT_v3} from "../../src/THOT_v3.sol";
import {THOTSeal} from "../../src/THOTSeal.sol";
import {THlNK} from "../../src/THlNK.sol";

/// @dev A wallet that fights back: whenever it receives a token or ether it replays a call of the fuzzer's choosing.
contract HostileActor {
    address public target; bytes public again; bool private inside; uint256 public reentered;
    function arm(address t, bytes calldata d) external { target = t; again = d; }
    function exec(address to, uint256 value, bytes calldata d) external returns (bool ok, bytes memory r) { (ok, r) = to.call{value: value}(d); }
    function _hit() private { if (!inside && target != address(0)) { inside = true; (bool ok,) = target.call(again); if (ok) reentered++; inside = false; } }
    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) { _hit(); return this.onERC721Received.selector; }
    receive() external payable { _hit(); }
}

contract ThotHandler is Test {
    THOT_v3 public t; THOTSeal public s; THlNK public k; address public admin; uint256 constant PK = 0x0A11CE;
    address[] public actors; address[] public platforms; uint256[] public ids; uint256[] public offerIds;
    mapping(uint256 => bytes32) public refHash; mapping(uint256 => address) public first; mapping(uint256 => address) public lastOwner;
    mapping(bytes32 => uint256) public did; uint256 nonce;

    constructor(THOT_v3 t_, THOTSeal s_, THlNK k_, address admin_) {
        t = t_; s = s_; k = k_; admin = admin_;
        for (uint256 i; i < 4; ++i) actors.push(address(uint160(0xE0A0 + i)));
        for (uint256 i; i < 3; ++i) actors.push(address(new HostileActor()));
        platforms.push(t.platform()); platforms.push(address(0x9A02)); platforms.push(address(0x9A03));
        for (uint256 i; i < actors.length; ++i) { vm.deal(actors[i], 1e6 ether); _as(actors[i], address(s), 0, abi.encodeCall(s.setReadingKey, (abi.encode(actors[i])))); }
    }

    // ── helpers ──
    function _a(uint256 x) internal view returns (address) { return actors[x % actors.length]; }
    function _as(address who, address to, uint256 v, bytes memory d) internal returns (bool ok, bytes memory r) {
        if (who.code.length != 0) return HostileActor(payable(who)).exec(to, v, d);
        vm.prank(who); (ok, r) = to.call{value: v}(d);
    }
    function _id(uint256 x) internal view returns (uint256) { return ids.length == 0 ? 0 : ids[x % ids.length]; }
    /// Every action passes here. From the logs, so re-entrant calls count too: each move of a token must have its own payment.
    mapping(address => mapping(uint256 => uint256)) public paidFor; mapping(address => mapping(uint256 => uint256)) public moved;
    modifier watched(bytes32 name) {
        vm.txGasPrice([uint256(0), 1 gwei, 9 gwei, 77 gwei][uint256(keccak256(abi.encode(++nonce, name))) % 4]); vm.recordLogs(); _; Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i; i < logs.length; ++i) {
            address c = logs[i].emitter; bytes32 sig = logs[i].topics[0]; if (c != address(t) && c != address(k)) continue;
            if (sig == keccak256("RoyaltyPaid(uint256,address,uint256,uint256,uint256)") || sig == keccak256("RoyaltyPaid(uint256,address,uint256,uint256,uint256,uint256)")) paidFor[c][uint256(logs[i].topics[1])]++;
            else if (sig == keccak256("Transfer(address,address,uint256)") && logs[i].topics[1] != 0) { moved[c][uint256(logs[i].topics[3])]++; did[name]++; }
        }
    }

    // ── actions ──
    function anchor(uint256 who, uint256 to, uint8 pol, uint96 fixedWei, uint16 bps, bool seal) external watched("in a callback") {
        address a = _a(who); THOT_v3.Anchor memory x; x.hash = keccak256(abi.encode(++nonce)); x.policy = THOT_v3.Policy(pol % 3);
        x.fixedWei = uint96(bound(fixedWei, 0, 1 ether)); x.bps = uint16(bound(bps, 0, 2600)); if (seal) x.guard = address(s);
        uint256 pred = t.idOf(a, a, x.hash, 0, 0, 0);
        (bool ok,) = _as(a, address(t), 0, abi.encodeCall(t.anchor, (_a(to), x)));
        if (!ok) return;
        ids.push(pred); refHash[pred] = keccak256(abi.encode(t.referenceOf(pred))); first[pred] = _a(to); did["anchor"]++;
        if (seal) { _as(_a(to), address(s), 0, abi.encodeCall(s.seal, (pred, x.hash, x.hash, x.hash, "ar://c", abi.encode(pred)))); _as(_a(to), address(t), 0, abi.encodeCall(t.approve, (address(s), pred))); }
    }
    function price(uint256 i, uint96 p, uint256 who, bool honest) external { uint256 id = _id(i); if (id == 0) return; if (p % 8 != 0) p = uint96(bound(p, 2 ether, 50 ether)); _as(honest ? t.ownerOf(id) : _a(who), address(t), 0, abi.encodeCall(t.setPrice, (id, p))); }
    function buy(uint256 i, uint256 who, uint256 off) external watched("buy") {
        uint256 id = _id(i); if (id == 0) return; if (off % 5 != 0 && t.priceOf(id) == 0) _as(t.ownerOf(id), address(t), 0, abi.encodeCall(t.setPrice, (id, bound(off, 2 ether, 50 ether)))); uint256 p = t.priceOf(id); (, uint256 f) = t.royaltyDue(id, p); uint256 v = off % 4 == 0 ? p + f - 1 : off % 4 == 1 ? p + f : p + f + off % 1 ether; address b = _a(who); vm.deal(b, 1e30);
        (bool ok,) = _as(b, address(t), v, abi.encodeCall(t.buy, (id, p))); if (ok && v < p + f) did["BROKEN"]++;
    }
    function pay(uint256 i, uint256 who, uint96 declared, bool honest) external watched("pay") {
        uint256 id = _id(i); if (id == 0) return; (uint256 x, uint256 y) = t.royaltyDue(id, declared); address a = honest ? t.ownerOf(id) : _a(who); vm.deal(a, 1e30);
        (bool ok,) = _as(a, address(t), x + y, abi.encodeCall(t.payRoyalty, (id, declared))); if (ok) did["pay"]++;
    }
    function move(uint256 i, uint256 who, uint256 to, bool honest, bool safe_) external watched("move") {
        uint256 id = _id(i); if (id == 0) return; address o = t.ownerOf(id); if (who % 3 == 0) { (uint256 x, uint256 y) = t.royaltyDue(id, 0); vm.deal(o, 1e30); _as(o, address(t), x + y, abi.encodeCall(t.payRoyalty, (id, 0))); }
        _as(honest ? o : _a(who), address(t), 0, safe_ ? abi.encodeWithSignature("safeTransferFrom(address,address,uint256)", o, _a(to), id) : abi.encodeCall(t.transferFrom, (o, _a(to), id)));
    }
    function approve(uint256 i, uint256 to, bool all) external { uint256 id = _id(i); if (id == 0) return; address o = t.ownerOf(id); _as(o, address(t), 0, all ? abi.encodeCall(t.setApprovalForAll, (_a(to), true)) : abi.encodeCall(t.approve, (to % 2 == 0 ? address(s) : _a(to), id))); }
    function withdraw(uint256 who, bool fromSeal) external watched("in a callback") {
        address a = who % 5 == 0 ? platforms[who % platforms.length] : _a(who);
        _as(a, fromSeal ? address(s) : address(t), 0, abi.encodeWithSignature("withdraw(address)", a));
    }
    function payout(uint256 who, uint256 to) external { _as(_a(who), address(t), 0, abi.encodeCall(t.setPayout, (_a(to)))); }
    function platform(uint256 x) external { vm.prank(admin); t.setPlatform(platforms[x % platforms.length]); }
    function arm(uint256 who, uint256 kind, uint256 i, uint256 to) external {
        uint256 id = _id(i); address a = actors[4 + who % 3]; bytes memory d; address at = address(t);
        if (kind % 7 == 5) { d = abi.encodeCall(k.transferFrom, (a, _a(to), 1 + i % (k.count() + 1))); at = address(k); }
        else if (kind % 7 == 6) { d = abi.encodeWithSignature("withdraw(address)", a); at = address(k); }
        else if (kind % 7 == 0) d = abi.encodeCall(t.transferFrom, (a, _a(to), id));
        else if (kind % 7 == 1) d = abi.encodeCall(t.buy, (id, t.priceOf(id)));
        else if (kind % 7 == 2) d = abi.encodeWithSignature("withdraw(address)", a);
        else if (kind % 7 == 3) { d = abi.encodeWithSignature("withdraw(address)", a); at = address(s); }
        else d = abi.encodeCall(t.setPrice, (id, 5 ether));
        HostileActor(payable(a)).arm(at, d);
    }
    function offer(uint256 i, uint256 who, uint96 v) external {
        uint256 id = _id(i); if (id == 0) return; address b = _a(who); v = uint96(bound(v, 1, 100 ether)); vm.deal(b, 1e30);
        (bool ok,) = _as(b, address(s), v, abi.encodeCall(s.offer, (id, uint40(block.timestamp + 2 hours)))); if (ok) { offerIds.push(s.offerCount()); did["offer"]++; }
    }
    function fill(uint256 x, uint256 who, bool honest, bool forged) external watched("fill") {
        if (offerIds.length == 0) return; uint256 oid = offerIds[x % offerIds.length];
        (address b,, uint32 ver,, bytes32 rk, uint256 id,) = s.offers(oid); address o = honest ? t.ownerOf(id) : _a(who); bytes memory env = abi.encode(b, ver);
        (uint8 v, bytes32 r, bytes32 ss) = vm.sign(forged ? PK + 1 : PK, s.deliveryDigest(id, ver, o, b, rk, keccak256(env), oid));
        (bool ok,) = _as(o, address(s), 0, abi.encodeCall(s.fill, (oid, env, abi.encodePacked(r, ss, v)))); if (ok) { did["filled"]++; if (forged || !honest && o != b && t.ownerOf(id) != b) did["BROKEN"]++; }
    }
    function expire(uint256 x, uint256 warp) external { if (offerIds.length == 0) return; vm.warp(block.timestamp + warp % 1 hours); (bool ok,) = address(s).call(abi.encodeCall(s.expire, (offerIds[x % offerIds.length]))); if (ok) did["expired"]++; }
    function reseal(uint256 i) external { uint256 id = _id(i); if (id == 0) return; address o = t.ownerOf(id); _as(o, address(s), 0, abi.encodeCall(s.seal, (id, keccak256(abi.encode(++nonce)), bytes32(uint256(1)), bytes32(uint256(1)), "ar://n", abi.encode(nonce)))); }

    // ── THlNK ──
    function _k(uint256 x) internal view returns (uint256) { return k.count() == 0 ? 0 : 1 + x % k.count(); }
    function weave(uint256 who, uint256 x, uint256 y, uint96 f, uint16 b) external watched("in a callback") {
        if (ids.length == 0 || k.count() >= 12) return; uint256 n = 1 + x % 4; uint256[] memory l = new uint256[](n); for (uint256 i; i < n; ++i) l[i] = _id(uint256(keccak256(abi.encode(x, y, i))));
        (bool ok,) = _as(_a(who), address(k), 0, abi.encodeCall(k.create, (_a(y), "w", uint96(bound(f, 0, 1 ether)), uint16(bound(b, 0, 1100)), l))); if (ok) did["woven"]++;
    }
    function gather(uint256 x, uint256 i, uint256 who, bool honest) external { uint256 id = _k(x); if (id == 0 || ids.length == 0) return; uint256[] memory l = new uint256[](1); l[0] = _id(i); _as(honest ? k.ownerOf(id) : _a(who), address(k), 0, abi.encodeCall(k.collect, (id, l))); }
    function inside(uint256 x, uint256 i, uint256 mode, uint256 who, bool honest) external watched("thlnk") {
        uint256 id = _k(x); uint256 th = _id(i); if (id == 0 || th == 0) return; address o = honest ? k.ownerOf(id) : _a(who); vm.deal(o, 1e30); (uint256 a, uint256 b) = t.royaltyDue(th, 0); uint256 fee = t.locked(th) ? a + b : 0;
        if (mode % 3 == 0) { if (t.priceOf(th) == 0) _as(t.ownerOf(th), address(t), 0, abi.encodeCall(t.setPrice, (th, bound(mode, 2 ether, 50 ether)))); (bool ok,) = _as(o, address(k), t.priceOf(th) + b + mode % 3 ether, abi.encodeCall(k.buyIn, (id, th, t.priceOf(th)))); if (ok) did["bought in"]++; }
        else if (mode % 3 == 1) { _as(t.ownerOf(th), address(t), 0, abi.encodeCall(t.setApprovalForAll, (address(k), true))); (bool ok,) = _as(mode % 2 == 0 ? t.ownerOf(th) : o, address(k), fee, abi.encodeCall(k.putIn, (id, th))); if (ok) did["put in"]++; }
        else { uint256 at_ = k.insideOf(th); if (at_ != 0 && honest) { id = at_; o = k.ownerOf(id); vm.deal(o, 1e30); } (bool ok,) = _as(o, address(k), fee, abi.encodeCall(k.takeOut, (id, th, _a(who)))); if (ok) { did["taken out"]++; if (at_ != id) did["BROKEN"]++; } }
    }
    function ktrade(uint256 x, uint256 who, uint256 p, uint256 mode) external watched("thlnk sold") {
        uint256 id = _k(x); if (id == 0) return; address o = k.ownerOf(id); address b = _a(who); vm.deal(b, 1e30); if (mode % 4 != 0) _as(o, address(k), 0, abi.encodeCall(k.setPrice, (id, bound(p, 8 ether, 90 ether))));
        (,, uint256 f) = k.royaltyDue(id, 0); uint256 pr = k.priceOf(id); (bool ok,) = _as(b, address(k), mode % 5 == 0 ? pr : pr + f + p % 1 ether, abi.encodeCall(k.buy, (id, mode % 7 == 0 ? bytes32(mode) : k.stateOf(id), pr))); if (ok && mode % 5 == 0) did["BROKEN"]++;
    }
    function kmove(uint256 x, uint256 who, uint256 to, bool honest, bool paid, uint96 declared) external watched("thlnk moved") {
        uint256 id = _k(x); if (id == 0) return; address o = k.ownerOf(id); address a = honest ? o : _a(who); vm.deal(a, 1e30);
        if (paid) { (uint256 q, uint256 c, uint256 f) = k.royaltyDue(id, declared); _as(a, address(k), q + c + f, abi.encodeCall(k.payRoyalty, (id, declared))); }
        _as(a, address(k), 0, abi.encodeWithSignature("safeTransferFrom(address,address,uint256)", o, _a(to), id));
    }
    function kwithdraw(uint256 who) external watched("in a callback") { address a = who % 5 == 0 ? platforms[who % platforms.length] : _a(who); _as(a, address(k), 0, abi.encodeWithSignature("withdraw(address)", a)); }

    // ── sums ──
    function owedByThlnk() external view returns (uint256 x) { for (uint256 i; i < actors.length; ++i) x += k.balanceDue(actors[i]); for (uint256 i; i < platforms.length; ++i) x += k.balanceDue(platforms[i]); }
    function owedByThot() external view returns (uint256 x) { for (uint256 i; i < actors.length; ++i) x += t.balanceDue(actors[i]); for (uint256 i; i < platforms.length; ++i) x += t.balanceDue(platforms[i]); x += t.balanceDue(address(s)) + t.balanceDue(address(k)); }
    function owedBySeal() external view returns (uint256 x) { for (uint256 i; i < actors.length; ++i) x += s.balanceDue(actors[i]); for (uint256 i; i < offerIds.length; ++i) { (,,,,,, uint256 a) = s.offers(offerIds[i]); x += a; } }
    function count() external view returns (uint256) { return ids.length; }
}

/// @notice THOT_v3 and THOTSeal under one stateful fuzzer: seven wallets, three of them contracts that re-enter.
contract D_ThotV3InvariantTest is Test {
    THOT_v3 t; THOTSeal s; THlNK k; ThotHandler h; address admin = address(0xAD);
    function setUp() public {
        vm.warp(1_800_000_000); t = new THOT_v3("T", "T", admin, address(0x9A01), 2 gwei); s = new THOTSeal(address(t), admin, vm.addr(0x0A11CE));
        k = new THlNK(address(t)); h = new ThotHandler(t, s, k, admin); targetContract(address(h));
        targetSender(address(0x5E4D)); // never one of the contracts: the simulator refunds unused gas to whoever sends, at a gas price above 0
    }
    /// the money: each contract holds exactly what it owes, to the wei
    function invariant_holds_exactly_what_it_owes() public view { assertEq(address(t).balance, h.owedByThot()); assertEq(address(s).balance, h.owedBySeal()); assertEq(address(k).balance, h.owedByThlnk()); }
    function invariant_rules_hold_for_every_thot() public view {
        for (uint256 i; i < h.count(); ++i) {
            uint256 id = h.ids(i); THOT_v3.Reference memory r = t.referenceOf(id); address o = t.ownerOf(id);
            assertEq(keccak256(abi.encode(r)), h.refHash(id), "a THOT never changes");
            if (r.policy == THOT_v3.Policy.ROYAL) assertLe(h.moved(address(t), id), h.paidFor(address(t), id), "a royal THOT moved unpaid");
            if (r.policy == THOT_v3.Policy.BOUND) assertEq(o, h.first(id), "a bound THOT moved");
            if (r.guard != address(0)) { assertEq(t.priceOf(id), 0); assertEq(t.clearedBy(id), address(0), "a paid move was left open on a guarded THOT"); if (s.versionCount(id) != 0) assertTrue(s.holderCanRead(id), "a sealed THOT moved without its key"); }
        }
        for (uint256 i; i < h.count(); ++i) { uint256 id = h.ids(i); uint256 at_ = k.insideOf(id); assertEq(t.ownerOf(id) == address(k), at_ != 0, "a THOT is stranded in or missing from THlNK"); if (at_ != 0) assertTrue(k.collects(at_, id)); }
        for (uint256 i = 1; i <= k.count(); ++i) { assertLe(h.moved(address(k), i), h.paidFor(address(k), i), "a THlNK moved unpaid"); assertTrue(k.ownerOf(i) != address(k)); }
        assertEq(h.did("BROKEN"), 0, "a forged delivery went through"); assertEq(t.GAS_PRICE_FLOOR(), 2 gwei);
    }
    function afterInvariant() public {
        string[15] memory n = ["anchor", "buy", "pay", "move", "offer", "filled", "expired", "woven", "bought in", "put in", "taken out", "thlnk sold", "thlnk moved", "in a callback", "BROKEN"];
        string memory line = "reached"; for (uint256 i; i < 15; ++i) line = string.concat(line, "|", n[i], "=", vm.toString(h.did(bytes32(bytes(n[i])))));
        if (vm.envOr("D_TALLY", false)) vm.writeLine("cache/tally.txt", line);
    }
    /// the fuzzer is not idle: one plain path through every kind of move
    function test_the_handler_reaches_every_move() public {
        h.anchor(0, 0, 0, 0.1 ether, 100, false); h.price(0, 5 ether, 0, true); h.buy(0, 1, 1); h.pay(0, 0, 1 ether, true); h.move(0, 0, 2, true, false);
        h.anchor(1, 1, 0, 0, 100, true); h.offer(1, 2, 3 ether); h.fill(0, 0, true, false);
        assertEq(h.did("buy"), 1); assertEq(h.did("move"), 1); assertEq(h.did("filled"), 1); invariant_holds_exactly_what_it_owes(); invariant_rules_hold_for_every_thot();
    }
}
