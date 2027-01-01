// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Governed} from "./governed.sol";
import {Limit, Limits} from "./limits.sol";

/// @title SpanLedger: who may create PAI on this chain, and how much. Kept by the token itself.
/// @notice Each span has a net cap (destroyed + allowance) and a limit per window on what it adds. Burning is never limited.
/// @dev Full description: span_ledger.md
/// @author Professor Codephreak
abstract contract SpanLedger is Governed {
    using Limits for Limit;

    /// @notice Add a span.
    uint256 public constant POWER_SPANS = 1;
    /// @notice Loosen a span.
    uint256 public constant POWER_LIMITS = 2;

    uint128 internal constant NO_NET_CAP = type(uint128).max;

    /// @notice Seconds a new span, or looser terms, wait in public.
    uint64 public immutable SPAN_DELAY;
    address public immutable well;
    address public immutable drawbridge;

    struct Terms {
        uint128 limit; // PAI units it may create per window
        uint64 window; // seconds
        uint128 allowance; // PAI units it may create beyond what it destroyed
    }

    struct Span {
        bool active;
        uint64 pausedUntil;
        uint128 allowance;
        int256 net; // destroyed minus created, PAI units
    }

    struct Pending {
        Terms terms;
        uint64 appliesAt; // 0 = none
    }

    mapping(address => Span) public spans;
    mapping(address => Limit) public mintLimits;
    mapping(address => Pending) public pendingSpans;
    address[] public spanList;

    event SpanProposed(address indexed span, uint128 limit, uint64 window, uint128 allowance, uint64 appliesAt);
    event SpanSet(address indexed span, uint128 limit, uint64 window, uint128 allowance);
    event SpanCancelled(address indexed span);
    event SpanPaused(address indexed span, uint64 until);

    error NotSpan(address caller);
    error SpanIsPaused(address span, uint64 until);
    error SpanOverLimit(address span, uint256 amt, uint256 room);
    error SpanOverNetCap(address span, uint256 amt, uint256 room);
    error SpanBurnsOnlyItsOwn(address span, address from);

    constructor(address _well, address _drawbridge, uint64 _spanDelay, Terms memory wellTerms, Terms memory bridgeTerms) {
        require(_well != address(0) && _drawbridge != address(0) && _well != _drawbridge, "SPAN/zero");
        well = _well;
        drawbridge = _drawbridge;
        SPAN_DELAY = _spanDelay;
        _activate(_well, wellTerms);
        _activate(_drawbridge, bridgeTerms);
    }

    function _allPowers() internal pure override returns (uint256) {
        return POWER_SPANS | POWER_LIMITS | POWER_GUARDIAN;
    }

    function _delay() internal view override returns (uint64) {
        return SPAN_DELAY;
    }

    // ── the two moves ───────────────────────────────────────────────────────────────────────────────────────────

    /// @dev Caller is a span, not paused, within its net cap and limit.
    function _enterMint(uint256 amt) internal {
        Span storage s = spans[msg.sender];
        if (!s.active) revert NotSpan(msg.sender);
        if (block.timestamp < s.pausedUntil) revert SpanIsPaused(msg.sender, s.pausedUntil);
        if (amt > type(uint128).max) revert SpanOverLimit(msg.sender, amt, 0);
        uint256 cap = _netRoom(s);
        if (amt > cap) revert SpanOverNetCap(msg.sender, amt, cap);
        if (!mintLimits[msg.sender].take(amt)) revert SpanOverLimit(msg.sender, amt, mintLimits[msg.sender].room());
        s.net -= int256(amt);
    }

    /// @dev The well and the Drawbridge name their own caller; any other span burns only its own.
    function _enterBurn(address from, uint256 amt) internal {
        Span storage s = spans[msg.sender];
        if (!s.active) revert NotSpan(msg.sender);
        if (msg.sender != well && msg.sender != drawbridge && from != msg.sender) {
            revert SpanBurnsOnlyItsOwn(msg.sender, from);
        }
        if (amt > type(uint128).max) revert SpanOverLimit(msg.sender, amt, 0);
        s.net += int256(amt);
        mintLimits[msg.sender].give(amt); // the limit is on what a span adds: going in and out must not use up everyone's day
    }

    function _netRoom(Span storage s) internal view returns (uint256) {
        if (s.allowance == NO_NET_CAP) return type(uint256).max;
        int256 r = s.net + int256(uint256(s.allowance));
        return r > 0 ? uint256(r) : 0;
    }

    /// @notice What `span` could create now.
    function mintable(address span) external view returns (uint256) {
        Span storage s = spans[span];
        if (!s.active || block.timestamp < s.pausedUntil) return 0;
        uint256 r = mintLimits[span].room();
        uint256 n = _netRoom(s);
        return r < n ? r : n;
    }

    function spanCount() external view returns (uint256) {
        return spanList.length;
    }

    // ── governing ───────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner. Tighter terms apply at once; a new span or looser terms wait SPAN_DELAY.
    function setSpan(address span, uint128 limit, uint64 window, uint128 allowance) external onlyOwner {
        require(window != 0 && span != address(0) && span != address(this), "SPAN/bad-args");
        bool active = spans[span].active;
        if (active && _tighter(span, limit, window, allowance)) {
            _set(span, Terms(limit, window, allowance));
            return;
        }
        require(_holds(active ? POWER_LIMITS : POWER_SPANS), "GOV/renounced");
        require(active || allowance != NO_NET_CAP, "SPAN/no-net-cap");
        uint64 at = uint64(block.timestamp) + SPAN_DELAY;
        pendingSpans[span] = Pending(Terms(limit, window, allowance), at);
        emit SpanProposed(span, limit, window, allowance, at);
    }

    /// @notice Anyone, after the delay.
    function applySpan(address span) external {
        Pending memory p = pendingSpans[span];
        require(p.appliesAt != 0 && block.timestamp >= p.appliesAt, "SPAN/delay");
        bool active = spans[span].active;
        require(_holds(active ? POWER_LIMITS : POWER_SPANS), "GOV/renounced");
        if (active) _set(span, p.terms);
        else _activate(span, p.terms);
    }

    /// @notice Owner or guardian. Drop a proposal.
    function cancelSpan(address span) external onlyBrake {
        delete pendingSpans[span];
        emit SpanCancelled(span);
    }

    /// @notice Owner or guardian. Tighten now; drops a pending change.
    function lowerSpan(address span, uint128 limit, uint128 allowance) external onlyBrake {
        uint64 window = mintLimits[span].window;
        require(_tighter(span, limit, window, allowance), "SPAN/not-lower");
        _set(span, Terms(limit, window, allowance));
    }

    /// @notice Owner or guardian. Stop creation for at most MAX_PAUSE.
    function pauseSpan(address span, uint64 seconds_) external onlyBrake {
        Span storage s = spans[span];
        require(s.active, "SPAN/not-active");
        s.pausedUntil = _pauseEnd(s.pausedUntil, seconds_);
        emit SpanPaused(span, s.pausedUntil);
    }

    /// @notice Guardian; the owner only while there is none.
    function unpauseSpan(address span) external onlyRelease {
        spans[span].pausedUntil = 0;
        emit SpanPaused(span, 0);
    }

    function _tighter(address span, uint128 limit, uint64 window, uint128 allowance) internal view returns (bool) {
        Limit storage l = mintLimits[span];
        return limit <= l.limit && window >= l.window && allowance <= spans[span].allowance;
    }

    function _activate(address span, Terms memory t) private {
        require(t.window != 0, "SPAN/window");
        spans[span].active = true;
        spanList.push(span);
        _set(span, t);
    }

    function _set(address span, Terms memory t) private {
        require(spans[span].active, "SPAN/not-active");
        spans[span].allowance = t.allowance;
        mintLimits[span].set(t.limit, t.window);
        delete pendingSpans[span];
        emit SpanSet(span, t.limit, t.window, t.allowance);
    }
}
