// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  IIdentityAdapter — optional BANKON identity, attached at mint
/// @notice An agent can exist without a name. This interface is how one GETS a name — a BANKON
///         subname, a vanity registration, or a token-bound account — without the minting path
///         needing to know which. Pass `address(0)` for the adapter and no identity is attached:
///         optional by construction, not by a flag somebody can forget to check.
///
/// @dev THE LAYER BOUNDARY THIS ENFORCES
///
///      mindX is the FACTORY: it builds and mints, and charges nothing.
///      BANKON serves the IDENTITY: subname, vault, token-bound account — and the bankon.eth fee
///      rides here, on this call, not in the mint.
///      AgenticPlace is the BAZAAR: listing, discovery, resale — and the platform cut rides there.
///
///      Keeping identity behind an adapter is what keeps those three separable. A mint that hard-codes
///      a registrar cannot be run by anyone who does not want that registrar, and a fee charged in two
///      layers is a defect.
///
///      THE THREE INTENDED IMPLEMENTATIONS, and what each costs the caller:
///
///        BankonSubnameAdapter  -> BankonSubnameRegistrar.registerAgentSubname(agent, expiry, meta)
///                                 FREE and role-gated; labels by the agent's 40-char hex address, so
///                                 it always clears the 7-character floor. The natural bulk path.
///        BankonVanityAdapter   -> BankonAgentRegistrar.registerAgent(agentId, wallet, personaUrl, …)
///                                 A chosen name rather than an address. CAVEAT: that registrar is
///                                 owner-only and mints SOULBOUND, so the adapter must be
///                                 pre-authorised, and the resulting name cannot be resold with the
///                                 agent. A caller that expects a transferable identity will be wrong.
///        BankonTbaAdapter      -> BankonInftAdapter (ERC-6551 registry 0x000000006551c194…5758)
///                                 A token-bound account: the agent gets a wallet that moves with the
///                                 token. Note the hazard that is also the feature — transferring the
///                                 agent transfers whatever the account holds.
///
///      Precedent for the optional switch already exists in this tree: BankonSubnameRegistrar carries
///      `erc8004BundleEnabled` and writes its registry metadata best-effort so a failure there never
///      reverts the mint. This interface takes the same position: identity is an enhancement, and a
///      failure to attach one must be visible without destroying an otherwise good mint.
interface IIdentityAdapter {
    /// @notice Attach an identity to a freshly minted agent.
    /// @param  tokenId     the agent token
    /// @param  agentOwner  who the identity resolves to
    /// @param  data        adapter-specific payload (a chosen label, an expiry, encoded metadata).
    ///                     Opaque here on purpose: the mint path must not learn any registrar's schema.
    /// @return idRef       an opaque reference the caller records — an ENS node, an agentId hash, or a
    ///                     token-bound account address, depending on the adapter. bytes32(0) means no
    ///                     identity was attached, which is a legal outcome and must not revert the mint.
    function attach(uint256 tokenId, address agentOwner, bytes calldata data)
        external
        payable
        returns (bytes32 idRef);

    /// @notice What attaching `count` identities will cost, in the chain's native token.
    /// @dev    MUST be callable before any state changes, so an agency can be quoted in full — mint
    ///         cost, the bankon.eth fee, and identity — before a participant signs anything. An
    ///         adapter that cannot quote itself cannot be included in a bulk agency price.
    function quote(uint256 count) external view returns (uint256 totalWei);

    /// @notice Human-readable name of this adapter, for receipts and for the agency ledger.
    function adapterKind() external view returns (string memory);
}
