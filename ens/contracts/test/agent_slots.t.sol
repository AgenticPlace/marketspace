// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {AgentSlots, IRegistry, IVerifiableFactory, IMinter, IFeed, ICoin} from "../src/agent_slots.sol";

/// @notice AgentSlots against the live mindx.eth minter, ENS, Chainlink, USDC, USDT and DAI
/// @dev    MAINNET_RPC=<rpc> forge test --match-path test/agent_slots.t.sol    a private copy: nothing is sent
interface Vm {
    function createSelectFork(string calldata rpc) external returns (uint256);
    function envOr(string calldata name, string calldata fallback_) external returns (string memory);
    function prank(address who) external;
    function startPrank(address who) external;
    function stopPrank() external;
    function deal(address who, uint256 wei_) external;
    function fee(uint256 basefee) external;
    function warp(uint256 t) external;
    function store(address at, bytes32 slot, bytes32 v) external;
    function mockCall(address to, bytes calldata data, bytes calldata ret) external;
    function clearMockedCalls() external;
    function expectRevert(bytes4 why) external;
    function expectRevert() external;
}

interface INames is IRegistry {
    function setSubregistry(uint256 id, address registry) external;
    function setResolver(uint256 id, address resolver) external;
    function getTokenId(uint256 id) external view returns (uint256);
    function getResolver(string calldata label) external view returns (address);
    function getParent() external view returns (address, string memory);
    function unsafeTransfer(address to, uint256 id, bytes calldata data) external;
    function safeTransferFrom(address from, address to, uint256 id, uint256 n, bytes calldata data) external;
    function setApprovalForAll(address operator, bool on) external;
    function grantRootRoles(uint256 roles, address who) external returns (bool);
    function hasRootRoles(uint256 roles, address who) external view returns (bool);
    function upgradeToAndCall(address impl, bytes calldata data) external payable;
}

interface IOffice is IMinter {
    function mint(string calldata label, address owner) external payable returns (uint256, address);
    function makeSovereign(string calldata label) external payable returns (uint256);
    function sovereignFee() external view returns (uint256);
    function serviceFee() external view returns (uint256);
    function isSovereign(string calldata label) external view returns (bool);
    function holder() external view returns (address);
    function remove(string calldata label) external;
}

interface IUniversal {
    function resolve(bytes calldata name, bytes calldata data) external view returns (bytes memory, address);
}

interface IResolver {
    function setText(bytes calldata name, string calldata key, string calldata value) external;
}

interface IApprove {
    function approve(address to, uint256 n) external;
}

/// @dev Holds an agent, and calls back into the slots contract while it receives the token
contract Greedy {
    AgentSlots immutable S;
    bool public tried;
    bool public won;

    constructor(AgentSlots s) {
        S = s;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4) {
        tried = true;
        (won,) = address(S).call(abi.encodeCall(AgentSlots.redeem, (address(0))));
        return 0xf23a6e61;
    }
}

