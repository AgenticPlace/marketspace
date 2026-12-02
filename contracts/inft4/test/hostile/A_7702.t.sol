// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Hostile audit, angle A — EIP-7702. An EOA delegated to attacker code gets contract callbacks on every
// _safeMint (clone, agency parent). The suite uses no EOA signatures of its own (only the oracle's), no
// tx.origin and no extcodesize checks, so the probe is: do the same guards hold when the hostile receiver
// is a delegated EOA rather than a deployed contract, and does a delegated oracle key still verify?

import {A_Base} from "./A_Base.t.sol";
import {CallbackMover} from "./A_Probes.t.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";

contract A_7702Test is A_Base {
    uint256 internal evePk = 0xE7E;

    function test_A_probe_7702DelegatedRecipientCannotMoveACloneInItsCallback() public {
        address eve = vm.addr(evePk);
        CallbackMover impl = new CallbackMover(nft);
        vm.signAndAttachDelegation(address(impl), evePk);
        assertGt(eve.code.length, 0, "eve is delegated");

        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "eve-key";
        bytes memory cs = _sigClone(id, eve, k);
        vm.prank(alice);
        uint256 child = nft.cloneAgent(id, eve, k, cs);
        assertEq(nft.ownerOf(child), eve);
        // The delegated code ran (its storage is eve's) and every move attempt failed.
        assertEq(CallbackMover(eve).attempts(), 5);
        assertEq(CallbackMover(eve).moved(), 0);
    }

    /// The oracle EOA delegating its account to code changes nothing: verification is raw ECDSA against
    /// the stored address (no EIP-1271 fallback), so its key still signs and nobody else's does.
    function test_A_probe_7702DelegatedOracleStillVerifiesByKeyOnly() public {
        CallbackMover impl = new CallbackMover(nft);
        vm.signAndAttachDelegation(address(impl), oraclePk);
        assertGt(oracle.code.length, 0);
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory k = "bob-key";
        bytes memory s = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, s);
        assertEq(nft.ownerOf(id), bob);
    }
}
