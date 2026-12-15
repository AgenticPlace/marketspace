// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {iNFT_7857} from "../src/iNFT_7857.sol";
import {THOT_v3} from "../src/THOT_v3.sol";
import {THOTRails} from "../src/THOTRails.sol";
import {ERC6551Registry} from "../src/ERC6551Registry.sol";
import {iNFTAccount} from "../src/iNFTAccount.sol";
import {iNFTEvolution} from "../src/iNFTEvolution.sol";
import {iNFTAttributes} from "../src/iNFTAttributes.sol";

/// @notice THOT v3 with the suite as it stands: an agent holds a THOT, grows from it, shows it, and rents it out.
contract THOT_v3SuiteTest is Test {
    function test_an_agent_grows_from_a_thot_it_holds() public {
        address admin = address(0xAD); address alice = address(0xA1); address bob = address(0xB0B);
        iNFT_7857 nft = new iNFT_7857("i", "i", admin, admin, 500, vm.addr(0xA11CE0), admin, 0);
        THOT_v3 thot = new THOT_v3("THOT", "THOT", admin, admin, 1);
        ERC6551Registry reg = new ERC6551Registry(); iNFTAccount impl = new iNFTAccount();
        iNFTEvolution evo = new iNFTEvolution(address(nft), address(thot), address(reg), address(impl));
        iNFTAttributes attrs = new iNFTAttributes(address(nft), address(thot), address(reg), address(impl), bytes32(0), address(evo));
        vm.prank(admin); uint256 id = nft.mintOpenAgent(alice, keccak256("g"), "ar://g", bytes32(0), 768, 1, "");
        address acct = reg.createAccount(address(impl), bytes32(0), block.chainid, address(nft), id);

        THOT_v3.Anchor memory a; a.hash = sha256("what it learned"); a.element = THOT_v3.Element.F32; a.shape = [uint32(8), 8, 8, 0]; a.bps = 500;
        vm.startPrank(alice);
        uint256 m = thot.anchor(acct, a);          // straight to the agent's account, no royalty on the first delivery
        evo.evolve(id, iNFTEvolution.Evolution(keccak256("v1"), "ar://v1", bytes32(0), m, bytes32(0)), 0, "");
        assertEq(evo.versionAt(id, 1).thotRoot, a.hash, "the evolution names the THOT it grew from");
        attrs.set(id, "memory", iNFTAttributes.Kind.Thot, address(0), m, "");
        (,, bytes memory now_) = attrs.get(id, "memory"); assertEq(now_, abi.encode(a.hash));

        THOTRails rails = new THOTRails(address(thot)); a.hash = sha256("rentable"); uint256 r = thot.anchor(alice, a);
        rails.setTerms(r, 0.1 ether, 30); vm.stopPrank();
        vm.deal(bob, 1 ether); vm.prank(bob); rails.rent{value: 0.2 ether}(r, 2); assertTrue(rails.hasAccess(r, bob));
    }
}
