// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC721Receiver} from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

import {iNFT_7857} from "./iNFT_7857.sol";
import {Fee} from "./Fee.sol";
import {IIdentityAdapter} from "./interfaces/IIdentityAdapter.sol";
import {IRoyaltyPolicy} from "./interfaces/IRoyaltyPolicy.sol";

/// @title  Agency — bulk agent creation, as a service
/// @notice One parent token that OWNS N agent tokens. A participant creates a whole agency in a
///         single transaction: the agents are minted on iNFT_7857, optionally given BANKON
///         identities, and the parent token is handed to the participant. Selling the parent sells
///         the agency, because the parent is what holds the children.
///
/// @dev THE LAYER BOUNDARY, enforced by where the money moves:
///
///        mindX / this factory  — BUILDS and MINTS. Charges nothing for itself.
///        BANKON                — the IDENTITY. The bankon.eth fee is charged here and nowhere
///                                else, and identity is OPTIONAL: pass adapter = address(0).
///        AgenticPlace          — the BAZAAR. Listing, resale, the platform cut. Not this contract.
///
///      A fee charged in two layers is a defect. This contract therefore takes exactly one fee, the
///      bankon.eth φ/10 fee, and forwards 100% of it to `feeRecipient`. It takes no cut of its own.
///
///      WHAT THE FEE IS. `Fee.goldenFee` = φ/10 × the cost's leading digit place (the leading-digit
///      rule, 2026-12-01: 0.0013 → 0.000161803…), an ADDEND on top of the gas the participant
///      is already paying — not a multiplier, and not a share of anything. See Fee.md. The "cost"
///      here is the reference gas of the work being done, priced at the transaction's own gas price,
///      so the fee tracks (by order of magnitude) what the chain actually charges rather than a figure
///      set in advance.
///
///      WHICH ROUNDING. `Fee.agencyFeePerSeatSum` is used deliberately over `Fee.agencyFee`: it
///      charges an agency exactly what the same agents would have cost minted one at a time. The
///      two differ by up to `seats − 1` wei and the batch form is the larger, so the per-seat sum is
///      the one a participant can verify for themselves and the one that does not quietly favour
///      the house.
contract Agency is ERC721, AccessControl, ReentrancyGuard, Pausable, IERC721Receiver {
    bytes32 public constant AGENCY_ADMIN_ROLE = keccak256("AGENCY_ADMIN_ROLE");

    /// Reference gas for one agent mint. MEASURED, not guessed, and PER CHAIN since v4.4.0 (audit B-4):
    /// the same createAgency costs different gas on different chains (Hedera prices storage its own way),
    /// so the figure is fixed at construction from a measurement on the chain this copy lives on. On anvil
    /// a seat costs 308,276 with a 48-character storageURI and no tokenURI (2026-11-03) -> 310,000.
    /// A wrong figure misprices every agency on that chain for as long as this contract lives.
    uint256 public immutable SEAT_GAS_UNITS;

    /// Reference gas for creating the agency parent itself. On anvil 222,412, the fixed part of a real
    /// createAgency, separated from its seats by fitting agencies of 1 to 50 (2026-11-03) -> 222,400.
    uint256 public immutable CREATION_GAS_UNITS;

    /// The lowest gas price the fee is ever computed at (audit N-6, v4.4.0). Below it, including the zero
    /// of an eth_call that names no gas price, the quote is priced at this floor: a quote is never zero and
    /// an agency is never free. Zero switches the floor off (rehearsals). Fixed at construction.
    uint256 public immutable GAS_PRICE_FLOOR;

    /// Bounded because an unbounded loop is a gas trap, not a feature. The value comes from the
    /// gas report, and `quote()` lets a caller price any N before committing to one.
    uint256 public constant MAX_AGENCY_SIZE = 50;
    /// Audit B4/B5 (2026-11-28): the label was the only uncapped string, and the fee does not price bytes.
    uint256 public constant MAX_LABEL_LENGTH = 64;

    struct AgentSpec {
        bytes32 contentRoot;
        string storageURI;
        bytes32 metadataRoot;
        uint256 dimensions;
        uint8 parallelUnits;
        string tokenURI;
        bool sealed_; // true  → mintAgent, and sealedKeyHash MUST be a real key's hash
        bytes32 sealedKeyHash; // MUST be zero when sealed_ is false
        bytes identityData; // opaque; passed to the adapter, never parsed here
        bool soulbound; // true → bound on delivery: locks to the recipient when released (ERC-5192)
    }

    /// What a copy of this contract is told about its chain and its launch, once, at construction.
    struct Launch {
        uint256 seatGasUnits; // SEAT_GAS_UNITS, measured on this chain
        uint256 creationGasUnits; // CREATION_GAS_UNITS, measured on this chain
        uint256 gasPriceFloor; // GAS_PRICE_FLOOR, in wei per gas; 0 = no floor
        uint256 agenciesPerDay; // the first daily cap; type(uint256).max = uncapped
        uint256 seatCap; // the first cap on one agency's size, 1..MAX_AGENCY_SIZE
    }

    struct AgencyParams {
        address owner; // who receives the agency parent token
        address identity; // address(0) ⇒ no BANKON identity for this agency
        address royaltyPolicy; // address(0) ⇒ inherit the contract default
        string label;
    }

    struct AgencyRecord {
        address owner;
        address identity;
        address royaltyPolicy;
        uint256[] agents;
        uint256 feePaid;
        uint40 createdAt;
        string label;
    }

    iNFT_7857 public immutable inft;
    address public feeRecipient; // bankon.eth — receives 100% of the fee
    address public defaultRoyaltyPolicy;
    uint256 private _nextAgencyId;

    /// LAUNCH CAPS (v4.4.0). A new, unaudited suite should not be able to mint without bound on its first
    /// day. Both caps start where the constructor puts them and can only be RAISED, by AGENCY_ADMIN_ROLE:
    /// they are a ramp, not a brake. The brake is `pause()`.
    uint256 public agenciesPerDay; // agencies that may be created in one UTC day
    uint256 public seatCap; // agents in one agency, never above MAX_AGENCY_SIZE
    mapping(uint256 => uint256) public agenciesOnDay; // UTC day number (timestamp / 1 days) -> created

    mapping(uint256 => AgencyRecord) private _agencies;
    mapping(uint256 => uint256) public agencyOfAgent; // child tokenId → agencyId

    /// Enforced-royalty agents still inside each agency. While non-zero the parent cannot be sold:
    /// selling it would change who controls those agents with no royalty paid.
    mapping(uint256 => uint256) public royaltyAgentsHeld;

    event AgencyCreated(
        uint256 indexed agencyId,
        address indexed owner,
        uint256 agentCount,
        uint256 feePaid,
        address identityAdapter
    );
    event AgentAttached(uint256 indexed agencyId, uint256 indexed agentTokenId, bytes32 idRef);
    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);
    event RoyaltyPolicyUpdated(address indexed oldPolicy, address indexed newPolicy);
    event LaunchCapsRaised(uint256 agenciesPerDay, uint256 seatCap);

    error EmptyAgency();
    error AgencyTooLarge(uint256 requested, uint256 max);
    error Underpaid(uint256 sent, uint256 required);
    error SealedKeyMismatch(uint256 index);
    error FeeTransferFailed();
    error RefundFailed();
    error ZeroAddress();
    error NotAgencyOwner(uint256 agencyId);
    error RoyaltyCountMismatch(uint256 royalties, uint256 agents);
    error SealedRoyaltyNotDeliverable(uint256 index);
    error AgencyHoldsRoyaltyAgents(uint256 agencyId, uint256 remaining);
    error LabelTooLong(uint256 length, uint256 max);
    error ParentListed(uint256 agencyId);
    error DailyCapReached(uint256 day, uint256 cap);
    error BadLaunch();
    error CapsOnlyRise();

    constructor(address inft_, address admin, address feeRecipient_, Launch memory launch)
        ERC721("mindX Agency", "AGENCY")
    {
        if (inft_ == address(0) || admin == address(0) || feeRecipient_ == address(0)) {
            revert ZeroAddress();
        }
        if (
            launch.seatGasUnits == 0 || launch.creationGasUnits == 0 || launch.seatCap == 0
                || launch.seatCap > MAX_AGENCY_SIZE
        ) revert BadLaunch();
        SEAT_GAS_UNITS = launch.seatGasUnits;
        CREATION_GAS_UNITS = launch.creationGasUnits;
        GAS_PRICE_FLOOR = launch.gasPriceFloor;
        agenciesPerDay = launch.agenciesPerDay;
        seatCap = launch.seatCap;
        inft = iNFT_7857(payable(inft_));  // payable cast: the iNFT takes ETH for clone fees
        feeRecipient = feeRecipient_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(AGENCY_ADMIN_ROLE, admin);
    }

    /* ───── Quote before you sign ─────────────────────────────────── */

    /// @notice The full price of an agency of `seats`, at this transaction's gas price.
    /// @dev    Callable before any state changes, because a participant-as-a-service that cannot be
    ///         quoted in advance is not a service. `identityCost` is the adapter's own quote and is
    ///         zero when no adapter is used.
    function quote(uint256 seats, address identityAdapter)
        public
        view
        returns (uint256 creationFee, uint256 seatFees, uint256 identityCost, uint256 total)
    {
        uint256 gasPrice = tx.gasprice < GAS_PRICE_FLOOR ? GAS_PRICE_FLOOR : tx.gasprice;
        creationFee = Fee.goldenFee(CREATION_GAS_UNITS * gasPrice);
        seatFees = Fee.agencyFeePerSeatSum(SEAT_GAS_UNITS * gasPrice, seats);
        identityCost = identityAdapter == address(0)
            ? 0
            : IIdentityAdapter(identityAdapter).quote(seats);
        total = creationFee + seatFees + identityCost;
    }

    /* ───── Create ────────────────────────────────────────────────── */

    /// @notice Mint an agency: N agents, one parent token that owns them.
    /// @dev    This contract must hold MINTER_ROLE on the iNFT. Overpayment is refunded rather than
    ///         kept — the fee is a stated amount, not whatever the caller happened to send.
    function createAgency(AgencyParams calldata p, AgentSpec[] calldata agents)
        external
        payable
        whenNotPaused
        nonReentrant
        returns (uint256 agencyId, uint256[] memory tokenIds)
    {
        iNFT_7857.RoyaltyTerms[] memory none;
        return _createAgency(p, agents, none);
    }

    /// @notice `createAgency`, with an optional hard-enforced royalty per agent.
    /// @dev    iNFT4.2. `royalties` lines up with `agents`; a zero receiver leaves that agent without
    ///         one. Enforced agents get one free delivery through `releaseAgent` and lock in the
    ///         participant's hands. The parent cannot be sold until they have all been released.
    ///         Sealed agents are refused: this contract never performs a sealed-key handoff, so they
    ///         could never be released and the parent could never be sold.
    function createAgencyWithRoyalty(
        AgencyParams calldata p,
        AgentSpec[] calldata agents,
        iNFT_7857.RoyaltyTerms[] calldata royalties
    )
        external
        payable
        whenNotPaused
        nonReentrant
        returns (uint256 agencyId, uint256[] memory tokenIds)
    {
        if (royalties.length != agents.length) revert RoyaltyCountMismatch(royalties.length, agents.length);
        return _createAgency(p, agents, royalties);
    }

    function _createAgency(
        AgencyParams calldata p,
        AgentSpec[] calldata agents,
        iNFT_7857.RoyaltyTerms[] memory royalties
    )
        internal
        returns (uint256 agencyId, uint256[] memory tokenIds)
    {
        uint256 n = agents.length;
        if (n == 0) revert EmptyAgency();
        if (n > seatCap) revert AgencyTooLarge(n, seatCap);
        {
            uint256 day = block.timestamp / 1 days;
            uint256 made = agenciesOnDay[day];
            if (made >= agenciesPerDay) revert DailyCapReached(day, agenciesPerDay);
            agenciesOnDay[day] = made + 1;
        }
        if (bytes(p.label).length > MAX_LABEL_LENGTH) revert LabelTooLong(bytes(p.label).length, MAX_LABEL_LENGTH);
        address owner_ = p.owner == address(0) ? msg.sender : p.owner;

        (uint256 creationFee, uint256 seatFees, uint256 identityCost, uint256 total) =
            quote(n, p.identity);
        if (msg.value < total) revert Underpaid(msg.value, total);

        unchecked {
            agencyId = ++_nextAgencyId;
        }
        tokenIds = new uint256[](n);

        for (uint256 i = 0; i < n; i++) {
            bool enforced = royalties.length != 0 && royalties[i].receiver != address(0);
            if (enforced) {
                tokenIds[i] = _mintEnforced(agents[i], i, royalties[i]);
                royaltyAgentsHeld[agencyId]++;
            } else {
                tokenIds[i] = _mintOne(agents[i], i);
            }
            agencyOfAgent[tokenIds[i]] = agencyId;
        }

        // The agency parent is minted to its owner and HOLDS the children. Selling the parent sells
        // the agency; the children never need individual transfers.
        _safeMint(owner_, agencyId);

        _agencies[agencyId] = AgencyRecord({
            owner: owner_,
            identity: p.identity,
            royaltyPolicy: p.royaltyPolicy == address(0) ? defaultRoyaltyPolicy : p.royaltyPolicy,
            agents: tokenIds,
            feePaid: creationFee + seatFees,
            createdAt: uint40(block.timestamp),
            label: p.label
        });

        // Identity is attached AFTER the mints and is best-effort by design: a registrar failure
        // must not destroy an otherwise good agency. The idRef (or bytes32(0)) is emitted either way,
        // so the outcome is on chain rather than inferred.
        if (p.identity != address(0)) {
            for (uint256 i = 0; i < n; i++) {
                bytes32 idRef = _attachIdentity(p.identity, tokenIds[i], owner_, agents[i].identityData);
                emit AgentAttached(agencyId, tokenIds[i], idRef);
            }
        }

        _payFee(creationFee + seatFees, identityCost, p.identity);
        _refund(msg.value - total);

        emit AgencyCreated(agencyId, owner_, n, creationFee + seatFees, p.identity);
    }

    function _mintOne(AgentSpec calldata a, uint256 index) internal returns (uint256 id) {
        if (a.sealed_) {
            // A sealed agent must name a real key. Refusing a zero hash here means this contract
            // can never manufacture the claim that a key exists.
            if (a.sealedKeyHash == bytes32(0)) revert SealedKeyMismatch(index);
            id = inft.mintAgent(
                address(this),
                a.contentRoot,
                a.storageURI,
                a.metadataRoot,
                a.dimensions,
                a.parallelUnits,
                a.sealedKeyHash,
                a.tokenURI
            );
        } else {
            // An OPEN agent asserts no key, so it must not carry one.
            if (a.sealedKeyHash != bytes32(0)) revert SealedKeyMismatch(index);
            id = inft.mintOpenAgent(
                address(this),
                a.contentRoot,
                a.storageURI,
                a.metadataRoot,
                a.dimensions,
                a.parallelUnits,
                a.tokenURI
            );
        }
        // Transferable or soulbound, per agent: one agency can hold both. The agency holds the token
        // and MINTER_ROLE, so the bond engages on delivery.
        if (a.soulbound) inft.bind(id);
    }

    function _mintEnforced(AgentSpec calldata a, uint256 index, iNFT_7857.RoyaltyTerms memory terms)
        internal
        returns (uint256 id)
    {
        if (a.sealed_) revert SealedRoyaltyNotDeliverable(index);
        if (a.sealedKeyHash != bytes32(0)) revert SealedKeyMismatch(index);
        id = inft.mintOpenAgentWithRoyalty(
            address(this),
            a.contentRoot,
            a.storageURI,
            a.metadataRoot,
            a.dimensions,
            a.parallelUnits,
            a.tokenURI,
            terms
        );
        if (a.soulbound) inft.bind(id);
    }

    function _attachIdentity(address adapter, uint256 tokenId, address owner_, bytes calldata data)
        internal
        returns (bytes32)
    {
        try IIdentityAdapter(adapter).attach(tokenId, owner_, data) returns (bytes32 idRef) {
            return idRef;
        } catch {
            return bytes32(0);
        }
    }

    function _payFee(uint256 bankonFee, uint256 identityCost, address adapter) internal {
        if (bankonFee > 0) {
            // Slither arbitrary-send-eth, triaged intended (audit 2026-11-27): feeRecipient is set by
            // AGENCY_ADMIN_ROLE only; the adapter below is the caller's own choice, paid its own quote out
            // of the caller's own msg.value. Both run under nonReentrant.
            // slither-disable-next-line arbitrary-send-eth
            (bool ok,) = feeRecipient.call{value: bankonFee}("");
            if (!ok) revert FeeTransferFailed();
        }
        if (identityCost > 0 && adapter != address(0)) {
            // slither-disable-next-line arbitrary-send-eth
            (bool ok2,) = adapter.call{value: identityCost}("");
            if (!ok2) revert FeeTransferFailed();
        }
    }

    function _refund(uint256 amount) internal {
        if (amount == 0) return;
        (bool ok,) = msg.sender.call{value: amount}("");
        if (!ok) revert RefundFailed();
    }

    /* ───── Reads ─────────────────────────────────────────────────── */

    /// @notice The record, with `owner` read live from the parent token (audit A1, 2026-11-28).
    function getAgency(uint256 agencyId) external view returns (AgencyRecord memory r) {
        r = _agencies[agencyId];
        if (_ownerOf(agencyId) != address(0)) r.owner = _ownerOf(agencyId);
    }

    /// @notice A commitment to what the agency holds right now. Changes with every release. A buyer or
    ///         venue that checks it in the same transaction as the purchase cannot be sold an emptied
    ///         agency (audit A1, 2026-11-28).
    function contentsHash(uint256 agencyId) external view returns (bytes32) {
        return keccak256(abi.encode(agencyId, _agencies[agencyId].agents));
    }

    function agentsOf(uint256 agencyId) external view returns (uint256[] memory) {
        return _agencies[agencyId].agents;
    }

    function agencyCount() external view returns (uint256) {
        return _nextAgencyId;
    }

    /// @notice The royalty split for a sale of one of this agency's agents.
    /// @dev    Delegated, never computed here. Creator royalty and platform cut are policy, and
    ///         policy belongs to whoever runs the bazaar — this contract only routes the question.
    function royaltyFor(uint256 agencyId, uint256 agentTokenId, uint256 salePrice)
        external
        view
        returns (address creator, uint256 creatorAmount, address platform, uint256 platformAmount)
    {
        address policy = _agencies[agencyId].royaltyPolicy;
        if (policy == address(0)) return (address(0), 0, address(0), 0);
        (creator, creatorAmount) = IRoyaltyPolicy(policy).royaltyInfo(agentTokenId, salePrice);
        (platform, platformAmount) = IRoyaltyPolicy(policy).platformCut(salePrice);
    }

    /* ───── Admin ─────────────────────────────────────────────────── */

    function setFeeRecipient(address newRecipient) external onlyRole(AGENCY_ADMIN_ROLE) {
        if (newRecipient == address(0)) revert ZeroAddress();
        emit FeeRecipientUpdated(feeRecipient, newRecipient);
        feeRecipient = newRecipient;
    }

    function setDefaultRoyaltyPolicy(address policy) external onlyRole(AGENCY_ADMIN_ROLE) {
        emit RoyaltyPolicyUpdated(defaultRoyaltyPolicy, policy);
        defaultRoyaltyPolicy = policy;
    }

    /// @notice Raise the launch caps. Neither may go down, and `seatCap` never passes MAX_AGENCY_SIZE.
    ///         `type(uint256).max` for the daily cap removes it.
    function raiseLaunchCaps(uint256 newAgenciesPerDay, uint256 newSeatCap) external onlyRole(AGENCY_ADMIN_ROLE) {
        if (newAgenciesPerDay < agenciesPerDay || newSeatCap < seatCap) revert CapsOnlyRise();
        if (newSeatCap > MAX_AGENCY_SIZE) revert AgencyTooLarge(newSeatCap, MAX_AGENCY_SIZE);
        agenciesPerDay = newAgenciesPerDay;
        seatCap = newSeatCap;
        emit LaunchCapsRaised(newAgenciesPerDay, newSeatCap);
    }

    function pause() external onlyRole(AGENCY_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(AGENCY_ADMIN_ROLE) {
        _unpause();
    }

    /// @notice Release one agent from the agency to its owner.
    /// @dev    Only the agency's current owner may do this, and only OPEN agents can actually move:
    ///         a sealed agent's transfer still requires the sealed-key handoff on the iNFT, which
    ///         this contract deliberately does not perform on anyone's behalf.
    function releaseAgent(uint256 agencyId, uint256 agentTokenId) external nonReentrant {
        if (ownerOf(agencyId) != msg.sender) revert NotAgencyOwner(agencyId);
        if (agencyOfAgent[agentTokenId] != agencyId) revert NotAgencyOwner(agencyId);
        // Audit A1 (2026-11-28): while the parent carries a single-token approval it is, in practice, listed;
        // emptying it under that listing is the bundle rug. Clear the approval (delist) first. A venue that
        // works by setApprovalForAll is not covered by this check: it must assert contentsHash at fill.
        if (getApproved(agencyId) != address(0)) revert ParentListed(agencyId);
        // A second release of the same agent reverts on the agencyOfAgent check, so this cannot under-count.
        if (inft.royaltyTermsOf(agentTokenId).receiver != address(0)) royaltyAgentsHeld[agencyId]--;
        // The record follows reality: the agent leaves the list and the reverse index (audit A1).
        uint256[] storage list = _agencies[agencyId].agents;
        for (uint256 i = 0; i < list.length; i++) {
            if (list[i] == agentTokenId) {
                list[i] = list[list.length - 1];
                list.pop();
                break;
            }
        }
        delete agencyOfAgent[agentTokenId];
        inft.transferFrom(address(this), msg.sender, agentTokenId);
    }

    /// @dev The parent stays put while it holds enforced agents, on every path. See royaltyAgentsHeld.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        uint256 held = royaltyAgentsHeld[tokenId];
        if (held != 0 && _ownerOf(tokenId) != address(0)) revert AgencyHoldsRoyaltyAgents(tokenId, held);
        address prev = super._update(to, tokenId, auth);
        if (prev != address(0) && to != address(0)) _agencies[tokenId].owner = to; // audit A1: never stale
        return prev;
    }

    /* ───── Required overrides ────────────────────────────────────── */

    function onERC721Received(address, address, uint256, bytes calldata)
        external
        pure
        override
        returns (bytes4)
    {
        return IERC721Receiver.onERC721Received.selector;
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
