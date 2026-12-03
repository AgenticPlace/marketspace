// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {IHTS} from "../../src/hedera/IHTS.sol";

/// @notice The ERC-20 facade an HTS token exposes at its own address (HIP-218): views only here. Balances move only
///         through the mock precompile, as on Hedera.
contract MockHTSToken {
    address public immutable hts;
    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    constructor(string memory n, string memory s, uint8 d) {
        hts = msg.sender;
        name = n;
        symbol = s;
        decimals = d;
    }

    function move(address from, address to, uint256 amt, bool supplyChange) external {
        require(msg.sender == hts, "facade: only HTS");
        if (from == address(0)) {
            totalSupply += amt;
        } else {
            balanceOf[from] -= amt;
        }
        if (to == address(0)) {
            totalSupply -= amt;
        } else {
            balanceOf[to] += amt;
        }
        supplyChange; // documentation only
    }
}

/// @notice A test stand-in for the HTS precompile, etched at 0x167 (anvil/forge have no HTS). New work, 2026-12-03.
/// @dev Models only the rules hPAI depends on, and returns HTS response codes instead of reverting, as the real
///      precompile does. Codes from HederaResponseCodes.sol (hiero-json-rpc-relay):
///        SUCCESS 22, INVALID_SIGNATURE 7, INSUFFICIENT_TX_FEE 9, INVALID_TOKEN_ID 167, TOKEN_HAS_NO_SUPPLY_KEY 180,
///        TOKEN_HAS_NO_WIPE_KEY 181, INVALID_TOKEN_MINT_AMOUNT 182, TOKEN_NOT_ASSOCIATED_TO_ACCOUNT 184,
///        CANNOT_WIPE_TOKEN_TREASURY_ACCOUNT 185, INVALID_WIPING_AMOUNT 192, INSUFFICIENT_TOKEN_BALANCE 178.
///      Key authority: a contractId key is satisfied when that contract is the caller (msg.sender).
///      Association: EOAs auto-associate (maxAutoAssociations = -1 after their first paid transaction, per
///      docs.hedera.com); contracts must call associate() first.
///      Supply over int64.max returns INVALID_TOKEN_MINT_AMOUNT here; the real network's code for that case was not
///      verified. NOT modelled: fees beyond creation, custom fees, freeze/KYC/pause, allowances, expiry.
contract MockHTS {
    int64 constant SUCCESS = 22;

    struct Info {
        bool exists;
        address treasury;
        address supplyKey;
        address wipeKey;
    }

    uint256 public createFee; // in wei here (tinybars on Hedera)
    mapping(address => Info) public info;
    mapping(address => mapping(address => bool)) public associated;

    function setCreateFee(uint256 f) external {
        createFee = f;
    }

    function associate(address token) external {
        associated[token][msg.sender] = true;
    }

    function _assoc(address token, address a) internal view returns (bool) {
        return associated[token][a] || a.code.length == 0;
    }

    function createFungibleToken(IHTS.HederaToken memory t, int64 initialTotalSupply, int32 decimals)
        external
        payable
        returns (int64, address)
    {
        if (msg.value < createFee) return (9, address(0));
        if (initialTotalSupply < 0 || decimals < 0 || decimals > 18) return (50, address(0));
        Info memory i;
        i.exists = true;
        i.treasury = t.treasury;
        for (uint256 k; k < t.tokenKeys.length; k++) {
            if (t.tokenKeys[k].keyType & 16 != 0) i.supplyKey = t.tokenKeys[k].key.contractId;
            if (t.tokenKeys[k].keyType & 8 != 0) i.wipeKey = t.tokenKeys[k].key.contractId;
        }
        MockHTSToken tok = new MockHTSToken(t.name, t.symbol, uint8(uint32(decimals)));
        info[address(tok)] = i;
        associated[address(tok)][t.treasury] = true;
        if (initialTotalSupply > 0) tok.move(address(0), t.treasury, uint64(initialTotalSupply), true);
        return (SUCCESS, address(tok));
    }

    function mintToken(address token, int64 amount, bytes[] memory)
        external
        returns (int64, int64, int64[] memory)
    {
        Info memory i = info[token];
        int64[] memory none;
        if (!i.exists) return (167, 0, none);
        if (i.supplyKey == address(0)) return (180, 0, none);
        if (msg.sender != i.supplyKey) return (7, 0, none);
        uint256 supply = MockHTSToken(token).totalSupply();
        if (amount <= 0 || supply + uint64(amount) > uint64(type(int64).max)) return (182, 0, none);
        MockHTSToken(token).move(address(0), i.treasury, uint64(amount), true);
        return (SUCCESS, int64(uint64(supply + uint64(amount))), none);
    }

    function transferToken(address token, address sender, address recipient, int64 amount) external returns (int64) {
        Info memory i = info[token];
        if (!i.exists) return 167;
        if (msg.sender != sender) return 7; // no allowances modelled: only the holder itself moves its balance
        if (!_assoc(token, sender) || !_assoc(token, recipient)) return 184;
        if (amount <= 0) return 50;
        if (MockHTSToken(token).balanceOf(sender) < uint64(amount)) return 178;
        MockHTSToken(token).move(sender, recipient, uint64(amount), false);
        return SUCCESS;
    }

    function wipeTokenAccount(address token, address account, int64 amount) external returns (int64) {
        Info memory i = info[token];
        if (!i.exists) return 167;
        if (i.wipeKey == address(0)) return 181;
        if (msg.sender != i.wipeKey) return 7;
        if (account == i.treasury) return 185;
        if (!_assoc(token, account)) return 184;
        if (amount <= 0 || MockHTSToken(token).balanceOf(account) < uint64(amount)) return 192;
        MockHTSToken(token).move(account, address(0), uint64(amount), true);
        return SUCCESS;
    }
}
