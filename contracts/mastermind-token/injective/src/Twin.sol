// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;
import {BankERC20} from "./BankERC20.sol";
/// The MTS twin: no supply of its own. Only `bridge` mints (a token locked at home) and burns (a token going home).
contract Twin is BankERC20 {
    address public immutable bridge;
    error NotBridge();
    constructor(string memory n, string memory s, uint8 d, address bridge_) payable BankERC20(n, s, d) { require(bridge_ != address(0), "bridge"); bridge = bridge_; }
    receive() external payable {} // INJ for the denom creation fee
    function mint(address to, uint256 v) external { if (msg.sender != bridge) revert NotBridge(); _mint(to, v); }
    function burn(address from, uint256 v) external { if (msg.sender != bridge) revert NotBridge(); _burn(from, v); }
}
