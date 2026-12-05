// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {IERC6551Registry} from "../src/interfaces/IERC6551.sol";

/// Stands in for an account implementation: answers one call, so a test can see the proxy delegate to it.
contract ImplStub {
    function ping() external pure returns (uint256) {
        return 6551;
    }
}

/// ERC6551Registry on its own: the address formula, the account's bytecode as the EIP lays it out, the
/// event, idempotency, and that nobody is privileged. The suites that use the registry with iNFTAccount are
/// AgentWallet.t.sol, AgentOwnership.t.sol and DeployTba.t.sol.
contract ERC6551RegistryTest is Test {
    ERC6551Registry internal registry;
    address internal impl;
    address internal token = makeAddr("token");
    address internal anyone = makeAddr("anyone");

    event ERC6551AccountCreated(
        address account,
        address indexed implementation,
        bytes32 salt,
        uint256 chainId,
        address indexed tokenContract,
        uint256 indexed tokenId
    );

    function setUp() public {
        registry = new ERC6551Registry();
        impl = address(new ImplStub());
    }

    /// The ERC-1167 creation code with the EIP's footer, written out here independently of the contract.
    function _creationCode(address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId)
        internal
        pure
        returns (bytes memory)
    {
        return abi.encodePacked(
            hex"3d60ad80600a3d3981f3",
            hex"363d3d373d3d3d363d73",
            implementation,
            hex"5af43d82803e903d91602b57fd5bf3",
            abi.encode(salt, chainId, tokenContract, tokenId)
        );
    }

    function _expected(address reg, address implementation, bytes32 salt, uint256 chainId, address tokenContract, uint256 tokenId)
        internal
        pure
        returns (address)
    {
        bytes32 codeHash = keccak256(_creationCode(implementation, salt, chainId, tokenContract, tokenId));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), reg, salt, codeHash)))));
    }

    // ------------------------------------------------------------------ the address

    function testFuzz_Account_isCreate2OfTheEipCreationCode(
        address implementation,
        bytes32 salt,
        uint256 chainId,
        address tokenContract,
        uint256 tokenId
    ) public view {
        assertEq(
            registry.account(implementation, salt, chainId, tokenContract, tokenId),
            _expected(address(registry), implementation, salt, chainId, tokenContract, tokenId)
        );
    }

    /// One account per (implementation, salt, chainId, tokenContract, tokenId): changing any one of the five
    /// gives another address.
    function test_Account_differsInEachOfTheFiveValues() public view {
        address base = registry.account(impl, bytes32(0), 296, token, 1);
        assertTrue(base != registry.account(address(0xBEEF), bytes32(0), 296, token, 1), "implementation");
        assertTrue(base != registry.account(impl, bytes32(uint256(1)), 296, token, 1), "salt");
        assertTrue(base != registry.account(impl, bytes32(0), 295, token, 1), "chainId");
        assertTrue(base != registry.account(impl, bytes32(0), 296, address(0xCAFE), 1), "tokenContract");
        assertTrue(base != registry.account(impl, bytes32(0), 296, token, 2), "tokenId");
    }

    /// The account does not depend on the chain the registry runs on, only on the chainId passed in.
    function test_Account_doesNotReadBlockChainId() public {
        address before = registry.account(impl, bytes32(0), 296, token, 1);
        vm.chainId(8453);
        assertEq(registry.account(impl, bytes32(0), 296, token, 1), before);
    }

    /// The account live on Hedera testnet. With the registry at its deployed address, the source predicts the
    /// token-bound account recorded for iNFT_7857 #1 in hedera/deployments/296-agent-inft.json. The four
    /// addresses are the deployed ones (deployments/296/hedera-testnet.json); nothing is read from a chain.
    function test_Account_predictsTheLiveHederaTestnetAccount() public {
        address liveRegistry = 0xB326b72FCC6C241A80DB92B67DBe361E4858b788;
        address liveImpl = 0x9f8D1B97AD9A02AaAAE587404a1ef6927c311678;
        address liveNft = 0xb2fb2F2bfA5B69DF50eb267c815506dbf189A953;
        address liveAccount = 0x023E0CAB9A34aFEC3e43569Dbd31fc6d18231459;

        vm.etch(liveRegistry, address(registry).code);
        assertEq(ERC6551Registry(liveRegistry).account(liveImpl, bytes32(0), 296, liveNft, 1), liveAccount);
        assertEq(_expected(liveRegistry, liveImpl, bytes32(0), 296, liveNft, 1), liveAccount);
    }

    // ------------------------------------------------------------------ createAccount

    function test_Create_deploysAtThePredictedAddress_andEmits() public {
        address predicted = registry.account(impl, bytes32(uint256(7)), 296, token, 42);
        assertEq(predicted.code.length, 0);

        vm.expectEmit(true, true, true, true, address(registry));
        emit ERC6551AccountCreated(predicted, impl, bytes32(uint256(7)), 296, token, 42);
        address made = registry.createAccount(impl, bytes32(uint256(7)), 296, token, 42);
        assertEq(made, predicted);
    }

    /// The account's code is the 45-byte ERC-1167 proxy to the implementation, followed by the 128-byte
    /// footer abi.encode(salt, chainId, tokenContract, tokenId): 173 bytes, the EIP's layout.
    function test_Create_accountCodeIsTheEipLayout() public {
        bytes32 salt = keccak256("s");
        address made = registry.createAccount(impl, salt, 296, token, 42);
        bytes memory expected = abi.encodePacked(
            hex"363d3d373d3d3d363d73", impl, hex"5af43d82803e903d91602b57fd5bf3", abi.encode(salt, uint256(296), token, uint256(42))
        );
        assertEq(expected.length, 173);
        assertEq(made.code, expected);
    }

    function test_Create_accountDelegatesToTheImplementation() public {
        address made = registry.createAccount(impl, bytes32(0), 296, token, 1);
        assertEq(ImplStub(made).ping(), 6551);
    }

    /// Creating an account that exists returns it, without an error and without a second event.
    function test_Create_isIdempotent() public {
        address first = registry.createAccount(impl, bytes32(0), 296, token, 1);
        vm.recordLogs();
        vm.prank(anyone);
        address second = registry.createAccount(impl, bytes32(0), 296, token, 1);
        assertEq(second, first);
        assertEq(vm.getRecordedLogs().length, 0, "no event the second time");
    }

    /// Nobody is privileged: an account that holds no token and no role creates the same account at the same
    /// address as anyone else would.
    function test_Create_byAnyone_sameAddress() public {
        address predicted = registry.account(impl, bytes32(0), 296, token, 1);
        vm.prank(anyone);
        assertEq(registry.createAccount(impl, bytes32(0), 296, token, 1), predicted);
    }

    /// The registry does not check that the token exists or that the implementation has code. It only
    /// derives an address and deploys a proxy there.
    function test_Create_doesNotCheckTheTokenOrTheImplementation() public {
        address made = registry.createAccount(address(0xDEAD), bytes32(0), 1, address(0), 0);
        assertEq(made.code.length, 173);
    }

    function test_Registry_hasNoOtherEntryPoint() public {
        (bool ok,) = address(registry).call(abi.encodeWithSignature("owner()"));
        assertFalse(ok, "no owner");
        (ok,) = address(registry).call{value: 1}("");
        assertFalse(ok, "accepts no ETH");
    }
}
