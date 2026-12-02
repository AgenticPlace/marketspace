// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Hostile audit, angle A — PROBES THAT FOUND NOTHING. Each one attempts an attack and asserts the safe
// behaviour, so it fails loudly if a later change opens the door.

import {A_Base} from "./A_Base.t.sol";
import {iNFT_7857} from "../../src/iNFT_7857.sol";
import {Agency} from "../../src/Agency.sol";
import {THOT_v1} from "../../src/THOT_v1.sol";
import {IIdentityAdapter} from "../../src/interfaces/IIdentityAdapter.sol";

/// Receives a clone (or a mint) and, inside onERC721Received, tries every way to move the new token.
contract CallbackMover {
    iNFT_7857 public immutable nft;
    bool public sawOpenFlag;
    bool public sawZeroHash;
    uint256 public moved;      // successes; must stay 0
    uint256 public attempts;

    constructor(iNFT_7857 n) {
        nft = n;
    }

    function onERC721Received(address, address, uint256 id, bytes calldata) external returns (bytes4) {
        if (msg.sender != address(nft)) return this.onERC721Received.selector;
        sawOpenFlag = nft.openMint(id);
        sawZeroHash = nft.getPayload(id).sealedKeyHash == bytes32(0);
        attempts++;
        try nft.transferFrom(address(this), address(0xBEEF01), id) { moved++; } catch {}
        attempts++;
        try nft.safeTransferFrom(address(this), address(0xBEEF01), id) { moved++; } catch {}
        attempts++;
        try nft.transferWithSealedKey(address(this), address(0xBEEF01), id, "k", "") { moved++; } catch {}
        attempts++;
        try nft.payRoyalty(id, 0) { moved++; } catch {}
        attempts++;
        try nft.cloneAgent(id, address(0xBEEF01), "k", "") { moved++; } catch {}
        return this.onERC721Received.selector;
    }
}

/// An identity adapter that reverts, burns gas, returns a bomb, or re-enters createAgency.
contract HostileAdapter is IIdentityAdapter {
    uint8 public mode; // 0 revert · 1 reenter · 2 return bomb · 3 burn gas
    Agency public agency;
    bool public reentryBlocked;

    function set(uint8 m, Agency a) external {
        mode = m;
        agency = a;
    }

    function attach(uint256, address, bytes calldata) external payable returns (bytes32) {
        if (mode == 0) revert("no");
        if (mode == 1) {
            Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
            Agency.AgencyParams memory p;
            try agency.createAgency(p, specs) {} catch { reentryBlocked = true; }
            return bytes32(uint256(1));
        }
        if (mode == 2) {
            assembly {
                return(0, 100000)
            }
        }
        uint256 x;
        for (uint256 i = 0; i < 1e9; i++) x += i;
        return bytes32(x);
    }

    function quote(uint256) external pure returns (uint256) {
        return 0;
    }

    function adapterKind() external pure returns (string memory) {
        return "hostile";
    }

    receive() external payable {}
}

/// A royalty receiver that rejects ETH, and re-enters withdrawRoyalty when it does accept.
contract HostileReceiver {
    iNFT_7857 public immutable nft;
    bool public reject = true;
    uint256 public reentries;

    constructor(iNFT_7857 n) {
        nft = n;
    }

    function setReject(bool r) external {
        reject = r;
    }

    function withdraw() external {
        nft.withdrawRoyalty(payable(address(this)));
    }

    receive() external payable {
        if (reject) revert("no eth");
        if (reentries == 0) {
            reentries++;
            try nft.withdrawRoyalty(payable(address(this))) {} catch {}
        }
    }
}

contract ForceSend {
    constructor(address payable to) payable {
        selfdestruct(to);
    }
}

