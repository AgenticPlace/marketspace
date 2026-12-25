// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SovereignNames, IRegistry} from "../src/sovereign_names.sol";

/// @notice SovereignNames as a whole against the real ENS contracts after the exact launch transactions
/// @dev    MAINNET_RPC=<rpc> forge test --match-path test/sovereign_names.t.sol    nothing is sent to a real network
interface Vm {
    function fee(uint256 baseFee) external;
    function createSelectFork(string calldata rpc) external returns (uint256);
    function envOr(string calldata name, string calldata fallback_) external returns (string memory);
    function readFile(string calldata path) external returns (string memory);
    function parseJsonAddress(string calldata json, string calldata key) external returns (address);
    function parseJsonBytes(string calldata json, string calldata key) external returns (bytes memory);
    function toString(uint256 v) external returns (string memory);
    function prank(address who) external;
    function deal(address who, uint256 wei_) external;
    function warp(uint256 t) external;
    function assume(bool ok) external;
}

interface IReg {
    function setResolver(uint256 id, address resolver) external;
    function setSubregistry(uint256 id, address registry) external;
    function renew(uint256 id, uint64 expiry) external;
    function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes calldata data) external;
    function setApprovalForAll(address operator, bool on) external;
    function register(string calldata label, address owner, address registry, address resolver, uint256 roleBitmap, uint64 expiry) external returns (uint256);
}

interface IResolver {
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory);
}

interface IToken {
    function balanceOf(address who) external view returns (uint256);
    function transfer(address to, uint256 v) external;
}

/// @dev A wallet that is a contract: takes names, makes calls, can refuse either
contract Wallet {
    bool public refuseNames;
    bytes public back;
    address public backTo;
    bool public backWorked;

    function set(bool names, address to, bytes calldata data) external {
        (refuseNames, backTo, back) = (names, to, data);
    }

    function go(address to, uint256 value, bytes calldata data) external returns (bool ok, bytes memory out) {
        (ok, out) = to.call{value: value}(data);
    }

    function _back() private {
        if (backTo != address(0)) (backWorked,) = backTo.call(back);
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4) {
        require(!refuseNames);
        _back();
        return this.onERC1155Received.selector;
    }

    receive() external payable {
        _back();
    }
}

contract FalseToken {
    function transfer(address, uint256) external pure returns (bool) {
        return false;
    }
}

abstract contract Launched {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 constant REMOVE = 1 << 12;
    uint256 constant ADMIN = 128;

    SovereignNames M;
    IRegistry R;
    address holder;

    function _launch() internal {
        _launchTo(9);
        require(M.locked() && M.open(), "launched");
    }

    function _launchTo(uint256 steps) internal {
        vm.createSelectFork(vm.envOr("MAINNET_RPC", "https://ethereum-rpc.publicnode.com"));
        string memory plan = vm.readFile("../../deploy/mindx-names.json");
        M = SovereignNames(payable(vm.parseJsonAddress(plan, ".registrar")));
        holder = vm.parseJsonAddress(plan, ".holder");
        vm.deal(holder, 100 ether);
        _moveParent(plan);
        for (uint256 i; i < steps; ++i) {
            string memory at = string.concat(".steps[", vm.toString(i), "]");
            address to = vm.parseJsonAddress(plan, string.concat(at, ".to"));
            bytes memory data = vm.parseJsonBytes(plan, string.concat(at, ".data"));
            vm.prank(holder);
            (bool ok,) = to.call(data);
            require(ok, "a launch step failed");
        }
        R = M.REGISTRY();
    }

    function _id(string memory label) internal pure returns (uint256) {
        return uint256(keccak256(bytes(label)));
    }

    /// @dev Until mindx.eth is moved to the plan's holder on Ethereum the fork moves it the same way
    function _moveParent(string memory plan) internal {
        IRegistry eth = IRegistry(vm.parseJsonAddress(plan, ".ethRegistry"));
        address now_ = eth.findOwner("mindx");
        if (now_ == holder) return;
        uint256 id = eth.getTokenId(_id("mindx"));
        vm.prank(now_);
        (bool ok,) = address(eth).call(abi.encodeWithSignature("safeTransferFrom(address,address,uint256,uint256,bytes)", now_, holder, id, uint256(1), ""));
        require(ok && eth.findOwner("mindx") == holder, "mindx.eth did not move");
    }
}

