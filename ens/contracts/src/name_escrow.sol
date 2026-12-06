// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NameEscrow: a request for a subname is paid in PAI and waits for the name's wallet to accept or reject it.
/// @notice A requester pays the price of `label.PARENT` into this contract and the request is pending. The approver,
///         the wallet of the parent name, then accepts it (the payment goes to the payee) or rejects it (the whole
///         payment goes back to the requester). If the approver does nothing for WAIT, the requester takes the
///         payment back. Those are the only three ways money leaves this contract.
/// @dev    Prices are fixed at deployment, by label length, in whole PAI (1 PAI = 1 USDC). The name itself is
///         registered on the parent's chain after acceptance; this contract records the decision and holds the money
///         until it is made. It imports nothing and has no owner besides the approver's two powers: decide requests,
///         and hand the approver role or the payee to another address.
interface IPAI {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

contract NameEscrow {
    enum State { None, Pending, Accepted, Rejected, Withdrawn }

    struct Request {
        address requester; // who paid, and who is refunded
        address owner; // who the name is registered to
        uint256 amount; // PAI held for this request
        uint64 at; // when it was made
        State state;
        string label;
    }

    IPAI public immutable PAI;
    string public PARENT; // for the reader, e.g. "bankon.eth"
    uint256 public immutable PRICE_SHORT; // 1 to 3 characters
    uint256 public immutable PRICE_4;
    uint256 public immutable PRICE_5;
    uint256 public immutable PRICE_6;
    uint256 public immutable PRICE_7;
    uint256 public immutable PRICE_8;
    uint256 public immutable PRICE_9;
    uint256 public immutable PRICE_10;
    uint256 public immutable PRICE_LONG; // 11 or more
    uint256 public constant WAIT = 7 days;

    address public approver;
    address public offeredApprover;
    address public payee;

    Request[] private _requests;
    /// @notice The pending request for a label (by keccak256 of the label), plus one; 0 when none.
    mapping(bytes32 => uint256) public pendingOf;
    /// @notice True once a request for the label has been accepted: the name is sold.
    mapping(bytes32 => bool) public sold;

    event Requested(uint256 indexed id, string label, address indexed requester, address indexed owner, uint256 amount);
    event Accepted(uint256 indexed id, string label, address indexed owner, uint256 amount, address payee);
    event Rejected(uint256 indexed id, string label, address indexed requester, uint256 amount);
    event Withdrawn(uint256 indexed id, string label, address indexed requester, uint256 amount);
    event ApproverOffered(address indexed to);
    event ApproverChanged(address indexed approver);
    event PayeeChanged(address indexed payee);

    error NotApprover();
    error NotRequester();
    error NotPending();
    error TooEarly(uint256 allowedAt);
    error BadLabel();
    error BadOwner();
    error AlreadyPending();
    error AlreadySold();
    error TokenFailed();

    /// @param prices Nine prices in PAI units, by label length: 1 to 3, 4, 5, 6, 7, 8, 9, 10, then 11 or more.
    constructor(IPAI pai, string memory parent, address approver_, uint256[9] memory prices) {
        if (approver_ == address(0)) revert BadOwner();
        PAI = pai;
        PARENT = parent;
        approver = approver_;
        payee = approver_;
        PRICE_SHORT = prices[0];
        PRICE_4 = prices[1];
        PRICE_5 = prices[2];
        PRICE_6 = prices[3];
        PRICE_7 = prices[4];
        PRICE_8 = prices[5];
        PRICE_9 = prices[6];
        PRICE_10 = prices[7];
        PRICE_LONG = prices[8];
    }

    // ── reading ─────────────────────────────────────────────────────────────────────────────────────────────
    /// @notice The label rule: 1 to 63 characters of a-z, 0-9 and hyphen, with no hyphen first or last.
    function valid(string calldata label) public pure returns (bool) {
        bytes calldata b = bytes(label);
        uint256 n = b.length;
        if (n == 0 || n > 63 || b[0] == "-" || b[n - 1] == "-") return false;
        for (uint256 i; i < n; ++i) {
            bytes1 ch = b[i];
            if (!((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "-")) return false;
        }
        return true;
    }

    /// @notice The price of a label in PAI units (18 decimals). Reverts for a label that is not valid.
    function price(string calldata label) public view returns (uint256) {
        if (!valid(label)) revert BadLabel();
        uint256 n = bytes(label).length;
        if (n <= 3) return PRICE_SHORT;
        if (n == 4) return PRICE_4;
        if (n == 5) return PRICE_5;
        if (n == 6) return PRICE_6;
        if (n == 7) return PRICE_7;
        if (n == 8) return PRICE_8;
        if (n == 9) return PRICE_9;
        if (n == 10) return PRICE_10;
        return PRICE_LONG;
    }

    function count() external view returns (uint256) {
        return _requests.length;
    }

    function get(uint256 id) external view returns (Request memory) {
        return _requests[id];
    }

    /// @notice The ids of every pending request, oldest first.
    function pending() external view returns (uint256[] memory ids) {
        uint256 n = _requests.length;
        uint256 k;
        for (uint256 i; i < n; ++i) if (_requests[i].state == State.Pending) ++k;
        ids = new uint256[](k);
        k = 0;
        for (uint256 i; i < n; ++i) if (_requests[i].state == State.Pending) ids[k++] = i;
    }

    // ── the requester ───────────────────────────────────────────────────────────────────────────────────────
    /// @notice Pay for `label.PARENT`, to be registered to `owner`. Approve this contract for price(label) first.
    function request(string calldata label, address owner) external returns (uint256 id) {
        return _request(label, owner, msg.sender);
    }

    /// @notice The same, paid by the caller on behalf of `refundTo`: a rejection or a withdrawal pays `refundTo`, and
    ///         only `refundTo` can withdraw. Used by mintPAI, which pays in PAI it has just made from another coin.
    function requestFor(string calldata label, address owner, address refundTo) external returns (uint256 id) {
        if (refundTo == address(0)) revert BadOwner();
        return _request(label, owner, refundTo);
    }

    function _request(string calldata label, address owner, address requester) private returns (uint256 id) {
        uint256 amount = price(label);
        if (owner == address(0)) revert BadOwner();
        bytes32 h = keccak256(bytes(label));
        if (sold[h]) revert AlreadySold();
        if (pendingOf[h] != 0) revert AlreadyPending();
        id = _requests.length;
        _requests.push(Request(requester, owner, amount, uint64(block.timestamp), State.Pending, label));
        pendingOf[h] = id + 1;
        _pull(msg.sender, amount);
        emit Requested(id, label, requester, owner, amount);
    }

    /// @notice Take the payment back when the approver has not decided within WAIT.
    function withdraw(uint256 id) external {
        Request storage r = _requests[id];
        if (r.state != State.Pending) revert NotPending();
        if (msg.sender != r.requester) revert NotRequester();
        uint256 allowedAt = uint256(r.at) + WAIT;
        if (block.timestamp < allowedAt) revert TooEarly(allowedAt);
        r.state = State.Withdrawn;
        delete pendingOf[keccak256(bytes(r.label))];
        _push(r.requester, r.amount);
        emit Withdrawn(id, r.label, r.requester, r.amount);
    }

    // ── the approver ────────────────────────────────────────────────────────────────────────────────────────
    /// @notice Accept a pending request: the payment goes to the payee and the label is sold.
    function accept(uint256 id) external {
        if (msg.sender != approver) revert NotApprover();
        Request storage r = _requests[id];
        if (r.state != State.Pending) revert NotPending();
        bytes32 h = keccak256(bytes(r.label));
        r.state = State.Accepted;
        delete pendingOf[h];
        sold[h] = true;
        _push(payee, r.amount);
        emit Accepted(id, r.label, r.owner, r.amount, payee);
    }

    /// @notice Reject a pending request: the whole payment goes back to the requester and the label is free again.
    function reject(uint256 id) external {
        if (msg.sender != approver) revert NotApprover();
        Request storage r = _requests[id];
        if (r.state != State.Pending) revert NotPending();
        r.state = State.Rejected;
        delete pendingOf[keccak256(bytes(r.label))];
        _push(r.requester, r.amount);
        emit Rejected(id, r.label, r.requester, r.amount);
    }

    function setPayee(address to) external {
        if (msg.sender != approver) revert NotApprover();
        if (to == address(0)) revert BadOwner();
        payee = to;
        emit PayeeChanged(to);
    }

    /// @notice Offer the approver role; it changes hands only when the offered address accepts it.
    function offerApprover(address to) external {
        if (msg.sender != approver) revert NotApprover();
        offeredApprover = to;
        emit ApproverOffered(to);
    }

    function acceptApprover() external {
        if (msg.sender != offeredApprover) revert NotApprover();
        approver = msg.sender;
        offeredApprover = address(0);
        emit ApproverChanged(msg.sender);
    }

    // ── token calls: a token that returns false or nothing-on-failure is treated as failed ──────────────────
    function _pull(address from, uint256 amount) private {
        _call(abi.encodeCall(IPAI.transferFrom, (from, address(this), amount)));
    }

    function _push(address to, uint256 amount) private {
        _call(abi.encodeCall(IPAI.transfer, (to, amount)));
    }

    function _call(bytes memory data) private {
        (bool ok, bytes memory ret) = address(PAI).call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool))) || (ret.length == 0 && address(PAI).code.length == 0)) revert TokenFailed();
    }
}
