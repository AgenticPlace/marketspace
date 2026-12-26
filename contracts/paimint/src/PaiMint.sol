// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;

/**
 * PaiMint — the prepaid balance behind "paimint as a service". DRAFT: unaudited, not deployed.
 *
 * WHAT IT IS FOR. A client pays for many small things (publishing a page to Arweave, minting a name, anchoring a
 * THOT) without an on-chain payment for each. The client deposits PAI once. Each use is paid by a signed note
 * (a voucher) that costs no gas. The service settles the latest note whenever it likes; one transaction then
 * covers every use since the last one. The phi fee is taken at settlement and waits here until it is collected.
 *
 *   PAI      the unit, 1 PAI = 1 USDC. Any standard ERC-20 with no fee on transfer works; it is fixed at construction.
 *   service  a named thing that can be paid for, kept in the registry below: an id, a payee, on or off.
 *            A new service is one registry entry, not a new contract. That is the extension point.
 *   voucher  "payer has spent `total` on `service` in all". Totals only grow, so the newest voucher replaces every
 *            older one and none can be used twice. Signed as EIP-712 typed data; a contract wallet answers by
 *            ERC-1271.
 *
 * THE FEE. total is what the client pays, fee included. Of each amount settled, the service's price is
 * amount * 10000 / 11618 and the phi fee is the rest: 16.18% on top of the price. The whole fee goes to the
 * OVERLORD in one transfer; bankon.eth allocates it onward from its own wallet (the OVERSEER's share included), which
 * saves a transfer here on every collection. The fee, and every payee's earnings, stay in the contract until
 * collected, so collection waits for accumulation.
 *
 * THE CLIENT'S MONEY. A deposit can be taken back. A withdrawal is asked for first and paid after DELAY, so a
 * service has time to settle what the client already signed. Until it is paid out, the balance still honours vouchers.
 *
 * WHO CAN DO WHAT.
 *   anyone    deposit (for themselves or another), settle a voucher (it carries the payer's signature)
 *   payer     ask for, cancel and take a withdrawal
 *   payee     collect a service's earnings (they go to the payee, whoever calls)
 *   OVERLORD  add, change, switch off a service. It cannot touch a balance, change the fee, the token or the
 *             delay, or upgrade anything: there is no proxy and no owner transfer.
 *
 * AS A MODULE. A registry can list this contract by moduleId() and check supportsInterface (ERC-165) for
 * IPaiMintModule. Nothing here depends on a registry existing.
 *
 * Zero imports. Solidity 0.8.24, checked arithmetic.
 */

interface IERC20Min {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function transferFrom(address, address, uint256) external returns (bool);
}

interface IERC1271 {
    function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
}

/// What a registry reads to list this contract as a module.
interface IPaiMintModule {
    function moduleId() external pure returns (bytes32);
    function moduleVersion() external pure returns (uint256);
    function token() external view returns (address);
    function balanceOf(address payer) external view returns (uint256);
    function settle(address payer, bytes32 service, uint256 total, bytes calldata signature) external returns (uint256 paid);
}