/// @dev Three buyers, the holder and a stranger do random things. What should be true is kept beside it
contract Market is Launched {
    string[6] public labels = ["market1", "market22", "market333", "market-free-4444", "market-free-55555", "market-free-666666"];
    address[3] public people = [address(0xA110000001), address(0xA110000002), address(0xA110000003)];
    address constant STRANGER = address(0xBAD0000001);
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => bool) public sovereign;
    uint256 public earned;
    uint256 public made;
    uint256[10] public done;

    constructor(SovereignNames m, address h) {
        (M, R, holder) = (m, m.REGISTRY(), h);
        for (uint256 i; i < 3; ++i) vm.deal(people[i], 1000 ether);
        earned = address(m).balance;
        made = m.minted();
    }

    function _call(address who, address to, uint256 value, bytes memory data) private returns (bool ok) {
        vm.prank(who);
        (ok,) = to.call{value: value}(data);
    }

    function mint(uint256 l, uint256 p, bool sov, uint96 wrong) external {
        l %= 6;
        address who = people[p % 3];
        // a priced name is sovereign for its price and a free name pays the service fee and the sovereign fee if asked
        (uint256 keeps, uint256 due, bool priced) = _due(labels[l], sov);
        uint256 pay = wrong % 4 == 0 ? wrong : due;
        if (_mint(l, who, sov, pay, due)) {
            (ownerOf[l], sovereign[l]) = (who, sov || priced);
            earned += pay;
            ++made;
            ++done[sov || priced ? 1 : 0];
        }
    }

    function _mint(uint256 l, address who, bool sov, uint256 pay, uint256 due) private returns (bool ok) {
        vm.deal(who, 1000 ether + pay);
        ok = _call(who, address(M), pay, sov ? abi.encodeCall(M.mintSovereign, (labels[l], who)) : abi.encodeCall(M.mint, (labels[l], who)));
        bool held = M.reserved(keccak256(bytes(labels[l])));
        require(ok == (pay == due && ownerOf[l] == address(0) && !held) || (!ok && held), "a mint passed or failed wrongly");
    }

    function _due(string memory label, bool sov) private view returns (uint256 keeps, uint256 due, bool priced) {
        uint256 price = M.priceOf(label);
        priced = price != 0;
        keeps = priced ? price : sov ? M.sovereignFee() : 0;
        due = keeps + (priced ? 0 : M.serviceFee());
    }

    function makeSovereign(uint256 l, uint256 p) external {
        l %= 6;
        address who = people[p % 3];
        uint256 fee = M.sovereignFee() + M.serviceFee();
        if (_call(who, address(M), fee, abi.encodeCall(M.makeSovereign, (labels[l])))) {
            require(ownerOf[l] == who && !sovereign[l], "made sovereign by another, or twice");
            sovereign[l] = true;
            earned += fee;
            ++done[2];
        }
    }

    function remove(uint256 l, uint256 p) external {
        l %= 6;
        address who = p % 4 == 3 ? holder : people[p % 4];
        bool ok = _call(who, address(M), 0, abi.encodeCall(M.remove, (labels[l])));
        require(ok == (who == holder && ownerOf[l] != address(0) && !sovereign[l]), "a removal passed or failed wrongly");
        if (ok) {
            ownerOf[l] = address(0);
            string[] memory one = new string[](1);
            one[0] = labels[l];
            _call(holder, address(M), 0, abi.encodeCall(M.reserve, (one, false)));
            ++done[3];
        }
    }

    /// @dev The owner or a stranger uses every right the registry knows, to lose the keeper or gain its right
    function tamper(uint256 l, uint256 p, uint8 kind, uint256 bitmap, uint256 q) external {
        l %= 6;
        address who = p % 4 == 3 ? STRANGER : people[p % 4];
        address other = q % 5 == 4 ? address(M.KEEPER()) : q % 5 == 3 ? STRANGER : people[q % 5 % 3];
        uint256 id = _id(labels[l]);
        bytes memory data;
        kind %= 8;
        if (kind == 0) data = abi.encodeCall(R.revokeRoles, (id, bitmap % 2 == 0 ? REMOVE : bitmap, other));
        if (kind == 1) data = abi.encodeCall(R.grantRoles, (id, bitmap % 2 == 0 ? REMOVE << ADMIN : bitmap, other));
        if (kind == 2) data = abi.encodeCall(R.unregister, (id));
        if (kind == 3) data = abi.encodeCall(IReg.setResolver, (id, other));
        if (kind == 4) data = abi.encodeCall(IReg.setSubregistry, (id, other));
        if (kind == 5) data = abi.encodeCall(IReg.renew, (id, uint64(bitmap)));
        if (kind == 6) data = abi.encodeCall(R.register, (labels[l], who, address(0), address(0), 0, uint64(block.timestamp + 1 days)));
        if (kind == 7) data = abi.encodeWithSignature("remove(uint256)", id);
        bool ok = _call(who, kind == 7 ? address(M.KEEPER()) : address(R), 0, data);
        require(!ok || (kind != 2 && kind != 5 && kind != 6 && kind != 7), "a right nobody should have");
        if (ok) ++done[4];
    }

    function transfer(uint256 l, uint256 p, uint256 q, bool safe) external {
        l %= 6;
        address from = people[p % 3];
        address to = people[q % 3];
        uint256 id = R.getTokenId(_id(labels[l]));
        bool ok = _call(from, address(R), 0, safe ? abi.encodeCall(IReg.safeTransferFrom, (from, to, id, 1, "")) : abi.encodeCall(R.unsafeTransfer, (to, id, "")));
        if (ok) {
            require(ownerOf[l] == from, "moved by somebody else");
            require(!safe || sovereign[l], "an ordinary name passed as safe to buy");
            ownerOf[l] = to;
            ++done[safe ? 6 : 5];
        }
    }

    function redeem(uint256 p) external {
        address who = p % 4 == 3 ? holder : people[p % 4];
        address to = M.payee();
        uint256 before = to.balance;
        bool ok = _call(who, address(M), 0, abi.encodeCall(M.redeem, ()));
        require(ok == (who == holder), "redeemed wrongly");
        if (ok) {
            require(to.balance - before == earned, "redeemed another amount than was earned");
            earned = 0;
            ++done[7];
        }
    }

    /// @dev What must hold now
    function check() external view {
        require(address(M).balance == earned, "held ETH is not what was earned");
        require(M.minted() == made, "minted is wrong");
        require(M.locked(), "the lock opened");
        require(R.roles(0, address(M)) == 1 && R.roles(0, address(M.KEEPER())) == 0, "rights over the registry");
        for (uint256 i; i < 6; ++i) {
            require(R.findOwner(labels[i]) == ownerOf[i], "owner");
            bool there = ownerOf[i] != address(0);
            require(M.isSovereign(labels[i]) == (there && sovereign[i]), "sovereign without paying, or lost it");
            require(M.removable(labels[i]) == (there && !sovereign[i]), "dodged removal without paying, or removable after paying");
        }
    }
}

