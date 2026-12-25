// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {SignedMint, INames} from "../src/signed_mint.sol";
import {TestToken} from "./test_token.sol";

/// @notice SignedMint against the live mindx.eth registrar on a fork of Ethereum
/// @dev    MAINNET_RPC=<rpc> forge test --match-path test/signed_mint.t.sol    nothing is sent to a real network
///         The real holder's key is not here: the registrar's holder() is answered by a test key, which is the one
///         thing changed on the fork. The last test removes that and shows the real holder is the authority.
interface Vm {
    function createSelectFork(string calldata rpc) external returns (uint256);
    function envOr(string calldata name, string calldata fallback_) external returns (string memory);
    function addr(uint256 key) external returns (address);
    function sign(uint256 key, bytes32 digest) external returns (uint8 v, bytes32 r, bytes32 s);
    function prank(address who) external;
    function deal(address who, uint256 wei_) external;
    function warp(uint256 t) external;
    function fee(uint256 baseFee) external;
    function mockCall(address where, bytes calldata data, bytes calldata out) external;
    function clearMockedCalls() external;
}

interface IRegistry {
    function findOwner(string calldata label) external view returns (address);
}

interface IRegistrar {
    function isSovereign(string calldata label) external view returns (bool);
    function minted() external view returns (uint256);
}

/// @dev A holder that is a contract: it answers for the key it was made with, as a vault would
contract KeyedWallet {
    address public immutable KEY;

    constructor(address key) {
        KEY = key;
    }

    function isValidSignature(bytes32 h, bytes calldata sig) external view returns (bytes4) {
        if (sig.length != 65) return 0xffffffff;
        return ecrecover(h, uint8(sig[64]), bytes32(sig[0:32]), bytes32(sig[32:64])) == KEY ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }

    receive() external payable {}
}

