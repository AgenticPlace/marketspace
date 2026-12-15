// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * MASTERMIND — the coin of the MASTERMIND lineage, bound to its agent, and able to orchestrate.
 *
 *   Professor Codephreak → AUTOMINDx → MASTERMIND
 *
 * THE COIN. MIND (name "MASTER", symbol "MIND", 18 decimals). The amount is the one the MASTERMIND MINT NFT already
 * declared — MINDZ token 2 (Polygon ERC-1155 0x100dfb2c8cbc9b4a18fe8d7eb2bf4277d187939e): trait 221200200 → MINT,
 * "the total supply at launch is 221,200,200 MASTERMIND", and 2 2 1 2 0 0 2 0 0 struck on the coin's rim. It is minted
 * once, at construction, to the overlord. There is no mint function: the supply is fixed forever.
 *
 * THE AGENT (iNFT integration). The contract can be bound to a MASTERMIND agent: an ERC-7857 iNFT (the DeltaVerse
 * iNFT_7857, suite E3). Once bound, the CONTROLLER is whoever owns that iNFT — authority travels with the agent, so
 * handing over the iNFT (its sealed-key transfer) hands over the mind. Unbound, the overlord is the controller. If the
 * agent is burnt, unreadable, or held by this contract itself, control falls back to the overlord (never to no one).
 *
 * ORCHESTRATION. The contract runs CAMPAIGNS: an ordered, atomic list of calls (target, value, data) executed from the
 * contract. Who may run one, and with what reach:
 *   · the CONTROLLER — anything: any target, the contract's own ETH, MIND and tokens.
 *   · an EXECUTOR with a live iNFT usage grant from the agent's CURRENT owner:
 *       ORCHESTRATE           (1 << 8)  call only the (target, function) pairs the current controller has allowed
 *                                       with allowExecutorCall; may not spend the contract's ETH beyond what it
 *                                       sends in, may not target this contract, and may never call the standard
 *                                       asset-moving functions (ERC-20/721/1155 transfer, approve and friends),
 *                                       allowed or not. An allowlist, not a denylist: no list of selectors can name
 *                                       every function that moves value (ERC-4626 redeem, WETH withdraw, …);
 *       ORCHESTRATE_TREASURY  (1 << 9)  together with ORCHESTRATE: the controller's full reach, treasury included.
 * Every campaign is numbered and logged step by step; if any step reverts, the whole campaign reverts with that reason.
 * Plain `call` only — never delegatecall — and nothing re-enters while a campaign runs.
 *
 * PRODUCTION NOTES. Pinned solc 0.8.24, EVM target `paris` (no PUSH0/MCOPY), so the same init code — and, through
 * CREATE2, the same address — runs on every chain of the rail. The overlord is an explicit constructor argument (a
 * CREATE2 factory is msg.sender at construction and must never receive the mint). The overlord hands over in two steps,
 * and never to this contract itself (that would make the contract its own controller: no one could act again).
 *
 * Self-contained, zero imports (the iNFT is read through the minimal interface below). (c) 2026 PYTHAI / BANKON — MIT
 */

/// the slice of ERC-721 / ERC-7857 (DeltaVerse iNFT_7857) the mind reads
interface IAgentNFT {
    struct UsageGrant { uint256 permissions; uint64 expiresAt; address grantor; }
    function ownerOf(uint256 tokenId) external view returns (address);
    function getUsageGrant(uint256 tokenId, address executor) external view returns (UsageGrant memory);
}

