// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

/// @notice The three calls PaiMint makes on its token.
/// @dev Which tokens work:
///  - accepted: an ERC-20 whose `transfer` and `transferFrom` return true, and one whose calls return nothing
///    at all (older tokens such as USDT on Ethereum).
///  - refused with TokenFailed: a call that reverts, a call that returns false, and an address with no code.
///  - refused with TokenTookAFee: a token that delivers less than was sent (a fee on transfer), at deposit.
///  - not to be used: a token whose balances change by themselves (rebasing). The contract cannot detect one,
///    and its own record of balances would stop matching what it holds.
interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

/// @notice ERC-1271: how a contract wallet says whether a signature is its own.
interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// @title IPaiMintModule
/// @notice What a registry reads to list PaiMint as a module. PaiMint does not depend on any registry existing.
interface IPaiMintModule {
    /// @return The fixed id of this module: keccak256("pythai.paimint").
    function moduleId() external pure returns (bytes32);
    /// @return The version of this module's interface.
    function moduleVersion() external pure returns (uint256);
    /// @return The ERC-20 every balance here is held in.
    function token() external view returns (address);
    /// @return What `payer` has deposited and not yet spent or withdrawn.
    function balanceOf(address payer) external view returns (uint256);
    /// @notice Pay a service from a payer's balance on the payer's signed voucher.
    /// @return paid The amount moved out of the payer's balance by this call.
    function settle(address payer, bytes32 service, uint256 total, bytes calldata signature) external returns (uint256 paid);
}

