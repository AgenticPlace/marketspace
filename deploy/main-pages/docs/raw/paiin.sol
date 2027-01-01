// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

/// @notice The calls PAIin makes on PAI.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}

/// @notice The calls PAIin makes on PaiMint, the prepaid balance.
interface IPaiMint {
    function token() external view returns (address);
    function depositFor(address payer, uint256 amount) external;
}

/// @notice The bridge's PAIVerifier. `verify` reverts unless both of its benches of watchers signed `statement` for
/// the contract that asks. It does not count statements: the asker must accept each one once.
interface IPaiVerifier {
    function verify(bytes32 statement, bytes[] calldata first, bytes[] calldata second) external view;
}

/// @title PAIin
/// @notice PAIin: AR comes in and is credited as PAI, where 1 PAI = 1 USDC. DRAFT: not audited, not deployed.
/// This is not a bank rail (an onramp or an offramp): no bank and no bank money is part of it.
///
/// A client sends AR to one Arweave address, with a tag that names an EVM account. Watchers each check that payment
/// for themselves and sign what they saw. With the signatures of both benches, this contract pays PAI from its float
/// into that account's balance in PaiMint.
///
/// What it holds: a float of PAI that belongs to the OVERLORD. No client's money is ever kept here. The AR is never
/// seen by this contract: it arrives at the OVERLORD's Arweave address, on Arweave.
///
/// What a client trusts: between sending AR and being credited, the client relies on the watchers to sign and on the
/// OVERLORD to keep the float filled. This contract cannot return AR.
///
/// What the watchers could do: both benches together could sign for a payment that never happened. The loss is then
/// held to the price band, the largest payment, the day's limit and the float.
///
/// Who can do what:
///  - anyone: deliver a signed receipt with `credit`; add to the float by sending PAI here.
///  - OVERLORD: set the terms, pause, take the float back. It cannot credit anyone without the watchers.
///
/// @dev No proxy, no upgrade, no transfer of the OVERLORD role. Zero imports.
contract PAIin {
    /// @notice Winston in one AR.
    uint256 public constant WINSTON = 1e12;
    /// @notice A signed price is good for this long. After it, the watchers sign again at a new price.
    uint256 public constant MAX_AGE = 1 hours;

    /// @notice PAI.
    address public immutable token;
    /// @notice Where the PAI is credited.
    address public immutable paimint;
    /// @notice The two benches of watchers.
    address public immutable verifier;
    /// @notice bankon.eth: sets the terms and owns the float.
    address public immutable overlord;
    /// @notice The Arweave address that receives the AR, as its 32 bytes. Another address needs another contract.
    bytes32 public immutable arAddress;

    /// @param minWinston The smallest payment taken.
    /// @param maxWinston The largest payment taken. Zero closes the way in.
    /// @param minPrice The lowest price taken, in PAI's smallest unit for one AR.
    /// @param maxPrice The highest price taken, in the same unit.
    /// @param dayLimit The most PAI credited in one UTC day, in its smallest unit.
    struct Terms { uint128 minWinston; uint128 maxWinston; uint128 minPrice; uint128 maxPrice; uint128 dayLimit; }
    /// @notice The terms in force. All zero, which is closed, until the OVERLORD sets them.
    Terms public terms;
    /// @notice While true, nothing is credited.
    bool public paused;

    /// @notice Arweave transaction id => what it was credited. Not zero means it was used and cannot be used again.
    mapping(bytes32 => uint256) public credited;
    /// @notice UTC day number => PAI credited on it.
    mapping(uint256 => uint256) public creditedOn;

    /// @notice An AR payment was credited to `payer` in PaiMint.
    event Credited(bytes32 indexed arTx, address indexed payer, uint256 winston, uint256 price, uint256 amount);
    /// @notice The OVERLORD set new terms.
    event TermsSet(Terms terms);
    /// @notice The way in was paused or opened again.
    event Paused(bool on);
    /// @notice The OVERLORD took PAI back from the float.
    event FloatTaken(uint256 amount);

    /// @notice Only the OVERLORD may call this.
    error NotOverlord();
    /// @notice An address or id that must be set was zero, or PaiMint holds another token.
    error BadAddress();
    /// @notice The terms contradict themselves.
    error BadTerms();
    /// @notice The way in is paused.
    error IsPaused();
    /// @notice This Arweave transaction was credited before.
    error AlreadyCredited();
    /// @notice The payment is under the smallest or over the largest taken.
    error OutsideSize();
    /// @notice The price is outside the band the OVERLORD set.
    error OutsidePrice();
    /// @notice The price was signed too long ago, or for a time still to come.
    error StaleQuote();
    /// @notice The day's limit would be passed. The same receipt can be signed again tomorrow.
    error DayLimit();
    /// @notice The float does not hold enough PAI. The receipt can be delivered once it does.
    error FloatShort(uint256 has, uint256 needs);
    /// @notice The token refused a call.
    error TokenFailed();

    modifier onlyOverlord() { if (msg.sender != overlord) revert NotOverlord(); _; }

    constructor(address paimint_, address verifier_, address overlord_, bytes32 arAddress_) {
        if (paimint_.code.length == 0 || verifier_.code.length == 0 || overlord_ == address(0) || arAddress_ == bytes32(0)) revert BadAddress();
        token = IPaiMint(paimint_).token();
        if (token.code.length == 0) revert BadAddress();
        paimint = paimint_; verifier = verifier_; overlord = overlord_; arAddress = arAddress_;
    }

    // ----------------------------------------------------------------------------------------------------- credit

    /// @notice What the watchers sign for one payment, through the verifier's own digest. That digest names the chain,
    /// the verifier and this contract, so a signature is good here and nowhere else.
    /// @param arTx The Arweave transaction id, as its 32 bytes.
    /// @param payer The EVM account named in the payment's tag.
    /// @param winston What was paid, in winston.
    /// @param price PAI's smallest unit for one AR.
    /// @param quotedAt When that price was read, in Unix seconds.
    function statement(bytes32 arTx, address payer, uint256 winston, uint256 price, uint64 quotedAt) public view returns (bytes32) {
        return keccak256(abi.encode("PAIin AR v1", arAddress, arTx, payer, winston, price, quotedAt));
    }

    /// @notice Credit one AR payment, on the signatures of both benches. Anyone may send it.
    /// @param first Signatures of the first bench, signers ascending.
    /// @param second Signatures of the second bench, signers ascending.
    /// @return amount The PAI credited, rounded down to its smallest unit.
    function credit(bytes32 arTx, address payer, uint256 winston, uint256 price, uint64 quotedAt, bytes[] calldata first, bytes[] calldata second) external returns (uint256 amount) {
        if (paused) revert IsPaused();
        if (arTx == bytes32(0) || payer == address(0)) revert BadAddress();
        if (credited[arTx] != 0) revert AlreadyCredited();
        Terms memory t = terms;
        if (winston == 0 || winston < t.minWinston || winston > t.maxWinston) revert OutsideSize();
        if (price < t.minPrice || price > t.maxPrice) revert OutsidePrice();
        if (quotedAt > block.timestamp || block.timestamp - quotedAt > MAX_AGE) revert StaleQuote();
        IPaiVerifier(verifier).verify(statement(arTx, payer, winston, price, quotedAt), first, second);

        amount = winston * price / WINSTON;
        if (amount == 0) revert OutsideSize();
        uint256 day = block.timestamp / 1 days;
        if (creditedOn[day] + amount > t.dayLimit) revert DayLimit();
        uint256 has = IERC20Min(token).balanceOf(address(this));
        if (has < amount) revert FloatShort(has, amount);

        credited[arTx] = amount;            // before any call out, so a call back in finds it used
        creditedOn[day] += amount;
        _call(abi.encodeCall(IERC20Min.approve, (paimint, amount)));
        IPaiMint(paimint).depositFor(payer, amount);
        emit Credited(arTx, payer, winston, price, amount);
    }

    // ----------------------------------------------------------------------------------------------- the OVERLORD's

    /// @notice Set the terms. `maxWinston` of zero closes the way in.
    function setTerms(Terms calldata t) external onlyOverlord {
        if (t.maxWinston != 0 && (t.minWinston > t.maxWinston || t.minPrice == 0 || t.minPrice > t.maxPrice)) revert BadTerms();
        terms = t;
        emit TermsSet(t);
    }
    /// @notice Stop crediting, or start again.
    function setPaused(bool on) external onlyOverlord { paused = on; emit Paused(on); }
    /// @notice Take PAI back from the float. It goes to the OVERLORD and nowhere else.
    function takeFloat(uint256 amount) external onlyOverlord {
        _call(abi.encodeCall(IERC20Min.transfer, (overlord, amount)));
        emit FloatTaken(amount);
    }

    /// @dev A token call that must succeed, for tokens that return true and tokens that return nothing.
    function _call(bytes memory data) private {
        (bool ok, bytes memory out) = token.call(data);
        if (!ok || (out.length != 0 && !abi.decode(out, (bool)))) revert TokenFailed();
    }
}