contract MasterMind {
    /* ── the coin ─────────────────────────────────────────────────────────── */
    string public constant name = "MASTER";
    string public constant symbol = "MIND";
    uint8  public constant decimals = 18;
    uint256 public constant MINT = 221_200_200;                       // the number on the MASTERMIND MINT NFT
    uint256 public constant TOTAL_SUPPLY = MINT * 10 ** 18;
    string public constant LINEAGE = "Professor Codephreak -> AUTOMINDx -> MASTERMIND";
    string public constant MINT_NFT = "polygon:0x100dfb2c8cbc9b4a18fe8d7eb2bf4277d187939e#2 (MASTERMIND MINT, trait 221200200 MINT)";
    string public constant COIN_IMAGE = "ipfs://bafybeihytnitemr5o4mkik2jcw5gi4zeajge3afw6tjs3ilklsosq5vviy/2";

    uint256 public immutable totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    /* ── the mind ─────────────────────────────────────────────────────────── */
    /// iNFT usage-grant bits read by this contract (iNFT permissions are a bitmap each consumer interprets)
    uint256 public constant ORCHESTRATE = 1 << 8;
    uint256 public constant ORCHESTRATE_TREASURY = 1 << 9;
    uint256 public constant MAX_STEPS = 32;

    address public overlord;          // receives the mint; controls the mind while no agent is bound
    address public pendingOverlord;   // proposed by the overlord, takes over on acceptOverlord()
    address public agentNFT;          // the iNFT contract (ERC-7857)
    uint256 public agentId;           // the MASTERMIND agent's token id
    bool    public agentBound;
    uint256 public campaigns;         // campaigns run so far (the next id is campaigns + 1)
    /// controller => target => selector => a plain ORCHESTRATE executor may make this call. Keyed by the controller
    /// that allowed it, so a list never outlives a change of hands (as a grant from a previous owner does not count).
    /// Selector 0x00000000 stands for a call with empty calldata (a plain ETH send to the target).
    mapping(address => mapping(address => mapping(bytes4 => bool))) internal _executorCall;
    uint256 private _entered = 1;

    struct Call { address target; uint256 value; bytes data; }

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event OverlordProposed(address indexed overlord, address indexed pending);
    event OverlordTransferred(address indexed from, address indexed to);
    event AgentBound(address indexed agentNFT, uint256 indexed agentId, address indexed controller);
    event AgentUnbound(address indexed agentNFT, uint256 indexed agentId);
    event CampaignRun(uint256 indexed id, bytes32 indexed plan, address indexed by, uint256 steps);
    event Step(uint256 indexed id, uint256 index, address indexed target, uint256 value);
    event Received(address indexed from, uint256 value);
    event Sent(address indexed to, uint256 value);
    event TokenSent(address indexed token, address indexed to, uint256 value);
    event ExecutorCallSet(address indexed controller, address indexed target, bytes4 indexed selector, bool allowed);

    error NotTheMind(address caller);
    error BadCampaign(string why);
    error StepFailed(uint256 index, bytes reason);
    error ExecutorLimit(uint256 index, string why);

    constructor(address overlord_, address agentNFT_) {
        require(overlord_ != address(0), "MIND:overlord required");   // never msg.sender: under CREATE2 that is the factory
        overlord = overlord_;
        agentNFT = agentNFT_;                                           // may be zero: set when an agent is bound
        totalSupply = TOTAL_SUPPLY;
        balanceOf[overlord_] = TOTAL_SUPPLY;                            // the whole mint, once
        emit Transfer(address(0), overlord_, TOTAL_SUPPLY);
    }

    modifier onlyController() { if (msg.sender != controller()) revert NotTheMind(msg.sender); _; }
    modifier nonReentrant() { if (_entered != 1) revert BadCampaign("re-entry"); _entered = 2; _; _entered = 1; }

    /* ── ERC-20 ───────────────────────────────────────────────────────────── */
    function transfer(address to, uint256 value) external returns (bool) { return _transfer(msg.sender, to, value); }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 a = allowance[from][msg.sender];
        require(a >= value, "MIND:allowance");
        if (a != type(uint256).max) allowance[from][msg.sender] = a - value;
        return _transfer(from, to, value);
    }

    function _transfer(address from, address to, uint256 value) internal returns (bool) {
        require(to != address(0), "MIND:zero to");
        uint256 b = balanceOf[from];
        require(b >= value, "MIND:balance");
        unchecked { balanceOf[from] = b - value; balanceOf[to] += value; }   // supply conserved → no overflow
        emit Transfer(from, to, value);
        return true;
    }

    /* ── the agent ────────────────────────────────────────────────────────── */
    /// who holds the mind: the bound agent's owner, else the overlord. A burnt or unreadable agent, a malformed
    /// answer, or the agent held by this contract itself all fall back to the overlord, so control is never lost.
    function controller() public view returns (address) {
        if (!agentBound) return overlord;
        (bool ok, bytes memory ret) = agentNFT.staticcall(abi.encodeWithSelector(IAgentNFT.ownerOf.selector, agentId));
        if (!ok || ret.length < 32) return overlord;
        uint256 word = abi.decode(ret, (uint256));
        if (word >> 160 != 0) return overlord;                         // not an address
        address o = address(uint160(word));
        return (o == address(0) || o == address(this)) ? overlord : o;
    }

    /// Bind the MASTERMIND agent (an existing iNFT). From now on its owner controls the mind.
    function bindAgent(address agentNFT_, uint256 agentId_) external onlyController {
        address nft = agentNFT_ == address(0) ? agentNFT : agentNFT_;
        require(nft != address(0) && nft.code.length > 0, "MIND:no iNFT contract");
        address o = IAgentNFT(nft).ownerOf(agentId_);                   // reverts if the agent does not exist
        require(o != address(0), "MIND:no such agent");
        require(o != address(this), "MIND:agent held by the mind");
        agentNFT = nft; agentId = agentId_; agentBound = true;
        emit AgentBound(nft, agentId_, o);
    }

    /// Release the agent; the overlord controls the mind again.
    function unbindAgent() external onlyController {
        emit AgentUnbound(agentNFT, agentId);
        agentBound = false;
    }

    /// Step 1 of handing the overlord role on: propose. Step 2 is acceptOverlord() from the proposed address, so a
    /// mistyped address can never take the role. Proposing address(0) cancels a pending proposal.
    function transferOverlord(address to) external {
        require(msg.sender == overlord, "MIND:only overlord");
        require(to != address(this), "MIND:the mind cannot be its own overlord");   // it could never act again
        pendingOverlord = to;
        emit OverlordProposed(msg.sender, to);
    }

    function acceptOverlord() external {
        address p = pendingOverlord;
        require(p != address(0) && msg.sender == p, "MIND:not the pending overlord");
        emit OverlordTransferred(overlord, p);
        overlord = p;
        pendingOverlord = address(0);
    }

    /// Allow (or revoke) one call a plain ORCHESTRATE executor may make: `selector` on `target`. Never this contract,
    /// and never a standard asset-moving selector (those need ORCHESTRATE_TREASURY whatever this list says).
    function allowExecutorCall(address target, bytes4 selector, bool allowed) external onlyController {
        require(target != address(0) && target != address(this), "MIND:bad target");
        require(!_assetMoving(selector), "MIND:asset-moving call needs ORCHESTRATE_TREASURY");
        _executorCall[msg.sender][target][selector] = allowed;
        emit ExecutorCallSet(msg.sender, target, selector, allowed);
    }

    /// May a plain ORCHESTRATE executor call `selector` on `target` under the current controller?
    function executorMayCall(address target, bytes4 selector) public view returns (bool) {
        return _executorCall[controller()][target][selector];
    }

    /// The live iNFT permission bits `who` holds from the agent's current owner (0 = none, expired, or stale).
    function grantOf(address who) public view returns (uint256) {
        if (!agentBound) return 0;
        (bool ok, bytes memory ret) = agentNFT.staticcall(abi.encodeWithSelector(IAgentNFT.getUsageGrant.selector, agentId, who));
        if (!ok || ret.length < 96) return 0;
        (uint256 perms, uint256 exp, uint256 grantor) = abi.decode(ret, (uint256, uint256, uint256));
        if (exp == 0 || exp > type(uint64).max || exp < block.timestamp) return 0;
        if (grantor >> 160 != 0 || address(uint160(grantor)) != controller()) return 0;
        return perms;
    }

    /// May `who` run a campaign? The controller, or an executor with a live ORCHESTRATE grant from the agent's owner.
    function canOrchestrate(address who) public view returns (bool) {
        return who == controller() || (grantOf(who) & ORCHESTRATE) != 0;
    }

    /* ── orchestration ────────────────────────────────────────────────────── */
    /// Run a campaign: every step in order, all or nothing. `plan` names it (e.g. keccak256 of the off-chain plan).
    function orchestrate(Call[] calldata calls, bytes32 plan) external payable nonReentrant returns (bytes[] memory results) {
        bool full = msg.sender == controller();
        if (!full) {
            uint256 g = grantOf(msg.sender);
            if ((g & ORCHESTRATE) == 0) revert NotTheMind(msg.sender);
            full = (g & ORCHESTRATE_TREASURY) != 0;
        }
        uint256 n = calls.length;
        if (n == 0 || n > MAX_STEPS) revert BadCampaign("1 to 32 steps");
        uint256 floor = address(this).balance - msg.value;              // the treasury's ETH before this campaign
        uint256 id = ++campaigns;
        results = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            Call calldata s = calls[i];
            if (s.target == address(0)) revert BadCampaign("zero target");
            if (!full) _executorMayCall(i, s);
            (bool ok, bytes memory ret) = s.target.call{ value: s.value }(s.data);
            if (!ok) revert StepFailed(i, ret);
            results[i] = ret;
            emit Step(id, i, s.target, s.value);
        }
        if (!full && address(this).balance < floor) revert ExecutorLimit(n, "spent the treasury's ETH");
        emit CampaignRun(id, plan, msg.sender, n);
    }

    /// A plain executor's step: not the mind, never a standard asset-moving call, and only an allowed (target, selector).
    function _executorMayCall(uint256 i, Call calldata s) internal view {
        if (s.target == address(this)) revert ExecutorLimit(i, "may not target the mind");
        bytes4 sel;
        if (s.data.length >= 4) sel = bytes4(s.data[:4]);
        else if (s.data.length != 0) revert ExecutorLimit(i, "malformed calldata");
        if (_assetMoving(sel)) revert ExecutorLimit(i, "asset-moving call needs ORCHESTRATE_TREASURY");
        if (!executorMayCall(s.target, sel)) revert ExecutorLimit(i, "call not allowed by the controller");
    }

    /// The standard asset-moving selectors: a plain executor may never make these, even if allowed.
    function _assetMoving(bytes4 sel) internal pure returns (bool) {
        return sel == 0xa9059cbb    // transfer(address,uint256)
         || sel == 0x23b872dd    // transferFrom(address,address,uint256)
         || sel == 0x095ea7b3    // approve(address,uint256)
         || sel == 0x39509351    // increaseAllowance(address,uint256)
         || sel == 0xa22cb465    // setApprovalForAll(address,bool)
         || sel == 0x42842e0e    // safeTransferFrom(address,address,uint256)
         || sel == 0xb88d4fde    // safeTransferFrom(address,address,uint256,bytes)
         || sel == 0xf242432a    // safeTransferFrom(address,address,uint256,uint256,bytes) — ERC-1155
         || sel == 0x2eb2c2d6    // safeBatchTransferFrom(...) — ERC-1155
         || sel == 0x9bd9bbc6    // send(address,uint256,bytes) — ERC-777
         || sel == 0x4000aea0;   // transferAndCall(address,uint256,bytes) — ERC-677
    }

    /* ── treasury ─────────────────────────────────────────────────────────── */
    receive() external payable { emit Received(msg.sender, msg.value); }

    function sendValue(address payable to, uint256 value) external onlyController nonReentrant {
        require(to != address(0), "MIND:zero to");
        (bool ok, ) = to.call{ value: value }("");
        require(ok, "MIND:send failed");
        emit Sent(to, value);
    }

    /// Send any ERC-20 the contract holds (including MIND). Raw selector; tolerates no-return tokens.
    function sendToken(address token, address to, uint256 value) external onlyController nonReentrant {
        require(to != address(0), "MIND:zero to");
        require(token.code.length > 0, "MIND:not a token");
        (bool ok, bytes memory ret) = token.call(abi.encodeWithSelector(0xa9059cbb, to, value));
        require(ok && (ret.length == 0 || (ret.length >= 32 && abi.decode(ret, (bool)))), "MIND:token send failed");
        emit TokenSent(token, to, value);
    }

    /* ── receiving NFTs (the treasury may hold ERC-721 / ERC-1155) ──────────── */
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return 0x150b7a02; }
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) { return 0xf23a6e61; }
    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external pure returns (bytes4) { return 0xbc197c81; }
    function supportsInterface(bytes4 id) external pure returns (bool) {
        return id == 0x01ffc9a7     // ERC-165
            || id == 0x150b7a02     // ERC721TokenReceiver
            || id == 0x4e2312e0;    // ERC1155TokenReceiver
    }
}
