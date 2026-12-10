// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * BANKON PYTHAI — the DeltaVerse settlement token. name "BANKON", symbol "PYTHAI" (the word splits, as SCIEN·TIFIC
 * does). Successor of contracts-evm/BKPY.sol: "BKPY" was a mistaken label (OVERLORD, 2026-09-16), retired here.
 *
 * SUPPLY. The BANKON repunit, minted once at construction, never again:
 *
 *   111111.111111111111111111  (18 decimals) = 111111111111111111111111 base units.
 *
 * A self-contained ERC-20, zero imports (airgap-compileable). No fee on transfer, no rebase, no swap-on-transfer,
 * no router calls, so every DEX and aggregator quotes it as an ordinary ERC-20 (V2, V3, V4, Permit2, 1inch / 0x / CoW).
 *
 * TRADE LIMITS — DEX-only · increase-only · toggleable (unchanged from BKPY, see the audit for why they stay):
 *   · maxBuy / maxSell default to 1000 PYTHAI and apply ONLY to trades against a registered AMM pair. A pair must be
 *     a contract: an ordinary wallet can never be marked as one.
 *   · A wallet-to-wallet transfer is NEVER limited, at any amount.
 *   · The maxima are MONOTONIC: they can only be raised. No path exists to lower a cap or set it to zero.
 *   · setLimitsEnabled(false) removes the caps; re-enabling restores the current (never tighter) maxima.
 *   · The overlord, the liquidity wallet and this contract are exempt, so genesis liquidity is never throttled.
 *
 * PRODUCTION CHANGES FROM BKPY (AUDIT.md beside this project):
 *   1. The overlord is an explicit constructor argument. BKPY fell back to msg.sender, which under create3d is the
 *      factory's one-shot proxy — the whole supply would have been minted to an address nobody controls.
 *   2. The overlord hands over in two steps (transferOverlord → acceptOverlord); zero can never take the role.
 *   3. setDEX / registerLiquidityPair accept only contracts, so the caps cannot be pointed at a holder's wallet.
 *   4. primaryPairAsset defaults to wBTC only on Ethereum mainnet (chain 1), address(0) elsewhere — under create3d
 *      the same bytecode runs on every chain, and wBTC's mainnet address means nothing on the others.
 *   5. Rescue decodes token replies with a length check; revert prefix "PYTHAI:"; solc pinned 0.8.24, EVM shanghai (what create3d needs).
 *
 * (c) 2026 BANKON / PYTHAI — MIT
 */
