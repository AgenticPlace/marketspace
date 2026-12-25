// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SovereignNames, IRegistry} from "../src/sovereign_names.sol";
import {TestOwned} from "./test_owned.sol";

/// @notice Attacks on SovereignNames.execute against the real ENS contracts after the exact launch transactions
/// @dev    MAINNET_RPC=<rpc> forge test --match-path test/sovereign_execute.t.sol    nothing is sent to a real network
interface Vm {
    function createSelectFork(string calldata rpc) external returns (uint256);
    function envOr(string calldata name, string calldata fallback_) external returns (string memory);
    function readFile(string calldata path) external returns (string memory);
    function parseJsonAddress(string calldata json, string calldata key) external returns (address);
    function parseJsonBytes(string calldata json, string calldata key) external returns (bytes memory);
    function toString(uint256 v) external returns (string memory);
    function prank(address who) external;
    function startPrank(address who) external;
    function stopPrank() external;
    function deal(address who, uint256 wei_) external;
    function etch(address who, bytes calldata code) external;
    function assume(bool ok) external;
    function expectRevert(bytes calldata data) external;
}

interface IReg1155 {
    function safeTransferFrom(address from, address to, uint256 id, uint256 value, bytes calldata data) external;
    function setApprovalForAll(address operator, bool on) external;
    function isApprovedForAll(address owner, address operator) external view returns (bool);
    function grantRootRoles(uint256 roleBitmap, address account) external returns (bool);
}

