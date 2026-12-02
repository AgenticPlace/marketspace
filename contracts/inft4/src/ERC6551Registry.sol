// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC6551Registry} from "./interfaces/IERC6551.sol";

/// @title  ERC6551Registry — the token-bound account registry, written clean-room from the EIP (CC0).
/// @notice Deploys one account per (implementation, salt, chainId, tokenContract, tokenId) with CREATE2.
///         The account is an ERC-1167 minimal proxy to `implementation`, with the four values appended
///         after its code, exactly as the EIP lays them out. So for the same registry address the
///         account addresses equal those of the canonical registry, and any ERC-6551 tooling can read them.
/// @dev    Ownerless and permissionless: anyone may create any account, and creating one changes nothing
///         about who controls it (the account answers to the token's holder). The proxy delegates to an
///         implementation fixed in its own bytecode at deploy (hardening standard: "no delegatecall to
///         anything not fixed at deploy").
contract ERC6551Registry is IERC6551Registry {
    /// @inheritdoc IERC6551Registry
    function createAccount(
        address implementation,
        bytes32 salt,
        uint256 chainId,
        address tokenContract,
        uint256 tokenId
    ) external returns (address account_) {
        bytes memory code = _creationCode(implementation, salt, chainId, tokenContract, tokenId);
        account_ = _computeAddress(salt, keccak256(code));
        // Idempotent, as the EIP requires: an existing account is returned, not an error. This reads code
        // presence to decide whether to deploy; it is not an access-control check.
        if (account_.code.length != 0) return account_;

        address deployed;
        assembly {
            deployed := create2(0, add(code, 0x20), mload(code), salt)
        }
        if (deployed == address(0) || deployed != account_) revert AccountCreationFailed();
        emit ERC6551AccountCreated(account_, implementation, salt, chainId, tokenContract, tokenId);
    }

    /// @inheritdoc IERC6551Registry
    function account(
        address implementation,
        bytes32 salt,
        uint256 chainId,
        address tokenContract,
        uint256 tokenId
    ) external view returns (address) {
        return _computeAddress(salt, keccak256(_creationCode(implementation, salt, chainId, tokenContract, tokenId)));
    }

    /// @dev ERC-1167 init + runtime with the EIP's 128-byte footer: salt, chainId, tokenContract, tokenId.
    ///      Runtime length 0xad = 45 (proxy) + 128 (footer); the account reads the footer at offset 0x4d.
    function _creationCode(
        address implementation,
        bytes32 salt,
        uint256 chainId,
        address tokenContract,
        uint256 tokenId
    ) internal pure returns (bytes memory) {
        return abi.encodePacked(
            hex"3d60ad80600a3d3981f3363d3d373d3d3d363d73",
            implementation,
            hex"5af43d82803e903d91602b57fd5bf3",
            abi.encode(salt, chainId, tokenContract, tokenId)
        );
    }

    function _computeAddress(bytes32 salt, bytes32 codeHash) internal view returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(this), salt, codeHash)))));
    }
}
