// SPDX-License-Identifier: Apache-2.0
pragma solidity 0.8.24;
import {IBankModule} from "./Bank.sol";
import {Twin} from "./Twin.sol"; import {FixedSupplyBankERC20} from "./FixedSupplyBankERC20.sol"; import {MasterMind} from "mind/mastermind.sol";
interface C3 { function deploy(bytes32, bytes calldata) external payable returns (address); function addressOf(address, bytes32) external view returns (address); }
/// Runs inside one eth_call, with this code placed at bankon.eth's address by a state override. Never deployed.
contract Probe {
    struct R { string k; string v; uint256 n; }
    R[] rs;
    address constant NICK = 0x4e59b44847b379578588920cA78FbF26c0B4956C;
    address constant F = 0xa5A2581d564248801cc5e06DbB764c99c170320A;
    IBankModule constant BANK = IBankModule(0x0000000000000000000000000000000000000064);
    function p(string memory k, string memory v, uint256 n) internal { rs.push(R(k, v, n)); }
    function why(bytes memory e) internal pure returns (string memory) { if (e.length < 68) return "reverted, no reason"; assembly { e := add(e, 4) } return abi.decode(e, (string)); }
    function tryMint(string memory k, Twin t, address to, uint256 v) internal { uint256 b = address(t).balance; uint256 g = gasleft(); (bool ok, bytes memory e) = address(t).call(abi.encodeCall(Twin.mint, (to, v))); g -= gasleft(); p(k, ok ? "minted" : why(e), g); p("  INJ spent by the token", "", b - address(t).balance); }
    function run(bytes32 fsalt, bytes calldata finit, address[] calldata mods) external payable returns (R[] memory) {
        uint256 g = gasleft(); (bool ok,) = NICK.call(bytes.concat(fsalt, finit)); g -= gasleft();
        p("factory placed through Nick", ok ? "ok" : "FAILED", g); p("factory code length", "", F.code.length); p("factory runtime hash", "", uint256(F.codehash));
        bytes memory c = abi.encodePacked(type(Twin).creationCode, abi.encode("MASTER", "MIND", uint8(18), address(this)));
        g = gasleft(); address a = C3(F).deploy{value: 1 ether}(keccak256("deltaverse.mastermind.v1"), c); g -= gasleft();
        Twin t = Twin(payable(a)); p("twin deployed with 1 INJ, address", "", uint160(a)); p("  gas", "", g); p("  INJ held by the twin", "", a.balance);
        p("  name/symbol", string.concat(t.name(), "/", t.symbol()), t.decimals());
        address u = address(0xA11CE);
        tryMint("first mint, 100", t, u, 100e18); p("  bank.totalSupply", "", BANK.totalSupply(a)); p("  bank.balanceOf(user)", "", BANK.balanceOf(a, u));
        tryMint("second mint, 5", t, address(this), 5e18);
        g = gasleft(); t.transfer(u, 1e18); g -= gasleft(); p("transfer", "ok", g);
        for (uint256 i; i < mods.length; i++) { (bool tb, bytes memory te) = a.call(abi.encodeWithSignature("transfer(address,uint256)", mods[i], 1)); p("transfer to module", tb ? "ok" : why(te), i); }
        t.burn(u, 101e18); for (uint256 i; i < mods.length; i++) { uint256 b = t.balanceOf(mods[i]); if (b > 0) t.burn(mods[i], b); } t.burn(address(this), t.balanceOf(address(this))); p("burned to zero, supply", "", t.totalSupply());
        tryMint("mint after supply hit zero, no INJ left", t, u, 1e18);
        (ok,) = a.call{value: 1 ether}(""); tryMint("same mint after 1 INJ is sent to the twin", t, u, 1e18);
        t.burn(u, 1e18); (ok,) = a.call{value: 1 ether}(""); tryMint("mint 2^256-1", t, u, type(uint256).max); p("  supply is max", "", t.totalSupply() == type(uint256).max ? 1 : 0);
        Twin z = Twin(payable(C3(F).deploy(keccak256("nofee"), c))); tryMint("twin deployed without INJ, first mint", z, u, 1);
        address fx = C3(F).deploy{value: 1 ether}(keccak256("fixed"), abi.encodePacked(type(FixedSupplyBankERC20).creationCode, abi.encode("F", "FFF", uint8(18), uint256(7))));
        p("FixedSupplyBankERC20 via Create3d: balance of the deployer", "", BANK.balanceOf(fx, address(this))); p("  supply", "", BANK.totalSupply(fx));
        address proxy = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), F, keccak256(abi.encodePacked(address(this), keccak256("fixed"))), keccak256(hex"67363d3d37363d34f03d5260086018f3")))))); p("  balance of the one-use proxy", "", BANK.balanceOf(fx, proxy));
        g = gasleft(); address mm = C3(F).deploy(keccak256("stock"), abi.encodePacked(type(MasterMind).creationCode, abi.encode(address(this), address(0)))); g -= gasleft();
        p("stock MasterMind via Create3d, gas", "", g); p("  its own totalSupply", "", MasterMind(payable(mm)).totalSupply()); p("  bank.totalSupply", "", BANK.totalSupply(mm));
        return rs;
    }
    receive() external payable {}
}