contract SignedMintTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant REGISTRAR = 0x6665a32C4E10131dB66f693CDF00fa01191b6666;
    address constant REGISTRY = 0x66600D1e6a6893C03026A7E232c5a949eE291666;
    // keys nobody else has used: well-known test keys carry delegated code on mainnet and would count as contracts
    uint256 constant KEY = uint256(keccak256("signed_mint.t.sol holder stand-in"));
    uint256 constant OTHER = uint256(keccak256("signed_mint.t.sol another key"));

    SignedMint gate;
    TestToken token;
    address signer;
    address payee;
    address client = address(0xC11E47);
    uint256 salt;

    function setUp() public {
        vm.createSelectFork(vm.envOr("MAINNET_RPC", "https://ethereum-rpc.publicnode.com"));
        gate = new SignedMint(INames(REGISTRAR));
        token = new TestToken();
        signer = vm.addr(KEY);
        payee = INames(REGISTRAR).payee();
        vm.mockCall(REGISTRAR, abi.encodeWithSignature("holder()"), abi.encode(signer));
        vm.deal(client, 1 ether);
    }

    function _quote(string memory label, address owner, bool sovereign, address tok, uint256 amount) internal returns (SignedMint.Quote memory q) {
        q = SignedMint.Quote(label, owner, sovereign, tok, amount, block.timestamp + 900, ++salt);
    }

    function _sign(uint256 key, SignedMint.Quote memory q) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, gate.hashOf(q));
        return abi.encodePacked(r, s, v);
    }

    function _refused(SignedMint.Quote memory q, bytes memory sig, uint256 value, bytes4 why) internal returns (bool) {
        vm.prank(client);
        try gate.mint{value: value}(q, sig) {
            return false;
        } catch (bytes memory err) {
            return err.length >= 4 && bytes4(err) == why;
        }
    }

    function test_priced_name_for_eth_with_a_margin() public {
        uint256 price = INames(REGISTRAR).priceOf("ninechars");
        require(price == 1618033988749894, "the 9 character price is the live one");
        uint256 fee = price + 0.0005 ether;
        SignedMint.Quote memory q = _quote("ninechars", client, false, address(0), fee);
        uint256 heldBefore = REGISTRAR.balance;
        uint256 payeeBefore = payee.balance;
        uint256 clientBefore = client.balance;
        uint256 gateBefore = address(gate).balance;
        bytes memory sig_ = _sign(KEY, q);
        vm.prank(client);
        gate.mint{value: fee}(q, sig_);
        require(IRegistry(REGISTRY).findOwner("ninechars") == client, "the client owns the name");
        require(IRegistrar(REGISTRAR).isSovereign("ninechars"), "a priced name is sovereign");
        require(REGISTRAR.balance == heldBefore + price, "the registrar holds exactly the price");
        require(payee.balance == payeeBefore + 0.0005 ether, "the payee has the margin");
        require(client.balance == clientBefore - fee, "the client paid the quoted fee and no more");
        require(address(gate).balance == gateBefore, "nothing stays in the gate");
    }

    function test_free_name_for_eth_ordinary_and_sovereign() public {
        uint256 service = INames(REGISTRAR).serviceFee();
        SignedMint.Quote memory q = _quote("averyverylongname", client, false, address(0), service);
        bytes memory sig_ = _sign(KEY, q);
        vm.prank(client);
        gate.mint{value: service}(q, sig_);
        require(IRegistry(REGISTRY).findOwner("averyverylongname") == client, "the client owns the free name");
        require(!IRegistrar(REGISTRAR).isSovereign("averyverylongname"), "a free name is ordinary");

        uint256 both = service + INames(REGISTRAR).sovereignFee();
        require(gate.due("anotherverylongname", true) == both, "due adds the sovereign fee");
        q = _quote("anotherverylongname", client, true, address(0), both);
        sig_ = _sign(KEY, q);
        vm.prank(client);
        gate.mint{value: both}(q, sig_);
        require(IRegistrar(REGISTRAR).isSovereign("anotherverylongname"), "asked sovereign, minted sovereign");
    }

    function test_fee_in_a_token_is_paid_from_the_float() public {
        uint256 price = INames(REGISTRAR).priceOf("tokenpaid");
        token.mint(client, 5e18);
        vm.prank(client);
        token.approve(address(gate), 5e18);
        SignedMint.Quote memory q = _quote("tokenpaid", client, false, address(token), 3e18);
        bytes memory sig = _sign(KEY, q);
        require(_refused(q, sig, 0, SignedMint.FloatShort.selector), "no float, no mint, and the tokens stay");
        require(token.balanceOf(client) == 5e18, "nothing was taken on the refusal");

        // a refused mint reverts whole, so the quote is still unused
        uint256 gateBefore = address(gate).balance;
        (bool ok,) = address(gate).call{value: 0.01 ether}("");
        require(ok, "the gate takes a top-up");
        uint256 heldBefore = REGISTRAR.balance;
        vm.prank(client);
        gate.mint(q, sig);
        require(IRegistry(REGISTRY).findOwner("tokenpaid") == client, "the client owns the name");
        require(token.balanceOf(payee) == 3e18, "the payee has the whole token fee");
        require(token.balanceOf(client) == 2e18, "the client paid the quoted fee");
        require(REGISTRAR.balance == heldBefore + price, "the registrar was paid from the float");
        require(address(gate).balance == gateBefore + 0.01 ether - price, "the float fell by the price");
    }

    function test_refusals() public {
        uint256 price = gate.least("refusals1", false); // the price and the golden ratio fee on the gas
        SignedMint.Quote memory q = _quote("refusals1", client, false, address(0), price);
        bytes memory good = _sign(KEY, q);

        require(_refused(q, _sign(OTHER, q), price, SignedMint.BadSignature.selector), "another key is refused");
        require(_refused(q, good, price - 1, SignedMint.WrongPayment.selector), "less than the quote is refused");
        require(_refused(q, good, price + 1, SignedMint.WrongPayment.selector), "more than the quote is refused");

        SignedMint.Quote memory forged = SignedMint.Quote(q.label, address(0xBAD), q.sovereign, q.token, q.amount, q.deadline, q.salt);
        require(_refused(forged, good, price, SignedMint.BadSignature.selector), "a changed owner is refused");
        forged = SignedMint.Quote(q.label, q.owner, q.sovereign, q.token, q.amount - 1, q.deadline, q.salt);
        require(_refused(forged, good, price - 1, SignedMint.BadSignature.selector), "a changed amount is refused");

        SignedMint.Quote memory cheap = _quote("refusals2", client, false, address(0), price - 1);
        require(_refused(cheap, _sign(KEY, cheap), price - 1, SignedMint.Underpaid.selector), "a quote under the price is refused");

        SignedMint.Quote memory taken = _quote("bankon", client, false, address(0), 1 ether);
        bytes memory takenSig = _sign(KEY, taken);
        vm.prank(client);
        try gate.mint{value: 1 ether}(taken, takenSig) {
            revert("a name already minted went through");
        } catch {}

        vm.prank(client);
        gate.mint{value: price}(q, good);
        require(_refused(q, good, price, SignedMint.Used.selector), "a quote is used once");

        SignedMint.Quote memory late = _quote("refusals3", client, false, address(0), price);
        bytes memory lateSig = _sign(KEY, late);
        vm.warp(late.deadline + 1);
        require(_refused(late, lateSig, price, SignedMint.Expired.selector), "after the deadline it is refused");
    }

    function test_malleable_twin_is_refused() public {
        uint256 price = INames(REGISTRAR).priceOf("malleable");
        SignedMint.Quote memory q = _quote("malleable", client, false, address(0), price);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(KEY, gate.hashOf(q));
        uint256 n = 0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141;
        bytes memory twin = abi.encodePacked(r, bytes32(n - uint256(s)), v == 27 ? uint8(28) : uint8(27));
        require(_refused(q, twin, price, SignedMint.BadSignature.selector), "the high-s twin is refused");
    }

    function test_a_holder_that_is_a_contract_signs_by_1271() public {
        KeyedWallet vault = new KeyedWallet(vm.addr(OTHER));
        vm.mockCall(REGISTRAR, abi.encodeWithSignature("holder()"), abi.encode(address(vault)));
        uint256 price = gate.least("vaultsign", false); // the price and the golden ratio fee on the gas
        SignedMint.Quote memory q = _quote("vaultsign", client, false, address(0), price);
        require(_refused(q, _sign(KEY, q), price, SignedMint.BadSignature.selector), "the old key no longer signs");
        bytes memory sig_ = _sign(OTHER, q);
        vm.prank(client);
        gate.mint{value: price}(q, sig_);
        require(IRegistry(REGISTRY).findOwner("vaultsign") == client, "the vault's signature mints");
    }

    function test_a_holder_key_with_delegated_code_still_signs() public {
        // 0xA11CE is a well-known key whose account carries delegated code on mainnet (EIP-7702)
        address delegated = vm.addr(0xA11CE);
        require(delegated.code.length != 0, "the account has code on this fork");
        vm.mockCall(REGISTRAR, abi.encodeWithSignature("holder()"), abi.encode(delegated));
        uint256 price = gate.least("delegated", false); // the price and the golden ratio fee on the gas
        SignedMint.Quote memory q = _quote("delegated", client, false, address(0), price);
        require(_refused(q, _sign(KEY, q), price, SignedMint.BadSignature.selector), "another key is still refused");
        bytes memory sig_ = _sign(0xA11CE, q);
        vm.prank(client);
        gate.mint{value: price}(q, sig_);
        require(IRegistry(REGISTRY).findOwner("delegated") == client, "its own key signs");
    }

    // ---- the delegated quote key ----

    uint256 markup;

    function _grant(uint256 holderKey, address key, address tok, uint256 perEth) internal returns (SignedMint.Delegation memory d, bytes memory g) {
        d = SignedMint.Delegation(key, block.timestamp + 30 days, gate.epochOf(vm.addr(holderKey)), tok, perEth, markup);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(holderKey, gate.hashOfDelegation(d));
        g = abi.encodePacked(r, s, v);
    }

    function _refusedD(SignedMint.Quote memory q, bytes memory sig, SignedMint.Delegation memory d, bytes memory g, uint256 value, bytes4 why) internal returns (bool) {
        vm.prank(client);
        try gate.mintDelegated{value: value}(q, sig, d, g) {
            return false;
        } catch (bytes memory err) {
            return err.length >= 4 && bytes4(err) == why;
        }
    }

    function test_a_delegated_key_signs_quotes() public {
        (SignedMint.Delegation memory d, bytes memory g) = _grant(KEY, vm.addr(OTHER), address(0), 0);
        uint256 price = INames(REGISTRAR).priceOf("delegate1");
        SignedMint.Quote memory q = _quote("delegate1", client, false, address(0), price + 1e14);
        bytes memory sig = _sign(OTHER, q);
        uint256 payeeBefore = payee.balance;

        require(_refusedD(q, _sign(KEY + 1, q), d, g, q.amount, SignedMint.BadSignature.selector), "a key that was not delegated is refused");
        require(_refused(q, sig, q.amount, SignedMint.BadSignature.selector), "the delegated key is not the holder on the direct path");
        SignedMint.Delegation memory wider = SignedMint.Delegation(d.key, d.until + 1, d.epoch, d.token, d.tokenPerEth, d.markupBps);
        require(_refusedD(q, sig, wider, g, q.amount, SignedMint.NotDelegated.selector), "a changed delegation is refused");
        (SignedMint.Delegation memory self, bytes memory selfG) = _grant(OTHER, vm.addr(OTHER), address(0), 0);
        require(_refusedD(q, sig, self, selfG, q.amount, SignedMint.NotDelegated.selector), "a key cannot delegate to itself");

        vm.prank(client);
        gate.mintDelegated{value: q.amount}(q, sig, d, g);
        require(IRegistry(REGISTRY).findOwner("delegate1") == client, "the client owns the name");
        require(payee.balance == payeeBefore + 1e14, "the payee has the margin");
        require(_refusedD(q, sig, d, g, q.amount, SignedMint.Used.selector), "a quote is used once on this path too");
    }

    function test_a_delegation_ends_by_time_by_revocation_and_with_the_holder() public {
        (SignedMint.Delegation memory d, bytes memory g) = _grant(KEY, vm.addr(OTHER), address(0), 0);
        uint256 price = gate.least("delegate2", false); // the price and the golden ratio fee on the gas

        // the parent name moves: the old holder's delegation is worth nothing
        vm.mockCall(REGISTRAR, abi.encodeWithSignature("holder()"), abi.encode(address(0xD00D)));
        SignedMint.Quote memory q = _quote("delegate2", client, false, address(0), price);
        require(_refusedD(q, _sign(OTHER, q), d, g, price, SignedMint.NotDelegated.selector), "it ends when the name moves");
        vm.mockCall(REGISTRAR, abi.encodeWithSignature("holder()"), abi.encode(signer));

        // only the holder revokes, and then every delegation of that holder is over
        vm.prank(client);
        try gate.revokeAll() {
            revert("a stranger revoked");
        } catch (bytes memory err) {
            require(bytes4(err) == SignedMint.NotHolder.selector, "a stranger cannot revoke");
        }
        vm.prank(signer);
        gate.revokeAll();
        require(_refusedD(q, _sign(OTHER, q), d, g, price, SignedMint.DelegationOver.selector), "revoked");
        // the holder's own signature still works, and a new delegation at the new epoch works
        (d, g) = _grant(KEY, vm.addr(OTHER), address(0), 0);
        bytes memory sig = _sign(OTHER, q);
        vm.prank(client);
        gate.mintDelegated{value: price}(q, sig, d, g);

        // and it ends at its time
        vm.warp(d.until + 1);
        q = _quote("delegate3", client, false, address(0), price);
        require(_refusedD(q, _sign(OTHER, q), d, g, price, SignedMint.DelegationOver.selector), "over at its time");
    }

    function test_a_delegated_key_cannot_spend_the_float_below_the_floor() public {
        (bool ok,) = address(gate).call{value: 0.05 ether}("");
        require(ok, "funded");
        token.mint(client, 100e18);
        vm.prank(client);
        token.approve(address(gate), 100e18);
        uint256 price = INames(REGISTRAR).priceOf("floorname");
        uint256 floor = (gate.least("floorname", false) * 2000e18 + 1e18 - 1) / 1e18; // 2000 tokens for 1 ETH of fee

        // a key delegated for ETH only cannot quote a token at all
        (SignedMint.Delegation memory d, bytes memory g) = _grant(KEY, vm.addr(OTHER), address(0), 0);
        SignedMint.Quote memory q = _quote("floorname", client, false, address(token), 100e18);
        require(_refusedD(q, _sign(OTHER, q), d, g, 0, SignedMint.BelowFloor.selector), "ETH only means no token");

        (d, g) = _grant(KEY, vm.addr(OTHER), address(token), 2000e18);
        q = _quote("floorname", client, false, address(token), 0);
        require(_refusedD(q, _sign(OTHER, q), d, g, 0, SignedMint.BelowFloor.selector), "a free token quote is refused");
        q = _quote("floorname", client, false, address(token), floor - 1);
        require(_refusedD(q, _sign(OTHER, q), d, g, 0, SignedMint.BelowFloor.selector), "one unit under the floor is refused");
        TestToken other = new TestToken();
        q = _quote("floorname", client, false, address(other), 100e18);
        require(_refusedD(q, _sign(OTHER, q), d, g, 0, SignedMint.BelowFloor.selector), "another token is refused");

        q = _quote("floorname", client, false, address(token), floor);
        bytes memory sig = _sign(OTHER, q);
        uint256 floatBefore = address(gate).balance;
        vm.prank(client);
        gate.mintDelegated(q, sig, d, g);
        require(IRegistry(REGISTRY).findOwner("floorname") == client, "at the floor it mints");
        require(token.balanceOf(payee) == floor && address(gate).balance == floatBefore - price, "the payee has the floor and the float paid the price");
    }

    // ---- the golden ratio fee on gas, and the markup ----

    function test_every_priced_mint_pays_the_golden_ratio_fee_on_its_gas() public {
        vm.fee(3 gwei);
        uint256 price = INames(REGISTRAR).priceOf("phifee123");
        uint256 phi = gate.phiFee();
        require(phi == 161803398874989 && gate.least("phifee123", false) == price + phi, "600,000 gas at 3 gwei is 0.0018 ETH and its fee is 0.0001618 ETH");
        SignedMint.Quote memory q = _quote("phifee123", client, false, address(0), price + phi - 1);
        require(_refused(q, _sign(KEY, q), q.amount, SignedMint.Underpaid.selector), "the price alone is not enough, even signed by the holder");
        q = _quote("phifee123", client, false, address(0), price + phi);
        bytes memory sig_ = _sign(KEY, q);
        uint256 payeeBefore = payee.balance;
        uint256 heldBefore = REGISTRAR.balance;
        vm.prank(client);
        gate.mint{value: q.amount}(q, sig_);
        require(payee.balance == payeeBefore + phi && REGISTRAR.balance == heldBefore + price, "the registrar has the price and the payee the fee on gas");
        // a free name pays that fee to the registrar as its service fee, so it is not asked twice
        require(gate.least("averyveryverylongname", false) == INames(REGISTRAR).serviceFee(), "no second fee on a free name");
    }

    function test_a_delegated_key_must_carry_the_markup() public {
        markup = 1618; // 16.18%
        (SignedMint.Delegation memory d, bytes memory g) = _grant(KEY, vm.addr(OTHER), address(token), 2000e18);
        markup = 0;
        uint256 price = INames(REGISTRAR).priceOf("markup123");
        uint256 floor = gate.least("markup123", false) + price * 1618 / 10_000;
        SignedMint.Quote memory q = _quote("markup123", client, false, address(0), floor - 1);
        require(_refusedD(q, _sign(OTHER, q), d, g, q.amount, SignedMint.BelowFloor.selector), "one wei under price, fee on gas and markup is refused");
        q = _quote("markup123", client, false, address(token), (floor * 2000e18 + 1e18 - 1) / 1e18 - 1);
        require(_refusedD(q, _sign(OTHER, q), d, g, 0, SignedMint.BelowFloor.selector), "and the same in the token");
        q = _quote("markup123", client, false, address(0), floor);
        bytes memory sig = _sign(OTHER, q);
        uint256 payeeBefore = payee.balance;
        vm.prank(client);
        gate.mintDelegated{value: floor}(q, sig, d, g);
        require(payee.balance == payeeBefore + floor - price, "the payee has the fee on gas and the markup");
    }

    function test_anyone_may_send_and_the_owner_in_the_quote_gets_the_name() public {
        address friend = address(0xF41E4D);
        uint256 price = gate.least("forfriend", false); // the price and the golden ratio fee on the gas
        SignedMint.Quote memory q = _quote("forfriend", friend, false, address(0), price);
        bytes memory sig_ = _sign(KEY, q);
        vm.prank(client);
        gate.mint{value: price}(q, sig_);
        require(IRegistry(REGISTRY).findOwner("forfriend") == friend, "the name goes to the quoted owner");
    }

    function test_only_the_holder_withdraws_the_float() public {
        uint256 gateBefore = address(gate).balance;
        (bool ok,) = address(gate).call{value: 0.02 ether}("");
        require(ok, "funded");
        vm.prank(client);
        try gate.withdraw(0.02 ether) {
            revert("a stranger withdrew");
        } catch (bytes memory err) {
            require(bytes4(err) == SignedMint.NotHolder.selector, "a stranger is refused");
        }
        uint256 before = signer.balance;
        vm.prank(signer);
        gate.withdraw(0.02 ether);
        require(signer.balance == before + 0.02 ether && address(gate).balance == gateBefore, "the holder has the float");
    }

    function test_without_the_stand_in_the_real_holder_is_the_authority() public {
        vm.clearMockedCalls();
        require(INames(REGISTRAR).holder() == 0x66604f48ef245f60C5E0cF8f94446cd6832f0666, "the live holder is the 666 wallet");
        uint256 price = INames(REGISTRAR).priceOf("realholder");
        SignedMint.Quote memory q = _quote("realholder", client, false, address(0), price);
        require(_refused(q, _sign(KEY, q), price, SignedMint.BadSignature.selector), "a test key cannot sign for mindx.eth");
    }
}
