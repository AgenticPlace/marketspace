// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {Owned} from "./owned.sol";

/// @title Governed: an owner whose powers can be given up, and a guardian who can only brake.
/// @dev Full description: governed.md
/// @author Professor Codephreak
abstract contract Governed is Owned {
    /// @notice Name or replace the guardian.
    uint256 public constant POWER_GUARDIAN = 16;
    /// @notice The longest one pause may last.
    uint64 public constant MAX_PAUSE = 7 days;

    /// @notice Powers given up for good, as a sum of POWER_ bits.
    uint256 public renounced;
    address public guardian;

    /// @notice A proposed guardian, and when it may be applied (0 = none).
    address public nextGuardian;
    uint64 public nextGuardianAt;

    event PowersRenounced(uint256 powers, uint256 renounced);
    event GuardianSet(address indexed guardian);
    event GuardianProposed(address indexed guardian, uint64 appliesAt);
    event Lockdown(address indexed guardian);

    function _allPowers() internal pure virtual returns (uint256);

    function _delay() internal view virtual returns (uint64);

    function _holds(uint256 power) internal view returns (bool) {
        return renounced & power == 0;
    }

    modifier onlyBrake() {
        require(msg.sender == owner || msg.sender == guardian, "GOV/not-brake");
        _;
    }

    /// @dev The guardian; the owner only while there is none.
    modifier onlyRelease() {
        require(msg.sender == (guardian == address(0) ? owner : guardian), "GOV/not-release");
        _;
    }

    /// @notice Owner. Give up powers for good.
    function renounce(uint256 powers) external onlyOwner {
        require(powers != 0 && powers | _allPowers() == _allPowers(), "GOV/powers");
        renounced |= powers;
        emit PowersRenounced(powers, renounced);
    }

    /// @notice Owner. Give up ownership and every power for good.
    function renounceOwnership() public override onlyOwner {
        renounced = _allPowers();
        emit PowersRenounced(renounced, renounced);
        super.renounceOwnership();
    }

    /// @notice Owner. The first guardian at once; a later one after the delay.
    function setGuardian(address g) external onlyOwner {
        require(_holds(POWER_GUARDIAN), "GOV/renounced");
        if (guardian == address(0)) {
            _setGuardian(g);
        } else {
            nextGuardian = g;
            nextGuardianAt = uint64(block.timestamp) + _delay();
            emit GuardianProposed(g, nextGuardianAt);
        }
    }

    /// @notice Anyone, after the delay.
    function applyGuardian() external {
        require(_holds(POWER_GUARDIAN), "GOV/renounced");
        require(nextGuardianAt != 0 && block.timestamp >= nextGuardianAt, "GOV/delay");
        _setGuardian(nextGuardian);
    }

    function _setGuardian(address g) private {
        guardian = g;
        nextGuardian = address(0);
        nextGuardianAt = 0;
        emit GuardianSet(g);
    }

    /// @notice Guardian. End every owner power for good; pending proposals die with them.
    function lockdown() external {
        require(msg.sender == guardian, "GOV/not-guardian");
        renounced = _allPowers();
        emit Lockdown(msg.sender);
        emit PowersRenounced(renounced, renounced);
    }

    /// @dev Never past MAX_PAUSE, never sooner than `current`.
    function _pauseEnd(uint64 current, uint64 seconds_) internal view returns (uint64 end) {
        require(seconds_ != 0 && seconds_ <= MAX_PAUSE, "GOV/pause-length");
        end = uint64(block.timestamp) + seconds_;
        if (end < current) end = current;
    }
}
