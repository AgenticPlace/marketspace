// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title TestOwned
/// @notice Test only. A contract with options that only its owner can set and two step ownership
contract TestOwned {
    address public owner;
    address public pendingOwner;
    mapping(string => uint256) public options;

    error NotOwner(address caller);
    error CalledBack();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner(msg.sender);
        _;
    }

    constructor(address first) {
        owner = first;
    }

    function transferOwnership(address next) external onlyOwner {
        pendingOwner = next;
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner(msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    function setOption(string calldata name, uint256 value) external payable onlyOwner returns (uint256) {
        options[name] = value;
        return value;
    }

    function withdraw() external onlyOwner {
        (bool ok,) = owner.call{value: address(this).balance}("");
        require(ok);
    }

    /// @dev Tries to enter the owner again during its own call
    function callBack(bytes calldata data) external onlyOwner {
        (bool ok,) = owner.call(data);
        if (!ok) revert CalledBack();
    }
}
