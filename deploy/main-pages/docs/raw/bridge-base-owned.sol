// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @title Owned: one owner, changed in two steps.
/// @dev Full description: owned.md
/// @author Professor Codephreak
abstract contract Owned {
    address public owner;
    address public pendingOwner;

    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error OwnableUnauthorizedAccount(address account);
    error OwnableInvalidOwner(address owner);

    constructor(address _owner) {
        if (_owner == address(0)) revert OwnableInvalidOwner(address(0));
        _setOwner(_owner);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert OwnableUnauthorizedAccount(msg.sender);
        _;
    }

    function transferOwnership(address next) public virtual onlyOwner {
        pendingOwner = next;
        emit OwnershipTransferStarted(owner, next);
    }

    function acceptOwnership() public virtual {
        if (msg.sender != pendingOwner || msg.sender == address(0)) revert OwnableUnauthorizedAccount(msg.sender);
        _setOwner(msg.sender);
    }

    function renounceOwnership() public virtual onlyOwner {
        _setOwner(address(0));
    }

    function _setOwner(address next) private {
        emit OwnershipTransferred(owner, next);
        owner = next;
        pendingOwner = address(0);
    }
}
