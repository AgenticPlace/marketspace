# Sources

Every contract's Solidity source, whole, each with the description kept beside it. A page names the file and the first digits of its sha256, so you can compare it with what you download.

### The prefix minter of mindx.eth

- [SovereignNames](src-sovereign-names.html): the registrar: mints prefix.mindx.eth, holds the prices, makes a name sovereign. `ens/contracts/src/sovereign_names.sol`
- [UserRegistry (mindx.eth's)](src-names-registry.html): ENS's own registry code, holding every name under mindx.eth. `ens/vendor/registry/UserRegistry.sol`
- [Keeper](src-sovereign-names.html): made by SovereignNames; holds the one right to remove a bound name. `ens/contracts/src/sovereign_names.sol`
- [SignedMint](src-signed-mint.html): mints a name on mindx.eth's signature. `ens/contracts/src/signed_mint.sol`

### The agent contracts

- [iNFT_7857](src-inft-7857.html): the agent as a token (ERC-7857). `contracts/inft4/src/iNFT_7857.sol`
- [Agency](src-agency.html): mints an iNFT, or a team of them, for one fee. `contracts/inft4/src/Agency.sol`
- [THOT_v3](src-thot-v3.html): a memory: a fixed reference to data, with its author's royalty. `contracts/inft4/src/THOT_v3.sol`
- [THlNK](src-thlnk.html): THOTs collected and linked. `contracts/inft4/src/THlNK.sol`
- [THOTCommitmentRegistry](src-thotcommitmentregistry.html): records THOT roots, and which are revoked. `contracts/inft4/src/vendor/mindX/THOT/commitment/THOTCommitmentRegistry.sol`
- [iNFTEvolution](src-inftevolution.html): each later version of an agent. `contracts/inft4/src/iNFTEvolution.sol`
- [dNFTEvolution](src-dnftevolution.html): the dNFT: those versions as one changing token. `contracts/inft4/src/dNFTEvolution.sol`
- [iNFTAttributes](src-inftattributes.html): an agent's named facts. `contracts/inft4/src/iNFTAttributes.sol`
- [ERC6551Registry](src-erc6551registry.html): opens an iNFT's own account. `contracts/inft4/src/ERC6551Registry.sol`
- [iNFTAccount](src-inftaccount.html): the code every such account runs. `contracts/inft4/src/iNFTAccount.sol`

### PAIbridge, Base and Hedera

- [Treasury](src-bridge-treasury.html): holds what the bridge earns, for the owner. `PAIbridge: core/treasury.sol`
- [Troll](src-bridge-troll.html): the toll: the fee of a crossing, and the moat. `PAIbridge: core/troll.sol`
- [PAI](src-bridge-pai.html): the token, with a ledger and a daily limit for each bridge that may make it. `PAIbridge: core/pai.sol`
- [Drawbridge](src-bridge-drawbridge.html): the bridge: takes PAI on one chain and has it made on the other. `PAIbridge: spans/evm-layerzero/drawbridge.sol`
- [CreditWell](src-bridge-creditwell.html): USDC in, PAI out, one for one, and back. `PAIbridge: core/credit_well.sol`
- [PAIVerifier](src-bridge-verifier.html): checks the watchers' signatures on a message, two benches. `PAIbridge: core/verifier.sol`
- [Nuntius](src-bridge-nuntius.html): our own messenger between the two chains. `PAIbridge: spans/evm-house/nuntius.sol`
- [swapPAI](src-bridge-swap.html): ETH or another token to PAI and back, through USDC. `PAIbridge: core/swap_pai.sol`

### The factory every address comes from

- [Create3d](src-create3d.html): places a contract at an address that follows from the signer and a salt only. `contracts/create3d/src/Create3d.sol`

### NameRegistry for bankon.eth names

- [NameRegistry](src-name-registry.html): a registry of our own for bankon.eth names. `ens/contracts/src/name_registry.sol`

### Parts the contracts above are built from

- [Fee](src-fee.html): the golden ratio fee the agent contracts share
- [PAIbridge base: owned](src-bridge-base-owned.html): one owner, handed on in two steps
- [PAIbridge base: governed](src-bridge-base-governed.html): an owner and a guardian
- [PAIbridge base: limits](src-bridge-base-limits.html): a daily limit
- [PAIbridge base: phi](src-bridge-base-phi.html): the golden ratio fee
- [PAIbridge base: coin](src-bridge-base-coin.html): sending coin safely
- [PAIbridge base: token](src-bridge-base-token.html): calling a token safely
- [PAIbridge base: span_ledger](src-bridge-base-span-ledger.html): the ledger a token keeps for each bridge
- [PAIbridge: Breaker](src-bridge-breaker.html): stops a part when a figure goes out of range
- [PAIbridge on Hedera: hbarPAI](src-bridge-hedera-hbar-pai.html): PAI on Hedera, in front of Hedera's token service
- [PAIbridge on Hedera: HederaWell](src-bridge-hedera-hedera-well.html): the well on Hedera
- [PAIbridge on Hedera: HederaSwap](src-bridge-hedera-hedera-swap.html): HBAR to PAI and back
- [PAIbridge on Hedera: IHTS](src-bridge-hedera-ihts.html): Hedera's token service, as an interface
- [PaiMint: the prepaid balance for paying in PAI](src-paimint.html): deposit once, pay many mints by signed voucher; draft, not deployed
- [PAIin: AR in, credited in PAI](src-paiin.html): credits an AR payment to a PaiMint balance on the signatures of two benches of watchers; draft, not deployed


## Where they come from

- Names and agents: [AgenticPlace/marketspace](https://github.com/AgenticPlace/marketspace).
- The bridge: the PAIbridge repository, copied by `deploy/vendor_bridge.py`. The commit and the sha256 of every file are in `bridge/paibridge/PROVENANCE.json`.

A source page shows what we wrote. Whether an address runs it is a separate question: [Contracts](contracts.md) says how to check.