contract SovereignMarketTest is Launched {
    Market market;

    function setUp() public {
        _launch();
        market = new Market(M, holder);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(market);
    }

    function invariant_market() public view {
        market.check();
    }

    function test_theMarketsActionsReallyHappen() public {
        market.mint(3, 0, false, 1);
        market.mint(1, 1, false, 1);
        market.transfer(3, 0, 2, false);
        market.transfer(3, 2, 0, true);
        market.transfer(1, 1, 0, true);
        market.tamper(3, 2, 4, 0, 1);
        market.check();
        market.makeSovereign(3, 2);
        market.mint(4, 0, false, 1);
        market.remove(4, 3);
        market.remove(3, 3);
        market.mint(5, 2, true, 1);
        market.redeem(3);
        market.check();
        for (uint256 i; i < 8; ++i) require(market.done(i) != 0, "an action never happens");
    }
}

contract SovereignNamesTest is Launched {
    address constant ALICE = address(0xA11CE00001);
    address constant BOB = address(0xB0B00001);
    address constant USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7;
    bytes constant ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789-";

    function setUp() public {
        _launch();
        vm.deal(address(this), 1000 ether);
        vm.deal(ALICE, 10 ether);
    }

    function _label(uint256 seed, uint256 n) private pure returns (string memory) {
        bytes memory b = new bytes(n);
        for (uint256 i; i < n; ++i) b[i] = ALPHABET[uint256(keccak256(abi.encode(seed, i))) % 37];
        return string(b);
    }

    function _buy(string memory label, address to, bool sov) private returns (uint256 id, address resolver) {
        uint256 due = _due(label, sov);
        return sov ? M.mintSovereign{value: due}(label, to) : M.mint{value: due}(label, to);
    }

    /// @dev A priced name costs its price either way and a free name the service fee and the sovereign fee if asked
    function _due(string memory label, bool sov) private view returns (uint256) {
        uint256 price = M.priceOf(label);
        return price != 0 ? price : M.serviceFee() + (sov ? M.sovereignFee() : 0);
    }

    function _as(address who, address to, uint256 value, bytes memory data) private returns (bool ok, bytes4 why) {
        vm.prank(who);
        bytes memory out;
        (ok, out) = to.call{value: value}(data);
        if (!ok && out.length >= 4) why = bytes4(out);
    }

    // labels and prices

    function testFuzz_validAgainstAPlainRule(bytes memory raw, uint256 seed, bool near) public view {
        if (near) {
            raw = bytes(_label(seed, seed % 66));
            if (seed % 3 == 0 && raw.length != 0) raw[(seed >> 8) % raw.length] = bytes1(uint8(seed >> 16));
        }
        bool want = raw.length >= 1 && raw.length <= 63;
        for (uint256 i; want && i < raw.length; ++i) {
            uint8 c = uint8(raw[i]);
            want = (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || (c == 45 && i != 0 && i != raw.length - 1);
        }
        require(M.valid(string(raw)) == want);
    }

    function testFuzz_onlyTheExactPrice(uint256 seed, uint8 n, uint96 pay, bool exact) public {
        string memory label = _label(seed, 1 + n % 63);
        (bool can, uint256 price,,,,) = M.quote(label);
        uint256 tier = bytes(label).length <= 3 ? 0 : bytes(label).length >= 11 ? 8 : bytes(label).length - 3;
        bool gratis = bytes(label).length >= M.freeFrom();
        if (M.valid(label)) require(price == (gratis ? 0 : M.prices(tier)) && M.isGratis(label) == gratis);
        uint256 due = price + (gratis ? M.serviceFee() : 0);
        uint256 value = exact ? due : uint256(pay) % 1 ether;
        uint256 had = address(M).balance;
        (bool ok,) = _as(ALICE, address(M), value, abi.encodeCall(M.mint, (label, BOB)));
        // a free name is minted for exactly its service fee which the minter holds with the prices for bankon.eth
        require(ok == (can && value == due), "quote and mint disagree");
        require(address(M).balance == had + (ok ? due : 0));
        // a priced name is sovereign from its mint and a free name is ordinary
        if (ok) require(R.findOwner(label) == BOB && M.isSovereign(label) == !gratis && M.removable(label) == gratis, "priced is sovereign and free is ordinary");
    }

    function testFuzz_newPrices(uint96[9] memory p, uint96 fee, uint8 n) public {
        uint256[9] memory q;
        for (uint256 i; i < 9; ++i) q[i] = p[i] % 10 ether;
        vm.prank(holder);
        M.setPrices(q);
        vm.prank(holder);
        M.setSovereignFee(fee % 10 ether);
        string memory label = _label(7, 1 + n % 63);
        uint256 price = M.priceOf(label);
        vm.deal(ALICE, 50 ether);
        uint256 keeps = price != 0 ? price : M.sovereignFee();
        (bool ok,) = _as(ALICE, address(M), keeps + (price != 0 ? 0 : M.serviceFee()), abi.encodeCall(M.mintSovereign, (label, ALICE)));
        // the sovereign fee is asked of a free name only
        require(ok == (M.valid(label) && !M.reserved(keccak256(bytes(label))) && (price != 0 || (M.isGratis(label) && M.sovereignFee() != 0))));
        if (ok) require(M.isSovereign(label) && address(M).balance == keeps + (price != 0 ? 0 : M.serviceFee()));
    }

    // free names and the golden ratio fee

    function test_thePhiFeeIsDigitsNotAShare() public {
        require(M.phiFee(0) == 0 && M.phiFee(1) == 0);
        require(M.phiFee(0.002 ether) == 161803398874989 && M.phiFee(0.0013 ether) == 161803398874989, "0.002 and 0.0013 pay 0.0001618...");
        require(M.phiFee(0.01 ether) == 1618033988749894 && M.phiFee(0.0099 ether) == 161803398874989, "0.01 pays 0.001618...");
        require(M.phiFee(10 ether) == 1618033988749894848 && M.phiFee(1000 ether) == 161803398874989484800);
        vm.fee(1 gwei);
        require(M.SERVICE_GAS() == 600_000 && M.serviceFee() == M.phiFee(0.0006 ether) && M.serviceFee() == 16180339887498, "600,000 gas at 1 gwei");
        vm.fee(2 gwei);
        require(M.serviceFee() == 161803398874989, "0.0012 ETH of gas pays 0.0001618...");
    }

    function test_thirteenOrMoreIsFreeAndPaysBankonExactlyThePhiFee() public {
        address bankon = M.payee();
        require(M.freeFrom() == 13 && bankon == 0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169, "free from 13 and bankon.eth is paid");
        vm.fee(1 gwei);
        uint256 fee = M.serviceFee();
        (bool can, uint256 price,,,,) = M.quote("abcdefghijklm");
        require(can && price == 0 && fee != 0 && M.isGratis("abcdefghijklm") && !M.isGratis("abcdefghijkl"), "13 is free and 12 is not");
        _exactlyTheFee(fee);
        uint256 heldM = address(M).balance;
        uint256 heldA = ALICE.balance;
        uint256 heldB = bankon.balance;
        (bool ok,) = _as(ALICE, address(M), fee, abi.encodeCall(M.mint, ("abcdefghijklm", BOB)));
        require(ok && R.findOwner("abcdefghijklm") == BOB && M.removable("abcdefghijklm"), "minted");
        require(heldA - ALICE.balance == fee && address(M).balance == heldM + fee && bankon.balance == heldB, "the fee is held, nothing came back and nothing was sent in the mint");
        vm.prank(bankon);
        require(M.redeem() == heldM + fee && bankon.balance - heldB == heldM + fee && address(M).balance == 0, "bankon.eth redeems it");
    }

    function _exactlyTheFee(uint256 fee) private {
        (bool none, bytes4 why) = _as(ALICE, address(M), 0, abi.encodeCall(M.mint, ("abcdefghijklm", BOB)));
        (bool less,) = _as(ALICE, address(M), fee - 1, abi.encodeCall(M.mint, ("abcdefghijklm", BOB)));
        (bool more,) = _as(ALICE, address(M), fee + 1, abi.encodeCall(M.mint, ("abcdefghijklm", BOB)));
        require(!none && why == SovereignNames.WrongPayment.selector && !less && !more, "exactly the fee, or it does not go through");
    }

    function test_aFreeNameMadeSovereignKeepsOnlyTheSovereignFee() public {
        address bankon = M.payee();
        vm.fee(3 gwei);
        (uint256 heldM, uint256 heldB, uint256 sov, uint256 fee) = (address(M).balance, bankon.balance, M.sovereignFee(), M.serviceFee());
        (bool low,) = _as(ALICE, address(M), sov, abi.encodeCall(M.mintSovereign, ("sovereign-and-free", ALICE)));
        (bool ok,) = _as(ALICE, address(M), sov + fee, abi.encodeCall(M.mintSovereign, ("sovereign-and-free", ALICE)));
        require(!low && ok && fee != 0 && M.isSovereign("sovereign-and-free"), "sovereign for the fee and the service fee");
        require(address(M).balance == heldM + sov + fee && bankon.balance == heldB, "the sovereign fee and the service fee are held for bankon.eth");
    }

    function test_twelveStillCostsItsPrice() public {
        vm.fee(1 gwei);
        uint256 price = M.priceOf("abcdefghijkl");
        require(price == M.prices(8) && price != 0);
        (bool over,) = _as(ALICE, address(M), price + M.serviceFee(), abi.encodeCall(M.mint, ("abcdefghijkl", BOB)));
        uint256 held = address(M).balance;
        (bool ok,) = _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("abcdefghijkl", BOB)));
        require(!over && ok && address(M).balance == held + price, "the exact price and no service fee");
        require(M.isSovereign("abcdefghijkl") && !M.removable("abcdefghijkl"), "a priced name is sovereign from its mint");
    }

    function test_aPricedNameIsSovereignForItsPriceAlone() public {
        uint256 fee = M.sovereignFee();
        for (uint256 n = 1; n <= 12; ++n) {
            string memory label = _label(n + 40, n);
            if (!M.valid(label)) continue;
            uint256 price = M.priceOf(label);
            uint256 held = address(M).balance;
            (bool more,) = _as(ALICE, address(M), price + fee, abi.encodeCall(M.mintSovereign, (label, ALICE)));
            (bool ok,) = _as(ALICE, address(M), price, abi.encodeCall(n % 2 == 0 ? M.mint : M.mintSovereign, (label, ALICE)));
            require(!more && ok && address(M).balance == held + price, "the price and no fee on top");
            require(M.isSovereign(label) && !M.removable(label), "sovereign by default");
            (bool gone,) = _as(holder, address(M), 0, abi.encodeCall(M.remove, (label)));
            (bool twice,) = _as(ALICE, address(M), fee + M.serviceFee(), abi.encodeCall(M.makeSovereign, (label)));
            require(!gone && !twice, "mindx.eth cannot remove it and it cannot pay again");
        }
    }

    function test_aFreeNameBecomesSovereignLaterForTheFeeAndThePhiFee() public {
        address bankon = M.payee();
        vm.fee(1 gwei);
        (uint256 sov, uint256 fee) = (M.sovereignFee(), M.serviceFee());
        (bool ok,) = _as(ALICE, address(M), fee, abi.encodeCall(M.mint, ("free-then-sovereign", ALICE)));
        require(ok && M.removable("free-then-sovereign") && !M.isSovereign("free-then-sovereign"), "free and ordinary");
        (uint256 heldM, uint256 heldB, uint256 heldA) = (address(M).balance, bankon.balance, ALICE.balance);
        (bool low,) = _as(ALICE, address(M), sov, abi.encodeCall(M.makeSovereign, ("free-then-sovereign")));
        (bool high,) = _as(ALICE, address(M), sov + fee + 1, abi.encodeCall(M.makeSovereign, ("free-then-sovereign")));
        (ok,) = _as(ALICE, address(M), sov + fee, abi.encodeCall(M.makeSovereign, ("free-then-sovereign")));
        require(!low && !high && ok && M.isSovereign("free-then-sovereign") && !M.removable("free-then-sovereign"), "exactly the fee and the service fee");
        require(address(M).balance == heldM + sov + fee && bankon.balance == heldB && heldA - ALICE.balance == sov + fee, "the fee and the service fee are held for bankon.eth");
    }

    function test_mindxSetsWhatIsFree() public {
        (bool a,) = _as(ALICE, address(M), 0, abi.encodeCall(M.setFreeFrom, (1)));
        require(!a, "only mindx.eth");
        vm.fee(1 gwei);
        vm.prank(holder);
        M.setFreeFrom(0);
        uint256 price = M.prices(8);
        (bool unpaid,) = _as(ALICE, address(M), 0, abi.encodeCall(M.mint, ("priced-again-13", BOB)));
        (bool paid,) = _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("priced-again-13", BOB)));
        require(!unpaid && paid && !M.isGratis("priced-again-13") && M.isSovereign("priced-again-13"), "with no free length 13 costs the last price");
    }

    /// @dev mindx.eth runs the names and its key cannot turn the money anywhere
    function test_onlyBankonSaysWhereTheMoneyGoes() public {
        address bankon = M.payee();
        (bool a, bytes4 why) = _as(holder, address(M), 0, abi.encodeCall(M.setPayee, (holder)));
        (bool b,) = _as(ALICE, address(M), 0, abi.encodeCall(M.setPayee, (ALICE)));
        (bool z, bytes4 whyZ) = _as(bankon, address(M), 0, abi.encodeCall(M.setPayee, (address(0))));
        require(!a && why == SovereignNames.NotPayee.selector && !b, "once set the payee is not mindx.eth's to change");
        require(!z && whyZ == SovereignNames.BadPayee.selector && M.payee() == bankon, "nor can it be emptied for mindx.eth to set again");
        vm.prank(bankon);
        M.setPayee(BOB);
        (a,) = _as(bankon, address(M), 0, abi.encodeCall(M.setPayee, (bankon)));
        (b,) = _as(holder, address(M), 0, abi.encodeCall(M.setPayee, (holder)));
        require(M.payee() == BOB && !a && !b, "bankon.eth hands the payments on and only the new payee can again");
    }

    function test_everyPriceAndFeeIsRedeemedToBankon() public {
        vm.fee(1 gwei);
        address bankon = M.payee();
        (uint256 fee, uint256 price) = (M.serviceFee(), M.priceOf("purse77"));
        _as(ALICE, address(M), fee, abi.encodeCall(M.mint, ("purse-thirteen-1", ALICE)));
        _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("purse77", ALICE)));
        (bool sent,) = address(M).call{value: 5}("");
        require(sent && address(M).balance == price + fee + 5, "it holds the price, the service fee and ETH from anyone");
        (bool c, bytes4 why) = _as(ALICE, address(M), 0, abi.encodeCall(M.redeem, ()));
        require(!c && why == SovereignNames.NotController.selector, "a stranger cannot redeem");
        uint256 had = bankon.balance;
        vm.prank(holder);
        require(M.redeem() == price + fee + 5 && bankon.balance == had + price + fee + 5 && address(M).balance == 0, "asked by mindx.eth it still goes to bankon.eth");
        _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("purse78", ALICE)));
        had = bankon.balance;
        vm.prank(bankon);
        require(M.redeem() == price && bankon.balance == had + price, "bankon.eth redeems for itself");
    }

    function test_noOverflowedBargain() public {
        uint256[9] memory q;
        for (uint256 i; i < 9; ++i) q[i] = type(uint256).max;
        vm.prank(holder);
        M.setPrices(q);
        vm.prank(holder);
        M.setSovereignFee(2);
        (bool ok,) = _as(ALICE, address(M), 1, abi.encodeCall(M.mintSovereign, ("bargain", ALICE)));
        require(!ok);
        vm.prank(holder);
        M.setSovereignFee(type(uint256).max);
        vm.fee(1 gwei);
        (ok,) = _as(ALICE, address(M), M.serviceFee() - 1, abi.encodeCall(M.mintSovereign, ("bargain-thirteen", ALICE)));
        require(!ok);
    }

    // who may do what

    function testFuzz_settingsAreTheControllersOnly(address who, uint8 k) public {
        vm.assume(who != holder);
        uint256[9] memory q;
        string[] memory l = new string[](1);
        bytes[9] memory c = [
            abi.encodeCall(M.setController, (who)), abi.encodeCall(M.setPrices, (q)), abi.encodeCall(M.setSovereignFee, (1)),
            abi.encodeCall(M.setFreeFrom, (1)), abi.encodeCall(M.setOpen, (false)), abi.encodeCall(M.reserve, (l, true)),
            abi.encodeCall(M.redeem, ()), abi.encodeCall(M.rescue, (USDT, 0)), abi.encodeCall(M.rescueNFT, (USDT, 0))
        ];
        (bool ok, bytes4 why) = _as(who, address(M), 0, c[k % 9]);
        require(!ok && why == SovereignNames.NotController.selector);
    }

    function testFuzz_issueAndRemoveAreTheHoldersOnly(address who) public {
        vm.assume(who != holder);
        _buy("target-ordinary77", BOB, false);
        (bool ok, bytes4 why) = _as(who, address(M), 0, abi.encodeCall(M.issue, ("gift777", who)));
        require(!ok && why == SovereignNames.NotHolder.selector);
        (ok, why) = _as(who, address(M), 0, abi.encodeCall(M.remove, ("target-ordinary77")));
        require(!ok && why == SovereignNames.NotHolder.selector);
    }

    function test_aControllerWhoIsNotTheHolderCannotRemove() public {
        vm.prank(holder);
        M.setController(ALICE);
        _buy("target-ordinary77", BOB, false);
        (bool ok,) = _as(ALICE, address(M), 0, abi.encodeCall(M.remove, ("target-ordinary77")));
        require(!ok);
        (ok,) = _as(holder, address(M), 0, abi.encodeCall(M.remove, ("target-ordinary77")));
        require(ok);
    }

    // names

    function _addr(address resolver, string memory label, uint256 coin) private view returns (bytes memory) {
        bytes32 eth = keccak256(abi.encodePacked(bytes32(0), keccak256("eth")));
        bytes32 node = keccak256(abi.encodePacked(keccak256(abi.encodePacked(eth, keccak256("mindx"))), keccak256(bytes(label))));
        return abi.decode(IResolver(resolver).resolve(M.dnsName(label), abi.encodeWithSignature("addr(bytes32,uint256)", node, coin)), (bytes));
    }

    function test_theNameAnswersOnEveryEvmChain() public {
        (, address resolver) = _buy("answer77", BOB, false);
        uint256[5] memory chains = [uint256(8453), 42161, 16661, 295, 137];
        require(address(bytes20(_addr(resolver, "answer77", 60))) == BOB);
        for (uint256 i; i < 5; ++i) require(address(bytes20(_addr(resolver, "answer77", 0x80000000 + chains[i]))) == BOB);
    }

    function test_aContractOwnerGetsOnlyItsEthereumAddress() public {
        Wallet w = new Wallet();
        (, address resolver) = _buy("wallet77", address(w), false);
        require(address(bytes20(_addr(resolver, "wallet77", 60))) == address(w));
        require(_addr(resolver, "wallet77", 0x80000000 + 8453).length == 0);
    }

    function test_aRefusingOwnerCostsNothing() public {
        Wallet w = new Wallet();
        w.set(true, address(0), "");
        uint256 price = M.priceOf("refuse77");
        (bool ok,) = _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("refuse77", address(w))));
        require(!ok && ALICE.balance == 10 ether && M.available("refuse77") && address(M).balance == 0);
    }

    function test_anOwnerCannotBlockRemoval() public {
        Wallet w = new Wallet();
        _buy("blocker-ordinary", address(w), false);
        w.set(true, address(M), abi.encodeCall(M.makeSovereign, ("blocker-ordinary")));
        vm.prank(holder);
        M.remove("blocker-ordinary");
        require(M.available("blocker-ordinary") && M.reserved(keccak256("blocker-ordinary")));
    }

    function test_afterRemovalTheOldOwnerHasNothing() public {
        (uint256 old, address oldResolver) = _buy("again-ordinary77", ALICE, false);
        vm.prank(ALICE);
        R.grantRoles(old, 1 << 24, ALICE);
        vm.prank(holder);
        M.remove("again-ordinary77");
        string[] memory one = new string[](1);
        one[0] = "again-ordinary77";
        (bool ok,) = _as(BOB, address(M), 0, abi.encodeCall(M.mint, ("again-ordinary77", BOB)));
        require(!ok);
        vm.prank(holder);
        M.reserve(one, false);
        (uint256 id, address resolver) = _buy("again-ordinary77", BOB, false);
        require(id != old && resolver != oldResolver && R.roles(id, ALICE) == 0 && R.roles(old, ALICE) == 0);
        (ok,) = _as(ALICE, address(R), 0, abi.encodeCall(IReg.setResolver, (id, ALICE)));
        require(!ok);
    }

    function test_sovereigntyKeepsWhatTheOwnerSetAndGaveUp() public {
        (uint256 id, address resolver) = _buy("keeps-ordinary77", ALICE, false);
        vm.prank(ALICE);
        IReg(address(R)).setSubregistry(id, address(0xC0DE));
        vm.prank(ALICE);
        R.revokeRoles(id, (1 << 20) | (1 << 148), ALICE);
        uint64 expiry = R.getExpiry(id);
        uint256 had = R.roles(id, ALICE);
        uint256 fee = M.sovereignFee() + M.serviceFee();
        vm.prank(ALICE);
        uint256 now_ = M.makeSovereign{value: fee}("keeps-ordinary77");
        require(M.isSovereign("keeps-ordinary77") && R.getResolver("keeps-ordinary77") == resolver && R.getSubregistry("keeps-ordinary77") == address(0xC0DE));
        require(R.getExpiry(now_) == expiry && R.roles(now_, ALICE) == had, "a right came back or was lost");
        (bool ok,) = _as(ALICE, address(M), fee, abi.encodeCall(M.makeSovereign, ("keeps-ordinary77")));
        require(!ok, "paid twice");
    }

    function test_mindxCannotTouchASovereignName() public {
        (uint256 id,) = _buy("mine7777", ALICE, true);
        bytes[7] memory c = [
            abi.encodeCall(R.unregister, (id)), abi.encodeCall(R.grantRoles, (id, REMOVE, holder)), abi.encodeCall(R.revokeRoles, (id, 1 << 24, ALICE)),
            abi.encodeCall(IReg.setResolver, (id, holder)), abi.encodeCall(IReg.setSubregistry, (id, holder)),
            abi.encodeCall(IReg.safeTransferFrom, (ALICE, holder, id, 1, "")), abi.encodeCall(IReg.renew, (id, uint64(block.timestamp + 1)))
        ];
        for (uint256 i; i < 7; ++i) {
            (bool ok,) = _as(holder, address(R), 0, c[i]);
            require(!ok, "mindx.eth reached a sovereign name");
        }
        (bool gone,) = _as(holder, address(M), 0, abi.encodeCall(M.remove, ("mine7777")));
        require(!gone && R.findOwner("mine7777") == ALICE && M.isSovereign("mine7777"));
    }

    // money

    function testFuzz_heldMoneyFollowsThePayee(uint96 a, uint96 b, address to) public {
        vm.assume(to.code.length == 0 && uint160(to) > 0xffff && to != holder);
        uint256 had = to.balance;
        vm.deal(address(this), uint256(a) + b);
        (bool ok,) = address(M).call{value: a}("");
        address bankon = M.payee();
        vm.prank(bankon);
        M.setPayee(to);
        (ok,) = address(M).call{value: b}("");
        vm.prank(to);
        require(M.redeem() == uint256(a) + b && to.balance == had + a + b && address(M).balance == 0);
    }

    function test_aHostilePayeeCannotEnterAgain() public {
        Wallet w = new Wallet();
        address bankon = M.payee();
        vm.prank(bankon);
        M.setPayee(address(w));
        w.set(false, address(M), abi.encodeCall(M.redeem, ()));
        uint256 had = address(w).balance;
        (bool ok,) = address(M).call{value: 3}("");
        vm.prank(holder);
        M.redeem();
        require(ok && !w.backWorked() && address(w).balance == had + 3);
    }

    function test_rescueOddTokens() public {
        vm.prank(0xF977814e90dA44bFA03b6295A0616a897441aceC);
        IToken(USDT).transfer(address(M), 1e6);
        address to = M.payee();
        uint256 had = IToken(USDT).balanceOf(to);
        vm.prank(holder);
        M.rescue(USDT, 1e6);
        require(IToken(USDT).balanceOf(to) == had + 1e6, "a token that returns nothing");
        address no = address(new FalseToken());
        (bool ok, bytes4 why) = _as(holder, address(M), 0, abi.encodeCall(M.rescue, (no, 1)));
        require(!ok && why == SovereignNames.TransferFailed.selector, "a token that answers false");
    }

    function test_rescueCannotReachNames() public {
        (uint256 id,) = _buy("rescue77", ALICE, false);
        (bool ok,) = _as(holder, address(M), 0, abi.encodeCall(M.rescueNFT, (address(R), id)));
        (bool ok2,) = _as(holder, address(M), 0, abi.encodeCall(M.rescue, (address(R), id)));
        require(!ok && !ok2 && R.findOwner("rescue77") == ALICE);
    }

    // time

    function test_nothingIsSoldAfterMindxEthLapses() public {
        _buy("before77", ALICE, true);
        vm.warp(M.PARENT().getExpiry(_id("mindx")) + 1);
        require(M.holder() == address(0) && !M.locked(), "mindx.eth lapsed");
        uint256 price = M.priceOf("after777");
        (bool can,,,,,) = M.quote("after777");
        (bool ok,) = _as(ALICE, address(M), price, abi.encodeCall(M.mint, ("after777", ALICE)));
        require(!ok && !can, "sold a name that cannot resolve");
        require(R.findOwner("before77") == ALICE);
    }

    function test_theLockHoldsMindxEthToThisRegistry() public {
        uint256 id = _id("mindx");
        (bool ok,) = _as(holder, address(M.PARENT()), 0, abi.encodeCall(IReg.setSubregistry, (id, address(0xDEAD01))));
        require(!ok, "the lock holds");
    }

    function test_aNameEndsAfterItsTermAndSellsAgain() public {
        (uint256 id,) = _buy("century7", ALICE, true);
        uint64 end = R.getExpiry(id);
        require(end == block.timestamp + M.TERM() && M.TERM() >= 100 * 365 days);
        // ENS's registrar renews mindx.eth past the end of the name
        IRegistry parent = M.PARENT();
        vm.prank(0xD6D8369e55c94Ae8AFA714E6cF7AB5bE54D5CC81);
        IReg(address(parent)).renew(_id("mindx"), end + 365 days);
        vm.warp(end - 1);
        require(R.findOwner("century7") == ALICE && M.isSovereign("century7"));
        vm.warp(end);
        require(R.findOwner("century7") == address(0) && M.available("century7"));
        (uint256 again,) = _buy("century7", BOB, false);
        require(again != id && R.findOwner("century7") == BOB && R.roles(again, ALICE) == 0);
    }
}