contract A_ProbesTest is A_Base {
    /* ── malicious contracts in callback slots ─────────────────────── */

    /// A clone of a soulbound, royalty-enforced parent delivered to a hostile contract: inside its callback
    /// the child is not yet marked soulbound (the bond is written after _safeMint), but every way to move it
    /// fails: the gate refuses a sealed token, and the sealed-key doors and payRoyalty are nonReentrant.
    function test_A_probe_CloneCallbackCannotMoveTheChild() public {
        vm.prank(minter);
        uint256 id = nft.mintAgentWithRoyalty(
            alice, ROOT_A, "0g://t", bytes32(0), 768, 1, SKEY, "", iNFT_7857.RoyaltyTerms(royaltyTo, 0.01 ether, 0)
        );
        // Since 2026-11-28 (audit A5) a soulbound parent clones only to its holder, so the parent stays unbound:
        // the child is born royalty-locked, which is what the callback must not get around.
        CallbackMover m = new CallbackMover(nft);
        bytes memory k = "m-key";
        bytes memory cs = _sigClone(id, address(m), k);
        vm.prank(alice);
        uint256 child = nft.cloneAgent{value: 0.01 ether}(id, address(m), k, cs);
        assertEq(m.attempts(), 5);
        assertEq(m.moved(), 0, "nothing moved from inside the callback");
        assertEq(nft.ownerOf(child), address(m));
        assertTrue(nft.locked(child), "royalty-locked once the clone completes");
    }

    /// Read-only reentrancy on mintOpenAgent: inside the recipient's callback, openMint is still false and
    /// sealedKeyHash is zero (the flag is written after _safeMint). A third-party reader called from that
    /// callback sees a "sealed token with no key". The token itself still cannot be moved in that window.
    function test_A_probe_OpenMintCallbackSeesFlagUnsetButCannotMove() public {
        CallbackMover m = new CallbackMover(nft);
        vm.prank(minter);
        uint256 id = nft.mintOpenAgent(address(m), ROOT_A, "0g://t", bytes32(0), 768, 1, "");
        assertFalse(m.sawOpenFlag(), "recorded: openMint is false during the mint callback");
        assertTrue(m.sawZeroHash());
        assertEq(m.moved(), 0, "but nothing moved");
        assertTrue(nft.openMint(id));
    }

    /// A hostile identity adapter can only hurt the caller who chose it: revert and return-bomb are caught
    /// (idRef 0), and re-entering createAgency is blocked by the guard.
    function test_A_probe_HostileIdentityAdapterCannotBreakTheAgency() public {
        HostileAdapter ad = new HostileAdapter();
        for (uint8 mode = 0; mode < 3; mode++) {
            ad.set(mode, agency);
            Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
            specs[0] = _spec(keccak256(abi.encode("ad", mode, 0)));
            specs[1] = _spec(keccak256(abi.encode("ad", mode, 1)));
            Agency.AgencyParams memory p;
            p.identity = address(ad);
            (,,, uint256 total) = agency.quote(2, address(ad));
            vm.prank(mallory);
            (uint256 aid,) = agency.createAgency{value: total}(p, specs);
            assertEq(agency.ownerOf(aid), mallory);
        }
        assertTrue(ad.reentryBlocked(), "re-entry into createAgency refused");
    }

    /// A royalty receiver that rejects ETH cannot block a sale (pull payment), and one that re-enters
    /// withdrawRoyalty is paid exactly once.
    function test_A_probe_HostileRoyaltyReceiverCannotBlockOrDoubleWithdraw() public {
        HostileReceiver r = new HostileReceiver(nft);
        vm.prank(minter);
        uint256 id = nft.mintOpenAgentWithRoyalty(
            alice, ROOT_A, "0g://t", bytes32(0), 768, 1, "", iNFT_7857.RoyaltyTerms(address(r), 1 ether, 0)
        );
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id); // the sale is not blocked by a rejecting receiver
        assertEq(nft.ownerOf(id), bob);

        vm.expectRevert(iNFT_7857.EthTransferFailed.selector);
        r.withdraw();
        r.setReject(false);
        r.withdraw();
        assertEq(address(r).balance, 1 ether, "paid exactly once");
        assertEq(nft.royaltyBalance(address(r)), 0);
        assertEq(nft.totalRoyaltyHeld(), 0);
    }

    /* ── access: a stranger and a malicious contract against every token-scoped function ─ */

    function test_A_probe_StrangerCannotTouchAnyTokenScopedFunction() public {
        uint256 s = _mintSealed(alice, ROOT_A);
        uint256 o = _mintOpenRoyalty(alice, ROOT_B, 0, 100);
        uint256[2] memory ids = [s, o];
        for (uint256 i = 0; i < 2; i++) {
            uint256 id = ids[i];
            vm.startPrank(mallory);
            vm.expectRevert();
            nft.authorizeUsage(id, mallory, 1, uint64(block.timestamp + 1));
            vm.expectRevert();
            nft.revokeUsage(id, executor);
            vm.expectRevert();
            nft.bindAgentId(id, "x");
            vm.expectRevert();
            nft.offerOnAgenticPlace(id, mallory, 1, true, address(0));
            vm.expectRevert();
            nft.bindBankonVault(id, mallory, bytes32(0));
            vm.expectRevert();
            nft.setTokenURI(id, "x");
            vm.expectRevert();
            nft.burn(id);
            vm.expectRevert();
            nft.bind(id);
            vm.expectRevert();
            nft.payRoyalty(id, 0);
            vm.expectRevert();
            nft.transferFrom(alice, mallory, id);
            vm.expectRevert();
            nft.cloneAgent(id, mallory, "k", "");
            vm.expectRevert();
            nft.transferWithSealedKey(alice, mallory, id, "k", "");
            vm.stopPrank();
        }
        // Privileged entry points as well.
        vm.startPrank(mallory);
        vm.expectRevert();
        nft.mintOpenAgent(mallory, bytes32(uint256(9)), "u", bytes32(0), 768, 1, "");
        vm.expectRevert();
        nft.setOracle(mallory);
        vm.expectRevert();
        nft.sweepEth(0);
        vm.expectRevert();
        nft.attachThotRoot(s, THOT_ROOT);
        vm.expectRevert();
        agency.setFeeRecipient(mallory);
        vm.stopPrank();
    }

    /// A stranger cannot release from, or freeze, someone else's agency; an agent gifted into the Agency
    /// from outside is trapped, never claimable by the gifter or anyone else.
    function test_A_probe_AgencyCrossOwnerAndGiftedTokens() public {
        (uint256 aid, uint256[] memory ids) = _agency(alice, 2, 7);
        (uint256 mid,) = _agency(mallory, 1, 8);
        vm.startPrank(mallory);
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, aid));
        agency.releaseAgent(aid, ids[0]);
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, mid));
        agency.releaseAgent(mid, ids[0]); // alice's agent through mallory's agency
        vm.stopPrank();

        uint256 gift = _mintOpen(mallory, ROOT_A);
        vm.prank(mallory);
        nft.safeTransferFrom(mallory, address(agency), gift);
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, mid));
        agency.releaseAgent(mid, gift);
        assertEq(agency.royaltyAgentsHeld(aid), 0);
    }

    /// The royaltyAgentsHeld counter cannot be double-decremented by sending a released enforced agent back
    /// in and releasing it again: once it re-enters it is DUE, the Agency never pays, and the release reverts
    /// (rolling back the decrement). The returned agent is trapped (self-harm only); the parent stays frozen.
    function test_A_probe_ReturnedRoyaltyAgentCannotDoubleDecrement() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](2);
        specs[0] = _spec(ROOT_A);
        specs[1] = _spec(ROOT_B);
        iNFT_7857.RoyaltyTerms[] memory r = new iNFT_7857.RoyaltyTerms[](2);
        r[0] = iNFT_7857.RoyaltyTerms(royaltyTo, 0, 100); // cheapest possible terms
        r[1] = iNFT_7857.RoyaltyTerms(royaltyTo, 1 ether, 0);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(2, address(0));
        vm.prank(alice);
        (uint256 aid, uint256[] memory ids) = agency.createAgencyWithRoyalty{value: total}(p, specs, r);

        vm.startPrank(alice);
        agency.releaseAgent(aid, ids[0]);
        nft.payRoyalty(ids[0], 0); // costs 0 at declared price 0
        nft.transferFrom(alice, address(agency), ids[0]);
        // Since 2026-11-28 a released agent leaves agencyOfAgent, so the refusal comes first from there.
        vm.expectRevert(abi.encodeWithSelector(Agency.NotAgencyOwner.selector, aid));
        agency.releaseAgent(aid, ids[0]);
        vm.stopPrank();
        assertEq(agency.royaltyAgentsHeld(aid), 1, "still counts the agent that never left");
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyHoldsRoyaltyAgents.selector, aid, 1));
        agency.transferFrom(alice, bob, aid);
    }

    /* ── signatures and nonces ───────────────────────────────────────── */

    /// A clone signature is not bound to the owner, so it must die when the owner changes. It does: every
    /// owner change of a sealed token goes through transferWithSealedKey, which consumes the shared nonce.
    function test_A_probe_CloneSignatureDiesWithASale() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes memory ck = "alice-alt-key";
        bytes memory csig = _sigClone(id, alice, ck); // alice pre-signs a clone to herself
        bytes memory k = "bob-key";
        bytes memory s = _sigTransfer(id, alice, bob, k);
        vm.prank(alice);
        nft.transferWithSealedKey(alice, bob, id, k, s);

        vm.prank(bob); // even the new owner cannot use it
        vm.expectRevert();
        nft.cloneAgent(id, alice, ck, csig);
        vm.prank(alice);
        vm.expectRevert();
        nft.cloneAgent(id, alice, ck, csig);
    }

    /// An approved operator who holds a valid handoff signature cannot redirect it, cannot substitute a
    /// different ciphertext, and cannot use it for a different token sharing the same contentRoot (a clone).
    function test_A_probe_HandoffSignatureCannotBeRedirectedOrReused() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        vm.prank(alice);
        nft.setApprovalForAll(mallory, true);
        bytes memory k = "bob-key";
        bytes memory s = _sigTransfer(id, alice, bob, k);

        vm.startPrank(mallory);
        vm.expectRevert();
        nft.transferWithSealedKey(alice, mallory, id, k, s); // different `to`
        vm.expectRevert();
        nft.transferWithSealedKey(alice, bob, id, "mallory-key", s); // different ciphertext
        vm.stopPrank();

        // Clone shares contentRoot and starts at nonce 0, same as the parent: still refused (tokenId bound).
        bytes memory ck = "c";
        bytes memory cs = _sigClone(id, alice, ck);
        vm.prank(alice);
        uint256 child = nft.cloneAgent(id, alice, ck, cs);
        bytes memory s0 = _sigTransfer(id, alice, bob, k); // parent nonce is now 1
        vm.prank(alice);
        vm.expectRevert();
        nft.transferWithSealedKey(alice, bob, child, k, s0);
    }

    /// Wrong-length and garbage proofs are refused, never treated as dev mode while an oracle is set.
    function test_A_probe_MalformedProofsAreRefused() public {
        uint256 id = _mintSealed(alice, ROOT_A);
        bytes[4] memory bad = [bytes(""), new bytes(64), new bytes(66), new bytes(65)];
        for (uint256 i = 0; i < bad.length; i++) {
            vm.prank(alice);
            vm.expectRevert();
            nft.transferWithSealedKey(alice, bob, id, "k", bad[i]);
        }
        assertEq(nft.oracleNonce(id), 0, "no nonce consumed by a refused proof");
    }

    /* ── roots, squatting, bloat ─────────────────────────────────────── */

    /// Burn-then-remint of a root is refused on every path, including through the permissionless Agency.
    function test_A_probe_BurnedRootCannotBeRemintedViaAgency() public {
        uint256 id = _mintOpen(alice, ROOT_A);
        vm.prank(alice);
        nft.burn(id);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](1);
        specs[0] = _spec(ROOT_A);
        Agency.AgencyParams memory p;
        (,,, uint256 total) = agency.quote(1, address(0));
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.ContentRootAlreadyMinted.selector, ROOT_A));
        agency.createAgency{value: total}(p, specs);
    }

    /// The loop is capped: 51 seats are refused before any mint.
    function test_A_probe_AgencyCapHolds() public {
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](51);
        Agency.AgencyParams memory p;
        vm.prank(mallory);
        vm.expectRevert(abi.encodeWithSelector(Agency.AgencyTooLarge.selector, 51, 50));
        agency.createAgency{value: 1 ether}(p, specs);
    }

    /// Recorded, by design (AUDIT.md: "only fixedWei is a floor that always holds"): with bps-only terms
    /// (fixedWei 0), declaring a price of zero moves the token for nothing. Kept so a change is noticed.
    function test_A_probe_BpsOnlyTermsAreOptionalAtDeclaredZero() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 0, 2500);
        vm.prank(alice);
        nft.payRoyalty{value: 0}(id, 0);
        vm.prank(alice);
        nft.transferFrom(alice, bob, id);
        assertEq(nft.ownerOf(id), bob);
        assertEq(nft.royaltyBalance(royaltyTo), 0);
    }

    /// Forced ETH (selfdestruct) can only add surplus; sweepEth still cannot touch royalties.
    function test_A_probe_ForcedEthCannotBreakRoyaltyAccounting() public {
        uint256 id = _mintOpenRoyalty(alice, ROOT_A, 1 ether, 0);
        vm.prank(alice);
        nft.payRoyalty{value: 1 ether}(id, 0);
        new ForceSend{value: 3 ether}(payable(address(nft)));
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(iNFT_7857.SweepExceedsSurplus.selector, 4 ether, 3 ether));
        nft.sweepEth(4 ether);
        vm.prank(admin);
        nft.sweepEth(3 ether);
        assertEq(address(nft).balance, 1 ether);
    }

    /* ── THOT_v1 ─────────────────────────────────────────────────────── */

    /// Nobody without PILLAR_ROLE can commit; an author contract re-entering commit from its mint callback
    /// is refused for the same reason; a repeat commit with a bogus parent returns the existing id.
    function test_A_probe_THOTCommitIsPillarOnly() public {
        THOT_v1 t = new THOT_v1("THOT", "THOT", admin);
        vm.prank(mallory);
        vm.expectRevert();
        t.commit(mallory, bytes32(uint256(1)), bytes32(uint256(2)), address(0), bytes32(0));

        bytes32 role = t.PILLAR_ROLE();
        vm.prank(admin);
        t.grantRole(role, carol);
        vm.prank(carol);
        uint256 a = t.commit(alice, bytes32(uint256(1)), bytes32(uint256(2)), address(0), bytes32(0));
        vm.prank(carol);
        uint256 b = t.commit(alice, bytes32(uint256(1)), bytes32(uint256(2)), address(0), bytes32(uint256(999)));
        assertEq(a, b);
    }
}