/// @title PaiMint
/// @notice The prepaid balance behind "paimint as a service". DRAFT: not audited, not deployed.
///
/// What it is for: a client uses a service many times (publishing a page to Arweave, minting a name, anchoring a
/// THOT) and pays on chain once for all of them, not once for each.
///
/// How it goes:
///  1. The client deposits PAI here, once.
///  2. For each use, the client signs a voucher. Signing costs no gas and sends nothing to the chain.
///  3. The service sends the newest voucher to `settle` whenever it chooses. That one transaction pays for every
///     use since the last settlement.
///
/// Terms:
///  - PAI: the unit, 1 PAI = 1 USDC. Any standard ERC-20 with no fee on transfer works. Fixed at construction.
///  - service: a named thing that can be paid for: an id, a payee, on or off. A new service is one entry in the
///    registry here, not a new contract.
///  - voucher: "`payer` has spent `total` on `service`, in all". Totals only grow, so the newest voucher replaces
///    every older one and none can be used twice. Signed as EIP-712 typed data; a contract wallet answers by
///    ERC-1271.
///
/// The fee: `total` is what the client pays, fee included. Of each amount settled, the service's price is
/// amount * 10000 / 11618 and the phi fee is the rest: 16.18% on top of the price. The fee and every payee's
/// earnings stay in this contract until collected. The whole fee goes to the OVERLORD in one transfer.
///
/// The client's money: a deposit can be taken back. A withdrawal is asked for first and paid after DELAY, so a
/// service has time to settle what the client already signed. Until it is paid out, the balance still honours
/// vouchers.
///
/// Who can do what:
///  - anyone: deposit (for themselves or another), settle a voucher, start a collection.
///  - payer: ask for, cancel and take a withdrawal.
///  - payee: receives a service's earnings, whoever calls `collect`.
///  - OVERLORD: add, change or switch off a service; receives the fee. It cannot touch a balance, or change the
///    fee, the token or the delay.
///
/// @dev No proxy, no upgrade, no transfer of the OVERLORD role. Zero imports. Solidity 0.8.24, checked arithmetic.
/// As a module: a registry can list this contract by `moduleId()` and check `supportsInterface` (ERC-165) for
/// `IPaiMintModule`.
contract PaiMint is IPaiMintModule {
    // ------------------------------------------------------------------------------------------------ fixed terms

    /// @notice The phi fee, on top of the price, in parts of 10,000 (16.18%).
    uint256 public constant PHI_BPS = 1618;
    /// @notice The wait between asking for a withdrawal and taking it.
    uint256 public constant DELAY = 1 days;

    /// @notice PAI: the ERC-20 every balance here is held in.
    address public immutable override token;
    /// @notice bankon.eth: keeps the registry of services, and is where the fee goes.
    address public immutable overlord;

    // ------------------------------------------------------------------------------------- the registry of services

    /// @param payee Who receives the service's earnings.
    /// @param active Whether vouchers for the service can be settled.
    /// @param label A name for people to read.
    struct Service { address payee; bool active; string label; }
    /// @notice Each service, by id. A payee of zero means the id was never set.
    mapping(bytes32 => Service) public services;
    /// @notice Every service id ever set, in the order they were first set.
    bytes32[] public serviceIds;

    // --------------------------------------------------------------------------------------------------- balances

    /// @notice What a payer has deposited and not yet spent or withdrawn.
    mapping(address => uint256) public override balanceOf;
    /// @notice payer => service => the total already paid on that payer's vouchers.
    mapping(address => mapping(bytes32 => uint256)) public settled;
    /// @notice service => the price settled and waiting for its payee.
    mapping(bytes32 => uint256) public earned;
    /// @notice The phi fee settled and waiting for the OVERLORD.
    uint256 public fees;

    /// @param amount What the payer asked to withdraw.
    /// @param readyAt The time from which it can be taken.
    struct Exit { uint256 amount; uint256 readyAt; }
    /// @notice A withdrawal asked for and not yet taken, by payer. One at a time: asking again replaces it.
    mapping(address => Exit) public exits;

    // ---------------------------------------------------------------------------------------------------- EIP-712

    bytes32 private constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    /// @notice The EIP-712 type of a voucher.
    bytes32 public constant VOUCHER_TYPEHASH = keccak256("Voucher(address payer,bytes32 service,uint256 total)");
    /// @dev The chain id and domain at construction. On another chain id (a fork) the domain is made afresh.
    uint256 private immutable _chainId;
    bytes32 private immutable _domain;

    /// @dev The reentry lock: 1 is open, 2 is held.
    uint256 private _lock = 1;

    // ----------------------------------------------------------------------------------------------------- events

    /// @notice `from` deposited `amount` into `payer`'s balance.
    event Deposited(address indexed payer, address indexed from, uint256 amount);
    /// @notice A voucher for `total` was settled: `paid` left the payer's balance, as `price` for the service and `fee`.
    event Settled(address indexed payer, bytes32 indexed service, uint256 total, uint256 paid, uint256 price, uint256 fee);
    /// @notice `payer` asked to withdraw `amount`, which can be taken from `readyAt`.
    event ExitAsked(address indexed payer, uint256 amount, uint256 readyAt);
    /// @notice `payer` cancelled the withdrawal asked for.
    event ExitCancelled(address indexed payer);
    /// @notice `payer` took `amount` out.
    event Withdrawn(address indexed payer, uint256 amount);
    /// @notice A service's earnings were sent to its payee.
    event Collected(bytes32 indexed service, address indexed payee, uint256 amount);
    /// @notice The phi fee was sent to the OVERLORD.
    event FeeCollected(address indexed to, uint256 amount);
    /// @notice A service was added or changed.
    event ServiceSet(bytes32 indexed service, address payee, bool active, string label);

    // ----------------------------------------------------------------------------------------------------- errors

    /// @notice Only the OVERLORD may call this.
    error NotOverlord();
    /// @notice An address or a service id that must be set was zero.
    error ZeroAddress();
    /// @notice The amount was zero, or there is nothing to collect.
    error ZeroAmount();
    /// @notice No service has this id.
    error UnknownService();
    /// @notice The service is switched off.
    error ServiceOff();
    /// @notice The voucher pays nothing now: it is already settled in full, or the payer's balance is empty.
    error NothingNew();
    /// @notice The voucher was not signed by the payer.
    error BadSignature();
    /// @notice The withdrawal's delay has not passed.
    error NotReady();
    /// @notice No withdrawal was asked for.
    error NoExit();
    /// @notice A call came back in while another was running.
    error Reentered();
    /// @notice The token refused the transfer, or is not a contract.
    error TokenFailed();
    /// @notice The token delivered less than was sent: tokens with a fee on transfer are not accepted.
    error TokenTookAFee();

    modifier onlyOverlord() { if (msg.sender != overlord) revert NotOverlord(); _; }
    modifier noReentry() { if (_lock != 1) revert Reentered(); _lock = 2; _; _lock = 1; }

    /// @param token_ PAI, or any standard ERC-20 with no fee on transfer.
    /// @param overlord_ Who keeps the registry of services and receives the fee. It cannot be changed.
    constructor(address token_, address overlord_) {
        if (token_ == address(0) || overlord_ == address(0)) revert ZeroAddress();
        token = token_; overlord = overlord_;
        _chainId = block.chainid; _domain = _makeDomain();
    }

    // ----------------------------------------------------------------------------------------------------- module

    /// @inheritdoc IPaiMintModule
    function moduleId() external pure override returns (bytes32) { return keccak256("pythai.paimint"); }
    /// @inheritdoc IPaiMintModule
    function moduleVersion() external pure override returns (uint256) { return 1; }
    /// @notice ERC-165: true for IPaiMintModule and for ERC-165 itself.
    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == type(IPaiMintModule).interfaceId || id == 0x01ffc9a7;   // 0x01ffc9a7 is ERC-165
    }

    // --------------------------------------------------------------------------------------------------- registry

    /// @notice Add a service, or change its payee, label or state. OVERLORD only.
    /// @dev Earnings already made stay with the service, and are paid to whoever is its payee when collected.
    /// @param service The id. Not zero.
    /// @param payee Who receives its earnings. Not zero.
    /// @param active Whether its vouchers can be settled.
    /// @param label A name for people to read.
    function setService(bytes32 service, address payee, bool active, string calldata label) external onlyOverlord {
        if (service == bytes32(0) || payee == address(0)) revert ZeroAddress();
        if (services[service].payee == address(0)) serviceIds.push(service);
        services[service] = Service(payee, active, label);
        emit ServiceSet(service, payee, active, label);
    }
    /// @return How many service ids have been set.
    function serviceCount() external view returns (uint256) { return serviceIds.length; }

    // ---------------------------------------------------------------------------------------------------- deposit

    /// @notice Add `amount` to your own balance. Approve this contract for the token first.
    function deposit(uint256 amount) external { _deposit(msg.sender, amount); }
    /// @notice Add `amount` of your tokens to `payer`'s balance. Only `payer` can spend or withdraw it.
    function depositFor(address payer, uint256 amount) external { _deposit(payer, amount); }
    /// @dev Checks that the contract received exactly `amount`, which refuses tokens that take a fee on transfer.
    function _deposit(address payer, uint256 amount) private noReentry {
        if (payer == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        uint256 had = IERC20Min(token).balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.transferFrom, (msg.sender, address(this), amount)));
        if (IERC20Min(token).balanceOf(address(this)) - had != amount) revert TokenTookAFee();
        balanceOf[payer] += amount;
        emit Deposited(payer, msg.sender, amount);
    }

    // ----------------------------------------------------------------------------------------------------- settle

    /// @notice What a voucher would pay now: the part of `total` not yet settled, as far as the payer's balance goes.
    /// @param payer Whose voucher it is.
    /// @param service The service the voucher names.
    /// @param total The voucher's total.
    /// @return The amount `settle` would move. Zero if nothing is new or the balance is empty.
    function owing(address payer, bytes32 service, uint256 total) public view returns (uint256) {
        uint256 done = settled[payer][service];
        if (total <= done) return 0;
        uint256 due = total - done;
        uint256 has = balanceOf[payer];
        return due < has ? due : has;
    }

    /// @notice Pay a service from a payer's balance, on the payer's signed voucher. Anyone may send it.
    /// @dev If the balance is short, what there is is paid, and the rest can be settled with the same voucher after
    /// the payer deposits again. The price is rounded down and the fee takes the remainder.
    /// @param payer Who signed the voucher.
    /// @param service The service being paid. It must exist and be switched on.
    /// @param total Everything the payer has spent on this service, in all, fee included.
    /// @param signature The payer's signature over `voucherHash(payer, service, total)`.
    /// @return paid The amount moved out of the payer's balance by this call.
    function settle(address payer, bytes32 service, uint256 total, bytes calldata signature) external override noReentry returns (uint256 paid) {
        Service storage s = services[service];
        if (s.payee == address(0)) revert UnknownService();
        if (!s.active) revert ServiceOff();
        if (!_signedBy(payer, voucherHash(payer, service, total), signature)) revert BadSignature();
        paid = owing(payer, service, total);
        if (paid == 0) revert NothingNew();
        balanceOf[payer] -= paid;
        settled[payer][service] += paid;
        uint256 price = paid * 10000 / (10000 + PHI_BPS);
        uint256 fee = paid - price;
        earned[service] += price; fees += fee;
        emit Settled(payer, service, total, paid, price, fee);
    }

    // ---------------------------------------------------------------------------------------- the payer's way out

    /// @notice Ask to withdraw `amount`. It can be taken after DELAY. Asking again replaces the earlier request
    /// and starts the delay again.
    function askWithdraw(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        exits[msg.sender] = Exit(amount, block.timestamp + DELAY);
        emit ExitAsked(msg.sender, amount, block.timestamp + DELAY);
    }
    /// @notice Cancel the withdrawal you asked for.
    function cancelWithdraw() external { delete exits[msg.sender]; emit ExitCancelled(msg.sender); }
    /// @notice Take the withdrawal you asked for, once its delay has passed.
    /// @dev Pays what was asked for, or what is left if vouchers were settled in the meantime.
    function withdraw() external noReentry {
        Exit memory e = exits[msg.sender];
        if (e.amount == 0) revert NoExit();
        if (block.timestamp < e.readyAt) revert NotReady();
        uint256 has = balanceOf[msg.sender];
        uint256 amount = e.amount < has ? e.amount : has;
        delete exits[msg.sender];
        balanceOf[msg.sender] = has - amount;
        if (amount != 0) _call(abi.encodeCall(IERC20Min.transfer, (msg.sender, amount)));
        emit Withdrawn(msg.sender, amount);
    }

    // ------------------------------------------------------------------------------------------------- collection

    /// @notice Send a service's earnings to its payee. Anyone may call; the money only ever goes to the payee.
    /// @param service The service to collect for.
    /// @return amount What was sent.
    function collect(bytes32 service) external noReentry returns (uint256 amount) {
        address payee = services[service].payee;
        if (payee == address(0)) revert UnknownService();
        amount = earned[service];
        if (amount == 0) revert ZeroAmount();
        earned[service] = 0;
        _call(abi.encodeCall(IERC20Min.transfer, (payee, amount)));
        emit Collected(service, payee, amount);
    }
    /// @notice Send the phi fee to the OVERLORD, in one transfer. Anyone may call.
    /// @return amount What was sent.
    function collectFees() external noReentry returns (uint256 amount) {
        amount = fees;
        if (amount == 0) revert ZeroAmount();
        fees = 0;
        _call(abi.encodeCall(IERC20Min.transfer, (overlord, amount)));
        emit FeeCollected(overlord, amount);
    }

    // ------------------------------------------------------------------------------------------------- signatures

    /// @notice The EIP-712 domain of this contract on this chain: name "PaiMint", version "1".
    function domainSeparator() public view returns (bytes32) { return block.chainid == _chainId ? _domain : _makeDomain(); }
    function _makeDomain() private view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("PaiMint"), keccak256("1"), block.chainid, address(this)));
    }
    /// @notice The digest a payer signs for a voucher.
    function voucherHash(address payer, bytes32 service, uint256 total) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encode(VOUCHER_TYPEHASH, payer, service, total))));
    }
    /// @dev The payer's own key is tried first, and only then is a payer with code asked by ERC-1271. The order
    /// matters: an ordinary account can turn on account code (EIP-7702) after it signed, and that code must not be
    /// able to disown the voucher.
    function _signedBy(address payer, bytes32 digest, bytes calldata sig) private view returns (bool) {
        if (_byKey(payer, digest, sig)) return true;
        if (payer.code.length == 0) return false;
        (bool ok, bytes memory out) = payer.staticcall(abi.encodeCall(IERC1271.isValidSignature, (digest, sig)));
        return ok && out.length == 32 && bytes32(out) == bytes32(IERC1271.isValidSignature.selector);
    }
    /// @dev 65 bytes, with a low `s` and `v` of 27 or 28, so each signature has one accepted form.
    function _byKey(address payer, bytes32 digest, bytes calldata sig) private pure returns (bool) {
        if (sig.length != 65) return false;
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return false;   // half the curve order
        if (v != 27 && v != 28) return false;
        address who = ecrecover(digest, v, bytes32(sig[0:32]), s);
        return who != address(0) && who == payer;
    }

    /// @dev A token call that must succeed. Accepts tokens that return true and tokens that return nothing;
    /// an address with no code is refused.
    function _call(bytes memory data) private {
        (bool ok, bytes memory out) = token.call(data);
        if (!ok || (out.length != 0 && !abi.decode(out, (bool))) || (out.length == 0 && token.code.length == 0)) revert TokenFailed();
    }
}
