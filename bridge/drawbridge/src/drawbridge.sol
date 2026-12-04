// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {OApp, Origin, MessagingFee, MessagingReceipt} from "@layerzerolabs/oapp-evm/contracts/oapp/OApp.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {OAppOptionsType3} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OAppOptionsType3.sol";
import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

interface IPAImBridge {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

interface ITroll {
    function moat() external view returns (uint256);
    function collect(address payer, uint256 callFee) external payable returns (uint256);
    function fundAck(bytes32 crossingId, uint256 fee) external;
}

/// @title Drawbridge v2 — burn-and-mint transport with two-phase complete closure.
/// @notice Every crossing: OPEN (burn+send) -> CONFIRMED (ACK received) -> CLOSED
///         (record deleted, in-flight settled, gate down). Unconfirmed crossings are
///         reclaimable by anyone after RECLAIM_DELAY; destinations refuse stale transits
///         so reclaim can never double-mint. Salt: bankon.eth/drawbridge/v2.
/// @author Professor Codephreak — PYTHAI / BANKON
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§3 messages and state machine, §5 drawbridge DOWN/UP, §6 limits and roles)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json (per chain: address, deploy transaction, verified source)
contract DrawbridgeV2 is OApp, OAppOptionsType3 {
    using OptionsBuilder for bytes;
    uint8 constant MSG_TRANSIT = 1;
    uint8 constant MSG_CONFIRM = 2; // the db trigger: ACK from destination
    uint8 constant MSG_BOUNCE = 3; // destination refused a stale or cancelled transit
    uint8 constant MSG_RECLAIM = 4; // source asks the destination to settle a late crossing (fix 2026-12-03)

    uint8 constant LANDED_MINTED = 1;
    uint8 constant LANDED_CANCELLED = 2;

    enum Gate {
        NONE,
        OPEN,
        CONFIRMED
    }

    struct Crossing {
        address from;
        address to;
        uint32 dstEid;
        uint128 amt;
        uint64 openedAt;
        Gate gate;
    }

    uint256 public constant DUST_UNIT = 1e12; // 18-decimal PAI units per hPAI unit
    IPAImBridge public immutable pai;
    ITroll public immutable troll;
    uint256 public constant RECLAIM_DELAY = 30 days;

    mapping(bytes32 => Crossing) public crossings; // pending only; closed = deleted
    uint256 public inFlight; // PAI burned here, not yet closed
    uint256 public nonce;
    /// destination-side receipt per crossing id: 0 = unseen, 1 = minted, 2 = cancelled. One slot per crossing is the
    /// price of exactly-once delivery: without it a late CONFIRM and a timed refund could both pay out.
    mapping(bytes32 => uint8) public landed;

    // ── lanes: an append-only peer registry (new work, 2026-12-03) ─────────────────────────────────────────────────
    /// A lane is a peer on another chain. The owner proposes; anyone activates after LANE_DELAY; an active lane can
    /// never be changed or removed, only frozen (one way). Adding a chain never touches existing crossings. This
    /// replaces "set the peer matrix once, then renounce", which froze the bridge at its first set of chains.
    struct Lane {
        bytes32 peer;
        uint64 activatesAt; // 0 = never proposed
        bool active;
        bool frozen;
    }

    mapping(uint32 => Lane) public lanes;
    uint32[] public laneEids;
    uint64 public immutable LANE_DELAY;

    event GateOpened(bytes32 indexed id, address from, uint32 dstEid, address to, uint256 amt);
    event GateConfirmed(bytes32 indexed id);
    event GateClosed(bytes32 indexed id, uint256 inFlightAfter); // closes COMPLETELY
    event Slammed(bytes32 indexed id, address to, uint256 amt);
    event Bounced(bytes32 indexed id);
    event Lowered(uint32 srcEid, address indexed to, uint256 amt);
    event ReclaimRequested(bytes32 indexed id);
    event LaneProposed(uint32 indexed eid, bytes32 peer, uint64 activatesAt);
    event LaneActivated(uint32 indexed eid, bytes32 peer);
    event LaneFrozen(uint32 indexed eid);
    event GuardianSet(address indexed guardian);
    event LimitsSet(uint32 indexed eid, uint128 outLimit, uint128 inLimit, uint64 window);
    event LimitsPending(uint32 indexed eid, uint128 outLimit, uint128 inLimit, uint64 window, uint64 appliesAt);
    event InboundLimited(bytes32 indexed id, uint32 srcEid, uint256 amt);

    // ── hardening (new work, 2026-12-04; bridge/drawbridge/FINDINGS.md 27) ────────────────────────────────────────
    /// Per-lane value limits, both directions, as a linearly decaying window (the LayerZero RateLimiter's shape).
    /// Default-deny: a lane with limit 0 carries no value. Outbound over the limit: raise reverts (nothing is spent).
    /// Inbound over the limit: the transit BOUNCES and the source refunds (nothing is stuck, nothing is lost).
    /// Tightening is immediate (owner or guardian); loosening waits LANE_DELAY, like a new lane.
    struct Limit {
        uint128 limit; // PAI units (18 dp) per window
        uint64 window; // seconds
        uint128 used; // decays linearly to 0 over one window
        uint64 at; // last update
    }
    struct PendingLimits {
        uint128 outLimit;
        uint128 inLimit;
        uint64 window;
        uint64 appliesAt; // 0 = none
    }
    mapping(uint32 => Limit) public outLimits;
    mapping(uint32 => Limit) public inLimits;
    mapping(uint32 => PendingLimits) public pendingLimits;
    /// May freeze a lane and lower its limits, nothing else: a fast brake held apart from the owner.
    address public guardian;

    constructor(address _endpoint, address _pai, address _troll, address _deployer, uint64 _laneDelay)
        OApp(_endpoint, _deployer) // the deployer is owner and endpoint delegate; lanes are proposed through the registry
        Ownable(_deployer) // OZ 5: Ownable's constructor argument must be passed explicitly (first compile, 2026-12-03)
    {
        pai = IPAImBridge(_pai);
        troll = ITroll(_troll);
        LANE_DELAY = _laneDelay;
    }

    // ── lane registry ────────────────────────────────────────────────────────────────────────────────────────────
    /// @notice Propose a peer for a chain. Replaces a pending proposal; refused once the lane is active.
    function proposeLane(uint32 eid, bytes32 peer) external onlyOwner {
        require(peer != bytes32(0), "DB/zero-peer");
        Lane storage l = lanes[eid];
        require(!l.active, "DB/lane-active"); // append-only: an active lane is never repointed
        if (l.activatesAt == 0) laneEids.push(eid);
        l.peer = peer;
        l.activatesAt = uint64(block.timestamp) + LANE_DELAY;
        emit LaneProposed(eid, peer, l.activatesAt);
    }

    /// @notice Permissionless once the delay has passed: anyone can switch on a proposed lane.
    function activateLane(uint32 eid) external {
        Lane storage l = lanes[eid];
        require(l.activatesAt != 0 && !l.active, "DB/not-pending");
        require(block.timestamp >= l.activatesAt, "DB/lane-delay");
        l.active = true;
        _setPeer(eid, l.peer);
        emit LaneActivated(eid, l.peer);
    }

    /// @notice One way. A frozen lane takes no new crossings and mints nothing; crossings already in flight still
    ///         settle (CONFIRM, BOUNCE and RECLAIM keep working), so no one is stranded.
    function freezeLane(uint32 eid) external {
        require(msg.sender == owner() || msg.sender == guardian, "DB/not-brake");
        require(lanes[eid].active, "DB/not-active");
        lanes[eid].frozen = true;
        emit LaneFrozen(eid);
    }

    function setGuardian(address g) external onlyOwner {
        guardian = g;
        emit GuardianSet(g);
    }

    /// @notice Owner. Lower-or-equal limits (and any limits on a lane not yet active) apply now; higher limits on an
    ///         active lane wait LANE_DELAY and are then applied by anyone (applyLimits).
    function setLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window) external onlyOwner {
        require(window > 0, "DB/window");
        Lane storage l = lanes[eid];
        require(l.activatesAt != 0, "DB/no-lane");
        bool tighter = outLimit <= outLimits[eid].limit && inLimit <= inLimits[eid].limit && window >= outLimits[eid].window;
        if (!l.active || tighter) {
            _applyLimits(eid, outLimit, inLimit, window);
        } else {
            uint64 at = uint64(block.timestamp) + LANE_DELAY;
            pendingLimits[eid] = PendingLimits(outLimit, inLimit, window, at);
            emit LimitsPending(eid, outLimit, inLimit, window, at);
        }
    }

    /// @notice Permissionless once the delay has passed.
    function applyLimits(uint32 eid) external {
        PendingLimits memory p = pendingLimits[eid];
        require(p.appliesAt != 0 && block.timestamp >= p.appliesAt, "DB/limits-delay");
        _applyLimits(eid, p.outLimit, p.inLimit, p.window);
    }

    /// @notice Owner or guardian: lower the limits now (never raise). A pending increase is dropped.
    function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit) external {
        require(msg.sender == owner() || msg.sender == guardian, "DB/not-brake");
        require(outLimit <= outLimits[eid].limit && inLimit <= inLimits[eid].limit, "DB/not-lower");
        _applyLimits(eid, outLimit, inLimit, outLimits[eid].window);
    }

    function _applyLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window) internal {
        Limit storage o = outLimits[eid];
        Limit storage i = inLimits[eid];
        o.used = uint128(_decayed(o)); o.at = uint64(block.timestamp); o.limit = outLimit; o.window = window;
        i.used = uint128(_decayed(i)); i.at = uint64(block.timestamp); i.limit = inLimit; i.window = window;
        delete pendingLimits[eid];
        emit LimitsSet(eid, outLimit, inLimit, window);
    }

    function _decayed(Limit storage l) internal view returns (uint256) {
        if (l.window == 0) return l.used;
        uint256 decay = uint256(l.limit) * (block.timestamp - l.at) / l.window;
        return decay >= l.used ? 0 : l.used - decay;
    }

    /// @notice What can cross now on this lane, out and in.
    function available(uint32 eid) external view returns (uint256 out_, uint256 in_) {
        uint256 o = _decayed(outLimits[eid]);
        uint256 i = _decayed(inLimits[eid]);
        out_ = outLimits[eid].limit > o ? outLimits[eid].limit - o : 0;
        in_ = inLimits[eid].limit > i ? inLimits[eid].limit - i : 0;
    }

    /// @dev true and recorded if amt fits; false (nothing recorded) if not.
    function _take(Limit storage l, uint256 amt) internal returns (bool) {
        uint256 u = _decayed(l) + amt;
        if (u > l.limit) return false;
        l.used = uint128(u);
        l.at = uint64(block.timestamp);
        return true;
    }

    // ── drawbridge DOWN / UP: the bridge's state as a computed view (2026-12-04, FINDINGS.md 29) ──────────────
    // A crossing completes only when the DESTINATION sends a return message (CONFIRM or BOUNCE), paid from the
    // destination's moat (Troll.fundAck reverts "TROLL/moat-dry"). So a lane is truly DOWN, carrying value end to end,
    // only when governance has it open, the value window has room, and the moat can pay the trip back. Read
    // `gate(dst)` on the source and `ackCapacity(src)` on the destination; both must be green. Nothing here moves
    // value: when the moat is dry the funds are not lost (LayerZero keeps the message for retry once the moat is
    // refilled), but the crossing waits, so clients and agents check before they raise.
    bytes32 public constant GATE_DOWN = "DOWN";
    bytes32 public constant GATE_NO_LANE = "UP:NO_LANE";
    bytes32 public constant GATE_FROZEN = "UP:FROZEN";
    bytes32 public constant GATE_NO_LIMIT = "UP:NO_LIMIT"; // default-deny: no value window set
    bytes32 public constant GATE_WINDOW_FULL = "UP:WINDOW_FULL"; // the window is spent; it refills linearly
    bytes32 public constant GATE_MOAT_DRY = "UP:MOAT_DRY"; // this side could not pay a return message to `eid`

    /// @notice The LayerZero fee, in this chain's native unit, for one return message (CONFIRM/BOUNCE) to `eid`.
    function ackFee(uint32 eid) public view returns (uint256) {
        return _lzFee(eid, abi.encode(MSG_CONFIRM, bytes32(0)), _defaultAckOptions());
    }

    /// @notice How many return messages to `eid` this side's moat can pay right now (0 while the lane is not active).
    function ackCapacity(uint32 eid) public view returns (uint256) {
        if (!lanes[eid].active) return 0;
        uint256 f = ackFee(eid);
        return f == 0 ? type(uint256).max : troll.moat() / f;
    }

    /// @notice This side's half of the drawbridge for the lane to `eid`: DOWN, or UP with the reason. The lane to `eid`
    ///         also carries crossings from `eid` to here, which this moat must answer, so a dry moat raises it too.
    function gate(uint32 eid) external view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares) {
        Lane memory l = lanes[eid];
        // the peer is set at activation, and quoting a return message needs it: before that there is no fare to quote
        if (!l.active) return (false, GATE_NO_LANE, 0, 0);
        returnFares = ackCapacity(eid);
        if (l.frozen) return (false, GATE_FROZEN, 0, returnFares);
        Limit storage o = outLimits[eid];
        if (o.limit == 0) return (false, GATE_NO_LIMIT, 0, returnFares);
        uint256 used = _decayed(o);
        canSend = o.limit > used ? o.limit - used : 0;
        if (canSend < 1e12) return (false, GATE_WINDOW_FULL, canSend, returnFares);
        if (returnFares == 0) return (false, GATE_MOAT_DRY, canSend, returnFares);
        return (true, GATE_DOWN, canSend, returnFares);
    }

    function laneCount() external view returns (uint256) {
        return laneEids.length;
    }

    /// @dev Peers change only through the lane registry.
    function setPeer(uint32, bytes32) public pure override {
        revert("DB/use-lanes");
    }

    /// @dev (fix 2026-12-03) OAppCore makes the deployer the endpoint delegate, and the endpoint lets the delegate change
    ///      this OApp's verifier and library config (EndpointV2._assertAuthorized). Renouncing ownership left that power
    ///      with the old owner. Keep delegate == owner on every ownership change.
    function transferOwnership(address newOwner) public override onlyOwner {
        endpoint.setDelegate(newOwner);
        super.transferOwnership(newOwner);
    }

    function renounceOwnership() public override onlyOwner {
        endpoint.setDelegate(address(0));
        super.renounceOwnership();
    }

    // ── OPEN ────────────────────────────────────────────────────────────────
    function raise(uint32 dstEid, address to, uint128 amt, bytes calldata options)
        external
        payable
        returns (bytes32 id)
    {
        uint256 g0 = gasleft();
        require(amt > 0, "DB/zero");
        // no mint can ever land on address(0) (ERC-20 and HTS both refuse), so refuse it here before fees are spent
        require(to != address(0), "DB/to-zero");
        // whole multiples of 1e12 only: hPAI on Hedera has 6 decimals (HTS int64), so no lane ever carries dust
        // (new work, 2026-12-03; bridge/DESIGN.md, Naming)
        require(amt % DUST_UNIT == 0, "DB/dust");
        require(lanes[dstEid].active && !lanes[dstEid].frozen, "DB/lane-closed");
        require(_take(outLimits[dstEid], amt), "DB/rate-limit");
        id = keccak256(abi.encode(block.chainid, address(this), ++nonce, msg.sender, to, amt));

        pai.burn(msg.sender, amt); // effect first
        crossings[id] = Crossing(msg.sender, to, dstEid, amt, uint64(block.timestamp), Gate.OPEN);
        inFlight += amt;

        bytes memory payload = abi.encode(MSG_TRANSIT, id, to, amt, uint64(block.timestamp));
        // the owner's enforced options (the minimum destination gas) plus the caller's extra: no one can underfund delivery
        bytes memory opts = combineOptions(dstEid, uint16(MSG_TRANSIT), options);
        uint256 lzFee = _lzFee(dstEid, payload, opts);
        _lzSend(dstEid, payload, opts, MessagingFee(lzFee, 0), payable(address(this)));

        // golden toll on THIS call's chain fee, via the tollkeeper module
        uint256 callFee = (g0 - gasleft() + 42_000) * tx.gasprice;
        uint256 refund = troll.collect{value: msg.value - lzFee}(msg.sender, callFee);
        if (refund > 0) SafeTransferLib.safeTransferETH(payable(msg.sender), refund);

        emit GateOpened(id, msg.sender, dstEid, to, amt);
    }

    // ── DESTINATION: mint, then trigger the confirmation ─────────────────────
    function _lzReceive(Origin calldata origin, bytes32, bytes calldata payload, address, bytes calldata)
        internal
        override
    {
        uint8 kind = abi.decode(payload, (uint8));

        if (kind == MSG_TRANSIT) {
            (, bytes32 id, address to, uint128 amt, uint64 openedAt) =
                abi.decode(payload, (uint8, bytes32, address, uint128, uint64));

            // staleness gate: a transit older than RECLAIM_DELAY is refused —
            // this is what makes slam() on the source safe (no double-mint race).
            if (landed[id] == LANDED_CANCELLED || lanes[origin.srcEid].frozen || block.timestamp > openedAt + RECLAIM_DELAY) {
                landed[id] = LANDED_CANCELLED; // a stale transit can never mint later
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
                return;
            }
            if (landed[id] == LANDED_MINTED) return; // never twice (LZ is exactly-once per nonce; belt and braces)
            // inbound limit: over it, the transit bounces and the source refunds (2026-12-04)
            if (!_take(inLimits[origin.srcEid], amt)) {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit InboundLimited(id, origin.srcEid, amt);
                emit Bounced(id);
                return;
            }
            // A mint that fails here (hPAI: an HTS rule refused it, e.g. a contract recipient not associated) bounces
            // the crossing back to the source, which refunds. Before (2026-12-03) the revert left the LZ message stuck.
            try pai.mint(to, amt) {
                landed[id] = LANDED_MINTED;
                emit Lowered(origin.srcEid, to, amt);
                _ackBack(origin.srcEid, MSG_CONFIRM, id); // ← the db trigger
            } catch {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
            }
        } else if (kind == MSG_CONFIRM) {
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            Crossing storage c = crossings[id];
            if (c.gate != Gate.OPEN) return; // already closed or refunded: a duplicate CONFIRM must not jam the channel
            c.gate = Gate.CONFIRMED;
            emit GateConfirmed(id);
            _close(id); // confirm ⇒ close, same tx
        } else if (kind == MSG_RECLAIM) {
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            if (landed[id] == LANDED_MINTED) {
                _ackBack(origin.srcEid, MSG_CONFIRM, id); // it landed: confirm again, the source closes
            } else {
                landed[id] = LANDED_CANCELLED; // it never landed: cancel it, so a late transit bounces
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
            }
        } else if (kind == MSG_BOUNCE) {
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            Crossing memory c = crossings[id];
            if (c.gate == Gate.OPEN) {
                // refund the stale transit
                pai.mint(c.from, c.amt);
                inFlight -= c.amt;
                delete crossings[id];
                emit Slammed(id, c.from, c.amt);
            }
        }
    }

    // ── CLOSED — completely ──────────────────────────────────────────────────
    /// @dev Complete closure: record deleted (not flagged — DELETED), in-flight
    ///      settled, gate-down event emitted. Nothing pending survives closure.
    function _close(bytes32 id) internal {
        Crossing memory c = crossings[id];
        require(c.gate == Gate.CONFIRMED, "DB/not-confirmed");
        inFlight -= c.amt;
        delete crossings[id]; // closes COMPLETELY
        emit GateClosed(id, inFlight);
    }

    // ── failsafe: no crossing may hang open forever ──────────────────────────
    /// @notice Permissionless. After RECLAIM_DELAY with no confirmation, anyone may ask the destination to settle the
    ///         crossing: if it minted, it confirms again (the source closes); if not, it cancels the id and bounces
    ///         (the source refunds). The caller pays the RECLAIM message; the moat pays the answer.
    /// @dev    (fix 2026-12-03) The original refunded on the timer alone. A transit delivered in time whose CONFIRM
    ///         arrived late (executor delay, ACK gas or fees) then paid out twice: a refund here and a mint there.
    function slam(bytes32 id, bytes calldata options) external payable {
        Crossing memory c = crossings[id];
        require(c.gate == Gate.OPEN, "DB/not-open");
        require(block.timestamp > c.openedAt + RECLAIM_DELAY, "DB/too-soon");
        bytes memory payload = abi.encode(MSG_RECLAIM, id);
        bytes memory opts = combineOptions(c.dstEid, uint16(MSG_RECLAIM), options);
        uint256 fee = _lzFee(c.dstEid, payload, opts);
        require(msg.value >= fee, "DB/reclaim-fee");
        _lzSend(c.dstEid, payload, opts, MessagingFee(fee, 0), payable(msg.sender));
        if (msg.value > fee) SafeTransferLib.safeTransferETH(payable(msg.sender), msg.value - fee);
        emit ReclaimRequested(id);
    }

    // ── ACK plumbing: return messages paid from the tollkeeper's moat ─────────
    function _ackBack(uint32 dstEid, uint8 kind, bytes32 id) internal {
        bytes memory payload = abi.encode(kind, id);
        bytes memory options = _defaultAckOptions();
        uint256 fee = _lzFee(dstEid, payload, options);
        troll.fundAck(id, fee); // moat's only outflow
        _lzSend(dstEid, payload, options, MessagingFee(fee, 0), payable(address(this)));
    }

    function _lzFee(uint32 eid, bytes memory p, bytes memory o) internal view returns (uint256) {
        return _quote(eid, p, o, false).nativeFee;
    }

    /// @dev (fix 2026-12-03) 50_000 ran out of gas on a cold CONFIRM (deleting the crossing record), found by
    ///      the closure invariants. 150_000 leaves headroom; calibrate per chain (Hedera prices gas differently).
    uint128 public constant ACK_GAS = 150_000;

    function _defaultAckOptions() internal pure returns (bytes memory) {
        return OptionsBuilder.newOptions().addExecutorLzReceiveOption(ACK_GAS, 0);
    }

    /// @dev OAppSender._payNative demands msg.value == nativeFee exactly. Neither LZ send here can meet that:
    ///      raise() carries lzFee + toll in msg.value, and _ackBack runs inside lzReceive (msg.value 0), funded by
    ///      the moat's fundAck transfer. So pay from this contract's balance, which includes msg.value. raise()
    ///      cannot dip into ACK funds: when msg.value < lzFee, `msg.value - lzFee` underflows and reverts.
    ///      (fix 2026-12-03, found by test/DrawbridgeV2.lz.t.sol)
    function _payNative(uint256 _nativeFee) internal view override returns (uint256 nativeFee) {
        if (address(this).balance < _nativeFee) revert NotEnoughNative(address(this).balance);
        return _nativeFee;
    }

    receive() external payable {} // LZ refunds + moat ACK funding land here
}
