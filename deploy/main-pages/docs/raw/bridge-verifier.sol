// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Governed} from "./base/governed.sol";
import {Owned} from "./base/owned.sol";

/// @title PAIVerifier: says whether PAI's own watchers saw something. One per chain.
/// @notice A statement counts only when both benches sign it, for this asker, on this chain. Holds nothing, mints nothing.
/// @dev Full description: verifier.md
/// @author Professor Codephreak
contract PAIVerifier is Governed {
    struct Bench {
        address[] watchers;
        uint256 quorum;
    }

    uint256 public constant POWER_BENCHES = 1;
    uint256 public constant MAX_BENCH = 15;

    /// @notice Seconds a change of benches waits in public.
    uint64 public immutable DELAY;
    /// @notice 1, 2, or 0 for neither.
    mapping(address => uint8) public benchOf;
    Bench[2] private _benches;
    /// @notice The one proposal that waits. A new one replaces it.
    bytes32 public pendingBenches;
    uint64 private _pendingAt;
    uint64 public haltedUntil;
    mapping(address => uint64) public lastHalt;

    event BenchesProposed(bytes32 indexed id, address[] first, uint256 firstQuorum, address[] second, uint256 secondQuorum, uint64 readyAt);
    event BenchesCancelled(bytes32 indexed id);
    event BenchesSeated(address[] first, uint256 firstQuorum, address[] second, uint256 secondQuorum);
    event Halted(address indexed by, uint64 until);

    error Halt(uint64 until);
    error NoBenches();
    error BadBench();
    error BadSignature();
    error NotOnBench(address signer, uint8 bench);
    error TooFewSignatures(uint8 bench, uint256 got, uint256 need);
    error NotReady();

    constructor(address _owner, uint64 delay) Owned(_owner) {
        DELAY = delay;
    }

    // ── the question ────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice What a watcher signs, as an Ethereum signed message.
    function digest(address asker, bytes32 statement) public view returns (bytes32) {
        return keccak256(abi.encode("PAI Verifier v1", block.chainid, address(this), asker, statement));
    }

    /// @notice Reverts unless both benches signed. Signers ascending. The caller must count a statement once.
    function verify(bytes32 statement, bytes[] calldata first, bytes[] calldata second) external view {
        if (block.timestamp < haltedUntil) revert Halt(haltedUntil);
        if (!seated()) revert NoBenches();
        bytes32 h = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest(msg.sender, statement)));
        _requireBench(1, h, first);
        _requireBench(2, h, second);
    }

    function _requireBench(uint8 bench, bytes32 h, bytes[] calldata sigs) private view {
        uint256 need = _benches[bench - 1].quorum;
        if (sigs.length < need) revert TooFewSignatures(bench, sigs.length, need);
        address last;
        for (uint256 i; i < sigs.length; ++i) {
            address s = _recover(h, sigs[i]);
            if (benchOf[s] != bench || s <= last) revert NotOnBench(s, bench);
            last = s;
        }
    }

    function _recover(bytes32 h, bytes calldata sig) private pure returns (address s) {
        if (sig.length != 65) revert BadSignature();
        bytes32 v = bytes32(sig[32:64]);
        // one form per signature: the upper half of the curve is refused
        if (uint256(v) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) revert BadSignature();
        s = ecrecover(h, uint8(sig[64]), bytes32(sig[:32]), v);
        if (s == address(0)) revert BadSignature();
    }

    // ── benches ─────────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Both benches are always seated together.
    function seated() public view returns (bool) {
        return _benches[0].quorum != 0;
    }

    function benchAt(uint8 bench) external view returns (address[] memory watchers, uint256 quorum) {
        Bench storage x = _benches[bench - 1];
        return (x.watchers, x.quorum);
    }

    /// @notice Owner. The first benches sit at once; later ones wait DELAY.
    function proposeBenches(address[] calldata a, uint256 qa, address[] calldata b, uint256 qb) external onlyOwner {
        require(_holds(POWER_BENCHES), "GOV/renounced");
        _checkBench(a, qa);
        _checkBench(b, qb);
        if (!seated()) return _seat(a, qa, b, qb);
        bytes32 id = keccak256(abi.encode(a, qa, b, qb));
        (pendingBenches, _pendingAt) = (id, uint64(block.timestamp) + DELAY);
        emit BenchesProposed(id, a, qa, b, qb, _pendingAt);
    }

    /// @notice When the benches with this hash may sit. Zero: not proposed.
    function benchesReadyAt(bytes32 id) public view returns (uint64) {
        return id == pendingBenches ? _pendingAt : 0;
    }

    /// @notice Anyone, after the delay.
    function seatBenches(address[] calldata a, uint256 qa, address[] calldata b, uint256 qb) external {
        require(_holds(POWER_BENCHES), "GOV/renounced");
        bytes32 id = keccak256(abi.encode(a, qa, b, qb));
        uint64 at = benchesReadyAt(id);
        if (at == 0 || block.timestamp < at) revert NotReady();
        (pendingBenches, _pendingAt) = (0, 0);
        _seat(a, qa, b, qb);
    }

    /// @notice Owner or guardian.
    function cancelBenches(bytes32 id) external onlyBrake {
        if (benchesReadyAt(id) == 0) revert NotReady();
        (pendingBenches, _pendingAt) = (0, 0);
        emit BenchesCancelled(id);
    }

    /// @dev More than half must sign: a bench cannot say two things.
    function _checkBench(address[] calldata w, uint256 q) private pure {
        if (q == 0 || q > w.length || 2 * q <= w.length || w.length > MAX_BENCH) revert BadBench();
    }

    function _seat(address[] calldata a, uint256 qa, address[] calldata b, uint256 qb) private {
        for (uint256 k; k < 2; ++k) {
            address[] storage old = _benches[k].watchers;
            for (uint256 i; i < old.length; ++i) delete benchOf[old[i]];
        }
        _fill(1, a, qa);
        _fill(2, b, qb);
        emit BenchesSeated(a, qa, b, qb);
    }

    function _fill(uint8 bench, address[] calldata w, uint256 q) private {
        for (uint256 i; i < w.length; ++i) {
            if (w[i] == address(0) || benchOf[w[i]] != 0) revert BadBench(); // twice, or on both benches
            benchOf[w[i]] = bench;
        }
        _benches[bench - 1] = Bench(w, q);
    }

    // ── brakes ──────────────────────────────────────────────────────────────────────────────────────────────────

    /// @notice Owner or guardian: 7 days at most. A watcher: one day, once a week.
    function halt(uint64 seconds_) external {
        if (msg.sender != owner && msg.sender != guardian) {
            if (benchOf[msg.sender] == 0) revert NotOnBench(msg.sender, 0);
            require(seconds_ <= 1 days, "VER/one-day");
            require(lastHalt[msg.sender] == 0 || block.timestamp >= lastHalt[msg.sender] + 7 days, "VER/once-a-week");
            lastHalt[msg.sender] = uint64(block.timestamp);
        }
        haltedUntil = _pauseEnd(haltedUntil, seconds_);
        emit Halted(msg.sender, haltedUntil);
    }

    /// @notice Guardian; the owner only while there is none.
    function unhalt() external onlyRelease {
        haltedUntil = 0;
        emit Halted(msg.sender, 0);
    }

    function _allPowers() internal pure override returns (uint256) {
        return POWER_BENCHES | POWER_GUARDIAN;
    }

    function _delay() internal view override returns (uint64) {
        return DELAY;
    }
}
