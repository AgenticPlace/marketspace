// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

/// @notice The subset of the Hedera Token Service precompile (0x167) that hPAI uses.
/// @dev Structs and signatures copied field-for-field from hashgraph's IHederaTokenService.sol (Apache-2.0), as
///      mirrored at ~/ethglobal-refs/src/hedera-dev_hedera-code-snippets/multisig-sc-account/IHederaTokenService.sol.
///      Field order is ABI: never reorder. Amounts are int64; decimals are int32.
interface IHTS {
    struct Expiry {
        int64 second;
        address autoRenewAccount;
        int64 autoRenewPeriod;
    }

    struct KeyValue {
        bool inheritAccountKey;
        address contractId;
        bytes ed25519;
        bytes ECDSA_secp256k1;
        address delegatableContractId;
    }

    struct TokenKey {
        uint256 keyType; // bits: 0 admin, 1 kyc, 2 freeze, 3 wipe, 4 supply, 5 feeSchedule, 6 pause
        KeyValue key;
    }

    struct HederaToken {
        string name;
        string symbol;
        address treasury;
        string memo;
        bool tokenSupplyType; // false = INFINITE
        int64 maxSupply;
        bool freezeDefault;
        TokenKey[] tokenKeys;
        Expiry expiry;
    }

    function createFungibleToken(HederaToken memory token, int64 initialTotalSupply, int32 decimals)
        external
        payable
        returns (int64 responseCode, address tokenAddress);

    function mintToken(address token, int64 amount, bytes[] memory metadata)
        external
        returns (int64 responseCode, int64 newTotalSupply, int64[] memory serialNumbers);

    function transferToken(address token, address sender, address recipient, int64 amount)
        external
        returns (int64 responseCode);

    function wipeTokenAccount(address token, address account, int64 amount) external returns (int64 responseCode);
}
