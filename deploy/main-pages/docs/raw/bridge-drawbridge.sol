// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {LzClient, Origin, EnforcedOptionParam} from "./lz.sol";
import {Owned} from "../../core/base/owned.sol";
import {Governed} from "../../core/base/governed.sol";
import {Limit, Limits} from "../../core/base/limits.sol";
import {Coin} from "../../core/base/coin.sol";

interface IPAI {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

interface ITroll {
    function moat() external view returns (uint256);
    function collect(address payer, uint256 callFee) external payable returns (uint256);
    function fundAck(bytes32 crossingId, uint256 fee) external;
}

/// @title Drawbridge: moves PAI between chains by burning on one and minting on the other.
/// @notice raise() burns and sends; the far side mints and confirms, or bounces and the sender is refunded.
///         Each lane has a net cap and limits; an answer counts only from the chain its crossing went to.
/// @dev Full description: drawbridge.md
/// @author Professor Codephreak
contract Drawbridge is LzClient, Governed {
    using Limits for Limit;

    uint8 constant MSG_TRANSIT = 1; // origin -> destination: mint this crossing
    uint8 constant MSG_CONFIRM = 2; // destination -> origin: minted, close it
    uint8 constant MSG_BOUNCE = 3; // destination -> origin: not minted and never will be, refund it
    uint8 constant MSG_RECLAIM = 4; // origin -> destination: settle this late crossing one way or the other

    uint8 constant LANDED_MINTED = 1;
    uint8 constant LANDED_CANCELLED = 2;

    enum Gate {
        NONE,
        OPEN
    }

    struct Crossing {
        address from; // who raised it, and who a bounce refunds
        uint32 dstEid; // the destination's LayerZero endpoint id: the only lane whose answer counts
        uint48 openedAt; // block time of raise()
        Gate gate;
        uint128 amt; // PAI units, 18 decimals
    }

    /// @notice Amounts are whole multiples of this.
    uint256 public constant DUST_UNIT = 1e12;
    IPAI public immutable pai;
    ITroll public immutable troll;
    /// @notice Age at which slam() opens and a transit bounces.
    uint256 public constant RECLAIM_DELAY = 30 days;

    /// @notice Open crossings raised here.
    mapping(bytes32 => Crossing) public crossings;
    uint256 public nonce;
    /// @notice Arrivals: 0 unseen, 1 minted, 2 cancelled. Written once.
    mapping(uint32 => mapping(bytes32 => uint8)) public landed;

    struct Book {
        int128 net;
        uint128 inFlight; // burned here for crossings on this lane that are not yet settled
    }
    mapping(uint32 => Book) public books;
    /// @notice What a lane may bring in beyond what left on it.
    mapping(uint32 => uint128) public allowances;
    /// @notice Coin each transit carries for its answer, in the far chain's own unit.
    mapping(uint32 => uint128) public fares;
    uint128 public immutable MIN_CROSSING;

    struct Lane {
        bytes32 peer; // the Drawbridge on the other chain
        uint64 activatesAt; // when it may be activated; 0 = never proposed
        bool active;
        bool frozen;
        uint64 pausedUntil; // messages on this lane wait, both ways, until then
    }

    mapping(uint32 => Lane) public lanes;
    uint32[] public laneEids;
    /// @notice Seconds a lane, looser limits or settings wait in public.
    uint64 public immutable LANE_DELAY;

    event GateOpened(bytes32 indexed id, address from, uint32 dstEid, bytes32 to, uint256 amt);
    event GateConfirmed(bytes32 indexed id);
    event GateClosed(bytes32 indexed id, uint256 inFlightAfter);
    event Slammed(bytes32 indexed id, address to, uint256 amt);
    event Bounced(bytes32 indexed id);
    event Lowered(uint32 srcEid, address indexed to, uint256 amt);
    event ReclaimRequested(bytes32 indexed id);
    event LaneProposed(uint32 indexed eid, bytes32 peer, uint64 activatesAt);
    event LaneActivated(uint32 indexed eid, bytes32 peer);
    event LaneFrozen(uint32 indexed eid);
    event LaneCancelled(uint32 indexed eid);
    event LanePaused(uint32 indexed eid, uint64 until);
    event FareSet(uint32 indexed eid, uint128 fare);
    /// @notice An answer from the wrong chain, or for no open crossing: an alarm.
    event AnswerIgnored(bytes32 indexed id, uint32 srcEid, uint8 kind);
    event NetCapped(bytes32 indexed id, uint32 srcEid, uint256 amt);
    event LimitsSet(uint32 indexed eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance);
    event LimitsPending(uint32 indexed eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance, uint64 appliesAt);
    event InboundLimited(bytes32 indexed id, uint32 srcEid, uint256 amt);

    struct PendingLimits {
        uint128 outLimit;
        uint128 inLimit;
        uint64 window;
        uint128 allowance;
        uint64 appliesAt; // 0 = none
    }
    mapping(uint32 => Limit) public outLimits;
    mapping(uint32 => Limit) public inLimits;
    mapping(uint32 => PendingLimits) public pendingLimits;

    struct Settings {
        uint64 laneDelay; // LANE_DELAY, in seconds
        uint256 minVerifiers; // MIN_VERIFIERS
        uint128 minCrossing; // MIN_CROSSING, PAI units
    }

    constructor(address _endpoint, address _pai, address _troll, address _owner, Settings memory s)
        LzClient(_endpoint, s.minVerifiers)
        Owned(_owner)
    {
        require(_pai != address(0) && _troll != address(0), "DB/zero");
        require(s.minCrossing != 0 && s.minCrossing % DUST_UNIT == 0, "DB/min-crossing");
        pai = IPAI(_pai);
        troll = ITroll(_troll);
        LANE_DELAY = s.laneDelay;
        MIN_CROSSING = s.minCrossing;
    }

    // ── powers the owner can give up (core/base/governed.sol) ─────────────────────────────────────────────────────

    /// @notice Add a lane.
    uint256 public constant POWER_LANES = 1;
    /// @notice Loosen a lane.
    uint256 public constant POWER_LIMITS = 2;
    /// @notice Change messenger settings.
    uint256 public constant POWER_VERIFIERS = 4;
    /// @notice Set delivery gas and fares.
    uint256 public constant POWER_OPTIONS = 8;

    function _allPowers() internal pure override returns (uint256) {
        return POWER_LANES | POWER_LIMITS | POWER_VERIFIERS | POWER_OPTIONS | POWER_GUARDIAN;
    }

    function _delay() internal view override returns (uint64) {
        return LANE_DELAY;
    }

    /// @notice Owner. Least gas per lane and kind: 1 transit, 2 answer, 4 reclaim.
    function setEnforcedOptions(EnforcedOptionParam[] calldata params) external onlyOwner {
        require(_holds(POWER_OPTIONS), "DB/renounced");
        _setEnforcedOptions(params);
    }

    /// @notice Owner. Does not touch crossings in flight.
    function setFare(uint32 eid, uint128 fare) external onlyOwner {
        require(_holds(POWER_OPTIONS), "DB/renounced");
        fares[eid] = fare;
        emit FareSet(eid, fare);
    }

    // ── LayerZero settings ─────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner. Propose one of three endpoint settings calls for this contract.
    function proposeConfig(bytes calldata call) external onlyOwner returns (bytes32 id) {
        require(_holds(POWER_VERIFIERS), "DB/renounced");
        return _proposeConfig(call, LANE_DELAY);
    }

    /// @notice Owner or guardian.
    function cancelConfig(bytes32 id) external onlyBrake {
        _cancelConfig(id);
    }

    /// @notice Anyone, after the delay. Every open lane must stay pinned.
    function applyConfig(bytes calldata call) external {
        require(_holds(POWER_VERIFIERS), "DB/renounced");
        _applyConfig(call);
        for (uint256 i; i < laneEids.length; ++i) {
            if (lanes[laneEids[i]].active) requirePinned(laneEids[i]);
        }
    }

    // ── lanes ──────────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner. An active lane cannot be repointed.
    function proposeLane(uint32 eid, bytes32 peer) external onlyOwner {
        require(_holds(POWER_LANES), "DB/renounced");
        require(peer != bytes32(0), "DB/zero-peer");
        Lane storage l = lanes[eid];
        require(!l.active, "DB/lane-active");
        if (l.activatesAt == 0) laneEids.push(eid);
        l.peer = peer;
        l.activatesAt = uint64(block.timestamp) + LANE_DELAY;
        emit LaneProposed(eid, peer, l.activatesAt);
    }

    /// @notice Anyone, after the delay.
    function activateLane(uint32 eid) external {
        Lane storage l = lanes[eid];
        require(_holds(POWER_LANES), "DB/renounced"); // a lane proposed before the power was given up never opens
        require(l.peer != bytes32(0) && !l.active, "DB/not-pending");
        require(block.timestamp >= l.activatesAt, "DB/lane-delay");
        requirePinned(eid);
        l.active = true;
        _setPeer(eid, l.peer);
        emit LaneActivated(eid, l.peer);
    }

    /// @notice Owner or guardian, before it opens.
    function cancelLane(uint32 eid) external onlyBrake {
        require(!lanes[eid].active, "DB/lane-active");
        lanes[eid].peer = bytes32(0);
        emit LaneCancelled(eid);
    }

    /// @notice Owner or guardian. Messages wait; it ends by itself.
    function pauseLane(uint32 eid, uint64 seconds_) external onlyBrake {
        Lane storage l = lanes[eid];
        require(l.active, "DB/not-active");
        l.pausedUntil = _pauseEnd(l.pausedUntil, seconds_);
        emit LanePaused(eid, l.pausedUntil);
    }

    /// @notice Guardian; the owner only while there is none.
    function unpauseLane(uint32 eid) external onlyRelease {
        lanes[eid].pausedUntil = 0;
        emit LanePaused(eid, 0);
    }

    /// @notice Owner or guardian, for good. Transits bounce; answers still settle.
    function freezeLane(uint32 eid) external onlyBrake {
        require(lanes[eid].active, "DB/not-active");
        lanes[eid].frozen = true;
        emit LaneFrozen(eid);
    }

    /// @notice Owner. At once if tighter or the lane is not open; otherwise after LANE_DELAY.
    function setLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance)
        external
        onlyOwner
    {
        require(window > 0, "DB/window");
        Lane storage l = lanes[eid];
        require(l.activatesAt != 0, "DB/no-lane");
        bool tighter = _tighter(eid, outLimit, inLimit, allowance) && window >= outLimits[eid].window;
        require(tighter || _holds(POWER_LIMITS), "DB/renounced");
        if (!l.active || tighter) {
            _applyLimits(eid, outLimit, inLimit, window, allowance);
        } else {
            uint64 at = uint64(block.timestamp) + LANE_DELAY;
            pendingLimits[eid] = PendingLimits(outLimit, inLimit, window, allowance, at);
            emit LimitsPending(eid, outLimit, inLimit, window, allowance, at);
        }
    }

