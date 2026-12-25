// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface INames {
    function mint(string calldata label, address owner) external payable returns (uint256 tokenId, address resolver);
    function mintSovereign(string calldata label, address owner) external payable returns (uint256 tokenId, address resolver);
    function priceOf(string calldata label) external view returns (uint256);
    function serviceFee() external view returns (uint256);
    function phiFee(uint256 gasFee) external pure returns (uint256);
    function sovereignFee() external view returns (uint256);
    function holder() external view returns (address);
    function payee() external view returns (address);
}

interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// @title SignedMint
/// @notice Mints a name under the parent on a quote signed by the parent holder where the client pays the fee and sends the transaction
/// @dev The parent holder gives a signature and nothing else and it holds no role here and sends nothing
///      The signer is read from the registrar at each mint so the authority follows the parent name
///      This contract has no right over any name and calls the public mint of the registrar like any buyer
///      A fee in ETH pays the registrar from itself and the rest goes to the payee of the registrar
///      A fee in a token goes whole to that payee and the registrar is paid from the ETH kept here
///      Every mint pays the golden ratio fee on its gas: the registrar takes it for a free name and this contract asks it on top of a price
///      The holder may sign once that another key signs quotes until a time so the key that holds the parent stays offline
///      A delegated key can do no more than sign quotes and a token fee it quotes is held to the floor the holder signed
contract SignedMint {
    struct Quote {
        string label;
        address owner;
        bool sovereign;
        address token;
        uint256 amount;
        uint256 deadline;
        uint256 salt;
    }

    /// @notice The holder's word that another key may sign quotes
    /// @dev epoch must be the holder's present one and token with tokenPerEth is the least of that token taken for 1 ETH of fee
    ///      A tokenPerEth of zero means the key may quote fees in ETH only
    ///      markupBps is the least markup on what the registrar takes that every quote of the key must carry in hundredths of a percent
    struct Delegation {
        address key;
        uint256 until;
        uint256 epoch;
        address token;
        uint256 tokenPerEth;
        uint256 markupBps;
    }

    /// @dev The registrar whose public mint is called
    INames public immutable NAMES;
    /// @notice Gas a mint through this contract is taken to use when its golden ratio fee is worked out
    uint256 public constant MINT_GAS = 600_000;

    bytes32 private constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant QUOTE_TYPEHASH =
        keccak256("Quote(string label,address owner,bool sovereign,address token,uint256 amount,uint256 deadline,uint256 salt)");
    bytes32 private constant DELEGATION_TYPEHASH = keccak256("Delegation(address key,uint256 until,uint256 epoch,address token,uint256 tokenPerEth,uint256 markupBps)");
    /// @dev Upper half of the curve order where a signature above it is the malleable twin of one below
    uint256 private constant HALF_N = 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0;

    /// @notice True once a quote was used which is once
    mapping(bytes32 => bool) public used;
    /// @notice Count of times a holder ended its delegations where a delegation counts only at the present number
    mapping(address => uint256) public epochOf;
    uint256 private lock = 1;

    error Expired();
    error Used();
    error BadSignature();
    error WrongPayment();
    error Underpaid();
    error FloatShort();
    error TransferFailed();
    error NotHolder();
    error Reentered();
    error NotDelegated();
    error DelegationOver();
    error BelowFloor();

    event Minted(string label, address indexed owner, address indexed payer, address token, uint256 amount, uint256 paid, bytes32 quote);
    event Revoked(address indexed holder, uint256 epoch);
    event Funded(address indexed from, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    constructor(INames names) {
        NAMES = names;
    }

    modifier once() {
        if (lock != 1) revert Reentered();
        lock = 2;
        _;
        lock = 1;
    }

    /// @notice ETH kept here pays the registrar for mints whose fee came in a token
    receive() external payable {
        emit Funded(msg.sender, msg.value);
    }

    /// @notice Domain of the signed quote which names this chain and this contract
    function domain() public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("SignedMint"), keccak256("1"), block.chainid, address(this)));
    }

    /// @notice Hash the parent holder signs for one quote
    function hashOf(Quote calldata q) public view returns (bytes32) {
        bytes32 body =
            keccak256(abi.encode(QUOTE_TYPEHASH, keccak256(bytes(q.label)), q.owner, q.sovereign, q.token, q.amount, q.deadline, q.salt));
        return keccak256(abi.encodePacked("\x19\x01", domain(), body));
    }

    /// @notice What the registrar takes for this name in this block
    /// @dev A priced name costs its price and a free name the service fee plus the sovereign fee when asked
    function due(string calldata label, bool sovereign) public view returns (uint256) {
        uint256 price = NAMES.priceOf(label);
        if (price != 0) return price;
        return NAMES.serviceFee() + (sovereign ? NAMES.sovereignFee() : 0);
    }

    /// @notice Hash the parent holder signs to let another key sign quotes
    function hashOfDelegation(Delegation calldata d) public view returns (bytes32) {
        bytes32 body = keccak256(abi.encode(DELEGATION_TYPEHASH, d.key, d.until, d.epoch, d.token, d.tokenPerEth, d.markupBps));
        return keccak256(abi.encodePacked("\x19\x01", domain(), body));
    }

    /// @notice Golden ratio fee on the gas of a mint in this block
    function phiFee() public view returns (uint256) {
        return NAMES.phiFee(MINT_GAS * block.basefee);
    }

    /// @notice Least fee in ETH for this name in this block: what the registrar takes and the golden ratio fee on the gas
    /// @dev A free name already pays that fee to the registrar as its service fee so it is not asked twice
    function least(string calldata label, bool sovereign) public view returns (uint256) {
        return due(label, sovereign) + (NAMES.priceOf(label) != 0 ? phiFee() : 0);
    }

    /// @notice Mint the quoted name to its owner on the holder's own signature where the sender pays the quoted fee
    /// @dev Anyone may send it and the name goes to the owner in the quote whoever pays
    function mint(Quote calldata q, bytes calldata signature) external payable once returns (uint256 tokenId, address resolver) {
        bytes32 h = _claim(q);
        if (!_signedBy(NAMES.holder(), h, signature)) revert BadSignature();
        return _settle(q, h, due(q.label, q.sovereign), least(q.label, q.sovereign));
    }

    /// @notice Mint the quoted name on the signature of a key the holder delegated
    /// @dev grant is the holder's signature over the delegation and signature is the delegated key's over the quote
    ///      The delegation is checked against the holder of this block so it ends when the parent name moves
    function mintDelegated(Quote calldata q, bytes calldata signature, Delegation calldata d, bytes calldata grant)
        external
        payable
        once
        returns (uint256 tokenId, address resolver)
    {
        address holder = NAMES.holder();
        if (block.timestamp > d.until || d.epoch != epochOf[holder]) revert DelegationOver();
        if (!_signedBy(holder, hashOfDelegation(d), grant)) revert NotDelegated();
        bytes32 h = _claim(q);
        if (!_signedBy(d.key, h, signature)) revert BadSignature();
        uint256 paid = due(q.label, q.sovereign);
        uint256 floor = least(q.label, q.sovereign) + paid * d.markupBps / 10_000;
        if (q.token == address(0)) {
            if (q.amount < floor) revert BelowFloor();
        } else {
            if (q.token != d.token || d.tokenPerEth == 0) revert BelowFloor();
            if (q.amount < (floor * d.tokenPerEth + 1e18 - 1) / 1e18) revert BelowFloor();
        }
        return _settle(q, h, paid, floor);
    }

    /// @notice Parent holder ends every delegation it signed
    function revokeAll() external {
        if (msg.sender != NAMES.holder()) revert NotHolder();
        emit Revoked(msg.sender, ++epochOf[msg.sender]);
    }

    /// @dev A quote is spent here before anything is paid
    function _claim(Quote calldata q) private returns (bytes32 h) {
        if (block.timestamp > q.deadline) revert Expired();
        h = hashOf(q);
        if (used[h]) revert Used();
        used[h] = true;
    }

    /// @dev floor is the least fee in ETH and a fee in a token has no floor here since only a delegation names a rate
    function _settle(Quote calldata q, bytes32 h, uint256 paid, uint256 floor) private returns (uint256 tokenId, address resolver) {
        address payee = NAMES.payee();
        if (q.token == address(0)) {
            if (msg.value != q.amount) revert WrongPayment();
            if (q.amount < floor) revert Underpaid();
        } else {
            if (msg.value != 0) revert WrongPayment();
            if (address(this).balance < paid) revert FloatShort();
            _pull(q.token, msg.sender, payee, q.amount);
        }

        (tokenId, resolver) = q.sovereign ? NAMES.mintSovereign{value: paid}(q.label, q.owner) : NAMES.mint{value: paid}(q.label, q.owner);

        if (q.token == address(0) && q.amount > paid) _send(payee, q.amount - paid);
        emit Minted(q.label, q.owner, msg.sender, q.token, q.amount, paid, h);
    }

    /// @notice Parent holder takes ETH kept here
    function withdraw(uint256 amount) external once {
        address to = NAMES.holder();
        if (msg.sender != to) revert NotHolder();
        _send(to, amount);
        emit Withdrawn(to, amount);
    }

    /// @dev The key of the holder signs for it and a holder with code may also answer for itself by ERC-1271
    ///      The key is tried first so a holder account that carries delegated code still signs with its key
    function _signedBy(address signer, bytes32 h, bytes calldata signature) private view returns (bool) {
        if (signer == address(0)) return false;
        if (signature.length == 65) {
            bytes32 r = bytes32(signature[0:32]);
            bytes32 s = bytes32(signature[32:64]);
            uint8 v = uint8(signature[64]);
            if (uint256(s) <= HALF_N && (v == 27 || v == 28) && ecrecover(h, v, r, s) == signer) return true;
        }
        if (signer.code.length == 0) return false;
        (bool ok, bytes memory out) = signer.staticcall(abi.encodeCall(IERC1271.isValidSignature, (h, signature)));
        return ok && out.length == 32 && abi.decode(out, (bytes4)) == IERC1271.isValidSignature.selector;
    }

    /// @dev Tokens that return nothing are accepted and a false answer or no code is refused
    function _pull(address token, address from, address to, uint256 amount) private {
        if (token.code.length == 0) revert TransferFailed();
        (bool ok, bytes memory out) = token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", from, to, amount));
        if (!ok || (out.length != 0 && !abi.decode(out, (bool)))) revert TransferFailed();
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
