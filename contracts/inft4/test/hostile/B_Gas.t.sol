// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {B_Base} from "./handlers/B_Base.sol";
import {Agency} from "../../src/Agency.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";

/// @notice Every user path's gas under adversarial state, and the question "can any state make a path
///         exceed a block and brick a token?". The answer pinned here is no: no user path iterates over
///         state that another party can grow. Numbers are logged for B_REPORT.md (-vv).
contract B_GasTest is B_Base {
    function _g(uint256 g0) internal view returns (uint256) {
        return g0 - gasleft();
    }

    /// Grants live in a mapping: 500 grants on one token change neither the cost of one more grant nor
    /// the cost of moving or burning the token. No grant path can brick a token.
    function test_B_Gas_ManyGrantsDoNotGrowAnyPath() public {
        uint256 a = _mintOpen(alice);
        uint256 b = _mintOpen(alice);
        uint64 exp = uint64(block.timestamp + 1 days);

        vm.prank(alice);
        uint256 g0 = gasleft();
        nft.authorizeUsage(a, address(0x1), 1, exp);
        uint256 firstGrant = _g(g0);

        for (uint160 i = 2; i < 502; i++) {
            vm.prank(alice);
            nft.authorizeUsage(b, address(i), 1, exp);
        }
        vm.prank(alice);
        g0 = gasleft();
        nft.authorizeUsage(b, address(0x1), 1, exp);
        uint256 grant501 = _g(g0);

        vm.prank(alice);
        g0 = gasleft();
        nft.transferFrom(alice, bob, a);
        uint256 moveFew = _g(g0);
        vm.prank(alice);
        g0 = gasleft();
        nft.transferFrom(alice, bob, b);
        uint256 moveMany = _g(g0);

        vm.prank(bob);
        g0 = gasleft();
        nft.burn(a);
        uint256 burnFew = _g(g0);
        vm.prank(bob);
        g0 = gasleft();
        nft.burn(b);
        uint256 burnMany = _g(g0);

        emit log_named_uint("grant (1st on token)", firstGrant);
        emit log_named_uint("grant (502nd on token)", grant501);
        emit log_named_uint("move, 1 grant / 501 grants", moveFew);
        emit log_named_uint("move, 501 grants", moveMany);
        emit log_named_uint("burn, 1 grant", burnFew);
        emit log_named_uint("burn, 501 grants", burnMany);
        assertApproxEqAbs(grant501, firstGrant, 5_000);
        // moves and burns differ only by cold/warm and zero/non-zero balance slots (<= ~26k), not by grant count
        assertLt(moveMany, moveFew + 30_000);
        assertApproxEqAbs(burnMany, burnFew, 5_000);
    }

    /// The heaviest single-token paths: a sealed handoff and a clone of a token carrying 2,048-byte URIs,
    /// and a parent cloned 300 times (cloneCount is a counter, not an array).
    function test_B_Gas_MaxUriSealedPathsAndDeepCloneFanout() public {
        string memory fat = _str(2048, "u");
        uint256 id = _mintSealed(alice, fat);

        uint256 g0 = gasleft();
        _sealedMove(id, alice, bob, "k1");
        uint256 handoff = _g(g0);

        vm.deal(bob, 1000 ether);
        bytes memory sk = "c";
        bytes memory sig = _cloneSig(id, bob, sk);
        vm.prank(bob);
        g0 = gasleft();
        nft.cloneAgent{value: CLONE_FEE}(id, bob, sk, sig);
        uint256 cloneFat = _g(g0);

        for (uint256 i = 0; i < 300; i++) {
            bytes memory k = abi.encode(i);
            bytes memory s = _cloneSig(id, bob, k);
            vm.prank(bob);
            nft.cloneAgent{value: CLONE_FEE}(id, bob, k, s);
        }
        sig = _cloneSig(id, bob, "last");
        vm.prank(bob);
        g0 = gasleft();
        nft.cloneAgent{value: CLONE_FEE}(id, bob, "last", sig);
        uint256 clone302 = _g(g0);

        g0 = gasleft();
        _sealedMove(id, bob, alice, "k2");
        uint256 handoffAfterFanout = _g(g0);

        emit log_named_uint("sealed handoff, 2048-byte URI", handoff);
        emit log_named_uint("clone, 2048-byte URI (copies storageURI)", cloneFat);
        emit log_named_uint("clone #302 of same parent", clone302);
        emit log_named_uint("sealed handoff after 302 clones", handoffAfterFanout);
        assertLt(cloneFat, 2_500_000, "a max-URI clone fits any block");
        assertApproxEqAbs(clone302, cloneFat, 60_000); // zero-to-nonzero cloneCount and balance slots
        // 2026-11-28: the first change of owner writes the ownership-epoch slot from zero (audit A2/B1) and
        // clears the pointer slots (A7); later moves rewrite a warm, non-zero epoch. Tolerance widened for that.
        assertApproxEqAbs(handoffAfterFanout, handoff, 45_000);
    }

    /// Agency reads that return arrays: agentsOf on a 50-seat agency, getAgency with an attacker-sized
    /// label (capped at 64 bytes since 2026-11-28). releaseAgent is O(n) in the agency size since 2026-11-28
    /// (audit A1: it removes the agent from the list), with n <= MAX_AGENCY_SIZE = 50.
    function test_B_Gas_AgencyArraysAndUncappedLabel() public {
        (,,, uint256 t50) = agency.quote(50, address(0));
        vm.prank(alice);
        (uint256 big,) =
            agency.createAgency{value: t50}(Agency.AgencyParams(alice, address(0), address(0), ""), _specs(50));
        (,,, uint256 t1) = agency.quote(1, address(0));
        vm.prank(alice);
        (uint256 small,) =
            agency.createAgency{value: t1}(Agency.AgencyParams(alice, address(0), address(0), ""), _specs(1));

        uint256[] memory a = agency.agentsOf(big);
        vm.prank(alice);
        uint256 g0 = gasleft();
        agency.releaseAgent(big, a[49]);
        uint256 relBig = _g(g0);
        uint256[] memory s = agency.agentsOf(small);
        vm.prank(alice);
        g0 = gasleft();
        agency.releaseAgent(small, s[0]);
        uint256 relSmall = _g(g0);

        vm.prank(mallory);
        uint256 g1 = gasleft();
        (uint256 fatLabel,) = agency.createAgency{value: t1}(
            Agency.AgencyParams(mallory, address(0), address(0), _str(64, "L")), _specs(1)
        );
        uint256 createFatLabel = _g(g1);
        g1 = gasleft();
        agency.getAgency(fatLabel);
        uint256 readFatLabel = _g(g1);

        emit log_named_uint("releaseAgent from 50-seat agency", relBig);
        emit log_named_uint("releaseAgent from 1-seat agency", relSmall);
        emit log_named_uint("1-seat agency with a 64-byte label (the cap), create gas", createFatLabel);
        emit log_named_uint("getAgency on it (view)", readFatLabel);
        assertGe(relBig, relSmall);
        assertLt(relBig, 250_000, "bounded: at most 50 list reads to remove the released agent");
    }

    /// THOT: a 200-deep parent chain costs the same per commit as a root commit; there is no walk.
    function test_B_Gas_ThotDeepChainIsConstant() public {
        bytes32 parent;
        uint256 firstCost;
        uint256 lastCost;
        for (uint256 i = 0; i < 200; i++) {
            bytes32 root = keccak256(abi.encode("r", i));
            vm.prank(pillar);
            uint256 g0 = gasleft();
            thot.commit(alice, root, keccak256("c"), address(0), parent);
            uint256 c = _g(g0);
            if (i == 1) firstCost = c;
            lastCost = c;
            parent = root;
        }
        emit log_named_uint("THOT commit, depth 1", firstCost);
        emit log_named_uint("THOT commit, depth 199", lastCost);
        assertApproxEqAbs(lastCost, firstCost, 2_000);
    }
}
