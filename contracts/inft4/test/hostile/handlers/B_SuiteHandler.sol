// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {CommonBase} from "forge-std/Base.sol";
import {StdCheats} from "forge-std/StdCheats.sol";
import {StdUtils} from "forge-std/StdUtils.sol";

import {iNFT_7857} from "../../../src/iNFT_7857.sol";
import {Agency} from "../../../src/Agency.sol";
import {THOT_v1} from "../../../src/THOT_v1.sol";

/// Sends its whole balance to `target` from its constructor. Under Cancun (EIP-6780) the account is not
/// destroyed, but the balance still moves, and no code at the target runs: the only way to push ETH into
/// a contract that has no receive().
contract B_ForceFeeder {
    constructor(address payable target) payable {
        selfdestruct(target);
    }
}

/// A well-behaved paid identity adapter: quotes 1,000 wei a seat and accepts the payment.
contract B_PaidAdapter {
    uint256 public attached;

    function attach(uint256 tokenId, address, bytes calldata) external payable returns (bytes32) {
        attached++;
        return keccak256(abi.encode(tokenId));
    }

    function quote(uint256 count) external pure returns (uint256) {
        return count * 1000;
    }

    function adapterKind() external pure returns (string memory) {
        return "B-paid";
    }

    receive() external payable {}
}

