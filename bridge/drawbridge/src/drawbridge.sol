// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {OApp, Origin, MessagingFee, MessagingReceipt} from "@layerzerolabs/oapp-evm/contracts/oapp/OApp.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {OptionsBuilder} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OptionsBuilder.sol";
import {OAppOptionsType3, EnforcedOptionParam} from "@layerzerolabs/oapp-evm/contracts/oapp/libs/OAppOptionsType3.sol";
import {SafeTransferLib} from "solmate/utils/SafeTransferLib.sol";

/// @dev The PAI token on this chain: pai.sol, or hbar_pai.sol on Hedera.
interface IPAI {
    function mint(address to, uint256 amt) external;
    function burn(address from, uint256 amt) external;
}

interface ITroll {
    function moat() external view returns (uint256);
    function collect(address payer, uint256 callFee) external payable returns (uint256);
    function fundAck(bytes32 crossingId, uint256 fee) external;
}

/// @title Drawbridge: moves PAI between chains by burning it on one and minting it on the other.
/// @notice A LayerZero V2 application. The same contract runs on every chain, and each is the others' peer.
///
///         A crossing starts on the originating chain and ends there:
///         1. raise() burns the sender's PAI on the origin, records the crossing as OPEN, counts it in `inFlight`,
///            and sends a TRANSIT message. The sender pays the LayerZero fee and the toll (troll.sol).
///         2. The destination mints to the recipient and answers CONFIRM. If it cannot or must not mint (the lane is
///            frozen, the inbound limit is full, the transit is older than RECLAIM_DELAY, or the token refuses the
///            recipient) it mints nothing and answers BOUNCE. The destination's moat pays for the answer.
///         3. Back on the origin, CONFIRM deletes the crossing; BOUNCE mints the PAI back to the sender and deletes
///            it. Either way `inFlight` falls by the amount and nothing about the crossing remains.
///         4. If no answer comes within RECLAIM_DELAY, anyone can call slam(): the origin asks the destination to
///            settle, and the destination answers CONFIRM if it minted, or cancels the crossing and answers BOUNCE.
///         The destination keeps one record per crossing (`landed`), so a crossing is minted or cancelled exactly
///         once, never both, whatever order messages arrive in.
///
///         Lanes. A lane is the peer on one other chain. The owner proposes it; after LANE_DELAY anyone activates
///         it; once active it can never be repointed or removed, only frozen, one way. A frozen lane takes no new
///         crossings and mints nothing, but answers for crossings already in flight still settle.
///
///         Limits. Each lane has a value limit per time window, out and in, which refills linearly. A lane with no
///         limit carries nothing. Over the outbound limit raise() reverts; over the inbound limit the crossing
///         bounces. Lowering a limit is immediate; raising one on an active lane waits LANE_DELAY.
///
///         Roles. The owner proposes lanes, sets limits, the guardian and the enforced message options. The guardian
///         can only freeze a lane and lower its limits. Neither can mint, move a balance, or touch a crossing.
///
///         Amounts are PAI units with 18 decimals, in whole multiples of 1e12 (the 6-decimal step of USDC and of
///         hbarPAI on Hedera).
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§3 messages and state machine, §5 drawbridge DOWN/UP, §6 limits and roles)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract Drawbridge is OApp, OAppOptionsType3, Ownable2Step {
    using OptionsBuilder for bytes;

    // Message kinds: the first word of every payload.
    uint8 constant MSG_TRANSIT = 1; // origin -> destination: mint this crossing
    uint8 constant MSG_CONFIRM = 2; // destination -> origin: minted, close it
    uint8 constant MSG_BOUNCE = 3; // destination -> origin: not minted and never will be, refund it
    uint8 constant MSG_RECLAIM = 4; // origin -> destination: settle this late crossing one way or the other

    // Values of `landed`.
    uint8 constant LANDED_MINTED = 1;
    uint8 constant LANDED_CANCELLED = 2;

    enum Gate {
        NONE,
        OPEN,
        CONFIRMED
    }

    /// @dev A crossing raised on this chain and not yet settled.
    struct Crossing {
        address from; // who raised it, and who a bounce refunds
        address to; // the recipient on the destination
        uint32 dstEid; // the destination's LayerZero endpoint id
        uint128 amt; // PAI units, 18 decimals
        uint64 openedAt; // block time of raise()
        Gate gate;
    }

    /// @notice Amounts must be whole multiples of this.
    uint256 public constant DUST_UNIT = 1e12;
    /// @notice The PAI token on this chain.
    IPAI public immutable pai;
    /// @notice The tollkeeper and moat on this chain.
    ITroll public immutable troll;
    /// @notice How long a crossing may stay open before slam() is allowed, and the age past which a transit is refused.
    uint256 public constant RECLAIM_DELAY = 30 days;

    /// @notice Crossings raised here and not yet settled, by id. A settled crossing is deleted.
    mapping(bytes32 => Crossing) public crossings;
    /// @notice PAI burned here whose crossings are not yet settled.
    uint256 public inFlight;
    /// @notice Count of crossings raised here; part of each crossing's id.
    uint256 public nonce;
    /// @notice For crossings arriving here, by id: 0 unseen, 1 minted, 2 cancelled. Written once, never cleared.
    mapping(bytes32 => uint8) public landed;

    struct Lane {
        bytes32 peer; // the Drawbridge on the other chain
        uint64 activatesAt; // when it may be activated; 0 = never proposed
        bool active;
        bool frozen;
    }

    /// @notice Lanes by the other chain's endpoint id.
    mapping(uint32 => Lane) public lanes;
    /// @notice Every endpoint id ever proposed, in order.
    uint32[] public laneEids;
    /// @notice Seconds between proposing a lane, or a higher limit, and being able to apply it.
    uint64 public immutable LANE_DELAY;

    event GateOpened(bytes32 indexed id, address from, uint32 dstEid, address to, uint256 amt);
    event GateConfirmed(bytes32 indexed id);
    event GateClosed(bytes32 indexed id, uint256 inFlightAfter);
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

    /// @dev One direction of one lane. `used` falls linearly to zero over one `window`.
    struct Limit {
        uint128 limit; // PAI units (18 decimals) per window; 0 = nothing may cross
        uint64 window; // seconds
        uint128 used; // as of `at`
        uint64 at; // block time of the last update
    }
    struct PendingLimits {
        uint128 outLimit;
        uint128 inLimit;
        uint64 window;
        uint64 appliesAt; // 0 = none
    }
    /// @notice Limit on value leaving for each lane.
    mapping(uint32 => Limit) public outLimits;
    /// @notice Limit on value arriving from each lane.
    mapping(uint32 => Limit) public inLimits;
    /// @notice A higher limit waiting for its delay.
    mapping(uint32 => PendingLimits) public pendingLimits;
    /// @notice May freeze a lane and lower its limits, and nothing else.
    address public guardian;

    /// @param _endpoint  The LayerZero V2 endpoint on this chain.
    /// @param _owner     The first owner, and the endpoint delegate for this application.
    /// @param _laneDelay LANE_DELAY, in seconds.
    constructor(address _endpoint, address _pai, address _troll, address _owner, uint64 _laneDelay)
        OApp(_endpoint, _owner)
        Ownable(_owner)
    {
        pai = IPAI(_pai);
        troll = ITroll(_troll);
        LANE_DELAY = _laneDelay;
    }

    // ── powers the owner can give up ──────────────────────────────────────────────────────────────────────────────
    // Each owner power that could harm the bridge can be given up on its own, for good. A power given up is gone
    // for every later owner too. The brake (freezeLane, lowerLimits) is not a power in this list: it only ever
    // stops or slows the bridge, and it stays.

    /// @notice Add a lane: proposeLane(). A lane's peer can mint here, within the lane's limit.
    uint256 public constant POWER_LANES = 1;
    /// @notice Raise a lane's limits or shorten its window: setLimits() beyond what is already set, and applyLimits().
    uint256 public constant POWER_LIMITS = 2;
    /// @notice Be the LayerZero delegate: choose the libraries and verifiers that decide which messages are real.
    uint256 public constant POWER_VERIFIERS = 4;
    /// @notice Set the minimum delivery gas: setEnforcedOptions().
    uint256 public constant POWER_OPTIONS = 8;
    /// @notice Name or remove the guardian: setGuardian().
    uint256 public constant POWER_GUARDIAN = 16;
    uint256 constant ALL_POWERS = 31;

    /// @notice The powers given up so far, as a sum of the POWER_ constants. Bits are only ever added.
    uint256 public renounced;

    event PowersRenounced(uint256 powers, uint256 renounced);

    /// @notice Owner. Give up `powers` (a sum of POWER_ constants) for good. There is no way back.
    /// @dev    Giving up POWER_VERIFIERS clears the LayerZero delegate, so the libraries and verifiers stay as they
    ///         are at that moment. Pin them first: a lane left on LayerZero's defaults follows the defaults.
    function renounce(uint256 powers) external onlyOwner {
        require(powers != 0 && powers <= ALL_POWERS, "DB/powers");
        renounced |= powers;
        if (powers & POWER_VERIFIERS != 0) endpoint.setDelegate(address(0));
        emit PowersRenounced(powers, renounced);
    }

    /// @dev True while the owner still holds `power`.
    function _holds(uint256 power) internal view returns (bool) {
        return renounced & power == 0;
    }

    /// @dev LayerZero's setDelegate() is owner-only and cannot be overridden, so its lock is applied here: once
    ///      POWER_VERIFIERS is given up, the owner check fails for that one function.
    function _checkOwner() internal view override {
        if (msg.sig == this.setDelegate.selector) require(_holds(POWER_VERIFIERS), "DB/renounced");
        super._checkOwner();
    }

    /// @notice Owner, while it holds POWER_OPTIONS. Set the minimum LayerZero options (delivery gas) per lane.
    function setEnforcedOptions(EnforcedOptionParam[] calldata _enforcedOptions) public override onlyOwner {
        require(_holds(POWER_OPTIONS), "DB/renounced");
        _setEnforcedOptions(_enforcedOptions);
    }

    // ── lanes ──────────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner. Propose `peer` as the Drawbridge on chain `eid`. Replaces an earlier proposal that is not yet
    ///         active, and restarts its delay. Reverts once the lane is active.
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

    /// @notice Anyone, once the delay has passed: switch a proposed lane on and set its peer.
    function activateLane(uint32 eid) external {
        Lane storage l = lanes[eid];
        require(l.activatesAt != 0 && !l.active, "DB/not-pending");
        require(block.timestamp >= l.activatesAt, "DB/lane-delay");
        l.active = true;
        _setPeer(eid, l.peer);
        emit LaneActivated(eid, l.peer);
    }

    /// @notice Owner or guardian. Freeze an active lane, for good. It then takes no new crossings and mints
    ///         nothing; a transit that arrives bounces, and answers for crossings in flight still settle.
    function freezeLane(uint32 eid) external {
        require(msg.sender == owner() || msg.sender == guardian, "DB/not-brake");
        require(lanes[eid].active, "DB/not-active");
        lanes[eid].frozen = true;
        emit LaneFrozen(eid);
    }

    /// @notice Owner. Name the guardian; the zero address means none.
    function setGuardian(address g) external onlyOwner {
        require(_holds(POWER_GUARDIAN), "DB/renounced");
        guardian = g;
        emit GuardianSet(g);
    }

    /// @notice Owner. Set a lane's limits (PAI units per `window` seconds), out and in. They apply at once if the
    ///         lane is not yet active, or if neither limit rises and the window does not shrink. Otherwise they wait
    ///         LANE_DELAY as a pending change, which anyone then applies with applyLimits().
    function setLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window) external onlyOwner {
        require(window > 0, "DB/window");
        Lane storage l = lanes[eid];
        require(l.activatesAt != 0, "DB/no-lane");
        bool tighter = outLimit <= outLimits[eid].limit && inLimit <= inLimits[eid].limit && window >= outLimits[eid].window;
        require(tighter || _holds(POWER_LIMITS), "DB/renounced");
        if (!l.active || tighter) {
            _applyLimits(eid, outLimit, inLimit, window);
        } else {
            uint64 at = uint64(block.timestamp) + LANE_DELAY;
            pendingLimits[eid] = PendingLimits(outLimit, inLimit, window, at);
            emit LimitsPending(eid, outLimit, inLimit, window, at);
        }
    }

    /// @notice Anyone, once the delay has passed: apply a lane's pending limits.
    function applyLimits(uint32 eid) external {
        PendingLimits memory p = pendingLimits[eid];
        require(_holds(POWER_LIMITS), "DB/renounced"); // a raise queued before the power was given up never applies
        require(p.appliesAt != 0 && block.timestamp >= p.appliesAt, "DB/limits-delay");
        _applyLimits(eid, p.outLimit, p.inLimit, p.window);
    }

    /// @notice Owner or guardian. Lower a lane's limits now. Reverts if either would rise. Drops a pending change.
    function lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit) external {
        require(msg.sender == owner() || msg.sender == guardian, "DB/not-brake");
        require(outLimit <= outLimits[eid].limit && inLimit <= inLimits[eid].limit, "DB/not-lower");
        _applyLimits(eid, outLimit, inLimit, outLimits[eid].window);
    }

    /// @dev Bring `used` up to date at the old rate, then write the new limits and clear any pending change.
    function _applyLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window) internal {
        Limit storage o = outLimits[eid];
        Limit storage i = inLimits[eid];
        o.used = uint128(_decayed(o)); o.at = uint64(block.timestamp); o.limit = outLimit; o.window = window;
        i.used = uint128(_decayed(i)); i.at = uint64(block.timestamp); i.limit = inLimit; i.window = window;
        delete pendingLimits[eid];
        emit LimitsSet(eid, outLimit, inLimit, window);
    }

    /// @dev `used` now: it falls by `limit` per `window`, linearly, and stops at zero.
    function _decayed(Limit storage l) internal view returns (uint256) {
        if (l.window == 0) return l.used;
        uint256 decay = uint256(l.limit) * (block.timestamp - l.at) / l.window;
        return decay >= l.used ? 0 : l.used - decay;
    }

    /// @notice PAI units that can cross on this lane right now, out and in.
    function available(uint32 eid) external view returns (uint256 out_, uint256 in_) {
        uint256 o = _decayed(outLimits[eid]);
        uint256 i = _decayed(inLimits[eid]);
        out_ = outLimits[eid].limit > o ? outLimits[eid].limit - o : 0;
        in_ = inLimits[eid].limit > i ? inLimits[eid].limit - i : 0;
    }

    /// @dev Count `amt` against the limit and return true if it fits; return false and change nothing if not.
    function _take(Limit storage l, uint256 amt) internal returns (bool) {
        uint256 u = _decayed(l) + amt;
        if (u > l.limit) return false;
        l.used = uint128(u);
        l.at = uint64(block.timestamp);
        return true;
    }

    // ── drawbridge DOWN / UP ────────────────────────────────────────────────────────────────────────────────────
    // A crossing settles only when the destination sends its answer, and the destination's moat pays for that. So a
    // lane carries value end to end only when it is active, not frozen, has room in its limit, and the moat can pay
    // an answer. gate() reports this side's half; a client reads it on both chains before it raises. These are
    // views and move nothing. If a moat is dry the answer waits in LayerZero until the moat is refilled.

    bytes32 public constant GATE_DOWN = "DOWN";
    bytes32 public constant GATE_NO_LANE = "UP:NO_LANE";
    bytes32 public constant GATE_FROZEN = "UP:FROZEN";
    bytes32 public constant GATE_NO_LIMIT = "UP:NO_LIMIT"; // the outbound limit is zero
    bytes32 public constant GATE_WINDOW_FULL = "UP:WINDOW_FULL"; // the outbound limit is used up for now
    bytes32 public constant GATE_MOAT_DRY = "UP:MOAT_DRY"; // this side's moat cannot pay one answer to `eid`

    /// @notice The LayerZero fee, in this chain's coin, for one answer (CONFIRM or BOUNCE) to `eid`.
    function ackFee(uint32 eid) public view returns (uint256) {
        return _lzFee(eid, abi.encode(MSG_CONFIRM, bytes32(0)), _defaultAckOptions());
    }

    /// @notice How many answers to `eid` this side's moat can pay now. Zero while the lane is not active.
    function ackCapacity(uint32 eid) public view returns (uint256) {
        if (!lanes[eid].active) return 0;
        uint256 f = ackFee(eid);
        return f == 0 ? type(uint256).max : troll.moat() / f;
    }

    /// @notice This side's half of the lane to `eid`.
    /// @return down        True if a crossing can be raised here now.
    /// @return reason      "DOWN", or "UP:" and why (the GATE_ constants).
    /// @return canSend     PAI units left in the outbound limit now.
    /// @return returnFares How many answers to `eid` this side's moat can pay.
    function gate(uint32 eid) external view returns (bool down, bytes32 reason, uint256 canSend, uint256 returnFares) {
        Lane memory l = lanes[eid];
        // no peer before activation, so no fee can be quoted yet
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

    /// @notice How many lanes have been proposed (the length of laneEids).
    function laneCount() external view returns (uint256) {
        return laneEids.length;
    }

    /// @dev Disabled. A peer is set only by activateLane().
    function setPeer(uint32, bytes32) public pure override {
        revert("DB/use-lanes");
    }

    /// @notice Owner. Offer the bridge to `newOwner`. Nothing changes until `newOwner` calls acceptOwnership(), so
    ///         ownership cannot go to an address that cannot act. A new offer replaces the last one.
    function transferOwnership(address newOwner) public override(Ownable, Ownable2Step) onlyOwner {
        Ownable2Step.transferOwnership(newOwner);
    }

    /// @notice The offered address takes ownership, and becomes the LayerZero delegate in the same call unless
    ///         POWER_VERIFIERS was given up.
    /// @dev    The delegate can change this application's LayerZero libraries and verifiers, so it must always be the
    ///         owner and never a previous one.
    function acceptOwnership() public override {
        super.acceptOwnership();
        if (_holds(POWER_VERIFIERS)) endpoint.setDelegate(msg.sender);
    }

    /// @notice Owner. Give up ownership, and every power with it, for good; clears the LayerZero delegate too.
    ///         The guardian's brake stays.
    function renounceOwnership() public override onlyOwner {
        renounced = ALL_POWERS;
        endpoint.setDelegate(address(0));
        super.renounceOwnership();
    }

    function _transferOwnership(address newOwner) internal override(Ownable, Ownable2Step) {
        Ownable2Step._transferOwnership(newOwner);
    }

    // ── a crossing, from the originating chain ───────────────────────────────────────────────────────────────────

    /// @notice Start a crossing: burn `amt` of the caller's PAI here and send it to `to` on chain `dstEid`.
    ///         msg.value must cover the LayerZero fee and the toll; what is left over is returned.
    /// @param dstEid  The destination's LayerZero endpoint id. Its lane must be active and not frozen.
    /// @param to      The recipient on the destination. Not the zero address.
    /// @param amt     PAI units (18 decimals): above zero, a whole multiple of 1e12, within the outbound limit.
    /// @param options Extra LayerZero options, added to the minimum the owner enforces for this lane.
    /// @return id     The crossing's id, unique across chains.
    function raise(uint32 dstEid, address to, uint128 amt, bytes calldata options)
        external
        payable
        returns (bytes32 id)
    {
        uint256 g0 = gasleft();
        require(amt > 0, "DB/zero");
        require(to != address(0), "DB/to-zero");
        require(amt % DUST_UNIT == 0, "DB/dust");
        require(lanes[dstEid].active && !lanes[dstEid].frozen, "DB/lane-closed");
        require(_take(outLimits[dstEid], amt), "DB/rate-limit");
        id = keccak256(abi.encode(block.chainid, address(this), ++nonce, msg.sender, to, amt));

        pai.burn(msg.sender, amt);
        crossings[id] = Crossing(msg.sender, to, dstEid, amt, uint64(block.timestamp), Gate.OPEN);
        inFlight += amt;

        bytes memory payload = abi.encode(MSG_TRANSIT, id, to, amt, uint64(block.timestamp));
        // the enforced minimum destination gas, plus the caller's extra
        bytes memory opts = combineOptions(dstEid, uint16(MSG_TRANSIT), options);
        uint256 lzFee = _lzFee(dstEid, payload, opts);
        _lzSend(dstEid, payload, opts, MessagingFee(lzFee, 0), payable(address(this)));

        // the toll is charged on this call's gas fee; 42,000 stands for the gas the call cannot measure itself
        uint256 callFee = (g0 - gasleft() + 42_000) * tx.gasprice;
        uint256 refund = troll.collect{value: msg.value - lzFee}(msg.sender, callFee);
        if (refund > 0) SafeTransferLib.safeTransferETH(payable(msg.sender), refund);

        emit GateOpened(id, msg.sender, dstEid, to, amt);
    }

    // ── messages ────────────────────────────────────────────────────────────────────────────────────────────────

    /// @dev Every message from a peer lands here. LayerZero delivers each one once and only from the lane's peer.
    function _lzReceive(Origin calldata origin, bytes32, bytes calldata payload, address, bytes calldata)
        internal
        override
    {
        uint8 kind = abi.decode(payload, (uint8));

        if (kind == MSG_TRANSIT) {
            (, bytes32 id, address to, uint128 amt, uint64 openedAt) =
                abi.decode(payload, (uint8, bytes32, address, uint128, uint64));

            // Destination. Refuse, and cancel for good, a transit that was already cancelled, that comes from a
            // frozen lane, or that is older than RECLAIM_DELAY (the origin may already be reclaiming it).
            if (landed[id] == LANDED_CANCELLED || lanes[origin.srcEid].frozen || block.timestamp > openedAt + RECLAIM_DELAY) {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
                return;
            }
            if (landed[id] == LANDED_MINTED) return; // never mint twice
            // over the inbound limit: bounce
            if (!_take(inLimits[origin.srcEid], amt)) {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit InboundLimited(id, origin.srcEid, amt);
                emit Bounced(id);
                return;
            }
            // mint and confirm; if the token refuses the mint, bounce
            try pai.mint(to, amt) {
                landed[id] = LANDED_MINTED;
                emit Lowered(origin.srcEid, to, amt);
                _ackBack(origin.srcEid, MSG_CONFIRM, id);
            } catch {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
            }
        } else if (kind == MSG_CONFIRM) {
            // Origin. The destination minted: close the crossing. A second CONFIRM finds nothing and does nothing.
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            Crossing storage c = crossings[id];
            if (c.gate != Gate.OPEN) return;
            c.gate = Gate.CONFIRMED;
            emit GateConfirmed(id);
            _close(id);
        } else if (kind == MSG_RECLAIM) {
            // Destination. The origin asks for a late crossing to be settled: confirm again if it was minted;
            // otherwise cancel it, so a transit that turns up later bounces, and tell the origin to refund.
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            if (landed[id] == LANDED_MINTED) {
                _ackBack(origin.srcEid, MSG_CONFIRM, id);
            } else {
                landed[id] = LANDED_CANCELLED;
                _ackBack(origin.srcEid, MSG_BOUNCE, id);
                emit Bounced(id);
            }
        } else if (kind == MSG_BOUNCE) {
            // Origin. The destination did not mint and never will: mint the PAI back to the sender and delete.
            (, bytes32 id) = abi.decode(payload, (uint8, bytes32));
            Crossing memory c = crossings[id];
            if (c.gate == Gate.OPEN) {
                pai.mint(c.from, c.amt);
                inFlight -= c.amt;
                delete crossings[id];
                emit Slammed(id, c.from, c.amt);
            }
        }
    }

    /// @dev Close a confirmed crossing: take it out of inFlight and delete its record.
    function _close(bytes32 id) internal {
        Crossing memory c = crossings[id];
        require(c.gate == Gate.CONFIRMED, "DB/not-confirmed");
        inFlight -= c.amt;
        delete crossings[id];
        emit GateClosed(id, inFlight);
    }

    /// @notice Anyone, for a crossing still open RECLAIM_DELAY after it was raised: ask the destination to settle
    ///         it. If the destination minted, it confirms and the crossing closes; if not, it cancels the crossing
    ///         and the origin refunds the sender. msg.value pays this request's LayerZero fee, and the rest is
    ///         returned; the destination's moat pays the answer.
    /// @dev    The origin never refunds on the timer alone: only the destination knows whether it minted.
    /// @param options Extra LayerZero options, added to the enforced minimum for this lane.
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

    /// @dev Send an answer (CONFIRM or BOUNCE) to `dstEid`, paid from the moat. Reverts if the moat is dry, and
    ///      LayerZero then keeps the incoming message for a retry.
    function _ackBack(uint32 dstEid, uint8 kind, bytes32 id) internal {
        bytes memory payload = abi.encode(kind, id);
        bytes memory options = _defaultAckOptions();
        uint256 fee = _lzFee(dstEid, payload, options);
        troll.fundAck(id, fee);
        _lzSend(dstEid, payload, options, MessagingFee(fee, 0), payable(address(this)));
    }

    /// @dev The LayerZero fee in this chain's coin for payload `p` to `eid` with options `o`.
    function _lzFee(uint32 eid, bytes memory p, bytes memory o) internal view returns (uint256) {
        return _quote(eid, p, o, false).nativeFee;
    }

    /// @notice Destination gas bought for each answer. Handling a CONFIRM or a BOUNCE must fit in it.
    uint128 public constant ACK_GAS = 150_000;

    function _defaultAckOptions() internal pure returns (bytes memory) {
        return OptionsBuilder.newOptions().addExecutorLzReceiveOption(ACK_GAS, 0);
    }

    /// @dev LayerZero's default requires msg.value to equal the fee exactly. Here the fee is paid from this
    ///      contract's balance instead: raise() carries fee and toll together in msg.value, and an answer is sent
    ///      with no msg.value, funded by the moat just before. raise() cannot spend the moat's coin: if msg.value
    ///      is below the fee, `msg.value - lzFee` underflows and the call reverts.
    function _payNative(uint256 _nativeFee) internal view override returns (uint256 nativeFee) {
        if (address(this).balance < _nativeFee) revert NotEnoughNative(address(this).balance);
        return _nativeFee;
    }

    /// @dev Receives the moat's payment for an answer, and refunds from LayerZero and the Troll.
    receive() external payable {}
}