    /// @notice Anyone, after the delay.
    function applyLimits(uint32 eid) external {
        PendingLimits memory p = pendingLimits[eid];
        require(_holds(POWER_LIMITS), "DB/renounced"); // a raise queued before the power was given up never applies
        require(p.appliesAt != 0 && block.timestamp >= p.appliesAt, "DB/limits-delay");
        _applyLimits(eid, p.outLimit, p.inLimit, p.window, p.allowance);
    }

    /// @notice Owner or guardian. Tighten now; drops a pending change.
    function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint128 allowance) external onlyBrake {
        require(_tighter(eid, outLimit, inLimit, allowance), "DB/not-lower");
        _applyLimits(eid, outLimit, inLimit, outLimits[eid].window, allowance);
    }

    function _tighter(uint32 eid, uint128 outLimit, uint128 inLimit, uint128 allowance) internal view returns (bool) {
        return outLimit <= outLimits[eid].limit && inLimit <= inLimits[eid].limit && allowance <= allowances[eid];
    }

    function _applyLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance) internal {
        outLimits[eid].set(outLimit, window);
        inLimits[eid].set(inLimit, window);
        allowances[eid] = allowance;
        delete pendingLimits[eid];
        emit LimitsSet(eid, outLimit, inLimit, window, allowance);
    }

    function _netRoom(uint32 eid) internal view returns (uint256) {
        int256 r = int256(books[eid].net) + int256(uint256(allowances[eid]));
        return r > 0 ? uint256(r) : 0;
    }

    /// @notice What can cross now, out and in.
    function available(uint32 eid) external view returns (uint256 out_, uint256 in_) {
        Lane storage l = lanes[eid];
        if (!l.active || l.frozen || block.timestamp < l.pausedUntil) return (0, 0);
        out_ = outLimits[eid].room();
        in_ = inLimits[eid].room();
        uint256 n = _netRoom(eid);
        if (n < in_) in_ = n;
    }

    /// @notice Burned here and not yet settled.
    function inFlight() external view returns (uint256 sum) {
        for (uint256 i; i < laneEids.length; ++i) sum += books[laneEids[i]].inFlight;
    }

    // ── drawbridge DOWN / UP ────────────────────────────────────────────────────────────────────────────────────

    bytes32 public constant GATE_DOWN = "DOWN";
    bytes32 public constant GATE_NO_LANE = "UP:NO_LANE";
    bytes32 public constant GATE_FROZEN = "UP:FROZEN";
    bytes32 public constant GATE_PAUSED = "UP:PAUSED";
    bytes32 public constant GATE_NO_LIMIT = "UP:NO_LIMIT"; // the outbound limit is zero
    bytes32 public constant GATE_WINDOW_FULL = "UP:WINDOW_FULL"; // the outbound limit is used up for now
    bytes32 public constant GATE_MOAT_DRY = "UP:MOAT_DRY"; // this side's moat cannot pay one answer to `eid`

    /// @notice The fee of one answer to `eid`.
    function ackFee(uint32 eid) public view returns (uint256) {
        return _lzFee(eid, abi.encode(MSG_CONFIRM, bytes32(0)), _ackOptions(eid));
    }

    /// @notice Answers the moat can pay.
    function ackCapacity(uint32 eid) public view returns (uint256) {
        if (!lanes[eid].active) return 0;
        uint256 f = ackFee(eid);
        return f == 0 ? type(uint256).max : troll.moat() / f;
    }

    /// @notice Can a crossing be raised here now, and if not why.
    function gate(uint32 eid) external view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares) {
        Lane memory l = lanes[eid];
        if (!l.active) return (false, GATE_NO_LANE, 0, 0);
        returnFares = ackCapacity(eid);
        if (l.frozen) return (false, GATE_FROZEN, 0, returnFares);
        if (block.timestamp < l.pausedUntil) return (false, GATE_PAUSED, 0, returnFares);
        Limit storage o = outLimits[eid];
        if (o.limit == 0) return (false, GATE_NO_LIMIT, 0, returnFares);
        canSend = o.room();
        if (canSend < MIN_CROSSING) return (false, GATE_WINDOW_FULL, canSend, returnFares);
        if (returnFares == 0) return (false, GATE_MOAT_DRY, canSend, returnFares);
        return (true, GATE_DOWN, canSend, returnFares);
    }

    function laneCount() external view returns (uint256) {
        return laneEids.length;
    }

    // ── a crossing, from the originating chain ───────────────────────────────────────────────────────────────────

    /// @notice Burn `amt` of the caller's PAI and send it to `to` on `dstEid`. msg.value: messenger fee + toll; the rest returns.
    function raise(uint32 dstEid, bytes32 to, uint128 amt, bytes calldata options)
        external
        payable
        returns (bytes32 id)
    {
        uint256 g0 = gasleft();
        require(amt >= MIN_CROSSING, "DB/too-small");
        require(to != bytes32(0), "DB/to-zero");
        require(amt % DUST_UNIT == 0, "DB/dust");
        require(amt <= uint128(type(int128).max), "DB/too-large");
        Lane storage l = lanes[dstEid];
        require(l.active && !l.frozen, "DB/lane-closed");
        require(block.timestamp >= l.pausedUntil, "DB/paused");
        require(outLimits[dstEid].take(amt), "DB/rate-limit");
        id = keccak256(abi.encode(block.chainid, address(this), ++nonce, msg.sender, to, amt));

        pai.burn(msg.sender, amt);
        crossings[id] = Crossing(msg.sender, dstEid, uint48(block.timestamp), Gate.OPEN, amt);
        books[dstEid].inFlight += amt;

        (bytes memory payload, bytes memory opts) = _transit(dstEid, id, to, amt, options);
        uint256 lzFee = _lzFee(dstEid, payload, opts);
        _lzSend(dstEid, payload, opts, lzFee, address(this));

        uint256 callFee = (g0 - gasleft() + 42_000) * tx.gasprice;
        uint256 refund = troll.collect{value: msg.value - lzFee}(msg.sender, callFee);
        if (refund > 0) Coin.send(msg.sender, refund);

        emit GateOpened(id, msg.sender, dstEid, to, amt);
    }

    /// @notice Messenger fee with the return fare. The toll comes on top.
    function quoteRaise(uint32 dstEid, bytes calldata options) external view returns (uint256) {
        (bytes memory payload, bytes memory opts) = _transit(dstEid, bytes32(0), bytes32(0), 0, options);
        return _lzFee(dstEid, payload, opts);
    }

    function _transit(uint32 dstEid, bytes32 id, bytes32 to, uint128 amt, bytes calldata extra)
        internal
        view
        returns (bytes memory payload, bytes memory opts)
    {
        uint128 fare = fares[dstEid];
        payload = abi.encode(MSG_TRANSIT, id, to, amt, uint64(block.timestamp), fare);
        opts = _withFare(combineOptions(dstEid, uint16(MSG_TRANSIT), extra), fare);
    }

    function _withFare(bytes memory opts, uint128 fare) internal pure returns (bytes memory) {
        return fare == 0 ? opts : bytes.concat(opts, _valueOption(fare));
    }

    // ── messages ────────────────────────────────────────────────────────────────────────────────────────────────

    /// @dev A revert leaves the message waiting.
    function _lzReceive(Origin calldata origin, bytes32, bytes calldata payload, address by, bytes calldata)
        internal
        override
    {
        uint32 src = origin.srcEid;
        require(block.timestamp >= lanes[src].pausedUntil, "DB/paused");
        if (msg.value > 0) Coin.send(address(troll), msg.value); // the fare joins the moat, which pays the answer
        uint8 kind = abi.decode(payload, (uint8));

        if (kind == MSG_TRANSIT) {
            _arrive(src, payload, by);
        } else if (kind == MSG_RECLAIM) {
            (, bytes32 id, uint128 fare) = abi.decode(payload, (uint8, bytes32, uint128));
            require(msg.value >= fare, "DB/fare");
            if (landed[src][id] == LANDED_MINTED) _ackBack(src, MSG_CONFIRM, id);
            else _bounce(src, id);
        } else if (kind == MSG_CONFIRM || kind == MSG_BOUNCE) {
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            Crossing memory c = crossings[id];
            if (c.gate != Gate.OPEN || c.dstEid != src) {
                emit AnswerIgnored(id, src, kind);
                return;
            }
            delete crossings[id];
            Book storage b = books[src];
            b.inFlight -= c.amt;
            if (kind == MSG_CONFIRM) {
                b.net += int128(c.amt); // it is over there now, so that much may come back
                emit GateConfirmed(id);
                emit GateClosed(id, b.inFlight);
            } else {
                outLimits[src].give(c.amt); // it never left
                pai.mint(c.from, c.amt); // not minted there and never will be
                emit Slammed(id, c.from, c.amt);
            }
        }
    }

    /// @dev Mint and confirm, or bounce.
    function _arrive(uint32 src, bytes calldata payload, address by) internal {
        (, bytes32 id, bytes32 to, uint128 amt, uint64 openedAt, uint128 fare) =
            abi.decode(payload, (uint8, bytes32, bytes32, uint128, uint64, uint128));
        require(msg.value >= fare, "DB/fare"); // whoever delivers must bring the fare the sender paid for
        if (landed[src][id] == LANDED_MINTED) return; // never mint twice

        if (
            landed[src][id] == LANDED_CANCELLED || lanes[src].frozen || block.timestamp > openedAt + RECLAIM_DELAY
                || uint256(to) >> 160 != 0 || amt > uint128(type(int128).max)
        ) return _bounce(src, id);

        uint256 room = _netRoom(src);
        if (amt > room) {
            require(amt > room + books[src].inFlight, "DB/await-confirm");
            emit NetCapped(id, src, amt);
            return _bounce(src, id);
        }
        if (amt > inLimits[src].room()) {
            emit InboundLimited(id, src, amt);
            return _bounce(src, id);
        }
        try pai.mint(address(uint160(uint256(to))), amt) {
            inLimits[src].take(amt);
            books[src].net -= int128(amt);
            landed[src][id] = LANDED_MINTED;
            emit Lowered(src, address(uint160(uint256(to))), amt);
            _ackBack(src, MSG_CONFIRM, id);
        } catch {
            require(by == tx.origin && by.code.length == 0, "DB/mint-refused");
            _bounce(src, id);
        }
    }

    /// @dev Cancel for good; the origin refunds.
    function _bounce(uint32 src, bytes32 id) internal {
        landed[src][id] = LANDED_CANCELLED;
        _ackBack(src, MSG_BOUNCE, id);
        emit Bounced(id);
    }

    /// @notice Anyone, after RECLAIM_DELAY: ask the far side to settle a late crossing. It alone knows whether it minted.
    function slam(bytes32 id, bytes calldata options) external payable {
        Crossing memory c = crossings[id];
        require(c.gate == Gate.OPEN, "DB/not-open");
        require(block.timestamp > c.openedAt + RECLAIM_DELAY, "DB/too-soon");
        uint128 fare = fares[c.dstEid];
        bytes memory payload = abi.encode(MSG_RECLAIM, id, fare);
        bytes memory opts = _withFare(combineOptions(c.dstEid, uint16(MSG_RECLAIM), options), fare);
        uint256 fee = _lzFee(c.dstEid, payload, opts);
        require(msg.value >= fee, "DB/reclaim-fee");
        _lzSend(c.dstEid, payload, opts, fee, msg.sender);
        if (msg.value > fee) Coin.send(msg.sender, msg.value - fee);
        emit ReclaimRequested(id);
    }

    /// @dev Paid from the moat. Reverts if dry, and the message waits.
    function _ackBack(uint32 dstEid, uint8 kind, bytes32 id) internal {
        bytes memory payload = abi.encode(kind, id);
        bytes memory options = _ackOptions(dstEid);
        uint256 fee = _lzFee(dstEid, payload, options);
        require(msg.value >= fee || !lanes[dstEid].frozen, "DB/fare");
        troll.fundAck(id, fee);
        _lzSend(dstEid, payload, options, fee, address(this));
    }

    /// @notice Gas for an answer where no minimum is set.
    uint128 public constant ACK_GAS = 150_000;

    function _ackOptions(uint32 eid) internal view returns (bytes memory o) {
        o = enforcedOptions[eid][MSG_CONFIRM];
        if (o.length == 0) o = _gasOptions(ACK_GAS);
    }

    /// @dev From the Troll and the messenger.
    receive() external payable {}
}
