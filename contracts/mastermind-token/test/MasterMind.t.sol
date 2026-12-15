// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { MasterMind, IAgentNFT } from "../src/mastermind.sol";
import { Create3d } from "./Create3d.sol";

interface Vm {
    function prank(address) external;
    function deal(address, uint256) external;
    function warp(uint256) external;
    function expectRevert(bytes calldata) external;
    function expectRevert() external;
    function etch(address, bytes calldata) external;
}

/// stand-in for the DeltaVerse iNFT_7857: ownerOf + usage grants, stored the same way (grants survive a transfer)
contract AgentNFT {
    mapping(uint256 => address) public owners;
    mapping(uint256 => mapping(address => IAgentNFT.UsageGrant)) internal grants;
    function mint(address to, uint256 id) external { owners[id] = to; }
    function move(uint256 id, address to) external { owners[id] = to; }
    function ownerOf(uint256 id) external view returns (address) { address o = owners[id]; require(o != address(0), "no token"); return o; }
    function grant(uint256 id, address executor, uint256 perms, uint64 exp) external {
        require(msg.sender == owners[id], "not owner"); grants[id][executor] = IAgentNFT.UsageGrant(perms, exp, msg.sender);
    }
    function getUsageGrant(uint256 id, address executor) external view returns (IAgentNFT.UsageGrant memory) { return grants[id][executor]; }
}

/// what a campaign acts on
contract Target {
    uint256[] public seen; uint256 public got;
    MasterMind public mind; MasterMind.Call[] internal back;
    function record(uint256 x) external payable { seen.push(x); got += msg.value; }
    function fail() external pure { revert("target says no"); }
    function count() external view returns (uint256) { return seen.length; }
    function reenter(MasterMind m) external { MasterMind.Call[] memory c = new MasterMind.Call[](1); c[0] = MasterMind.Call(address(this), 0, abi.encodeWithSelector(this.count.selector)); m.orchestrate(c, bytes32(0)); }
}

/// an iNFT whose ownerOf answers garbage (short return data) — must not brick the mind
contract BrokenNFT {
    fallback() external { assembly { mstore(0, 1) return(0, 1) } }
}

/// a DAIO-like holder of the deploy: it calls the create3d factory, so the address is f(factory, this, salt)
contract DaioDeployer {
    function deploy(Create3d f, bytes32 salt, bytes memory code) external returns (address) { return f.deploy(salt, code); }
}

/// an ERC-4626-shaped vault: redeem sends the owner's assets to ANY receiver — a selector no denylist names
contract Vault {
    mapping(address => uint256) public shares;
    function depositFor(address who) external payable { shares[who] += msg.value; }
    function redeem(uint256 s, address receiver, address owner) external returns (uint256) {
        require(msg.sender == owner && shares[owner] >= s, "no"); shares[owner] -= s; payable(receiver).transfer(s); return s;
    }
}

/// a simple ERC-721 sender, to prove the treasury accepts safe transfers
interface IERC721Receiver { function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4); }

