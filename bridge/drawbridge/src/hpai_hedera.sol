// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.26;

import {IHTS} from "./hedera/IHTS.sol";

interface IHTSFacade {
    function totalSupply() external view returns (uint256);
    function balanceOf(address) external view returns (uint256);
}

/// @title hPAI: PAI on Hedera as a native HTS token (new work, AgenticPlace, 2026-12-03).
/// @notice SaucerSwap pools move HTS tokens only (bridge/SAUCERSWAP.md), so on Hedera the bridge's PAI is an HTS token.
///         This contract is the bridge's `IPAImBridge` there: the token's treasury and its supply and wipe key holder.
///         - Bridge only: no owner, no admin key, no gate. Nothing but DrawbridgeV2 can mint or burn.
///         - 6 decimals: HTS amounts are int64, which at 18 decimals would cap supply at about 9.22 PAI. The bridge speaks
///           18-decimal PAI units; 1 hPAI unit = 1e12 PAI units. Amounts that aren't multiples refuse (no dust), and the
///           int64 bound is checked, never a raw cast.
///         - Every HTS response other than SUCCESS (22) reverts. On the destination the bridge catches a failed mint
///           and bounces the crossing back to the source.
///         - burn() wipes from the holder: the bridge only ever burns from msg.sender in raise(), so the wipe key can't
///           reach anyone else's balance.
///         Deployed through Create3d, so token creation (payable in HBAR) is a one-shot init(), callable by anyone.
/// @custom:technical https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/TECHNICAL.md (§7 Hedera specifics)
/// @custom:deployments https://github.com/AgenticPlace/marketspace/blob/main/bridge/drawbridge/deployments/testnet.json (per chain: address, deploy transaction, verified source)
contract HPAI {
    address internal constant HTS = address(0x167);
    int64 internal constant SUCCESS = 22;
    uint256 internal constant KEY_WIPE_AND_SUPPLY = 8 | 16;
    int64 internal constant AUTO_RENEW_PERIOD = 7_776_000; // 90 days, within Hedera's allowed range

    uint256 public constant SCALE = 1e12; // 18-decimal PAI units per hPAI unit
    int32 public constant HTS_DECIMALS = 6;

    address public immutable drawbridge;
    string public name;
    string public symbol;
    address public token; // the HTS token, set once by init()

    event Initialized(address indexed token);

    error NotBridge();
    error NotInitialized();
    error AlreadyInitialized();
    error Dust(uint256 amt);
    error TooLarge(uint256 amt);
    error HTSFailed(bytes4 op, int64 responseCode);
    error BadText();

    constructor(address _drawbridge, string memory _name, string memory _symbol) {
        require(_drawbridge != address(0), "hPAI/zero");
        // HTS token name and symbol: UTF-8, no NUL byte, "Maximum of 100 characters"
        // (docs.hedera.com/learn/core-concepts/tokens/properties, read 2026-12-03). Checked here, at no cost, so a bad
        // value fails at deploy and not inside the payable init() after the HBAR is sent. Bytes are a stricter bound.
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

    /// HBAR for auto-renewal: the token's auto-renew account is this contract. Only an EVM call runs receive(): HBAR
    /// sent to this contract with a native CryptoTransfer does not (docs.hedera.com/evm/differences/native-token-transfers).
    receive() external payable {}

    /// Create the HTS token. msg.value pays Hedera's creation fee; whoever calls pays it.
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
            memo: "PAI on Hedera; bridge-minted (AgenticPlace drawbridge)",
            tokenSupplyType: false,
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

    function _units(uint256 amt) internal pure returns (int64) {
        if (amt % SCALE != 0) revert Dust(amt);
        uint256 u = amt / SCALE;
        if (u == 0 || u > uint256(uint64(type(int64).max))) revert TooLarge(amt);
        return int64(uint64(u));
    }

    /// Mint to the treasury (this contract), then move it to `to`. `amt` is in 18-decimal PAI units.
    function mint(address to, uint256 amt) external onlyBridge {
        int64 u = _units(amt);
        (int64 rc,,) = IHTS(HTS).mintToken(token, u, new bytes[](0));
        if (rc != SUCCESS) revert HTSFailed(IHTS.mintToken.selector, rc);
        rc = IHTS(HTS).transferToken(token, address(this), to, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.transferToken.selector, rc);
    }

    /// Remove `amt` (18-decimal PAI units) from `from`. The bridge calls this only with from == msg.sender of raise().
    function burn(address from, uint256 amt) external onlyBridge {
        int64 u = _units(amt);
        int64 rc = IHTS(HTS).wipeTokenAccount(token, from, u);
        if (rc != SUCCESS) revert HTSFailed(IHTS.wipeTokenAccount.selector, rc);
    }

    // ── views in 18-decimal PAI units, for the backing check (PAI + gPAI + hPAI + xPAI) ──────────────────────────
    function supplyAsPAI() external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).totalSupply() * SCALE;
    }

    function balanceAsPAI(address a) external view returns (uint256) {
        return token == address(0) ? 0 : IHTSFacade(token).balanceOf(a) * SCALE;
    }
}