contract AgentSlotsTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IOffice constant OFFICE = IOffice(0x6665a32C4E10131dB66f693CDF00fa01191b6666);
    IUniversal constant ENS = IUniversal(0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe);
    address constant USDC = 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48;
    address constant USDT = 0xdAC17F958D2ee523a2206206994597C13D831ec7;
    address constant DAI = 0x6B175474E89094C44Da98b954EedeAC495271d0F;
    address constant FEED = 0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419;
    address constant ALICE = address(0xa11ce00000000000000000000000000000000001);
    address constant BOB = address(0xb0b0000000000000000000000000000000000002);
    address constant EVE = address(0xE7E0000000000000000000000000000000000003);
    string constant NAME = "a-name-for-the-slots-test";

    AgentSlots s;
    INames names;

    function setUp() public {
        vm.createSelectFork(vm.envOr("MAINNET_RPC", "https://ethereum-rpc.publicnode.com"));
        vm.fee(62e6);
        address[] memory d = new address[](3);
        (d[0], d[1], d[2]) = (USDC, USDT, DAI);
        s = new AgentSlots(OFFICE, IVerifiableFactory(0x6B9BCAAd92b05ED24D3e01950048B73E8633053F), 0x3269b830b61b3186Dc6d2f57Cab118E2FBC3E2df, IFeed(FEED), d);
        names = INames(address(s.REGISTRY()));
        for (uint160 i; i < 3; ++i) vm.deal([ALICE, BOB, EVE][i], 10 ether);
        _name(ALICE);
    }

    // ---- helpers ----
    function _name(address who) private {
        uint256 fee = OFFICE.serviceFee();
        vm.prank(who);
        OFFICE.mint{value: fee}(NAME, who);
    }

    function _id(string memory l) private pure returns (uint256) {
        return uint256(keccak256(bytes(l)));
    }

    function _attach(address who, address space) private {
        vm.prank(who);
        names.setSubregistry(_id(NAME), space);
    }

    function _space() private returns (address space) {
        vm.prank(ALICE);
        space = s.begin(NAME);
        _attach(ALICE, space);
    }

    function _agent(address by, string memory agent, address owner) private returns (uint256 id, address resolver) {
        uint256 fee = s.mintFee();
        vm.prank(by);
        (id, resolver) = s.mint{value: fee}(NAME, agent, owner);
    }

    function _dns(string memory agent) private pure returns (bytes memory) {
        return abi.encodePacked(uint8(bytes(agent).length), agent, uint8(bytes(NAME).length), NAME, uint8(5), "mindx", uint8(3), "eth", uint8(0));
    }

    function _node(string memory agent) private pure returns (bytes32 n) {
        string[4] memory l = ["eth", "mindx", NAME, agent];
        for (uint256 i; i < 4; ++i) n = keccak256(abi.encodePacked(n, keccak256(bytes(l[i]))));
    }

    function _pays(string memory agent) public view returns (address) {
        (bytes memory out,) = ENS.resolve(_dns(agent), abi.encodeWithSignature("addr(bytes32)", _node(agent)));
        return abi.decode(out, (address));
    }

    function _buy(address by, uint256 packs, uint256 singles, address coin) private returns (uint256) {
        uint256 price = s.priceOf(packs, singles, coin);
        uint256 fee = s.slotsFee();
        if (coin != address(0)) {
            vm.store(coin, keccak256(abi.encode(by, coin == USDC ? 9 : 2)), bytes32(price));
            vm.prank(by);
            IApprove(coin).approve(address(s), price);
        }
        vm.prank(by);
        return s.paiMint{value: coin == address(0) ? price + fee : fee}(NAME, packs, singles, coin);
    }

    // ---- the way a holder walks ----
    function test_first_agent_in_two_transactions() public {
        uint256 fee = s.mintFee();
        uint256 START = address(s).balance; // the test's address may hold real ether on Ethereum
        require(fee != 0, "no fee");
        vm.prank(ALICE);
        (address space,, address resolver) = s.beginWith{value: fee}(NAME, "helper", BOB);
        require(s.newest(keccak256(bytes(NAME))) == space, "newest");
        require(address(s).balance == START + fee, "the fee is not kept");
        (address none,,) = s.spaceOf(NAME);
        require(none == address(0), "counts before the name points at it");
        _attach(ALICE, space);
        require(_pays("helper") == BOB, "ENS does not pay the agent");
        (address at, uint256 used, uint256 limit) = s.spaceOf(NAME);
        require(at == space && used == 1 && limit == 3, "counts");
        (address up, string memory label) = INames(space).getParent();
        require(up == address(names) && keccak256(bytes(label)) == keccak256(bytes(NAME)), "parent");
        vm.prank(BOB);
        IResolver(resolver).setText(_dns("helper"), "description", "mine");
        vm.prank(ALICE);
        vm.expectRevert();
        IResolver(resolver).setText(_dns("helper"), "description", "not hers");
    }

    function test_the_fourth_is_refused_and_a_removed_one_frees_its_slot() public {
        address space = _space();
        _agent(ALICE, "one", ALICE);
        _agent(ALICE, "two", BOB);
        _agent(ALICE, "three", EVE);
        uint256 fee = s.mintFee();
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NoSlot.selector);
        s.mint{value: fee}(NAME, "four", ALICE);
        vm.prank(BOB);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.retire(NAME, "two");
        vm.prank(ALICE);
        s.retire(NAME, "two");
        require(INames(space).findOwner("two") == address(0), "still there");
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NotMinted.selector);
        s.retire(NAME, "two");
        _agent(ALICE, "four", ALICE);
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NoSlot.selector);
        s.mint{value: fee}(NAME, "two", ALICE);
        require(_pays("four") == ALICE, "four");
    }

    function test_same_agent_twice_is_refused() public {
        _space();
        _agent(ALICE, "one", ALICE);
        uint256 fee = s.mintFee();
        vm.prank(ALICE);
        vm.expectRevert();
        s.mint{value: fee}(NAME, "one", BOB);
        (, uint256 used,) = s.spaceOf(NAME);
        require(used == 1, "counted twice");
    }

    // ---- slots ----
    function test_prices() public view {
        require(s.priceOf(1, 0, USDC) == 870_000 && s.priceOf(1, 0, USDT) == 870_000 && s.priceOf(1, 0, DAI) == 0.87e18, "pack");
        require(s.priceOf(0, 1, USDC) == 1_153 && s.priceOf(0, 10, USDC) == 11_523 && s.priceOf(0, 1, DAI) == 0.0011523e18, "single");
        require(s.priceOf(2, 50, USDC) == 1_797_615, "both");
        require(s.priceOf(0, 755, USDC) < 870_000 && s.priceOf(0, 756, USDC) > 870_000, "where a pack is cheaper");
        (, int256 usd,,,) = IFeed(FEED).latestRoundData();
        uint256 e = s.priceOf(1, 0, address(0));
        require(e * uint256(usd) >= 0.87e26 && (e - 1) * uint256(usd) < 0.87e26, "ETH");
    }

    function test_packs_and_singles_in_every_coin() public {
        _space();
        require(_buy(ALICE, 0, 1, USDC) == 4, "one more");
        require(_buy(BOB, 0, 25, USDT) == 29, "a gift, in a coin that answers nothing");
        require(_buy(ALICE, 1, 0, DAI) == 1_029, "a pack");
        require(_buy(ALICE, 2, 71, address(0)) == 3_100, "both, in ETH");
        for (uint256 i; i < 5; ++i) _agent(ALICE, string(abi.encodePacked("n", uint8(48 + i))), ALICE);
        (, uint256 used, uint256 limit) = s.spaceOf(NAME);
        require(used == 5 && limit == 3_100, "counts");
    }

    function test_the_top() public {
        _space();
        uint256 fee = s.slotsFee();
        uint256 p = s.priceOf(101, 0, address(0));
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.TooMany.selector);
        s.paiMint{value: p + fee}(NAME, 101, 0, address(0));
        require(_buy(ALICE, 99, 0, address(0)) == 99_003, "99 packs");
        p = s.priceOf(0, 998, address(0));
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.TooMany.selector);
        s.paiMint{value: p + fee}(NAME, 0, 998, address(0));
        require(_buy(ALICE, 1, 0, address(0)) == 100_000, "the last pack fills it");
        p = s.priceOf(0, 1, address(0));
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.TooMany.selector);
        s.paiMint{value: p + fee}(NAME, 0, 1, address(0));
    }

    function test_huge_numbers_do_not_wrap() public {
        _space();
        vm.expectRevert(AgentSlots.TooMany.selector);
        s.paiMint(NAME, type(uint256).max / 1e18, 0, USDC);
        vm.expectRevert(AgentSlots.TooMany.selector);
        s.paiMint(NAME, 0, type(uint256).max, USDC);
        vm.expectRevert(AgentSlots.WrongPayment.selector);
        s.paiMint(NAME, 0, 0, USDC);
    }

    function test_only_the_exact_payment() public {
        _space();
        uint256 fee = s.mintFee();
        uint256 sf = s.slotsFee();
        uint256 p = s.priceOf(1, 0, address(0));
        vm.startPrank(ALICE);
        vm.expectRevert(AgentSlots.WrongPayment.selector);
        s.mint{value: fee - 1}(NAME, "one", ALICE);
        vm.expectRevert(AgentSlots.WrongPayment.selector);
        s.mint{value: fee + 1}(NAME, "one", ALICE);
        vm.expectRevert(AgentSlots.WrongPayment.selector);
        s.paiMint{value: p}(NAME, 1, 0, address(0));
        vm.expectRevert(AgentSlots.WrongPayment.selector);
        s.paiMint{value: p + sf + 1}(NAME, 1, 0, address(0));
        vm.expectRevert(AgentSlots.TransferFailed.selector);
        s.paiMint{value: sf}(NAME, 1, 0, USDC);
        vm.expectRevert(AgentSlots.BadCoin.selector);
        s.paiMint{value: sf}(NAME, 1, 0, address(names));
        vm.stopPrank();
    }

    function test_old_or_broken_price() public {
        vm.mockCall(FEED, abi.encodeCall(IFeed.latestRoundData, ()), abi.encode(uint80(1), int256(1500e8), uint256(0), block.timestamp - 2 hours - 1, uint80(1)));
        vm.expectRevert(AgentSlots.StalePrice.selector);
        s.priceOf(1, 0, address(0));
        vm.mockCall(FEED, abi.encodeCall(IFeed.latestRoundData, ()), abi.encode(uint80(1), int256(0), uint256(0), block.timestamp, uint80(1)));
        vm.expectRevert(AgentSlots.StalePrice.selector);
        s.priceOf(1, 0, address(0));
        require(s.priceOf(1, 0, USDC) == 870_000, "a dollar coin does not need the feed");
        vm.clearMockedCalls();
    }

    // ---- who may ----
    function test_strangers() public {
        vm.prank(EVE);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.begin(NAME);
        address space = _space();
        uint256 fee = s.mintFee();
        vm.prank(EVE);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.mint{value: fee}(NAME, "one", EVE);
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.AlreadyOpen.selector);
        s.begin(NAME);
        for (uint256 i; i < 2; ++i) {
            address who = i == 0 ? ALICE : OFFICE.holder();
            vm.prank(who);
            vm.expectRevert();
            IRegistry(space).register("free", who, address(0), address(0), 0, uint64(block.timestamp + 1 days));
            vm.prank(who);
            vm.expectRevert();
            INames(space).grantRootRoles(1, who);
            vm.prank(who);
            vm.expectRevert();
            INames(space).upgradeToAndCall(address(names), "");
        }
        require(!INames(space).hasRootRoles(1 << 124, address(s)), "nobody can replace a space");
        vm.prank(ALICE);
        names.setApprovalForAll(BOB, true);
        _agent(BOB, "one", BOB);
    }

    function test_a_sold_name_takes_its_space_along() public {
        _space();
        _buy(ALICE, 0, 7, USDC);
        _agent(ALICE, "one", ALICE);
        uint256 id = names.getTokenId(_id(NAME));
        vm.prank(ALICE);
        names.unsafeTransfer(BOB, id, "");
        uint256 fee = s.mintFee();
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.mint{value: fee}(NAME, "two", ALICE);
        _agent(BOB, "two", BOB);
        (, uint256 used, uint256 limit) = s.spaceOf(NAME);
        require(used == 2 && limit == 10 && _pays("one") == ALICE, "the agents and slots stayed");
        vm.prank(BOB);
        s.retire(NAME, "one");
    }

    function test_sovereign_keeps_it_and_removal_does_not() public {
        address space = _space();
        _buy(ALICE, 0, 7, USDC);
        _agent(ALICE, "one", ALICE);
        uint256 pay = OFFICE.sovereignFee() + OFFICE.serviceFee();
        vm.prank(ALICE);
        OFFICE.makeSovereign{value: pay}(NAME);
        (address at, uint256 used, uint256 limit) = s.spaceOf(NAME);
        require(OFFICE.isSovereign(NAME) && at == space && used == 1 && limit == 10 && _pays("one") == ALICE, "sovereign");
        _agent(ALICE, "two", BOB);
    }

    function test_removed_and_minted_again_starts_clean() public {
        _space();
        _agent(ALICE, "one", ALICE);
        address boss = OFFICE.holder();
        vm.prank(boss);
        OFFICE.remove(NAME);
        (address at,,) = s.spaceOf(NAME);
        require(at == address(0), "it outlived the name");
        uint256 fee = s.mintFee();
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.mint{value: fee}(NAME, "two", ALICE);
        vm.prank(ALICE);
        vm.expectRevert(AgentSlots.NotHolder.selector);
        s.begin(NAME);
    }

    function test_a_space_of_another_name_does_not_count() public {
        address space = _space();
        uint256 fee = OFFICE.serviceFee();
        vm.prank(EVE);
        OFFICE.mint{value: fee}("another-long-name-here", EVE);
        vm.prank(EVE);
        names.setSubregistry(_id("another-long-name-here"), space);
        fee = s.mintFee();
        vm.prank(EVE);
        vm.expectRevert(AgentSlots.NoSpace.selector);
        s.mint{value: fee}("another-long-name-here", "x", EVE);
        vm.prank(EVE);
        vm.expectRevert(AgentSlots.NoSpace.selector);
        s.retire("another-long-name-here", "x");
    }

    function test_an_agent_moves_and_stays_its_holders() public {
        address space = _space();
        (uint256 id,) = _agent(ALICE, "one", BOB);
        vm.prank(BOB);
        vm.expectRevert();
        INames(space).safeTransferFrom(BOB, EVE, id, 1, "");
        vm.prank(BOB);
        INames(space).unsafeTransfer(EVE, id, "");
        require(INames(space).findOwner("one") == EVE, "moved");
        vm.prank(ALICE);
        vm.expectRevert();
        INames(space).setResolver(_id("one"), ALICE);
    }

    function test_extend_follows_the_name() public {
        address space = _space();
        _agent(ALICE, "one", ALICE);
        s.extend(NAME, "one");
        require(IRegistry(space).getExpiry(_id("one")) == names.getExpiry(_id(NAME)), "end dates differ");
        vm.expectRevert(AgentSlots.NotMinted.selector);
        s.extend(NAME, "two");
    }

    function test_labels() public {
        _space();
        uint256 fee = s.mintFee();
        string[6] memory bad = ["", "-a", "a-", "A", "a.b", unicode"é"];
        vm.startPrank(ALICE);
        for (uint256 i; i < 6; ++i) {
            vm.expectRevert(AgentSlots.BadLabel.selector);
            s.mint{value: fee}(NAME, bad[i], ALICE);
        }
        vm.expectRevert(AgentSlots.BadOwner.selector);
        s.mint{value: fee}(NAME, "a", address(0));
        vm.stopPrank();
    }

    // ---- the money ----
    function test_money_goes_to_the_payee_only() public {
        _space();
        _buy(ALICE, 1, 0, USDC);
        _buy(ALICE, 0, 5, USDT);
        _buy(ALICE, 1, 0, address(0));
        address payee = OFFICE.payee();
        uint256 held = address(s).balance;
        uint256 had = payee.balance;
        vm.prank(EVE);
        require(s.redeem(address(0)) == held && payee.balance == had + held && address(s).balance == 0, "ETH");
        had = ICoin(USDC).balanceOf(payee);
        vm.prank(EVE);
        s.redeem(USDC);
        require(ICoin(USDC).balanceOf(payee) == had + 870_000 && ICoin(USDC).balanceOf(address(s)) == 0, "USDC");
        s.redeem(USDT);
        require(ICoin(USDT).balanceOf(address(s)) == 0, "USDT");
        address boss = OFFICE.holder();
        vm.prank(boss);
        vm.expectRevert(AgentSlots.NotPayee.selector);
        s.setCoin(USDC, false);
        vm.prank(payee);
        s.setCoin(USDC, false);
        vm.expectRevert(AgentSlots.BadCoin.selector);
        s.priceOf(1, 0, USDC);
    }

    function test_no_way_back_in_while_minting() public {
        _space();
        Greedy g = new Greedy(s);
        _agent(ALICE, "one", address(g));
        require(g.tried() && !g.won(), "came back in");
    }

    /// @dev What the two fees stand for. The numbers in the contract should be near these
    event Gas(string what, uint256 used);

    function test_gas() public {
        address space = _space();
        uint256 fee = s.mintFee();
        vm.prank(ALICE);
        uint256 g = gasleft();
        s.mint{value: fee}(NAME, "first", ALICE);
        emit Gas("mint", g - gasleft());
        vm.prank(ALICE);
        g = gasleft();
        s.mint{value: fee}(NAME, "second", ALICE);
        emit Gas("mint again", g - gasleft());
        uint256 p = s.priceOf(1, 0, address(0)) + s.slotsFee();
        vm.prank(ALICE);
        g = gasleft();
        s.paiMint{value: p}(NAME, 1, 0, address(0));
        emit Gas("paiMint ETH", g - gasleft());
        vm.store(USDC, keccak256(abi.encode(ALICE, 9)), bytes32(uint256(2_000_000)));
        vm.prank(ALICE);
        IApprove(USDC).approve(address(s), 2_000_000);
        p = s.slotsFee();
        vm.prank(ALICE);
        g = gasleft();
        s.paiMint{value: p}(NAME, 0, 10, USDC);
        emit Gas("paiMint USDC", g - gasleft());
        space;
    }
}