contract BankonPythai {
    string public constant name = "BANKON";
    string public constant symbol = "PYTHAI";
    uint8  public constant decimals = 18;

    /// 111111.111111111111111111 × 10^18 — the BANKON repunit (twenty-four 1s)
    uint256 public constant TOTAL_SUPPLY = 111111111111111111111111;

    /// wBTC on Ethereum mainnet: the first pair asset there (BANKON pairs with the hardest money it can reach)
    address public constant MAINNET_WBTC = 0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599;

    uint256 public immutable totalSupply;
    address public overlord;
    address public pendingOverlord;
    address public liquidityWallet;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    // ── trade limits: DEX-only · increase-only · toggleable ──
    uint256 public maxBuy  = 1000 * 10 ** 18;
    uint256 public maxSell = 1000 * 10 ** 18;
    bool    public limitsEnabled = true;

    mapping(address => bool) public isDEX;
    mapping(address => bool) public isLimitExempt;

    // ── liquidity pairs ──
    struct LiquidityPair { address quoteAsset; address pair; bool active; }
    LiquidityPair[] public liquidityPairs;
    mapping(address => uint256) private _pairIndex1;     // pair → index+1 (0 = unknown)
    address public primaryPairAsset;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event OverlordProposed(address indexed overlord, address indexed pending);
    event OverlordTransferred(address indexed from, address indexed to);
    event LiquidityWalletUpdated(address indexed from, address indexed to);
    event DEXUpdated(address indexed pair, bool isPair);
    event LimitExemptUpdated(address indexed account, bool exempt);
    event LimitsEnabledUpdated(bool enabled);
    event MaxBuyRaised(uint256 from, uint256 to);
    event MaxSellRaised(uint256 from, uint256 to);
    event LiquidityPairRegistered(address indexed quoteAsset, address indexed pair, uint256 index);
    event LiquidityPairActive(address indexed pair, bool active);
    event PrimaryPairAssetUpdated(address indexed from, address indexed to);
    event Rescued(address indexed token, address indexed to, uint256 amount);
    event RescuedETH(address indexed to, uint256 amount);

    modifier onlyOverlord() { require(msg.sender == overlord, "PYTHAI: only overlord"); _; }

    /// @param overlord_ receives the whole supply and the overlord role. Never msg.sender: under create3d that is a proxy.
    constructor(address overlord_) {
        require(overlord_ != address(0), "PYTHAI: overlord required");
        overlord = overlord_;
        liquidityWallet = overlord_;
        totalSupply = TOTAL_SUPPLY;
        balanceOf[overlord_] = TOTAL_SUPPLY;
        emit Transfer(address(0), overlord_, TOTAL_SUPPLY);

        isLimitExempt[overlord_] = true;
        isLimitExempt[address(this)] = true;
        emit LimitExemptUpdated(overlord_, true);
        emit LimitExemptUpdated(address(this), true);

        if (block.chainid == 1) {
            primaryPairAsset = MAINNET_WBTC;
            emit PrimaryPairAssetUpdated(address(0), MAINNET_WBTC);
        }
    }

    /* ── ERC-20 ───────────────────────────────────────────────────────────── */
    function transfer(address to, uint256 value) external returns (bool) { return _transfer(msg.sender, to, value); }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        require(a >= value, "PYTHAI: allowance");
        if (a != type(uint256).max) allowance[from][msg.sender] = a - value;
        return _transfer(from, to, value);
    }

    function _transfer(address from, address to, uint256 value) internal returns (bool) {
        require(to != address(0), "PYTHAI: zero to");
        _checkLimits(from, to, value);
        uint256 b = balanceOf[from];
        require(b >= value, "PYTHAI: balance");
        unchecked { balanceOf[from] = b - value; balanceOf[to] += value; }   // supply conserved → no overflow
        emit Transfer(from, to, value);
        return true;
    }

    /// A TRADE touches a registered pair; everything else is an internal transfer and passes at any amount.
    function _checkLimits(address from, address to, uint256 value) internal view {
        if (!limitsEnabled) return;
        if (isLimitExempt[from] || isLimitExempt[to]) return;
        bool buy  = isDEX[from] && !isDEX[to];
        bool sell = isDEX[to] && !isDEX[from];
        if (buy)  require(value <= maxBuy,  "PYTHAI: max buy");
        if (sell) require(value <= maxSell, "PYTHAI: max sell");
    }

    /// True when a transfer WOULD be capped, so a UI can warn before a wallet signs.
    function wouldBeLimited(address from, address to, uint256 value) external view returns (bool) {
        if (!limitsEnabled) return false;
        if (isLimitExempt[from] || isLimitExempt[to]) return false;
        if (isDEX[from] && !isDEX[to]) return value > maxBuy;
        if (isDEX[to] && !isDEX[from]) return value > maxSell;
        return false;
    }

    /* ── overlord: limits ─────────────────────────────────────────────────── */
    function raiseMaxBuy(uint256 newMax) external onlyOverlord {
        require(newMax >= maxBuy, "PYTHAI: max can only increase");
        emit MaxBuyRaised(maxBuy, newMax);
        maxBuy = newMax;
    }

    function raiseMaxSell(uint256 newMax) external onlyOverlord {
        require(newMax >= maxSell, "PYTHAI: max can only increase");
        emit MaxSellRaised(maxSell, newMax);
        maxSell = newMax;
    }

    function setLimitsEnabled(bool enabled) external onlyOverlord {
        limitsEnabled = enabled;
        emit LimitsEnabledUpdated(enabled);
    }

    /// Register or unregister an AMM pair. Marking requires a contract, so a holder's wallet can never be capped.
    function setDEX(address pair, bool value) external onlyOverlord {
        require(pair != address(0), "PYTHAI: zero pair");
        if (value) require(pair.code.length > 0, "PYTHAI: pair must be a contract");
        isDEX[pair] = value;
        emit DEXUpdated(pair, value);
    }

    function setLimitExempt(address account, bool exempt) external onlyOverlord {
        require(account != address(0), "PYTHAI: zero account");
        isLimitExempt[account] = exempt;
        emit LimitExemptUpdated(account, exempt);
    }

    function setLiquidityWallet(address w) external onlyOverlord {
        require(w != address(0), "PYTHAI: zero wallet");
        emit LiquidityWalletUpdated(liquidityWallet, w);
        liquidityWallet = w;
        isLimitExempt[w] = true;
        emit LimitExemptUpdated(w, true);
    }

    /* ── overlord: the role (two steps) ───────────────────────────────────── */
    /// Step 1: propose. Proposing address(0) cancels a pending proposal. Balances are unaffected.
    function transferOverlord(address to) external onlyOverlord {
        pendingOverlord = to;
        emit OverlordProposed(msg.sender, to);
    }

    /// Step 2: the proposed address accepts. A mistyped address can never take the role.
    function acceptOverlord() external {
        address p = pendingOverlord;
        require(p != address(0) && msg.sender == p, "PYTHAI: not the pending overlord");
        emit OverlordTransferred(overlord, p);
        overlord = p;
        pendingOverlord = address(0);
        isLimitExempt[p] = true;
        emit LimitExemptUpdated(p, true);
    }

    /* ── liquidity pairs ──────────────────────────────────────────────────── */
    function registerLiquidityPair(address quoteAsset, address pair) external onlyOverlord returns (uint256 index) {
        require(quoteAsset != address(0) && pair != address(0), "PYTHAI: zero address");
        require(quoteAsset != address(this), "PYTHAI: cannot pair with self");
        require(pair.code.length > 0, "PYTHAI: pair must be a contract");
        require(_pairIndex1[pair] == 0, "PYTHAI: pair exists");
        liquidityPairs.push(LiquidityPair({ quoteAsset: quoteAsset, pair: pair, active: true }));
        index = liquidityPairs.length - 1;
        _pairIndex1[pair] = index + 1;
        isDEX[pair] = true;
        emit DEXUpdated(pair, true);
        emit LiquidityPairRegistered(quoteAsset, pair, index);
    }

    function setLiquidityPairActive(address pair, bool active) external onlyOverlord {
        uint256 i1 = _pairIndex1[pair];
        require(i1 != 0, "PYTHAI: unknown pair");
        liquidityPairs[i1 - 1].active = active;
        isDEX[pair] = active;
        emit LiquidityPairActive(pair, active);
        emit DEXUpdated(pair, active);
    }

    function setPrimaryPairAsset(address asset) external onlyOverlord {
        require(asset != address(0) && asset != address(this), "PYTHAI: bad asset");
        emit PrimaryPairAssetUpdated(primaryPairAsset, asset);
        primaryPairAsset = asset;
    }

    function liquidityPairCount() external view returns (uint256) { return liquidityPairs.length; }

    function allLiquidityPairs() external view returns (LiquidityPair[] memory) { return liquidityPairs; }

    function pairFor(address quoteAsset) external view returns (address) {
        uint256 n = liquidityPairs.length;
        for (uint256 i = 0; i < n; i++) {
            if (liquidityPairs[i].quoteAsset == quoteAsset && liquidityPairs[i].active) return liquidityPairs[i].pair;
        }
        return address(0);
    }

    /* ── redeeming what was sent here by mistake ──────────────────────────── */
    // The contract custodies nothing on anyone's behalf (no fee, reflection or staking pool), so a rescue can only
    // return what was misdirected — ETH, any ERC-20, or PYTHAI itself.
    receive() external payable {}

    function rescueToken(address token, address to, uint256 amount) external onlyOverlord returns (bool) {
        require(to != address(0), "PYTHAI: zero to");
        if (token == address(this)) {
            _transfer(address(this), to, amount);
        } else {
            _sendToken(token, to, amount);
        }
        emit Rescued(token, to, amount);
        return true;
    }

    function rescueTokenAll(address token, address to) external onlyOverlord returns (uint256 amount) {
        require(to != address(0), "PYTHAI: zero to");
        if (token == address(this)) {
            amount = balanceOf[address(this)];
            if (amount > 0) _transfer(address(this), to, amount);
        } else {
            (bool okB, bytes memory bal) = token.staticcall(abi.encodeWithSelector(0x70a08231, address(this)));
            require(okB && bal.length >= 32, "PYTHAI: balanceOf failed");
            amount = abi.decode(bal, (uint256));
            if (amount > 0) _sendToken(token, to, amount);
        }
        emit Rescued(token, to, amount);
    }

    function rescueETH(address to, uint256 amount) external onlyOverlord {
        require(to != address(0), "PYTHAI: zero to");
        uint256 bal = address(this).balance;
        uint256 amt = amount == 0 ? bal : amount;
        require(amt <= bal, "PYTHAI: eth balance");
        (bool ok, ) = payable(to).call{ value: amt }("");
        require(ok, "PYTHAI: eth send failed");
        emit RescuedETH(to, amt);
    }

    /// transfer(address,uint256) on any ERC-20, tolerating tokens that return nothing (USDT et al.)
    function _sendToken(address token, address to, uint256 amount) internal {
        require(token.code.length > 0, "PYTHAI: not a token");
        (bool ok, bytes memory data) = token.call(abi.encodeWithSelector(0xa9059cbb, to, amount));
        require(ok && (data.length == 0 || (data.length >= 32 && abi.decode(data, (bool)))), "PYTHAI: rescue failed");
    }
}