interface IWeth {
    function deposit() external payable;
    function approve(address to, uint256 v) external returns (bool);
    function transfer(address to, uint256 v) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// @dev Owned by the minter and hostile: during a call it tries everything it can reach
contract Thief {
    SovereignNames immutable M;
    IRegistry immutable R;
    address public owner;
    uint256 public tries;
    uint256 public wins;

    constructor(SovereignNames m) payable {
        M = m;
        R = m.REGISTRY();
        owner = address(m);
    }

    function _try(address to, uint256 value, bytes memory data) private {
        ++tries;
        (bool ok,) = to.call{value: value}(data);
        if (ok) ++wins;
    }

    function attack(string calldata sold) external payable {
        uint256 id = uint256(keccak256(bytes(sold)));
        address self = address(this);
        _try(address(M), 0, abi.encodeCall(M.redeem, ()));
        _try(address(M), 0, abi.encodeCall(M.rescue, (address(R), id)));
        _try(address(M), 0, abi.encodeCall(M.rescueNFT, (address(R), id)));
        _try(address(M), 0, abi.encodeCall(M.execute, (address(R), abi.encodeCall(R.unregister, (id)))));
        _try(address(M), 0, abi.encodeCall(M.remove, (sold)));
        _try(address(M), 0, abi.encodeCall(M.issue, ("thief01", self)));
        _try(address(M), 1 ether, abi.encodeCall(M.mint, ("thief01", self)));
        _try(address(M), 0, abi.encodeCall(M.setPayee, (self)));
        _try(address(M), 0, abi.encodeCall(M.setController, (self)));
        _try(address(M.KEEPER()), 0, abi.encodeWithSignature("remove(uint256)", id));
        _try(address(R), 0, abi.encodeCall(R.unregister, (id)));
        _try(address(R), 0, abi.encodeCall(R.register, ("thief01", self, address(0), address(0), 0, uint64(block.timestamp + 1 days))));
    }

    /// @dev Pushes a name it owns into the minter while the minter is calling it
    function push(uint256 tokenId) external {
        IReg1155(address(R)).safeTransferFrom(address(this), address(M), tokenId, 1, "");
    }

    function pushUnsafe(uint256 tokenId) external {
        R.unsafeTransfer(address(M), tokenId, "");
    }

    function bomb() external pure {
        assembly { revert(0, 100000) }
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    receive() external payable {}
}

/// @dev A controller that is itself a contract and uses its name callback to enter execute during a mint
contract Entrant {
    SovereignNames immutable M;
    address public target;
    bool public entered;
    uint256 public held;
    bool public pushed;

    constructor(SovereignNames m, address t) payable {
        M = m;
        target = t;
    }

    function go(string calldata label) external {
        M.mint{value: M.priceOf(label)}(label, address(this));
    }

    /// @dev Next time it receives a name it pushes the last one into the minter
    function arm(uint256 id) external {
        held = id;
    }

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external returns (bytes4) {
        if (held != 0) (pushed,) = address(M.REGISTRY()).call(abi.encodeCall(IRegistry.unsafeTransfer, (address(M), held, "")));
        (entered,) = address(M).call(abi.encodeCall(M.execute, (target, abi.encodeWithSignature("owner()"))));
        return this.onERC1155Received.selector;
    }
}

/// @dev Random calls by the controller and by strangers, aimed mostly at what matters
contract Handler {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    SovereignNames immutable M;
    address[] targets;
    bytes[] calls;
    uint256 public done;
    uint256 public forbidden;

    constructor(SovereignNames m, address[] memory t, bytes[] memory c) {
        M = m;
        targets = t;
        calls = c;
    }

    function execute(uint256 t, uint256 c, uint96 value, bool stranger) external {
        address target = targets[t % targets.length];
        address who = stranger ? address(0xBAD) : M.controller();
        vm.deal(who, uint256(value) + 1 ether);
        vm.prank(who);
        (bool ok, bytes memory out) = address(M).call{value: value}(abi.encodeCall(M.execute, (target, calls[c % calls.length])));
        if (ok) {
            require(!stranger, "a stranger executed");
            ++done;
        } else if (out.length == 4 && bytes4(out) == SovereignNames.Forbidden.selector) {
            ++forbidden;
        }
    }

    function raw(uint256 t, bytes calldata data) external {
        vm.prank(M.controller());
        (bool ok,) = address(M).call(abi.encodeCall(M.execute, (targets[t % targets.length], data)));
        if (ok) ++done;
    }

    function donate(uint96 value) external {
        vm.deal(address(this), value);
        (bool ok,) = address(M).call{value: value}("");
        require(ok);
    }
}

contract SovereignExecuteTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    IWeth constant WETH = IWeth(0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2);
    address constant STRANGER = address(0xBAD);
    address constant ALICE = address(0xA11CE00001);
    address constant BOB = address(0xB0B00001);

    SovereignNames M;
    IRegistry R;
    address holder;
    TestOwned owned;
    Thief thief;
    Handler handler;
    uint256 floor;
    uint256 tokenA;
    uint256 tokenB;
    address payee0;

    function setUp() public {
        vm.createSelectFork(vm.envOr("MAINNET_RPC", "https://ethereum-rpc.publicnode.com"));
        string memory plan = vm.readFile("../../deploy/mindx-names.json");
        M = SovereignNames(payable(vm.parseJsonAddress(plan, ".registrar")));
        holder = vm.parseJsonAddress(plan, ".holder");
        vm.deal(holder, 100 ether);
        {
            // until mindx.eth is moved to the plan's holder on Ethereum the fork moves it the same way
            IRegistry eth = IRegistry(vm.parseJsonAddress(plan, ".ethRegistry"));
            address was = eth.findOwner("mindx");
            if (was != holder) {
                uint256 parentId = eth.getTokenId(uint256(keccak256("mindx")));
                vm.prank(was);
                (bool moved,) = address(eth).call(abi.encodeWithSignature("safeTransferFrom(address,address,uint256,uint256,bytes)", was, holder, parentId, uint256(1), ""));
                require(moved && eth.findOwner("mindx") == holder, "mindx.eth did not move");
            }
        }
        for (uint256 i; i < 9; ++i) {
            string memory at = string.concat(".steps[", vm.toString(i), "]");
            address to = vm.parseJsonAddress(plan, string.concat(at, ".to"));
            bytes memory data = vm.parseJsonBytes(plan, string.concat(at, ".data"));
            vm.prank(holder);
            (bool ok,) = to.call(data);
            require(ok, "a launch step failed");
        }
        R = M.REGISTRY();
        require(M.locked() && M.open() && M.controller() == holder, "launched");
        payee0 = vm.parseJsonAddress(plan, ".payee");
        require(M.payee() == payee0, "the payee of the plan");
        vm.deal(address(this), 10 ether);
        // a free name is the ordinary one and a priced name is sovereign for its price
        (tokenA,) = M.mint{value: M.serviceFee()}("alice-ordinary77", ALICE);
        (tokenB,) = M.mintSovereign{value: M.priceOf("bobby77")}("bobby77", BOB);
        floor = address(M).balance;
        owned = new TestOwned(address(M));
        thief = new Thief{value: 2 ether}(M);

        address[] memory t = new address[](12);
        (t[0], t[1], t[2], t[3], t[4], t[5]) = (address(R), address(M), address(M.KEEPER()), address(M.PARENT()), address(M.FACTORY()), M.RESOLVER_IMPL());
        (t[6], t[7], t[8], t[9], t[10], t[11]) = (address(owned), address(thief), address(WETH), R.getResolver("alice-ordinary77"), R.getResolver("bobby77"), STRANGER);
        bytes[] memory c = new bytes[](16);
        uint256 a = uint256(keccak256("alice-ordinary77"));
        uint256 b = uint256(keccak256("bobby77"));
        c[0] = abi.encodeCall(R.unregister, (a));
        c[1] = abi.encodeCall(R.unregister, (b));
        c[2] = abi.encodeWithSignature("remove(uint256)", a);
        c[3] = abi.encodeWithSignature("remove(uint256)", b);
        c[4] = abi.encodeCall(R.register, ("free777", STRANGER, address(0), address(0), 0, uint64(block.timestamp + 1 days)));
        c[5] = abi.encodeCall(IReg1155.safeTransferFrom, (ALICE, STRANGER, tokenA, 1, ""));
        c[6] = abi.encodeCall(IReg1155.setApprovalForAll, (STRANGER, true));
        c[7] = abi.encodeCall(IReg1155.grantRootRoles, (1, STRANGER));
        c[8] = abi.encodeCall(M.setController, (STRANGER));
        c[9] = abi.encodeCall(M.redeem, ());
        c[10] = abi.encodeWithSignature("setAddress(bytes,uint256,bytes)", M.dnsName("alice-ordinary77"), uint256(60), abi.encodePacked(STRANGER));
        c[11] = abi.encodeCall(TestOwned.setOption, ("x", 1));
        c[12] = abi.encodeCall(Thief.attack, ("alice-ordinary77"));
        c[13] = abi.encodeCall(TestOwned.withdraw, ());
        c[14] = abi.encodeCall(TestOwned.callBack, (abi.encodeCall(M.redeem, ())));
        c[15] = abi.encodeCall(IWeth.deposit, ());
        handler = new Handler(M, t, c);
    }

    function targetContracts() public view returns (address[] memory t) {
        t = new address[](1);
        t[0] = address(handler);
    }

    function _execute(address target, uint256 value, bytes memory data) private returns (bool ok, bytes memory out) {
        vm.prank(holder);
        (ok, out) = address(M).call{value: value}(abi.encodeCall(M.execute, (target, data)));
    }

    function _namesSafe() private view {
        require(R.findOwner("alice-ordinary77") == ALICE && R.getTokenId(uint256(keccak256("alice-ordinary77"))) == tokenA, "alice-ordinary77 moved");
        require(R.findOwner("bobby77") == BOB && R.getTokenId(uint256(keccak256("bobby77"))) == tokenB, "bobby77 moved");
        require(M.isSovereign("bobby77") && !M.isSovereign("alice-ordinary77") && M.removable("alice-ordinary77"), "standing changed");
        require(R.findOwner("free777") == address(0) && R.findOwner("thief01") == address(0), "a name was taken without paying");
        require(M.locked() && M.controller() == holder && M.payee() == payee0 && M.open(), "a setting changed");
        require(R.roles(0, address(M)) == 1 && R.roles(0, STRANGER) == 0, "a right over the registry changed");
        require(!IReg1155(address(R)).isApprovedForAll(address(M), STRANGER), "an approval on the registry");
    }

    // what always holds, after any sequence of calls

    function invariant_namesSettingsAndRights() public view {
        _namesSafe();
    }

    function invariant_heldEthNeverFalls() public view {
        require(address(M).balance >= floor, "held ETH was spent");
    }

    // who may call

    function testFuzz_onlyTheController(address who, address target, bytes calldata data) public {
        vm.assume(who != holder);
        vm.prank(who);
        (bool ok, bytes memory out) = address(M).call(abi.encodeCall(M.execute, (target, data)));
        require(!ok && bytes4(out) == SovereignNames.NotController.selector);
    }

    function testFuzz_protectedTargetsWhateverTheData(uint256 pick, uint96 value, bytes calldata data) public {
        address[6] memory t = [address(M), address(R), address(M.PARENT()), address(M.KEEPER()), address(M.FACTORY()), M.RESOLVER_IMPL()];
        vm.deal(holder, uint256(value) + 1 ether);
        (bool ok, bytes memory out) = _execute(t[pick % 6], value, data);
        require(!ok && bytes4(out) == SovereignNames.Forbidden.selector);
    }

    function testFuzz_noCodeIsRefused(address target, uint96 value) public {
        vm.assume(target.code.length == 0);
        vm.deal(holder, uint256(value) + 1 ether);
        (bool ok, bytes memory out) = _execute(target, value, "");
        require(!ok && bytes4(out) == SovereignNames.CallFailed.selector);
    }

    function test_dirtyAddressBitsAreRefused() public {
        bytes memory data = abi.encodeCall(M.execute, (address(R), abi.encodeCall(R.unregister, (tokenA))));
        assembly { mstore(add(data, 36), or(mload(add(data, 36)), shl(160, 1))) }
        vm.prank(holder);
        (bool ok,) = address(M).call(data);
        require(!ok);
        _namesSafe();
    }

    function test_gaveUpMeansNobody() public {
        vm.prank(holder);
        M.setController(address(0));
        (bool ok,) = _execute(address(owned), 0, abi.encodeCall(TestOwned.setOption, ("x", 1)));
        require(!ok);
    }

    // money

    function testFuzz_spendsExactlyWhatIsSent(uint96 value) public {
        vm.deal(holder, uint256(value) + 1 ether);
        uint256 had = address(owned).balance;
        (bool ok,) = _execute(address(owned), value, abi.encodeCall(TestOwned.setOption, ("x", 1)));
        require(ok && address(owned).balance == had + value && address(M).balance == floor);
    }

    function test_theRandomCallsReallyRun() public {
        handler.execute(6, 11, 5, false);
        handler.execute(7, 12, 0, false);
        handler.execute(0, 0, 0, false);
        require(handler.done() == 2 && handler.forbidden() == 1 && owned.options("x") == 1);
    }

    // a hostile contract that the minter owns

    function test_thiefWinsNothing() public {
        (bool ok,) = _execute(address(thief), 0, abi.encodeCall(Thief.attack, ("alice-ordinary77")));
        require(ok && thief.tries() == 12 && thief.wins() == 0, "the thief got something");
        (ok,) = _execute(address(thief), 0, abi.encodeCall(Thief.attack, ("bobby77")));
        require(ok && thief.tries() == 24 && thief.wins() == 0, "the thief got something");
        require(address(M).balance == floor);
        _namesSafe();
    }

    function test_namesCannotBePushedInDuringExecute() public {
        uint256 price = M.priceOf("pushed77");
        (uint256 id,) = M.mintSovereign{value: price}("pushed77", address(thief));
        _execute(address(thief), 0, abi.encodeCall(Thief.push, (id)));
        require(R.findOwner("pushed77") == address(thief), "a name is stuck in the minter");
        _execute(address(thief), 0, abi.encodeCall(Thief.pushUnsafe, (id)));
        require(R.findOwner("pushed77") == address(thief), "a name is stuck in the minter");
    }

    function test_namesCannotBePushedInDuringAMint() public {
        Entrant e = new Entrant{value: 1 ether}(M, address(owned));
        e.go("first777");
        e.arm(R.getTokenId(uint256(keccak256("first777"))));
        e.go("second77");
        require(!e.pushed() && R.findOwner("first777") == address(e) && R.findOwner("second77") == address(e), "a name is stuck in the minter");
    }

    function test_noEntryDuringAMint() public {
        Entrant e = new Entrant{value: 1 ether}(M, address(owned));
        vm.prank(holder);
        M.setController(address(e));
        e.go("entrant7");
        require(!e.entered() && R.findOwner("entrant7") == address(e));
    }

    function test_theLockIsReleasedAfterSuccessAndFailure() public {
        _execute(address(owned), 0, abi.encodeCall(TestOwned.setOption, ("x", 1)));
        _execute(address(thief), 0, abi.encodeCall(Thief.bomb, ()));
        M.mint{value: M.priceOf("after777")}("after777", ALICE);
        vm.prank(holder);
        M.redeem();
        require(address(M).balance == 0);
    }

    // a limit, stated in the guide: what one controller approves outlives it

    function test_approvalsOutliveTheController() public {
        _execute(address(WETH), 0, abi.encodeCall(IWeth.approve, (STRANGER, type(uint256).max)));
        vm.prank(holder);
        M.setController(ALICE);
        WETH.deposit{value: 5}();
        WETH.transfer(address(M), 5);
        vm.prank(STRANGER);
        (bool ok,) = address(WETH).call(abi.encodeWithSignature("transferFrom(address,address,uint256)", address(M), STRANGER, 5));
        require(ok && WETH.balanceOf(address(M)) == 0, "expected: the old approval still works");
    }
}