/// @title  B_SuiteHandler — angle B, every actor of the suite against one deployment
/// @notice One handler drives iNFT_7857, Agency and THOT_v1 together. Every action bounds its inputs to
///         something that can succeed sometimes and fail sometimes; reverts are allowed
///         (fail_on_revert = false) and swallowed with try/catch so the ghost ledger only records what
///         the chain actually did. Anything the handler can check on the spot and that must never
///         happen sets a `bad_*` flag the invariants read.
contract B_SuiteHandler is CommonBase, StdCheats, StdUtils {
    iNFT_7857 public nft;
    Agency public agency;
    THOT_v1 public thot;
    B_PaidAdapter public adapter;

    uint256 internal oraclePk;
    address public minter;
    address public treasurer;
    address public treasury;
    address public bankon;
    address public royaltyTo;
    address public pillar;

    address[] public actors;
    address[] public executors;

    /* ── ghost: iNFT tokens ───────────────────────────────────────── */
    uint256[] public ids;
    mapping(uint256 => bool) public burned;
    uint256 public burnedCount;
    mapping(uint256 => uint256) public ownerChanges; // count of real owner changes (from != to)
    mapping(uint256 => bytes32) public rootOf;      // contentRoot at mint, must never change
    mapping(bytes32 => uint256) public rootCount;   // ids ever minted with this contentRoot (clones share)
    uint256 public lastId;

    /* ── ghost: usage grants ──────────────────────────────────────── */
    struct GrantRec {
        uint256 id;
        address exec;
    }
    GrantRec[] public grantRecs;
    mapping(uint256 => mapping(address => uint256)) public grantEpoch; // ownerChanges at grant time
    mapping(uint256 => mapping(address => bool)) public grantLive;     // handler-side: granted, not revoked
    mapping(uint256 => mapping(address => address)) public grantOwnerGhost; // owner when granted

    /* ── ghost: ETH ───────────────────────────────────────────────── */
    uint256 public ghostAgencyFeeOut;     // what feeRecipient must have received
    uint256 public ghostIdentityOut;      // what the adapter must have received
    uint256 public ghostForcedAgency;     // force-fed into Agency
    uint256 public ghostForcedNft;        // force-fed or sent plainly into the iNFT
    uint256 public ghostRoyaltyIn;        // payRoyalty + clone floors, credited
    uint256 public ghostRoyaltyOut;       // withdrawRoyalty
    uint256 public ghostSwept;            // sweepEth
    uint256 public ghostCloneToTreasury;  // clone fee + clone overpayment
    uint256 public ghostCloneOverpay;     // the part of the above that was overpayment

    /* ── ghost: agencies ──────────────────────────────────────────── */
    uint256[] public agencyIds;
    mapping(uint256 => bool) public agentReleased;
    mapping(uint256 => uint256) public ghostRoyaltyHeld; // agencyId => enforced agents still inside

    /* ── ghost: THOT ──────────────────────────────────────────────── */
    uint256[] public thotIds;
    mapping(uint256 => bytes32) public thotSnap;   // keccak of the Memory as first written
    mapping(bytes32 => uint256) public thotFirst;  // rootHash => first tokenId that used it
    bytes32[] public thotRoots;

    /* ── gas price ────────────────────────────────────────────────── */
    uint256 public gp = 3 gwei;

    /* ── on-the-spot violations ───────────────────────────────────── */
    bool public bad_idReuse;
    bool public bad_agencySettlement;     // creator paid something other than the quote
    bool public bad_sweepOverSurplus;     // a sweep beyond surplus succeeded
    bool public bad_underpaidAccepted;    // createAgency accepted value < quote
    bool public bad_cloneOfOpen;          // a clone of an open token succeeded
    bool public bad_openGotKey;           // a sealed transfer of an open token succeeded
    bool public bad_frozenParentMoved;    // an agency parent holding enforced agents moved

    /* ── call counters, for the report ────────────────────────────── */
    mapping(bytes32 => uint256) public calls;
    mapping(bytes32 => uint256) public oks;

    string public firstAgencyDrift;
    string public firstNftDrift;
    string public firstAdapterDrift;

    modifier probe(string memory name) {
        _;
        if (bytes(firstAgencyDrift).length == 0 && address(agency).balance != ghostForcedAgency) firstAgencyDrift = name;
        if (bytes(firstAdapterDrift).length == 0 && address(adapter).balance != ghostIdentityOut) firstAdapterDrift = name;
        if (
            bytes(firstNftDrift).length == 0
                && address(nft).balance + ghostRoyaltyOut + ghostSwept != ghostForcedNft + ghostRoyaltyIn
        ) firstNftDrift = name;
    }

    // Small enough that roots collide and get refused within one run, large enough that a 256-deep run
    // does not exhaust it (roots are one-shot, so an exhausted space would stall every mint path).
    uint256 internal constant ROOT_SPACE = 1024;

    constructor(
        iNFT_7857 nft_,
        Agency agency_,
        THOT_v1 thot_,
        uint256 oraclePk_,
        address minter_,
        address treasurer_,
        address treasury_,
        address bankon_,
        address royaltyTo_,
        address pillar_
    ) {
        nft = nft_;
        agency = agency_;
        thot = thot_;
        oraclePk = oraclePk_;
        minter = minter_;
        treasurer = treasurer_;
        treasury = treasury_;
        bankon = bankon_;
        royaltyTo = royaltyTo_;
        pillar = pillar_;
        adapter = new B_PaidAdapter();
        for (uint160 i = 1; i <= 5; i++) actors.push(address(0x1000 + i));
        for (uint160 i = 1; i <= 3; i++) executors.push(address(0xE000 + i));
    }

    /* ═══ views for the invariants ═══════════════════════════════════ */

    function idsLength() external view returns (uint256) { return ids.length; }
    function actorsLength() external view returns (uint256) { return actors.length; }
    function grantRecsLength() external view returns (uint256) { return grantRecs.length; }
    function agencyIdsLength() external view returns (uint256) { return agencyIds.length; }
    function thotIdsLength() external view returns (uint256) { return thotIds.length; }

    /* ═══ helpers ════════════════════════════════════════════════════ */

    function _actor(uint256 s) internal view returns (address) { return actors[s % actors.length]; }

    function _root(uint256 s) internal pure returns (bytes32) {
        return keccak256(abi.encode("B-root", s % ROOT_SPACE));
    }

    /// A live token held by an actor. Tokens inside the Agency are never picked: the handler must not
    /// impersonate the Agency, which can only act through releaseAgent.
    function _pickId(uint256 s) internal view returns (uint256 id, bool ok) {
        if (ids.length == 0) return (0, false);
        id = ids[s % ids.length];
        ok = !burned[id] && nft.ownerOf(id) != address(agency);
    }

    function _recordMint(uint256 id) internal {
        if (id <= lastId) bad_idReuse = true;
        lastId = id;
        ids.push(id);
        bytes32 r = nft.getPayload(id).contentRoot;
        rootOf[id] = r;
        rootCount[r]++;
    }

    function _sign(bytes32 digest) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(oraclePk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _move(uint256 id, address from, address to) internal {
        if (from != to) ownerChanges[id]++;
    }

    /* ═══ minters ════════════════════════════════════════════════════ */

    function mintSealed(uint256 toSeed, uint256 rootSeed, uint256 keySeed) external probe("mintSealed") {
        calls["mintSealed"]++;
        bytes32 key = keccak256(abi.encode("k", keySeed));
        vm.prank(minter);
        try nft.mintAgent(_actor(toSeed), _root(rootSeed), "0g://b", bytes32(0), 768, 1, key, "") returns (uint256 id) {
            oks["mintSealed"]++;
            _recordMint(id);
        } catch {}
    }

    function mintOpen(uint256 toSeed, uint256 rootSeed) external probe("mintOpen") {
        calls["mintOpen"]++;
        vm.prank(minter);
        try nft.mintOpenAgent(_actor(toSeed), _root(rootSeed), "0g://b", bytes32(0), 384, 2, "") returns (uint256 id) {
            oks["mintOpen"]++;
            _recordMint(id);
        } catch {}
    }

    function mintRoyalty(uint256 toSeed, uint256 rootSeed, uint96 fixedWei, uint16 bps, bool sealed_) external probe("mintRoyalty") {
        calls["mintRoyalty"]++;
        fixedWei = uint96(bound(fixedWei, 0, 1 ether));
        bps = uint16(bound(bps, 0, 3000)); // above the 2,500 cap sometimes: must be refused
        iNFT_7857.RoyaltyTerms memory t = iNFT_7857.RoyaltyTerms(royaltyTo, fixedWei, bps);
        vm.startPrank(minter);
        if (sealed_) {
            try nft.mintAgentWithRoyalty(
                _actor(toSeed), _root(rootSeed), "0g://b", bytes32(0), 768, 1, keccak256("rk"), "", t
            ) returns (uint256 id) {
                oks["mintRoyalty"]++;
                _recordMint(id);
            } catch {}
        } else {
            try nft.mintOpenAgentWithRoyalty(_actor(toSeed), _root(rootSeed), "0g://b", bytes32(0), 768, 1, "", t)
            returns (uint256 id) {
                oks["mintRoyalty"]++;
                _recordMint(id);
            } catch {}
        }
        vm.stopPrank();
    }

    /* ═══ cloners ════════════════════════════════════════════════════ */

    /// payMode 0 exact · 1 under · 2 over · 3 zero
    function clone(uint256 idSeed, uint256 toSeed, uint256 keySeed, uint8 payMode, uint96 extra) external probe("clone") {
        calls["clone"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        address to = _actor(toSeed);
        bytes memory sk = abi.encode("clone-key", keySeed);
        uint256 fixedWei = nft.royaltyTermsOf(id).fixedWei;
        uint256 required = nft.cloneFeeWei() + fixedWei;
        uint256 value;
        payMode = payMode % 4;
        if (payMode == 0) value = required;
        else if (payMode == 1) value = required == 0 ? 0 : required - 1;
        else if (payMode == 2) value = required + bound(extra, 1, 1 ether);
        bool wasOpen = nft.openMint(id);
        bytes memory sig = _sign(nft.cloneDigest(id, to, rootOf[id], keccak256(sk), nft.oracleNonce(id)));
        vm.deal(owner, owner.balance + value);
        vm.prank(owner);
        try nft.cloneAgent{value: value}(id, to, sk, sig) returns (uint256 child) {
            oks["clone"]++;
            if (wasOpen) bad_cloneOfOpen = true;
            _recordMint(child);
            ghostRoyaltyIn += fixedWei;
            ghostCloneToTreasury += value - fixedWei;
            ghostCloneOverpay += value - required;
        } catch {}
    }

    /* ═══ transferers ════════════════════════════════════════════════ */

    function sealedTransfer(uint256 idSeed, uint256 toSeed, uint256 keySeed) external probe("sealedTransfer") {
        calls["sealedTransfer"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address from = nft.ownerOf(id);
        address to = _actor(toSeed);
        bytes memory sk = abi.encode("handoff", keySeed);
        bool wasOpen = nft.openMint(id);
        bytes memory sig =
            _sign(nft.sealedKeyDigest(id, from, to, rootOf[id], keccak256(sk), nft.oracleNonce(id)));
        vm.prank(from);
        try nft.transferWithSealedKey(from, to, id, sk, sig) {
            oks["sealedTransfer"]++;
            if (wasOpen) bad_openGotKey = true;
            _move(id, from, to);
        } catch {}
    }

    function openTransfer(uint256 idSeed, uint256 toSeed) external probe("openTransfer") {
        calls["openTransfer"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address from = nft.ownerOf(id);
        address to = _actor(toSeed);
        vm.prank(from);
        try nft.transferFrom(from, to, id) {
            oks["openTransfer"]++;
            _move(id, from, to);
        } catch {}
    }

    function payRoyalty(uint256 idSeed, uint256 price) external probe("payRoyalty") {
        calls["payRoyalty"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        if (nft.royaltyTermsOf(id).receiver == address(0)) return;
        price = bound(price, 0, 1000 ether);
        uint256 due = nft.royaltyDue(id, price);
        address owner = nft.ownerOf(id);
        vm.deal(owner, owner.balance + due);
        vm.prank(owner);
        try nft.payRoyalty{value: due}(id, price) {
            oks["payRoyalty"]++;
            ghostRoyaltyIn += due;
        } catch {}
    }

    function withdrawRoyalty() external probe("withdrawRoyalty") {
        calls["withdrawRoyalty"]++;
        uint256 amt = nft.royaltyBalance(royaltyTo);
        vm.prank(royaltyTo);
        try nft.withdrawRoyalty(payable(royaltyTo)) {
            oks["withdrawRoyalty"]++;
            ghostRoyaltyOut += amt;
        } catch {}
    }

    function bindToken(uint256 idSeed) external probe("bindToken") {
        calls["bind"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        vm.prank(owner);
        try nft.bind(id) { oks["bind"]++; } catch {}
    }

    /* ═══ grantors / grantees ════════════════════════════════════════ */

    function grant(uint256 idSeed, uint256 execSeed, uint64 dur) external probe("grant") {
        calls["grant"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        address exec = executors[execSeed % executors.length];
        uint64 exp = uint64(block.timestamp) + uint64(bound(dur, 1, 365 days));
        vm.prank(owner);
        try nft.authorizeUsage(id, exec, 1, exp) {
            oks["grant"]++;
            if (!grantLive[id][exec]) grantRecs.push(GrantRec(id, exec));
            grantLive[id][exec] = true;
            grantEpoch[id][exec] = ownerChanges[id];
            grantOwnerGhost[id][exec] = owner;
        } catch {}
    }

    function revoke(uint256 recSeed) external probe("revoke") {
        calls["revoke"]++;
        if (grantRecs.length == 0) return;
        GrantRec memory g = grantRecs[recSeed % grantRecs.length];
        if (burned[g.id] || nft.ownerOf(g.id) == address(agency)) return;
        address owner = nft.ownerOf(g.id);
        vm.prank(owner);
        try nft.revokeUsage(g.id, g.exec) {
            oks["revoke"]++;
            grantLive[g.id][g.exec] = false;
        } catch {}
    }

    function warp(uint32 dt) external probe("warp") {
        calls["warp"]++;
        vm.warp(block.timestamp + bound(dt, 1, 30 days));
    }

    /* ═══ burners ════════════════════════════════════════════════════ */

    function burn(uint256 idSeed) external probe("burn") {
        calls["burn"]++;
        (uint256 id, bool ok) = _pickId(idSeed);
        if (!ok) return;
        address owner = nft.ownerOf(id);
        vm.prank(owner);
        try nft.burn(id) {
            oks["burn"]++;
            burned[id] = true;
            burnedCount++;
        } catch {}
    }

    /* ═══ Agency creators ════════════════════════════════════════════ */

    /// payMode 0 exact · 1 under · 2 over · 3 zero. masks pick sealed / royalty / soulbound per seat.
    function createAgency(
        uint256 who,
        uint8 seats,
        uint8 payMode,
        uint96 extra,
        uint8 sealedMask,
        uint8 royaltyMask,
        uint8 soulMask,
        uint256 rootSeed,
        bool withAdapter
    ) external probe("createAgency") {
        calls["createAgency"]++;
        uint256 n = bound(seats, 1, 4);
        address creator = _actor(who);
        Agency.AgentSpec[] memory specs = new Agency.AgentSpec[](n);
        iNFT_7857.RoyaltyTerms[] memory rts = new iNFT_7857.RoyaltyTerms[](n);
        bool anyRoyalty;
        for (uint256 i = 0; i < n; i++) {
            specs[i].contentRoot = _root(rootSeed + i * 7);
            specs[i].storageURI = "ar://agency";
            specs[i].dimensions = 768;
            specs[i].parallelUnits = 1;
            specs[i].sealed_ = (sealedMask >> i) & 1 == 1;
            if (specs[i].sealed_) specs[i].sealedKeyHash = keccak256(abi.encode("ak", rootSeed, i));
            specs[i].soulbound = (soulMask >> i) & 1 == 1;
            if ((royaltyMask >> i) & 1 == 1) {
                rts[i] = iNFT_7857.RoyaltyTerms(royaltyTo, uint96(1e12 * (i + 1)), uint16(100 * i));
                anyRoyalty = true;
            }
        }
        Agency.AgencyParams memory p;
        p.owner = creator;
        p.identity = withAdapter ? address(adapter) : address(0);
        p.label = "B";

        vm.txGasPrice(gp);
        uint256 total;
        uint256 idCost;
        try agency.quote(n, p.identity) returns (uint256, uint256, uint256 ic, uint256 t) {
            total = t;
            idCost = ic;
        } catch {
            return; // quote overflowed at an extreme gas price: nothing can be created, nothing moves
        }
        uint256 value;
        payMode = payMode % 4;
        if (payMode == 0) value = total;
        else if (payMode == 1) value = total == 0 ? 0 : total - 1;
        else if (payMode == 2) value = total + bound(extra, 1, 1 ether);
        // payMode 3: zero

        vm.deal(creator, value);
        uint256 recipientBefore = bankon.balance;
        vm.txGasPrice(gp);
        vm.prank(creator);
        if (anyRoyalty) {
            try agency.createAgencyWithRoyalty{value: value}(p, specs, rts) returns (uint256 aId, uint256[] memory tids) {
                _afterCreate(creator, value, total, idCost, recipientBefore, aId, tids);
            } catch {}
        } else {
            try agency.createAgency{value: value}(p, specs) returns (uint256 aId, uint256[] memory tids) {
                _afterCreate(creator, value, total, idCost, recipientBefore, aId, tids);
            } catch {}
        }
    }

    function _afterCreate(
        address creator,
        uint256 value,
        uint256 total,
        uint256 idCost,
        uint256 recipientBefore,
        uint256 aId,
        uint256[] memory tids
    ) internal {
        oks["createAgency"]++;
        if (gp == 0) oks["createAgencyAtGp0"]++;
        if (value < total) bad_underpaidAccepted = true;
        // the creator ends with exactly value - total (the refund), so it paid exactly the quote
        if (creator.balance != value - total) bad_agencySettlement = true;
        if (bankon.balance - recipientBefore != total - idCost) bad_agencySettlement = true;
        ghostAgencyFeeOut += total - idCost;
        ghostIdentityOut += idCost;
        agencyIds.push(aId);
        for (uint256 i = 0; i < tids.length; i++) {
            _recordMint(tids[i]);
            if (nft.royaltyTermsOf(tids[i]).receiver != address(0)) ghostRoyaltyHeld[aId]++;
        }
    }

    function releaseAgent(uint256 aSeed, uint256 idx) external probe("releaseAgent") {
        calls["releaseAgent"]++;
        if (agencyIds.length == 0) return;
        uint256 aId = agencyIds[aSeed % agencyIds.length];
        uint256[] memory a = agency.agentsOf(aId);
        if (a.length == 0) return; // since 2026-11-28 (audit A1) agentsOf shrinks as agents are released
        uint256 id = a[idx % a.length];
        address owner = agency.ownerOf(aId);
        bool enforced = nft.royaltyTermsOf(id).receiver != address(0);
        vm.prank(owner);
        try agency.releaseAgent(aId, id) {
            oks["releaseAgent"]++;
            agentReleased[id] = true;
            _move(id, address(agency), owner);
            if (enforced) ghostRoyaltyHeld[aId]--;
        } catch {}
    }

    function moveAgencyParent(uint256 aSeed, uint256 toSeed) external probe("moveAgencyParent") {
        calls["moveAgencyParent"]++;
        if (agencyIds.length == 0) return;
        uint256 aId = agencyIds[aSeed % agencyIds.length];
        address owner = agency.ownerOf(aId);
        address to = _actor(toSeed);
        uint256 held = agency.royaltyAgentsHeld(aId);
        vm.prank(owner);
        try agency.transferFrom(owner, to, aId) {
            oks["moveAgencyParent"]++;
            if (held != 0 && owner != to) bad_frozenParentMoved = true;
        } catch {}
    }

    /* ═══ THOT anchorers ═════════════════════════════════════════════ */

    function thotCommit(uint256 authorSeed, uint256 rootSeed, uint256 chatSeed, uint256 parentSeed, bool withParent)
        external probe("thotCommit")
    {
        calls["thotCommit"]++;
        address author = _actor(authorSeed);
        bytes32 root = keccak256(abi.encode("thot-root", rootSeed % 32));
        bytes32 chat = keccak256(abi.encode("chat", chatSeed % 4));
        bytes32 parent;
        if (withParent) {
            parent = thotRoots.length > 0 && parentSeed % 5 != 0
                ? thotRoots[parentSeed % thotRoots.length]
                : keccak256(abi.encode("unknown-parent", parentSeed)); // must be refused
        }
        vm.prank(pillar);
        try thot.commit(author, root, chat, address(0x0601), parent) returns (uint256 tid) {
            oks["thotCommit"]++;
            if (thotSnap[tid] == bytes32(0)) {
                thotIds.push(tid);
                thotSnap[tid] = thotHash(tid);
                if (thotFirst[root] == 0) {
                    thotFirst[root] = tid;
                    thotRoots.push(root);
                }
            }
        } catch {}
    }

    function thotTransfer(uint256 tSeed, uint256 toSeed) external probe("thotTransfer") {
        calls["thotTransfer"]++;
        if (thotIds.length == 0) return;
        uint256 tid = thotIds[tSeed % thotIds.length];
        address owner = thot.ownerOf(tid);
        vm.prank(owner);
        try thot.transferFrom(owner, _actor(toSeed), tid) { oks["thotTransfer"]++; } catch {}
    }

    function thotHash(uint256 tid) public view returns (bytes32) {
        (bytes32 r, bytes32 c, address prov, bytes32 par, uint40 ts, address pil, address au) = thot.memories(tid);
        return keccak256(abi.encode(r, c, prov, par, ts, pil, au));
    }

    /* ═══ treasurer ══════════════════════════════════════════════════ */

    function sweep(uint256 amount, bool overSurplus) external probe("sweep") {
        calls["sweep"]++;
        uint256 surplus = address(nft).balance - nft.totalRoyaltyHeld();
        uint256 amt = overSurplus ? surplus + 1 + bound(amount, 0, 1 ether) : bound(amount, 0, surplus);
        vm.prank(treasurer);
        try nft.sweepEth(amt) {
            oks["sweep"]++;
            if (overSurplus) bad_sweepOverSurplus = true;
            ghostSwept += amt;
        } catch {}
    }

    /* ═══ force-feeders ══════════════════════════════════════════════ */

    function forceFeed(uint96 amount, uint8 target, bool viaSelfdestruct) external probe("forceFeed") {
        calls["forceFeed"]++;
        uint256 amt = bound(amount, 1, 10 ether);
        address t = target % 3 == 0 ? address(agency) : target % 3 == 1 ? address(nft) : address(thot);
        if (viaSelfdestruct) {
            vm.deal(address(this), address(this).balance + amt);
            new B_ForceFeeder{value: amt}(payable(t));
        } else {
            // vm.deal is not a chain path, but it models every way a balance can rise without a call
            // (coinbase rewards, pre-funded CREATE2 addresses)
            vm.deal(t, t.balance + amt);
        }
        oks["forceFeed"]++;
        if (t == address(agency)) ghostForcedAgency += amt;
        else if (t == address(nft)) ghostForcedNft += amt;
    }

    function plainSendToNft(uint96 amount) external probe("plainSendToNft") {
        calls["plainSendToNft"]++;
        uint256 amt = bound(amount, 1, 1 ether);
        vm.deal(address(this), address(this).balance + amt);
        (bool ok,) = address(nft).call{value: amt}("");
        if (ok) {
            oks["plainSendToNft"]++;
            ghostForcedNft += amt;
        }
        // Agency has no receive(): a plain send must bounce
        (bool ok2,) = address(agency).call{value: 1}("");
        if (ok2) ghostForcedAgency += 1;
    }

    /* ═══ gas-price manipulation ═════════════════════════════════════ */

    function setGasPrice(uint8 which, uint256 raw) external probe("setGasPrice") {
        calls["setGasPrice"]++;
        uint256[10] memory menu =
            [uint256(0), 1, 7, 1 gwei, 3 gwei, 100 gwei, 10_000 gwei, 1 ether, 1e40, type(uint256).max];
        gp = which % 11 == 10 ? bound(raw, 0, 1e30) : menu[which % 11 % 10];
        vm.txGasPrice(gp);
    }
}
