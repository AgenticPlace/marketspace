// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {B_Base} from "./handlers/B_Base.sol";
import {Agency} from "../../src/Agency.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {B_ForceFeeder} from "./handlers/B_SuiteHandler.sol";

/// @notice Angle-B findings, each pinned as the behaviour that exists today. Every test PASSES because it
///         asserts the finding; a fix flips the marked assertion. See B_REPORT.md.
contract B_FindingsTest is B_Base {
    /* ═══ B1 · a usage grant revives when the token comes back ════════
       Found by invariant_B_strict_noGrantAcrossOwnerChange (B_STRICT_GRANTS=1); minimised here. */

    /// Minimised counterexample from the fuzzer: mintOpen → grant → transfer away → transfer back.
    function test_B1_UsageGrantRevivesAfterOwnerRoundTrip() public {
        uint256 id = _mintOpen(alice);
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 365 days));
        assertTrue(nft.isUsageAuthorized(id, executor));

        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertFalse(nft.isUsageAuthorized(id, executor), "N-2 fix: dead under bob");

        vm.prank(bob);
        nft.transferFrom(bob, alice, id);
        // FINDING: two changes of owner later, the year-long grant answers true again, unrenewed.
        // FIXED 2026-11-28 (ownership epoch): the round trip does not revive it.
        assertFalse(nft.isUsageAuthorized(id, executor), "B1 fixed: the grant stays dead");
        assertEq(nft.getUsageGrant(id, executor).grantor, address(0));
    }

    /// The sharper variant: the grant was made by a single-token OPERATOR. The transfer cleared the
    /// operator's approval (ERC-721 does that on every move) and it is never restored, yet the grant the
    /// operator made comes back to life when the token does.
    function test_B1_OperatorGrantRevivesAfterItsApprovalWasCleared() public {
        uint256 id = _mintOpen(alice);
        vm.prank(alice);
        nft.approve(operator, id);
        vm.prank(operator);
        nft.authorizeUsage(id, executor, 7, uint64(block.timestamp + 365 days));

        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        vm.prank(bob);
        nft.transferFrom(bob, alice, id);

        assertEq(nft.getApproved(id), address(0), "the operator is no longer approved");
        vm.prank(operator);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.NotAuthorized.selector, operator));
        nft.authorizeUsage(id, executor, 7, uint64(block.timestamp + 365 days)); // could not grant today
        assertFalse(nft.isUsageAuthorized(id, executor), "B1 fixed: the ex-operator's grant stays dead");
    }

    /// Same through the sealed door: the key is rotated twice by the oracle, and a grant made under the
    /// first key is live again under the third.
    function test_B1_SealedRoundTripRevivesAcrossTwoKeyRotations() public {
        uint256 id = _mintSealed(alice, "0g://b");
        vm.prank(alice);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 365 days));
        bytes32 k0 = nft.getPayload(id).sealedKeyHash;

        _sealedMove(id, alice, bob, "key-for-bob");
        _sealedMove(id, bob, alice, "key-for-alice-again");

        assertTrue(nft.getPayload(id).sealedKeyHash != k0, "key rotated");
        assertFalse(nft.isUsageAuthorized(id, executor), "B1 fixed: a grant made under key 0 is dead under key 2");
    }

    /// The common real-world round trip: an escrow-style marketplace that takes custody on listing and
    /// returns the token on cancel. Every grant the seller made before listing silently comes back.
    function test_B1_EscrowListAndCancelRevivesEveryGrant() public {
        uint256 id = _mintOpen(alice);
        address escrow = address(0xE5C0);
        vm.startPrank(alice);
        nft.authorizeUsage(id, executor, 1, uint64(block.timestamp + 365 days));
        nft.authorizeUsage(id, address(0xE1), 1, uint64(block.timestamp + 365 days));
        nft.transferFrom(alice, escrow, id);
        vm.stopPrank();
        assertFalse(nft.isUsageAuthorized(id, executor));
        vm.prank(escrow);
        nft.transferFrom(escrow, alice, id);
        assertFalse(nft.isUsageAuthorized(id, executor) || nft.isUsageAuthorized(id, address(0xE1)), "B1 fixed");
    }

    /* ═══ B2 · ETH forced into Agency is stranded forever ═════════════ */

    /// Agency has no receive(), no fallback and no withdraw: the only ETH it ever moves is msg.value.
    /// Force-fed ETH (selfdestruct, coinbase, pre-funded CREATE address) cannot leave. It also cannot be
    /// used against anyone: Agency never reads address(this).balance, so settlement is unchanged.
    function test_B2_ForceFedEthIsStrandedInAgency_AndChangesNoSettlement() public {
        (bool plain,) = address(agency).call{value: 1}("");
        assertFalse(plain, "a plain send bounces");

        vm.deal(address(this), 5 ether);
        new B_ForceFeeder{value: 5 ether}(payable(address(agency)));
        assertEq(address(agency).balance, 5 ether);

        // full settlement still exact, the stranded 5 ETH is neither spent nor refunded
        (,,, uint256 total) = agency.quote(3, address(0));
        uint256 before = bankon.balance;
        vm.prank(alice);
        agency.createAgency{value: total + 1 ether}(Agency.AgencyParams(alice, address(0), address(0), ""), _specs(3));
        assertEq(bankon.balance - before, total);
        assertEq(address(agency).balance, 5 ether, "B2: still there, and nothing in the ABI can move it");
    }

    /* ═══ B3 · clone overpayment is kept, not refunded ════════════════ */

    /// cloneAgent checks msg.value >= cloneFeeWei + fixedWei and forwards ALL of msg.value − fixedWei to
    /// the treasury. Agency refunds overpayment; the iNFT's clone door does not. A cloner who adds a
    /// buffer against a fee change loses the buffer; a fee CUT by the treasurer between signing and
    /// inclusion is pocketed rather than passed on.
    function test_B3_CloneOverpaymentGoesToTreasury() public {
        uint256 id = _mintSealed(alice, "0g://b");
        bytes memory sk = "child-key";
        bytes memory sig = _cloneSig(id, bob, sk);
        uint256 tBefore = treasury.balance;
        uint256 aBefore = alice.balance;
        // FIXED 2026-11-28: the clone fee must be exact, so an overpayment is refused, not kept.
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.CloneFeeUnderpaid.selector, CLONE_FEE + 1 ether, CLONE_FEE));
        nft.cloneAgent{value: CLONE_FEE + 1 ether}(id, bob, sk, sig);
        assertEq(alice.balance, aBefore, "B3 fixed: alice kept her ether");
        assertEq(treasury.balance, tBefore);
    }

    function test_B3_FeeCutBetweenQuoteAndInclusionIsPocketed() public {
        uint256 id = _mintSealed(alice, "0g://b");
        bytes memory sk = "child-key";
        bytes memory sig = _cloneSig(id, bob, sk);
        vm.prank(admin); // TREASURER_ROLE lowers the fee while alice's tx is pending
        nft.setCloneFee(0);
        uint256 tBefore = treasury.balance;
        // FIXED 2026-11-28: the old fee no longer matches, so the clone reverts instead of pocketing the cut;
        // re-sent at the new fee, the cloner pays exactly that.
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.CloneFeeUnderpaid.selector, CLONE_FEE, 0));
        nft.cloneAgent{value: CLONE_FEE}(id, bob, sk, sig);
        vm.prank(alice);
        nft.cloneAgent{value: 0}(id, bob, sk, sig);
        assertEq(treasury.balance - tBefore, 0, "B3 fixed: the cut was passed on");
    }

    /* ═══ B4 · the Agency fee does not see the agent's real size ══════ */

    /// The fee is φ/10 × a FIXED reference gas (310,000 / seat) × gasprice. The real gas of a seat is set by
    /// the caller's own inputs: 2,048-byte storageURI + tokenURI, a soulbound bind, a long label. A fat seat
    /// pays the same fee as a thin one, so the effective rate falls from ~16% of the gas it causes to ~2%.
    function test_B4_FatSeatPaysTheThinSeatsFee() public {
        (,,, uint256 total) = agency.quote(1, address(0));
        Agency.AgentSpec[] memory thin = _specs(1);
        Agency.AgentSpec[] memory fat = new Agency.AgentSpec[](1);
        fat[0] = _fatSpec(_root());
        fat[0].soulbound = true;

        uint256 b0 = bankon.balance;
        vm.prank(alice);
        uint256 g0 = gasleft();
        agency.createAgency{value: total}(Agency.AgencyParams(alice, address(0), address(0), "a"), thin);
        uint256 thinGas = g0 - gasleft();
        uint256 feeThin = bankon.balance - b0;

        b0 = bankon.balance;
        vm.prank(alice);
        g0 = gasleft();
        agency.createAgency{value: total}(Agency.AgencyParams(alice, address(0), address(0), _str(64, "L")), fat);
        uint256 fatGas = g0 - gasleft();
        uint256 feeFat = bankon.balance - b0;

        emit log_named_uint("thin 1-seat agency gas", thinGas);
        emit log_named_uint("fat  1-seat agency gas", fatGas);
        emit log_named_uint("fee (both), wei at 3 gwei", feeFat);
        emit log_named_uint("effective rate thin, bps of gas cost", feeThin * 10_000 / (thinGas * 3 gwei));
        emit log_named_uint("effective rate fat,  bps of gas cost", feeFat * 10_000 / (fatGas * 3 gwei));
        assertEq(feeFat, feeThin, "B4: same fee");
        // 2026-11-28: the label is capped at 64 bytes (it was the only uncapped string). Two 2048-byte URIs
        // still cost several times the gas for the same fee: B4 stays open, a pricing decision beside B-4.
        assertGt(fatGas, thinGas * 4, "B4: for more than four times the gas, label capped");
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Agency.LabelTooLong.selector, 65, 64));
        agency.createAgency{value: total}(Agency.AgencyParams(alice, address(0), address(0), _str(65, "L")), thin);
    }

    /* ═══ B5 · MAX_AGENCY_SIZE is not a gas bound under adversarial specs ═ */

    /// MAX_AGENCY_SIZE = 50 is described as the gas-trap bound. With fat specs, 50 seats need far more than
    /// any L1 block. Nothing is bricked (the call simply cannot be included and nothing is written), so this
    /// is a pricing/ops note: quote() happily prices a 50-seat agency that can never land.
    function test_B5_FiftyFatSeatsExceedAnL1Block() public {
        Agency.AgentSpec[] memory a = new Agency.AgentSpec[](50);
        for (uint256 i = 0; i < 50; i++) a[i] = _fatSpec(_root());
        (,,, uint256 total) = agency.quote(50, address(0));
        vm.prank(alice);
        uint256 g0 = gasleft();
        agency.createAgency{value: total}(Agency.AgencyParams(alice, address(0), address(0), ""), a);
        uint256 used = g0 - gasleft();
        emit log_named_uint("50 fat seats, gas", used);
        assertGt(used, 60_000_000, "B5: above a 60M block");

        // and capped at 36M (Ethereum L1 late 2025) it cannot be included at all
        Agency.AgentSpec[] memory b = new Agency.AgentSpec[](50);
        for (uint256 i = 0; i < 50; i++) b[i] = _fatSpec(_root());
        vm.prank(alice);
        (bool ok,) = address(agency).call{value: total, gas: 36_000_000}(
            abi.encodeCall(Agency.createAgency, (Agency.AgencyParams(alice, address(0), address(0), ""), b))
        );
        assertFalse(ok, "B5: out of gas inside one L1 block");
    }

    /* ═══ B6 · N-3 variant: whole-batch DoS for the price of one seat ══ */

    /// N-3 records the squat. The economics it does not record: the squatter needs ONE seat, and the
    /// victim's whole batch reverts. With the squatted root last in a 50-seat batch, the victim burns the gas
    /// of 49 mints. At gas price 0 (N-6) the squat costs the attacker no fee at all.
    function test_B6_OneSeatSquatRevertsAFiftySeatBatch() public {
        Agency.AgentSpec[] memory victim = _specs(50);
        (,,, uint256 vTotal) = agency.quote(50, address(0));

        // mallory reads the batch from the mempool and squats only its last root
        Agency.AgentSpec[] memory sq = new Agency.AgentSpec[](1);
        sq[0] = victim[49];
        (,,, uint256 sTotal) = agency.quote(1, address(0));
        vm.prank(mallory);
        uint256 g0 = gasleft();
        agency.createAgency{value: sTotal}(Agency.AgencyParams(mallory, address(0), address(0), ""), sq);
        uint256 attackerGas = g0 - gasleft();

        vm.prank(alice);
        g0 = gasleft();
        (bool ok,) = address(agency).call{value: vTotal}(
            abi.encodeCall(Agency.createAgency, (Agency.AgencyParams(alice, address(0), address(0), ""), victim))
        );
        uint256 victimGas = g0 - gasleft();
        assertFalse(ok, "victim reverts ContentRootAlreadyMinted");

        emit log_named_uint("attacker gas", attackerGas);
        emit log_named_uint("attacker Agency fee, wei @3 gwei", sTotal);
        emit log_named_uint("victim gas burned", victimGas);
        emit log_named_uint("grief ratio x100 (victim gas / attacker gas)", victimGas * 100 / attackerGas);
        // v4.4.0: the attacker's own call now also writes the day's counter, so the ratio measured here fell from
        // just over 20x to 19.7x. The finding stands in this fixture (caps wide open). At launch the seat cap (10)
        // bounds a batch, so the most a squat can burn is nine mints: test/Agency_launch.t.sol.
        assertGt(victimGas, attackerGas * 15, "B6: >15x");

        // at gas price 0 the attacker's fee is zero
        vm.txGasPrice(0);
        Agency.AgentSpec[] memory sq2 = new Agency.AgentSpec[](1);
        sq2[0] = victim[48];
        vm.prank(mallory);
        agency.createAgency{value: 0}(Agency.AgencyParams(mallory, address(0), address(0), ""), sq2);
    }

    /* ═══ B7 · gas price 0 makes the Agency a free state-growth faucet ═ */

    /// N-6 records the zero quote. What it enables, measured: one zero-fee transaction writes 50 agents and
    /// one parent, every one a permanent ERC-721 with storage, plus a label of any length (no cap on label).
    /// Possible where the effective gas price is 0: a builder's own bundle, a private/permissioned chain,
    /// or any chain with a zero base fee.
    function test_B7_ZeroGasPriceMintsFiftyAgentsForNothing() public {
        vm.txGasPrice(0);
        (,,, uint256 total) = agency.quote(50, address(0));
        assertEq(total, 0);
        vm.prank(mallory);
        uint256 g0 = gasleft();
        (uint256 aId,) = agency.createAgency{value: 0}(
            Agency.AgencyParams(mallory, address(0), address(0), _str(64, "x")), _specs(50) // label capped since 2026-11-28
        );
        uint256 used = g0 - gasleft();
        assertEq(agency.agentsOf(aId).length, 50);
        assertEq(bankon.balance, 0, "B7: the fee recipient got nothing");
        emit log_named_uint("gas of state written for 0 wei of fee", used);
    }
}