/// @dev Minting is open and mindx.eth is not locked yet which is the time between the last two launch steps
contract BeforeTheLockTest is Launched {
    address constant ALICE = address(0xA11CE00001);

    function setUp() public {
        _launchTo(8);
        vm.deal(ALICE, 10 ether);
    }

    function test_beforeTheLockOnlyFreeNamesAreMinted() public {
        require(M.open() && !M.locked(), "open and not locked");
        vm.fee(1 gwei);
        uint256 price = M.priceOf("early77");
        (bool can,,,,,) = M.quote("early77");
        vm.prank(ALICE);
        (bool ok, bytes memory why) = address(M).call{value: price}(abi.encodeCall(M.mint, ("early77", ALICE)));
        require(!can && !ok && bytes4(why) == SovereignNames.NotLocked.selector && M.available("early77"), "a priced name is sovereign so it waits for the lock");
        (can,,,,,) = M.quote("early-and-free-1");
        uint256 fee = M.serviceFee();
        vm.prank(ALICE);
        (ok,) = address(M).call{value: fee}(abi.encodeCall(M.mint, ("early-and-free-1", ALICE)));
        require(can && ok && M.removable("early-and-free-1") && !M.isSovereign("early-and-free-1"), "a free name is ordinary and is minted");
        uint256 both = M.sovereignFee() + fee;
        vm.prank(ALICE);
        (ok, why) = address(M).call{value: both}(abi.encodeCall(M.makeSovereign, ("early-and-free-1")));
        require(!ok && bytes4(why) == SovereignNames.NotLocked.selector, "nothing is sovereign before the lock");
    }
}