contract PaiMint is IPaiMintModule {
    // ---- fixed terms ----
    uint256 public constant PHI_BPS = 1618;          // the fee, on top of the price, in parts of 10,000
    uint256 public constant DELAY = 1 days;          // between asking for a withdrawal and taking it

    address public immutable override token;         // PAI
    address public immutable overlord;               // bankon.eth: the registry's keeper, and where the fee goes

    // ---- the registry of services ----
    struct Service { address payee; bool active; string label; }
    mapping(bytes32 => Service) public services;
    bytes32[] public serviceIds;

    // ---- balances ----
    mapping(address => uint256) public override balanceOf;                 // what a payer has deposited and not spent
    mapping(address => mapping(bytes32 => uint256)) public settled;        // payer => service => total already paid
    mapping(bytes32 => uint256) public earned;                             // service => price waiting for its payee
    uint256 public fees;                                                   // phi fee waiting for the OVERLORD
    struct Exit { uint256 amount; uint256 readyAt; }
    mapping(address => Exit) public exits;                                 // a withdrawal asked for, not yet taken

    // ---- EIP-712 ----
    bytes32 private constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant VOUCHER_TYPEHASH = keccak256("Voucher(address payer,bytes32 service,uint256 total)");
    uint256 private immutable _chainId;
    bytes32 private immutable _domain;

    uint256 private _lock = 1;

    event Deposited(address indexed payer, address indexed from, uint256 amount);
    event Settled(address indexed payer, bytes32 indexed service, uint256 total, uint256 paid, uint256 price, uint256 fee);
    event ExitAsked(address indexed payer, uint256 amount, uint256 readyAt);
    event ExitCancelled(address indexed payer);
    event Withdrawn(address indexed payer, uint256 amount);
    event Collected(bytes32 indexed service, address indexed payee, uint256 amount);
    event FeeCollected(address indexed to, uint256 amount);
    event ServiceSet(bytes32 indexed service, address payee, bool active, string label);

    error NotOverlord();
    error ZeroAddress();
    error ZeroAmount();
    error UnknownService();
    error ServiceOff();
    error NothingNew();
    error BadSignature();
    error NotReady();
    error NoExit();
    error Reentered();
    error TokenFailed();
    error TokenTookAFee();

    modifier onlyOverlord() { if (msg.sender != overlord) revert NotOverlord(); _; }
    modifier noReentry() { if (_lock != 1) revert Reentered(); _lock = 2; _; _lock = 1; }

    constructor(address token_, address overlord_) {
        if (token_ == address(0) || overlord_ == address(0)) revert ZeroAddress();
        token = token_; overlord = overlord_;
        _chainId = block.chainid; _domain = _makeDomain();
    }

    // ---------------------------------------------------------------- module
    function moduleId() external pure override returns (bytes32) { return keccak256("pythai.paimint"); }
    function moduleVersion() external pure override returns (uint256) { return 1; }
    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == type(IPaiMintModule).interfaceId || id == 0x01ffc9a7;   // ERC-165 itself
    }

    // ---------------------------------------------------------------- registry
    /// Add a service, or change its payee, label or state. Earnings already made stay with the service and are
    /// paid to whoever is the payee when they are collected.
    function setService(bytes32 service, address payee, bool active, string calldata label) external onlyOverlord {
        if (service == bytes32(0) || payee == address(0)) revert ZeroAddress();
        if (services[service].payee == address(0)) serviceIds.push(service);
        services[service] = Service(payee, active, label);
        emit ServiceSet(service, payee, active, label);
    }
    function serviceCount() external view returns (uint256) { return serviceIds.length; }

    // ---------------------------------------------------------------- deposit
    function deposit(uint256 amount) external { _deposit(msg.sender, amount); }
    function depositFor(address payer, uint256 amount) external { _deposit(payer, amount); }
    function _deposit(address payer, uint256 amount) private noReentry {
        if (payer == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        uint256 had = IERC20Min(token).balanceOf(address(this));
        _call(abi.encodeCall(IERC20Min.transferFrom, (msg.sender, address(this), amount)));
        if (IERC20Min(token).balanceOf(address(this)) - had != amount) revert TokenTookAFee();
        balanceOf[payer] += amount;
        emit Deposited(payer, msg.sender, amount);
    }

    // ---------------------------------------------------------------- settle
    /// What a voucher would pay now: the part of `total` not yet settled, as far as the payer's balance goes.
    function owing(address payer, bytes32 service, uint256 total) public view returns (uint256) {
        uint256 done = settled[payer][service];
        if (total <= done) return 0;
        uint256 due = total - done;
        uint256 has = balanceOf[payer];
        return due < has ? due : has;
    }

    /// Pay a service from a payer's balance, on the payer's signed voucher. Anyone may send it. If the balance is
    /// short, what there is is paid and the rest can be settled after the payer deposits again.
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

    // ---------------------------------------------------------------- the payer's way out
    function askWithdraw(uint256 amount) external {
        if (amount == 0) revert ZeroAmount();
        exits[msg.sender] = Exit(amount, block.timestamp + DELAY);
        emit ExitAsked(msg.sender, amount, block.timestamp + DELAY);
    }
    function cancelWithdraw() external { delete exits[msg.sender]; emit ExitCancelled(msg.sender); }
    /// After the delay: pays what was asked for, or what is left if vouchers were settled in the meantime.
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

    // ---------------------------------------------------------------- collection
    /// Send a service's earnings to its payee. Anyone may call; the money only ever goes to the payee.
    function collect(bytes32 service) external noReentry returns (uint256 amount) {
        address payee = services[service].payee;
        if (payee == address(0)) revert UnknownService();
        amount = earned[service];
        if (amount == 0) revert ZeroAmount();
        earned[service] = 0;
        _call(abi.encodeCall(IERC20Min.transfer, (payee, amount)));
        emit Collected(service, payee, amount);
    }
    /// Send the phi fee to the OVERLORD, in one transfer. Anyone may call.
    function collectFees() external noReentry returns (uint256 amount) {
        amount = fees;
        if (amount == 0) revert ZeroAmount();
        fees = 0;
        _call(abi.encodeCall(IERC20Min.transfer, (overlord, amount)));
        emit FeeCollected(overlord, amount);
    }

    // ---------------------------------------------------------------- signatures
    function domainSeparator() public view returns (bytes32) { return block.chainid == _chainId ? _domain : _makeDomain(); }
    function _makeDomain() private view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("PaiMint"), keccak256("1"), block.chainid, address(this)));
    }
    /// The digest a payer signs for a voucher.
    function voucherHash(address payer, bytes32 service, uint256 total) public view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encode(VOUCHER_TYPEHASH, payer, service, total))));
    }
    function _signedBy(address payer, bytes32 digest, bytes calldata sig) private view returns (bool) {
        if (payer.code.length != 0) {   // a contract wallet answers for itself
            (bool ok, bytes memory out) = payer.staticcall(abi.encodeCall(IERC1271.isValidSignature, (digest, sig)));
            return ok && out.length == 32 && abi.decode(out, (bytes4)) == IERC1271.isValidSignature.selector;
        }
        if (sig.length != 65) return false;
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return false;   // one form of each signature only
        if (v != 27 && v != 28) return false;
        address who = ecrecover(digest, v, r, s);
        return who != address(0) && who == payer;
    }

    // a token call that must succeed, for tokens that return true and for tokens that return nothing
    function _call(bytes memory data) private {
        (bool ok, bytes memory out) = token.call(data);
        if (!ok || (out.length != 0 && !abi.decode(out, (bool))) || (out.length == 0 && token.code.length == 0)) revert TokenFailed();
    }
}
