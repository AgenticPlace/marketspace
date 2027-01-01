// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {IHTS} from "./IHTS.sol";
import {Owned} from "../../core/base/owned.sol";
import {SpanLedger} from "../../core/base/span_ledger.sol";

interface IHTSFacade {
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

/// @title hbarPAI: PAI on Hedera, a native HTS token created and governed by this contract alone.
/// @notice It holds the supply and wipe keys; there is no other key. Any answer but SUCCESS reverts.
/// @dev Full description: hbar_pai.md
/// @author Professor Codephreak
contract hbarPAI is SpanLedger {
    address internal constant HTS = address(0x167);
    int64 internal constant SUCCESS = 22;
    /// @dev HTS key bits.
    uint256 internal constant KEY_WIPE_AND_SUPPLY = 8 | 16;
    /// @dev 90 days, paid from this contract's HBAR.
    int64 internal constant AUTO_RENEW_PERIOD = 7_776_000;

    /// @notice PAI units (18 decimals) per token unit (6).
    uint256 public constant SCALE = 1e12;
    int32 public constant HTS_DECIMALS = 6;

    string public name;
    string public symbol;
    /// @notice Zero until init().
    address public token;

    event Initialized(address indexed token);

    error NotInitialized();
    error AlreadyInitialized();
    error Dust(uint256 amt);
    error TooLarge(uint256 amt);
    error HTSFailed(bytes4 op, int64 responseCode);
    error BadText();

    constructor(
        address _well,
        address _drawbridge,
        string memory _name,
        string memory _symbol,
        address _owner,
        uint64 _delay,
        Terms memory _wellTerms,
        Terms memory _bridgeTerms
    ) Owned(_owner) SpanLedger(_well, _drawbridge, _delay, _wellTerms, _bridgeTerms) {
        _checkText(_name);
        _checkText(_symbol);
        name = _name;
        symbol = _symbol;
    }

    function _checkText(string memory s) internal pure {
        bytes memory b = bytes(s);
        if (b.length == 0 || b.length > 100) revert BadText();
        for (uint256 i; i < b.length; ++i) if (b[i] == 0) revert BadText();
    }

    /// @notice Pays the token's renewal. Cannot be withdrawn.
    receive() external payable {}

    /// @notice Anyone, once. msg.value pays Hedera's creation fee.
    function init() external payable returns (address created) {
        if (token != address(0)) revert AlreadyInitialized();
        IHTS.TokenKey[] memory keys = new IHTS.TokenKey[](1);
        keys[0] = IHTS.TokenKey({
            keyType: KEY_WIPE_AND_SUPPLY,
            key: IHTS.KeyValue({
                inheritAccountKey: false,
                contractId: address(this),
                ed25519: "",
                ECDSA_secp256k1: "",
                delegatableContractId: address(0)
            })
        });
        IHTS.HederaToken memory t = IHTS.HederaToken({
            name: name,
            symbol: symbol,
            treasury: address(this),
            memo: "PAIHBAR (hbarPAI): PAI on Hedera. 1 PAI = 1 USDC. Minted only by the PAIbridge spans.",
            tokenSupplyType: false, // infinite: supply follows the spans
            maxSupply: 0,
            freezeDefault: false,
            tokenKeys: keys,
            expiry: IHTS.Expiry({second: 0, autoRenewAccount: address(this), autoRenewPeriod: AUTO_RENEW_PERIOD})
        });
        int64 rc;
        (rc, created) = IHTS(HTS).createFungibleToken{value: msg.value}(t, 0, HTS_DECIMALS);
        if (rc != SUCCESS || created == address(0)) revert HTSFailed(IHTS.createFungibleToken.selector, rc);
        token = created;
        emit Initialized(created);
    }

    modifier ready() {
        if (token == address(0)) revert NotInitialized();
        _;
    }

    /// @dev Reverts on dust, zero and overflow.
    function _units(uint256 amt) internal pure returns (int64) {
        if (amt % SCALE != 0) revert Dust(amt);
        uint256 u = amt / SCALE;
        if (u == 0 || u > uint256(uint64(type(int64).max))) revert TooLarge(amt);
        return int64(uint64(u));
    }

    /// @notice Spans only. Mint here, then transfer: a recipient that cannot hold it reverts both.
    function mint(address to, uint256 amt) external ready {
        _enterMint(amt);
        int64 u = _units(amt);
        (int64 rc,,) = IHTS(HTS).mintToken(token, u, new bytes[](0));
        if (rc != SUCCESS) revert HTSFailed(IHTS.mintToken.selector, rc);
        rc = IHTS(HTS).transferToken(token, address(this), to, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.transferToken.selector, rc);
    }

    /// @notice Spans only. Wipe from the holder.
    function burn(address from, uint256 amt) external ready {
        _enterBurn(from, amt);
        int64 u = _units(amt);
        int64 rc = IHTS(HTS).wipeTokenAccount(token, from, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.wipeTokenAccount.selector, rc);
    }

    /// @notice In 18 decimals.
    function supplyAsPAI() external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).totalSupply() * SCALE;
    }

    /// @notice In 18 decimals.
    function balanceAsPAI(address a) external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).balanceOf(a) * SCALE;
    }
}
