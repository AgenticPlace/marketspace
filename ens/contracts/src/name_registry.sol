// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title NameRegistry: our own registry for the names under one parent name (label.bankon.eth), on any EVM chain.
/// @notice One contract is the registry, the registrar and the resolver.
///         Registry: every name is an ERC-721 token held by its owner. Nobody else can move it, replace it or edit its
///         records: not the owner of this contract, not the holder of the parent name.
///         Registrar: anyone mints a free label by paying its price, in one transaction (`mint`). The price depends on
///         the label's length and goes straight to the payee; this contract keeps nothing. The owner of this contract
///         may also give a name out without payment (`grant`).
///         Resolver: the token's owner writes the name's records here (addresses, text, content hash). On Ethereum the
///         holder of the parent name sets this contract as the parent's resolver in ENS; ENS clients then resolve every
///         name minted here through `resolve` (ENSIP-10, wildcard resolution). Questions about the parent name itself
///         are passed to `parentResolver`, the resolver the parent used before, so its own records keep answering.
/// @dev    It needs nothing from the chain it is on: no ENS registry, no Name Wrapper. Deployed through Create3d from
///         the same account with the same salt it sits at the same address on every EVM chain, whatever its
///         constructor arguments are (so TOKEN may differ by chain). Compile for the "paris" EVM so it runs on chains
///         without the newer opcodes. This contract imports nothing and cannot be upgraded.
///         What the owner of this contract can do: set prices, the rate contract, the payee, reserved labels, open or close minting, grant
///         free names, set `parentResolver` and the token URI base, hand ownership on in two steps, and give ownership up
///         for good. What it cannot do: touch a name that has been minted.
///         What this contract cannot promise: on Ethereum a name resolves in ENS only while the parent name points at
///         this contract. The parent's holder can point it elsewhere; the tokens and records stay here regardless.
///         Copies on different chains do not know each other: the same label can be minted on two chains by two people.
contract NameRegistry {
    /// @notice namehash of the parent name: every name here is a direct child of it.
    bytes32 public immutable PARENT;
    /// @notice The ERC-20 the price is paid in, or the zero address for the chain's coin.
    address public immutable TOKEN;
    /// @notice The parent name as text, for display (for example "bankon.eth").
    string public parentName;

    address public owner;
    address public pendingOwner;
    /// @notice Price by length: index 0 is 1 to 3 characters, 1 is 4, ... 7 is 10, 8 is 11 or more. In TOKEN's smallest
    ///         unit; or, on a copy paid in the chain's coin, in wei, unless `rate` is set: then in the unit `rate`
    ///         converts from (dollars or bitcoin, for example) and the buyer still pays in the coin.
    uint256[9] public prices;
    /// @notice On a copy paid in the chain's coin: the contract that says how much coin one priced unit costs now
    ///         (`coinFor(uint256) returns (uint256)`, see coin_rate.sol). Zero: the prices are in wei. Names are then
    ///         priced in one thing and paid for in the coin, with no token in between.
    address public rate;
    /// @notice Who receives every payment.
    address public payee;
    /// @notice Paid minting is possible only while this is true.
    bool public open;
    /// @notice Labels nobody can buy here, by keccak256 of the label. The owner may still grant them.
    mapping(bytes32 => bool) public reserved;
    /// @notice The resolver that answers for the parent name itself (zero: nothing answers for it here).
    address public parentResolver;
    /// @notice tokenURI is this followed by the label.
    string public baseURI;
    /// @notice How many names exist.
    uint256 public totalSupply;
    /// @notice The label of a minted name, by its node.
    mapping(bytes32 => string) public labelOf;
    /// @notice The name an address chose as its own here (see `nameOf`).
    mapping(address => bytes32) public primaryNode;

    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    mapping(uint256 => address) private _approved;
    mapping(address => mapping(address => bool)) private _operators;
    mapping(bytes32 => mapping(uint256 => bytes)) private _addrs;
    mapping(bytes32 => mapping(string => string)) private _texts;
    mapping(bytes32 => bytes) private _contenthash;
    uint256 private lock = 1;

    uint256 private constant COIN_ETH = 60;
    /// @dev ENSIP-19: the coin type of the address a name uses on every EVM chain it has no address of its own for.
    uint256 private constant COIN_DEFAULT = 0x80000000;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);
    event Approval(address indexed owner, address indexed approved, uint256 indexed tokenId);
    event ApprovalForAll(address indexed owner, address indexed operator, bool approved);
    event Minted(bytes32 indexed node, string label, address indexed owner, address indexed payer, uint256 price);
    event AddrChanged(bytes32 indexed node, address a);
    event AddressChanged(bytes32 indexed node, uint256 coinType, bytes newAddress);
    event TextChanged(bytes32 indexed node, string indexed indexedKey, string key, string value);
    event ContenthashChanged(bytes32 indexed node, bytes hash);
    event PrimarySet(address indexed account, bytes32 indexed node);
    event PricesSet(uint256[9] prices);
    event PayeeSet(address indexed payee);
    event RateSet(address indexed rate);
    event OpenSet(bool open);
    event Reserved(string label, bool reserved);
    event ParentResolverSet(address indexed resolver);
    event BaseURISet(string baseURI);
    event OwnershipOffered(address indexed from, address indexed to);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotOwner();
    error NotAuthorised();
    error Closed();
    error Taken();
    error BadLabel();
    error BadOwner();
    error IsReserved();
    error NoPrice();
    error WrongPayment();
    error PaymentFailed();
    error Reentered();
    error NoSuchName();
    error BadQuery();
    error Unsupported();
    error NotReceiver();

    constructor(bytes32 parent, string memory parentName_, address token, address owner_) {
        if (owner_ == address(0)) revert BadOwner();
        PARENT = parent;
        parentName = parentName_;
        TOKEN = token;
        owner = owner_;
        emit OwnershipTransferred(address(0), owner_);
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    // ───────────────────────────── the owner of this contract ─────────────────────────────

    function setPrices(uint256[9] calldata p) external onlyOwner {
        prices = p;
        emit PricesSet(p);
    }

    function setPayee(address p) external onlyOwner {
        payee = p;
        emit PayeeSet(p);
    }

    /// @notice Set or clear the rate contract. Only on a copy paid in the chain's coin. `prices` are read in the new
    ///         unit from then on, so set the prices in the same transaction batch or close minting first.
    function setRate(address r) external onlyOwner {
        if (TOKEN != address(0) || r == address(this)) revert Unsupported();
        rate = r;
        emit RateSet(r);
    }

    function setOpen(bool o) external onlyOwner {
        open = o;
        emit OpenSet(o);
    }

    function reserve(string[] calldata labels, bool on) external onlyOwner {
        for (uint256 i; i < labels.length; ++i) {
            reserved[keccak256(bytes(labels[i]))] = on;
            emit Reserved(labels[i], on);
        }
    }

    function setParentResolver(address r) external onlyOwner {
        if (r == address(this)) revert BadOwner();
        parentResolver = r;
        emit ParentResolverSet(r);
    }

    function setBaseURI(string calldata u) external onlyOwner {
        baseURI = u;
        emit BaseURISet(u);
    }

    /// @notice Give a free, valid label to `to` without payment. Reserved labels may be granted.
    function grant(string calldata label, address to) external onlyOwner returns (bytes32 node) {
        node = _create(label, to);
        emit Minted(node, label, to, msg.sender, 0);
    }

    /// @notice Give up ownership of this contract for good. Nobody can then change prices, the payee, the reserved
    ///         labels, the parent's resolver or the token URI base, grant a name, or open or close minting: the
    ///         registry stays as it is at that moment. Names and their records are not affected.
    function renounceOwnership() external onlyOwner {
        emit OwnershipTransferred(owner, address(0));
        owner = address(0);
        pendingOwner = address(0);
    }

    /// @notice Offer ownership of this contract to `to`; it takes effect when `to` calls acceptOwnership.
    function transferOwnership(address to) external onlyOwner {
        pendingOwner = to;
        emit OwnershipOffered(msg.sender, to);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    // ───────────────────────────── minting ─────────────────────────────

    function nodeOf(string calldata label) public view returns (bytes32) {
        return keccak256(abi.encodePacked(PARENT, keccak256(bytes(label))));
    }

    /// @notice True while nobody holds label.PARENT here.
    function available(string calldata label) public view returns (bool) {
        return _owners[uint256(nodeOf(label))] == address(0);
    }

    /// @notice The label rule: 1 to 63 characters of a-z, 0-9 and hyphen, with no hyphen first or last and no two
    ///         hyphens as the third and fourth characters. ENS clients normalise a name before they look it up
    ///         (ENSIP-15) and refuse a label that has that pair, so such a name could be minted but never resolved.
    function valid(string calldata label) public pure returns (bool) {
        bytes calldata b = bytes(label);
        uint256 n = b.length;
        if (n == 0 || n > 63 || b[0] == "-" || b[n - 1] == "-") return false;
        if (n > 3 && b[2] == "-" && b[3] == "-") return false;
        for (uint256 i; i < n; ++i) {
            bytes1 ch = b[i];
            if (!((ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch == "-")) return false;
        }
        return true;
    }

    /// @notice What a label costs right now, by its length, in what the buyer pays with (TOKEN's unit, or wei). Zero
    ///         means no price is set for that length: it cannot be bought. With a rate set this moves with the market,
    ///         and it reverts while the rate has no fresh answer.
    function priceOf(string calldata label) public view returns (uint256) {
        uint256 n = bytes(label).length;
        uint256 p = prices[n <= 3 ? 0 : n >= 11 ? 8 : n - 3];
        address r = rate;
        if (p == 0 || r == address(0)) return p;
        (bool done, bytes memory ret) = r.staticcall(abi.encodeWithSelector(0x73b75b24, p)); // coinFor(uint256)
        if (!done || ret.length != 32) revert NoPrice();
        return abi.decode(ret, (uint256));
    }

    /// @notice Everything a page needs about one label, in one call.
    function quote(string calldata label) external view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen) {
        isValid = valid(label);
        isFree = isValid && available(label);
        isReserved = reserved[keccak256(bytes(label))];
        isOpen = open && payee != address(0);
        if (isValid) {
            // a rate without a fresh answer makes the name unbuyable for now; it must not make this read fail
            try this.priceOf(label) returns (uint256 p) {
                price = p;
            } catch {}
        }
        canMint = isValid && isFree && !isReserved && isOpen && price != 0;
    }

    /// @notice Pay the price and receive label.PARENT as a token, with its address record pointing at `to`.
    /// @dev    Paid in a token, exactly the price is taken. Paid in the chain's coin, send the price or more: exactly
    ///         the price goes to the payee and the rest comes straight back to the sender, so a price that moved
    ///         between the quote and the transaction does not fail the mint. Payment moves last; if it fails,
    ///         everything reverts and nothing was minted. This contract never holds money.
    function mint(string calldata label, address to) external payable returns (bytes32 node) {
        if (lock != 1) revert Reentered();
        lock = 2;
        address pay = payee;
        if (!open || pay == address(0)) revert Closed();
        if (reserved[keccak256(bytes(label))]) revert IsReserved();
        uint256 price = valid(label) ? priceOf(label) : 0;
        node = _create(label, to);
        if (price == 0) revert NoPrice();
        if (TOKEN == address(0) ? msg.value < price : msg.value != 0) revert WrongPayment();
        emit Minted(node, label, to, msg.sender, price);

        if (TOKEN == address(0)) {
            (bool sent,) = pay.call{value: price}("");
            if (!sent) revert PaymentFailed();
            if (msg.value > price) {
                (sent,) = msg.sender.call{value: msg.value - price}("");
                if (!sent) revert PaymentFailed();
            }
        } else {
            // transferFrom(payer, payee, price); tokens that return nothing (USDT) and tokens that return true both pass
            (bool done, bytes memory ret) = TOKEN.call(abi.encodeWithSelector(0x23b872dd, msg.sender, pay, price));
            if (!done || TOKEN.code.length == 0 || (ret.length != 0 && !abi.decode(ret, (bool)))) revert PaymentFailed();
        }
        lock = 1;
    }

    function _create(string calldata label, address to) private returns (bytes32 node) {
        if (to == address(0) || to == address(this)) revert BadOwner();
        if (!valid(label)) revert BadLabel();
        node = nodeOf(label);
        uint256 id = uint256(node);
        if (_owners[id] != address(0)) revert Taken();
        _owners[id] = to;
        unchecked {
            ++_balances[to];
            ++totalSupply;
        }
        labelOf[node] = label;
        _addrs[node][COIN_ETH] = abi.encodePacked(to);
        emit Transfer(address(0), to, id);
        emit AddrChanged(node, to);
    }

    // ───────────────────────────── the token (ERC-721) ─────────────────────────────

    function name() external view returns (string memory) {
        return string.concat(parentName, " names");
    }

    function symbol() external pure returns (string memory) {
        return "NAME";
    }

    function tokenURI(uint256 id) external view returns (string memory) {
        if (_owners[id] == address(0)) revert NoSuchName();
        return string.concat(baseURI, labelOf[bytes32(id)]);
    }

    function balanceOf(address a) external view returns (uint256) {
        if (a == address(0)) revert BadOwner();
        return _balances[a];
    }

    function ownerOf(uint256 id) public view returns (address o) {
        o = _owners[id];
        if (o == address(0)) revert NoSuchName();
    }

    function getApproved(uint256 id) external view returns (address) {
        if (_owners[id] == address(0)) revert NoSuchName();
        return _approved[id];
    }

    function isApprovedForAll(address o, address operator) external view returns (bool) {
        return _operators[o][operator];
    }

    function approve(address to, uint256 id) external {
        address o = ownerOf(id);
        if (msg.sender != o && !_operators[o][msg.sender]) revert NotAuthorised();
        _approved[id] = to;
        emit Approval(o, to, id);
    }

    function setApprovalForAll(address operator, bool on) external {
        _operators[msg.sender][operator] = on;
        emit ApprovalForAll(msg.sender, operator, on);
    }

    /// @notice Move a name. Its records stay as they are; the new owner can change them.
    function transferFrom(address from, address to, uint256 id) public {
        address o = ownerOf(id);
        if (o != from || to == address(0) || to == address(this)) revert BadOwner();
        if (msg.sender != o && !_operators[o][msg.sender] && _approved[id] != msg.sender) revert NotAuthorised();
        delete _approved[id];
        unchecked {
            --_balances[from];
            ++_balances[to];
        }
        _owners[id] = to;
        emit Transfer(from, to, id);
    }

    function safeTransferFrom(address from, address to, uint256 id) external {
        safeTransferFrom(from, to, id, "");
    }

    function safeTransferFrom(address from, address to, uint256 id, bytes memory data) public {
        transferFrom(from, to, id);
        if (to.code.length != 0) {
            // onERC721Received(operator, from, tokenId, data) must answer with its own selector
            (bool done, bytes memory ret) = to.call(abi.encodeWithSelector(0x150b7a02, msg.sender, from, id, data));
            if (!done || ret.length < 32 || abi.decode(ret, (bytes4)) != bytes4(0x150b7a02)) revert NotReceiver();
        }
    }

    // ───────────────────────────── records ─────────────────────────────

    function _authorised(bytes32 node) private view {
        address o = _owners[uint256(node)];
        if (o == address(0)) revert NoSuchName();
        if (msg.sender != o && !_operators[o][msg.sender] && _approved[uint256(node)] != msg.sender) revert NotAuthorised();
    }

    function setAddr(bytes32 node, address a) external {
        _authorised(node);
        _addrs[node][COIN_ETH] = a == address(0) ? bytes("") : abi.encodePacked(a);
        emit AddrChanged(node, a);
    }

    /// @notice An address for another chain or coin, by its coin type (ENSIP-9, ENSIP-11).
    function setAddr(bytes32 node, uint256 coinType, bytes calldata a) external {
        _authorised(node);
        if ((coinType == COIN_DEFAULT || _isChain(coinType)) && a.length != 0 && a.length != 20) revert BadQuery();
        _addrs[node][coinType] = a;
        emit AddressChanged(node, coinType, a);
        if (coinType == COIN_ETH) emit AddrChanged(node, a.length == 20 ? address(bytes20(a)) : address(0));
    }

    function setText(bytes32 node, string calldata key, string calldata value) external {
        _authorised(node);
        _texts[node][key] = value;
        emit TextChanged(node, key, key, value);
    }

    function setContenthash(bytes32 node, bytes calldata hash) external {
        _authorised(node);
        _contenthash[node] = hash;
        emit ContenthashChanged(node, hash);
    }

    /// @notice Several record changes in one transaction: each entry is one call to this contract (setAddr, setText,
    ///         setContenthash, setPrimary), made as the caller. If one fails, none is kept. It takes no payment.
    function multicall(bytes[] calldata calls) external returns (bytes[] memory results) {
        results = new bytes[](calls.length);
        for (uint256 i; i < calls.length; ++i) {
            (bool done, bytes memory ret) = address(this).delegatecall(calls[i]);
            if (!done) {
                assembly {
                    revert(add(ret, 32), mload(ret))
                }
            }
            results[i] = ret;
        }
    }

    function addr(bytes32 node) public view returns (address payable) {
        if (node == PARENT) return abi.decode(_parent(abi.encodeWithSelector(0x3b3b57de, node), 32), (address));
        bytes memory a = _addrOf(node, COIN_ETH);
        return a.length == 20 ? payable(address(bytes20(a))) : payable(address(0));
    }

    function addr(bytes32 node, uint256 coinType) public view returns (bytes memory) {
        if (node == PARENT) return abi.decode(_parent(abi.encodeWithSelector(0xf1cb7e06, node, coinType), 64), (bytes));
        return _addrOf(node, coinType);
    }

    /// @dev ENSIP-19, "Default Address": an EVM chain with no address of its own answers with the default address.
    function _addrOf(bytes32 node, uint256 coinType) private view returns (bytes memory a) {
        a = _addrs[node][coinType];
        if (a.length == 0 && _isChain(coinType)) a = _addrs[node][COIN_DEFAULT];
    }

    /// @dev Ethereum (60), or the coin type of another EVM chain (ENSIP-11: 0x80000000 | chainId).
    function _isChain(uint256 coinType) private pure returns (bool) {
        return coinType == COIN_ETH || (coinType > COIN_DEFAULT && coinType <= 0xffffffff);
    }

    function text(bytes32 node, string memory key) public view returns (string memory) {
        if (node == PARENT) return abi.decode(_parent(abi.encodeWithSelector(0x59d1d43c, node, key), 64), (string));
        return _texts[node][key];
    }

    function contenthash(bytes32 node) public view returns (bytes memory) {
        if (node == PARENT) return abi.decode(_parent(abi.encodeWithSelector(0xbc1c58d1, node), 64), (bytes));
        return _contenthash[node];
    }

    /// @notice ENSIP-10. `dnsName` is the name in DNS wire form, `data` one of the four record calls above for the
    ///         same name. Names that were never minted answer with empty records.
    function resolve(bytes calldata dnsName, bytes calldata data) external view returns (bytes memory) {
        bytes32 node = _namehash(dnsName, 0);
        if (data.length < 36 || bytes32(data[4:36]) != node) revert BadQuery();
        bytes4 sel = bytes4(data[:4]);
        if (node == PARENT) return _parent(data, 0);
        if (sel == 0x3b3b57de) return abi.encode(addr(node));
        if (sel == 0xf1cb7e06) return abi.encode(addr(node, abi.decode(data[36:], (uint256))));
        if (sel == 0x59d1d43c) {
            (, string memory key) = abi.decode(data[4:], (bytes32, string));
            return abi.encode(text(node, key));
        }
        if (sel == 0xbc1c58d1) return abi.encode(contenthash(node));
        revert Unsupported();
    }

    /// @dev Ask the parent's own resolver. With none set, or an answer shorter than `min` bytes, answer with zeroes
    ///      of that length so the typed getters above can decode it.
    function _parent(bytes memory data, uint256 min) private view returns (bytes memory out) {
        address r = parentResolver;
        if (r != address(0)) {
            bool done;
            (done, out) = r.staticcall(data);
            if (done && out.length >= min) return out;
        }
        if (min == 0) revert Unsupported();
        out = new bytes(64);
        if (min == 64) out[31] = 0x20; // an empty bytes or string: offset 32, length 0
    }

    function _namehash(bytes calldata n, uint256 at) private pure returns (bytes32) {
        uint256 len = uint8(n[at]);
        if (len == 0) {
            if (at + 1 != n.length) revert BadQuery();
            return bytes32(0);
        }
        return keccak256(abi.encodePacked(_namehash(n, at + 1 + len), keccak256(n[at + 1:at + 1 + len])));
    }

    // ───────────────────────────── a name for an address, on this chain ─────────────────────────────

    /// @notice Choose one of your names as the name of your address here. Zero clears it.
    function setPrimary(bytes32 node) external {
        if (node != bytes32(0) && _owners[uint256(node)] != msg.sender) revert NotAuthorised();
        primaryNode[msg.sender] = node;
        emit PrimarySet(msg.sender, node);
    }

    /// @notice The full name an address chose, or empty. It stops answering when the address no longer holds the name.
    function nameOf(address a) external view returns (string memory) {
        bytes32 node = primaryNode[a];
        if (node == bytes32(0) || _owners[uint256(node)] != a) return "";
        return string.concat(labelOf[node], ".", parentName);
    }

    // ───────────────────────────── ERC-165 ─────────────────────────────

    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7 // ERC-165
            || id == 0x80ac58cd // ERC-721
            || id == 0x5b5e139f // ERC-721 metadata
            || id == 0x9061b923 // ENSIP-10 resolve(bytes,bytes)
            || id == 0x3b3b57de // addr(bytes32)
            || id == 0xf1cb7e06 // addr(bytes32,uint256)
            || id == 0x59d1d43c // text(bytes32,string)
            || id == 0xbc1c58d1 // contenthash(bytes32)
            || id == 0xac9650d8; // multicall(bytes[])
    }
}
