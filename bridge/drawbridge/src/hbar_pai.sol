// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {IHTS} from "./hedera/IHTS.sol";

interface IHTSFacade {
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

/// @title hbarPAI: PAI on Hedera, as a native Hedera Token Service (HTS) token.
/// @notice This contract creates the hbarPAI token and is its treasury. It holds the token's supply key and wipe
///         key, and the token has no other key: no admin, freeze, pause, KYC or fee key, so nothing about it can be
///         changed after creation.
///         - Only the Drawbridge can call mint() and burn(). There is no owner.
///         - The bridge counts PAI with 18 decimals; the token has 6, because HTS amounts are int64. One token unit
///           is 1e12 PAI units. An amount that is not a whole multiple of 1e12, is zero, or exceeds int64 reverts.
///         - mint() mints to this contract, then transfers to the recipient. If HTS refuses (for example the
///           recipient cannot hold the token), it reverts, and the Drawbridge returns the crossing to its origin.
///         - burn() wipes the amount from the holder's account. The Drawbridge calls it only for the account that
///           raised the crossing.
///         - Any HTS response other than SUCCESS (22) reverts with HTSFailed.
///         init() creates the token once, by anyone, paying Hedera's creation fee in HBAR with the call.
/// @author Professor Codephreak
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§7 Hedera specifics)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json
contract hbarPAI {
    /// @dev The HTS system contract.
    address internal constant HTS = address(0x167);
    int64 internal constant SUCCESS = 22;
    /// @dev HTS key-type bits: wipe (8) and supply (16).
    uint256 internal constant KEY_WIPE_AND_SUPPLY = 8 | 16;
    /// @dev 90 days. The token renews from this contract's HBAR balance.
    int64 internal constant AUTO_RENEW_PERIOD = 7_776_000;

    /// @notice PAI units (18 decimals) per token unit (6 decimals).
    uint256 public constant SCALE = 1e12;
    int32 public constant HTS_DECIMALS = 6;

    /// @notice The only caller of mint() and burn().
    address public immutable drawbridge;
    string public name;
    string public symbol;
    /// @notice The HTS token's address. Zero until init().
    address public token;

    event Initialized(address indexed token);

    error NotBridge();
    error NotInitialized();
    error AlreadyInitialized();
    error Dust(uint256 amt);
    error TooLarge(uint256 amt);
    error HTSFailed(bytes4 op, int64 responseCode);
    error BadText();

    /// @param _name   The token's name: 1 to 100 bytes, no NUL byte (HTS limits), checked here so a bad value
    ///                fails at deployment and not inside the payable init().
    /// @param _symbol The token's symbol, same limits.
    constructor(address _drawbridge, string memory _name, string memory _symbol) {
        require(_drawbridge != address(0), "hbarPAI/zero");
        _checkText(_name);
        _checkText(_symbol);
        drawbridge = _drawbridge;
        name = _name;
        symbol = _symbol;
    }

    function _checkText(string memory s) internal pure {
        bytes memory b = bytes(s);
        if (b.length == 0 || b.length > 100) revert BadText();
        for (uint256 i; i < b.length; ++i) if (b[i] == 0) revert BadText();
    }

    /// @notice HBAR sent here pays the token's auto-renewal. Nothing can withdraw it.
    receive() external payable {}

    /// @notice Create the HTS token. Once only; anyone may call. msg.value pays Hedera's creation fee, and what
    ///         the fee does not use stays here for auto-renewal.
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
            memo: "hbarPAI: PAI on Hedera. 1 PAI = 1 USDC. Minted only by the AgenticPlace Drawbridge.",
            tokenSupplyType: false, // infinite: supply follows what crosses the bridge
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

    modifier onlyBridge() {
        if (msg.sender != drawbridge) revert NotBridge();
        if (token == address(0)) revert NotInitialized();
        _;
    }

    /// @dev 18-decimal PAI units to int64 token units; reverts on dust, zero or overflow.
    function _units(uint256 amt) internal pure returns (int64) {
        if (amt % SCALE != 0) revert Dust(amt);
        uint256 u = amt / SCALE;
        if (u == 0 || u > uint256(uint64(type(int64).max))) revert TooLarge(amt);
        return int64(uint64(u));
    }

    /// @notice Mint `amt` (18-decimal PAI units) to this contract, then transfer it to `to`. Drawbridge only.
    function mint(address to, uint256 amt) external onlyBridge {
        int64 u = _units(amt);
        (int64 rc,,) = IHTS(HTS).mintToken(token, u, new bytes[](0));
        if (rc != SUCCESS) revert HTSFailed(IHTS.mintToken.selector, rc);
        rc = IHTS(HTS).transferToken(token, address(this), to, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.transferToken.selector, rc);
    }

    /// @notice Wipe `amt` (18-decimal PAI units) from `from`'s account. Drawbridge only.
    function burn(address from, uint256 amt) external onlyBridge {
        int64 u = _units(amt);
        int64 rc = IHTS(HTS).wipeTokenAccount(token, from, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.wipeTokenAccount.selector, rc);
    }

    /// @notice Total hbarPAI, in 18-decimal PAI units (0 before init()).
    function supplyAsPAI() external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).totalSupply() * SCALE;
    }

    /// @notice `a`'s hbarPAI balance, in 18-decimal PAI units (0 before init()).
    function balanceAsPAI(address a) external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).balanceOf(a) * SCALE;
    }
}