contract MasterMindTest {
    Vm constant vm = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address constant OVERLORD = address(0x0B0E);
    address constant ALICE = address(0xA11CE);
    address constant BOB = address(0xB0B);
    address constant EXEC = address(0xE1EC);
    MasterMind t; AgentNFT nft; Target tg;
    uint256 constant AGENT = 7;

    function setUp() public { nft = new AgentNFT(); t = new MasterMind(OVERLORD, address(nft)); tg = new Target(); nft.mint(ALICE, AGENT); }

    function one(address target, uint256 value, bytes memory data) internal pure returns (MasterMind.Call[] memory c) {
        c = new MasterMind.Call[](1); c[0] = MasterMind.Call(target, value, data);
    }

    /* the coin */
    function test_mint_is_the_nft_number_exactly() public view {
        require(t.MINT() == 221_200_200 && t.totalSupply() == 221200200000000000000000000, "supply");
        require(t.balanceOf(OVERLORD) == t.totalSupply() && t.overlord() == OVERLORD, "all to the overlord");
        require(keccak256(bytes(t.name())) == keccak256("MASTER") && keccak256(bytes(t.symbol())) == keccak256("MIND") && t.decimals() == 18, "identity");
    }
    function test_no_way_to_mint_more() public {
        (bool a,) = address(t).call(abi.encodeWithSignature("mint(address,uint256)", ALICE, 1));
        require(!a && t.totalSupply() == 221_200_200 * 1e18, "minted");
    }
    function test_erc20(uint96 amt) public {
        uint256 v = uint256(amt) % (t.totalSupply() + 1);
        vm.prank(OVERLORD); t.transfer(ALICE, v);
        vm.prank(ALICE); t.approve(BOB, v);
        vm.prank(BOB); t.transferFrom(ALICE, BOB, v / 3);
        require(t.balanceOf(OVERLORD) + t.balanceOf(ALICE) + t.balanceOf(BOB) == t.totalSupply(), "conserved");
        vm.prank(ALICE); vm.expectRevert(bytes("MIND:zero to")); t.transfer(address(0), 0);
    }

    /* orchestration while unbound: the overlord is the mind */
    function test_overlord_orchestrates_while_unbound() public {
        vm.deal(OVERLORD, 1 ether);
        vm.prank(OVERLORD);
        bytes[] memory r = t.orchestrate{ value: 3 }(one(address(tg), 3, abi.encodeWithSelector(Target.record.selector, 42)), keccak256("plan-1"));
        require(tg.count() == 1 && tg.seen(0) == 42 && tg.got() == 3 && t.campaigns() == 1 && r.length == 1, "campaign ran");
        vm.prank(ALICE); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, ALICE));
        t.orchestrate(one(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 1)), 0);
    }

    function test_campaign_is_atomic_and_reports_the_failing_step() public {
        MasterMind.Call[] memory c = new MasterMind.Call[](2);
        c[0] = MasterMind.Call(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 1));
        c[1] = MasterMind.Call(address(tg), 0, abi.encodeWithSelector(Target.fail.selector));
        vm.prank(OVERLORD); vm.expectRevert(); t.orchestrate(c, 0);
        require(tg.count() == 0 && t.campaigns() == 0, "nothing stuck");
    }

    function test_campaign_limits() public {
        vm.prank(OVERLORD); vm.expectRevert(abi.encodeWithSelector(MasterMind.BadCampaign.selector, "1 to 32 steps")); t.orchestrate(new MasterMind.Call[](0), 0);
        vm.prank(OVERLORD); vm.expectRevert(abi.encodeWithSelector(MasterMind.BadCampaign.selector, "1 to 32 steps")); t.orchestrate(new MasterMind.Call[](33), 0);
        vm.prank(OVERLORD); vm.expectRevert(abi.encodeWithSelector(MasterMind.BadCampaign.selector, "zero target")); t.orchestrate(one(address(0), 0, ""), 0);
    }

    function test_campaign_moves_the_treasury_mind() public {
        vm.prank(OVERLORD); t.transfer(address(t), 100e18);                              // MIND held by the contract
        vm.prank(OVERLORD); t.orchestrate(one(address(t), 0, abi.encodeWithSelector(MasterMind.transfer.selector, BOB, 60e18)), 0);
        require(t.balanceOf(BOB) == 60e18 && t.balanceOf(address(t)) == 40e18, "treasury moved by campaign");
    }

    /* the agent: binding moves the mind to the iNFT's owner */
    function test_bind_agent_moves_control_with_the_inft() public {
        vm.prank(ALICE); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, ALICE)); t.bindAgent(address(0), AGENT);
        vm.prank(OVERLORD); vm.expectRevert(bytes("no token")); t.bindAgent(address(0), 999);
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        require(t.agentBound() && t.controller() == ALICE, "alice holds the mind");
        vm.prank(OVERLORD); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, OVERLORD));
        t.orchestrate(one(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 1)), 0);
        vm.prank(ALICE); t.orchestrate(one(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 5)), 0);
        nft.move(AGENT, BOB);                                                              // the iNFT is handed over
        require(t.controller() == BOB, "the mind followed the agent");
        vm.prank(ALICE); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, ALICE)); t.sendValue(payable(ALICE), 0);
        vm.prank(BOB); t.unbindAgent();
        require(!t.agentBound() && t.controller() == OVERLORD, "unbound: the overlord again");
    }

    /* executors: a live ORCHESTRATE grant from the CURRENT owner */
    function test_executor_grants() public {
        uint256 ORC = t.ORCHESTRATE();                       // read first: vm.prank applies to the NEXT external call
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        MasterMind.Call[] memory c = one(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 9));
        vm.prank(ALICE); nft.grant(AGENT, EXEC, 1, uint64(block.timestamp + 1 days));     // a grant WITHOUT the bit
        require(!t.canOrchestrate(EXEC), "no bit, no campaign");
        vm.prank(ALICE); nft.grant(AGENT, EXEC, ORC | 1, uint64(block.timestamp + 1 days));
        require(t.canOrchestrate(EXEC), "granted");
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "call not allowed by the controller"));
        t.orchestrate(c, 0);                                                               // the grant alone is not enough…
        vm.prank(ALICE); t.allowExecutorCall(address(tg), Target.record.selector, true);   // …the controller names the call
        vm.prank(EXEC); t.orchestrate(c, 0);
        require(tg.count() == 1, "executor ran a campaign");
        vm.warp(block.timestamp + 2 days);
        require(!t.canOrchestrate(EXEC), "expired");
        vm.prank(ALICE); nft.grant(AGENT, EXEC, ORC, uint64(block.timestamp + 1 days));
        nft.move(AGENT, BOB);                                                              // ALICE's grant is now stale
        require(!t.canOrchestrate(EXEC), "a previous owner's grant does not count");
        vm.prank(BOB); nft.grant(AGENT, EXEC, ORC, uint64(block.timestamp + 1 days));
        require(t.canOrchestrate(EXEC), "the new owner's grant counts");
    }

    function test_no_reentry() public {
        uint256 ORC = t.ORCHESTRATE();
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        vm.prank(ALICE); nft.grant(AGENT, address(tg), ORC, uint64(block.timestamp + 1 days));   // the target may orchestrate…
        vm.prank(ALICE); vm.expectRevert();                                                  // …but not from inside a campaign
        t.orchestrate(one(address(tg), 0, abi.encodeWithSelector(Target.reenter.selector, t)), 0);
        require(t.campaigns() == 0, "nothing ran");
    }

    function test_burnt_agent_falls_back_to_the_overlord() public {
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        nft.move(AGENT, address(0));                                                       // burnt
        require(t.controller() == OVERLORD, "fallback");
    }

    /* treasury */
    function test_treasury_is_the_controllers() public {
        vm.deal(address(this), 1 ether); (bool ok,) = address(t).call{ value: 1 ether }(""); require(ok, "receive");
        vm.prank(ALICE); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, ALICE)); t.sendValue(payable(ALICE), 1);
        vm.prank(OVERLORD); t.sendValue(payable(BOB), 0.25 ether);
        require(BOB.balance == 0.25 ether, "sent");
        vm.prank(OVERLORD); t.transfer(address(t), 5e18);
        vm.prank(OVERLORD); t.sendToken(address(t), ALICE, 5e18);
        require(t.balanceOf(ALICE) == 5e18 && t.totalSupply() == 221_200_200 * 1e18, "token sent, supply fixed");
    }

    /* ── production hardening ───────────────────────────────────────────── */
    function test_overlord_is_required_never_the_deployer() public {
        vm.expectRevert(bytes("MIND:overlord required")); new MasterMind(address(0), address(nft));
    }

    function test_create3d_deploy_held_by_a_daio_mints_to_the_named_overlord() public {
        Create3d f = new Create3d(); DaioDeployer daio = new DaioDeployer();
        bytes32 salt = keccak256("deltaverse.mastermind.v1");
        address predicted = f.addressOf(address(daio), salt);
        address got = daio.deploy(f, salt, abi.encodePacked(type(MasterMind).creationCode, abi.encode(OVERLORD, address(nft))));
        MasterMind m = MasterMind(payable(got));
        require(got == predicted, "address = f(factory, daio, salt)");
        require(m.overlord() == OVERLORD && m.balanceOf(OVERLORD) == m.totalSupply(), "the mint reached the named overlord");
        require(m.balanceOf(address(daio)) == 0 && m.balanceOf(address(f)) == 0, "never the factory or the deployer");
        // a different overlord, same deployer + salt on another chain → the same address (ctor-independent)
        Create3d f2 = new Create3d(); DaioDeployer daio2 = new DaioDeployer();
        require(f2.addressOf(address(daio2), salt) != address(0), "predictable");
    }

    function test_overlord_handover_is_two_step() public {
        vm.prank(ALICE); vm.expectRevert(bytes("MIND:only overlord")); t.transferOverlord(ALICE);
        vm.prank(OVERLORD); t.transferOverlord(BOB);
        require(t.overlord() == OVERLORD && t.pendingOverlord() == BOB, "proposed, not yet moved");
        vm.prank(ALICE); vm.expectRevert(bytes("MIND:not the pending overlord")); t.acceptOverlord();
        vm.prank(BOB); t.acceptOverlord();
        require(t.overlord() == BOB && t.pendingOverlord() == address(0), "accepted");
        vm.prank(BOB); t.transferOverlord(address(0));                       // proposing zero only cancels
        vm.prank(address(0)); vm.expectRevert(bytes("MIND:not the pending overlord")); t.acceptOverlord();
        require(t.overlord() == BOB, "zero can never take the role");
    }

    function test_agent_held_by_the_mind_falls_back_to_the_overlord() public {
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        nft.move(AGENT, address(t));
        require(t.controller() == OVERLORD, "no self-control deadlock");
        nft.mint(address(t), 8);
        vm.prank(OVERLORD); vm.expectRevert(bytes("MIND:agent held by the mind")); t.bindAgent(address(0), 8);
    }

    function test_broken_inft_cannot_brick_control() public {
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        BrokenNFT b = new BrokenNFT();
        vm.etch(address(nft), address(b).code);                               // the iNFT starts answering garbage
        require(t.controller() == OVERLORD && t.grantOf(EXEC) == 0, "fallback, no revert");
        vm.prank(OVERLORD); t.sendValue(payable(BOB), 0);                     // controller-gated calls still work
    }

    function _execSetup(uint256 perms) internal {
        vm.prank(OVERLORD); t.bindAgent(address(0), AGENT);
        vm.prank(ALICE); nft.grant(AGENT, EXEC, perms, uint64(block.timestamp + 1 days));
        vm.deal(address(t), 1 ether);
        vm.prank(OVERLORD); t.transfer(address(t), 100e18);
    }

    function test_plain_executor_cannot_drain_the_treasury() public {
        _execSetup(t.ORCHESTRATE());
        vm.prank(ALICE); t.allowExecutorCall(address(tg), Target.record.selector, true);
        // ETH beyond what it sends in
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 1, "spent the treasury's ETH"));
        t.orchestrate(one(address(tg), 0.5 ether, abi.encodeWithSelector(Target.record.selector, 1)), 0);
        // its own msg.value may be spent, on a call the controller allowed
        vm.deal(EXEC, 1 ether); vm.prank(EXEC);
        t.orchestrate{ value: 0.2 ether }(one(address(tg), 0.2 ether, abi.encodeWithSelector(Target.record.selector, 2)), 0);
        require(tg.got() == 0.2 ether && address(t).balance == 1 ether, "only its own value moved");
        // the mind itself, and asset-moving calls on any token
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "may not target the mind"));
        t.orchestrate(one(address(t), 0, abi.encodeWithSelector(MasterMind.transfer.selector, EXEC, 1)), 0);
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "asset-moving call needs ORCHESTRATE_TREASURY"));
        t.orchestrate(one(address(0xC0FFEE), 0, abi.encodeWithSelector(bytes4(0xa9059cbb), EXEC, 1)), 0);
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "asset-moving call needs ORCHESTRATE_TREASURY"));
        t.orchestrate(one(address(0xC0FFEE), 0, abi.encodeWithSelector(bytes4(0x095ea7b3), EXEC, type(uint256).max)), 0);
        require(t.balanceOf(address(t)) == 100e18, "MIND treasury untouched");
    }

    function test_treasury_executor_has_full_reach() public {
        uint256 bits = t.ORCHESTRATE() | t.ORCHESTRATE_TREASURY();
        _execSetup(bits);
        vm.prank(EXEC); t.orchestrate(one(address(t), 0, abi.encodeWithSelector(MasterMind.transfer.selector, BOB, 40e18)), 0);
        vm.prank(EXEC); t.orchestrate(one(address(tg), 0.3 ether, abi.encodeWithSelector(Target.record.selector, 3)), 0);
        require(t.balanceOf(BOB) == 40e18 && tg.got() == 0.3 ether, "treasury grant = controller reach");
        // the treasury bit alone (without ORCHESTRATE) grants nothing
        uint256 TRE = t.ORCHESTRATE_TREASURY();             // read first: vm.prank applies to the NEXT external call
        vm.prank(ALICE); nft.grant(AGENT, BOB, TRE, uint64(block.timestamp + 1 days));
        vm.prank(BOB); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, BOB));
        t.orchestrate(one(address(tg), 0, abi.encodeWithSelector(Target.record.selector, 4)), 0);
    }

    function test_treasury_accepts_nfts_and_reports_erc165() public {
        require(IERC721Receiver(address(t)).onERC721Received(address(this), ALICE, 1, "") == 0x150b7a02, "721");
        require(t.onERC1155Received(address(this), ALICE, 1, 1, "") == 0xf23a6e61, "1155");
        require(t.supportsInterface(0x01ffc9a7) && t.supportsInterface(0x150b7a02) && t.supportsInterface(0x4e2312e0) && !t.supportsInterface(0xffffffff), "165");
    }

    function test_send_token_rejects_a_non_contract() public {
        vm.prank(OVERLORD); vm.expectRevert(bytes("MIND:not a token")); t.sendToken(address(0xBEEF), ALICE, 1);
    }

    /* audit 2026-11-30 */
    function test_the_mind_cannot_become_its_own_overlord() public {
        vm.prank(OVERLORD); vm.expectRevert(bytes("MIND:the mind cannot be its own overlord")); t.transferOverlord(address(t));
        // the route the old code allowed: propose self, then accept from inside a campaign
        vm.prank(OVERLORD); vm.expectRevert(abi.encodeWithSelector(MasterMind.StepFailed.selector, 0,
            abi.encodeWithSignature("Error(string)", "MIND:not the pending overlord")));
        t.orchestrate(one(address(t), 0, abi.encodeWithSelector(MasterMind.acceptOverlord.selector)), 0);
        require(t.overlord() == OVERLORD, "control kept");
    }

    function test_plain_executor_cannot_redeem_a_vault_position() public {
        _execSetup(t.ORCHESTRATE());
        Vault v = new Vault(); vm.deal(address(this), 5 ether); v.depositFor{ value: 5 ether }(address(t));
        MasterMind.Call[] memory c = one(address(v), 0, abi.encodeWithSelector(Vault.redeem.selector, 5 ether, EXEC, address(t)));
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "call not allowed by the controller"));
        t.orchestrate(c, 0);
        require(v.shares(address(t)) == 5 ether && EXEC.balance == 0, "position untouched");
        // the treasury bit still has the controller's reach
        uint256 bits = t.ORCHESTRATE() | t.ORCHESTRATE_TREASURY();
        vm.prank(ALICE); nft.grant(AGENT, EXEC, bits, uint64(block.timestamp + 1 days));
        vm.prank(EXEC); t.orchestrate(c, 0);
        require(EXEC.balance == 5 ether, "treasury grant may redeem");
    }

    function test_executor_allowlist_rules() public {
        _execSetup(t.ORCHESTRATE());
        vm.prank(BOB); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, BOB));
        t.allowExecutorCall(address(tg), Target.record.selector, true);                    // only the controller
        vm.prank(ALICE); vm.expectRevert(bytes("MIND:bad target")); t.allowExecutorCall(address(t), Target.record.selector, true);
        vm.prank(ALICE); vm.expectRevert(bytes("MIND:asset-moving call needs ORCHESTRATE_TREASURY"));
        t.allowExecutorCall(address(0xC0FFEE), bytes4(0xa9059cbb), true);                  // transfer can never be allowed
        // empty calldata is selector 0: a plain ETH send must be allowed too
        vm.deal(EXEC, 1 ether);
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "call not allowed by the controller"));
        t.orchestrate{ value: 1 }(one(BOB, 1, ""), 0);
        vm.prank(EXEC); vm.expectRevert(abi.encodeWithSelector(MasterMind.ExecutorLimit.selector, 0, "malformed calldata"));
        t.orchestrate(one(address(tg), 0, hex"0102"), 0);
        vm.prank(ALICE); t.allowExecutorCall(BOB, bytes4(0), true);
        vm.prank(EXEC); t.orchestrate{ value: 1 }(one(BOB, 1, ""), 0);
        // a list never outlives a change of hands
        vm.prank(ALICE); t.allowExecutorCall(address(tg), Target.record.selector, true);
        require(t.executorMayCall(address(tg), Target.record.selector), "allowed under ALICE");
        nft.move(AGENT, BOB);
        require(!t.executorMayCall(address(tg), Target.record.selector), "BOB starts from an empty list");
        vm.prank(ALICE); vm.expectRevert(abi.encodeWithSelector(MasterMind.NotTheMind.selector, ALICE));
        t.allowExecutorCall(address(tg), Target.record.selector, false);                   // ALICE no longer controls
    }
}
