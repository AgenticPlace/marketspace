# AgenticPlace marketspace: the documentation

> **Test network record, complete.** This book is the work on the test networks, kept as it was. Mainnet has its own book: [Names and agents](https://agenticplace.pythai.net/marketspace/main/docs/).

This is the table of contents of the whole project, in reading order. Read it top to bottom like a book, or jump to a part. Every Markdown file in the repository is listed here exactly once.

- **On the site** the same book is at `www/docs/` (one page per chapter, with previous and next).
- **How it is built:** this file is the manifest. `python3 docs/review/build.py` reads it, renders every chapter, and fails if a document is missing from this list or a link is broken.
- **Where the files live:** project-wide documents are in `docs/project/`, `docs/status/` and `docs/reference/`. A document about one component stays beside that component's code.

If you only have ten minutes: read part 1, then [the roadmap](status/ROADMAP.md) and [the proof of testnet](status/TESTNET_PROOF.md).

**Use it.** The [README](../README.md#use-it) lists every page you can open against the live testnet contracts (the bridge, PAI, agent registration, the agent's books) and the commands that need no key. On chain: [the agent's ledger](https://hashscan.io/testnet/topic/0.0.11711903) · [the agent's account](https://hashscan.io/testnet/account/0.0.11711769) · [every address, re-checked live](status/TESTNET_PROOF.md).

**Where things stand (2026-12-05 UTC).**
- **Branches:** `main` is production, `testnet` holds the source deployed at the testnet addresses, `next` is where work lands before `main`.
- **Live on testnet:** the agent and its public ledger (four lines, the fourth a real x402 payment from our own test buyer), the bridge on Base Sepolia and Hedera, hbarPAI and its SaucerSwap pool, swapPAI, the agent's ENS name.
- **Not yet:** revenue from a third party, a public address for the agent, the site upload, the v4 hook's deployment, the production bridge's deployment.
- **For the submission:** [the submission package](project/SUBMISSION.md), then one page per prize under [docs/project](project/) (`TRACK_*.md`).
- **By folder:** each component has its own roadmap, listed under "Roadmaps by folder" at the end of this file.

## 1. Start here

- [README](../README.md): the submission. What the agent is, how it earns and spends, where each partner's technology is used, and the status of every part.
- [Pre-existing work](../PREEXISTING.md): what existed before the event, with origin repositories and commits.
- [AI attribution](../AI_ATTRIBUTION.md): which files and parts were AI-assisted, as the rules require.
- [The agency build](project/agency.md): what goes onto Base, each transaction in order, and what it means for the protocol.
- [The 100 year plan](project/100yearplan.md): a roadmap, not built: how names under mindx.eth can last 100 years, what it costs, paying for it from the fees, and the record on Arweave.
- [Architecture](project/ARCHITECTURE.md): the components, the trust boundaries, and where the keys live.
- [The 100 year plan](project/100yearplan.md): a roadmap, not built: how names under mindx.eth can last 100 years, what it costs, paying for it from the fees, and the record on Arweave.

## 2. The agent

- [The agent runtime](../agent/README.md): the keyless server, the signer that holds the key and enforces every limit, the x402 rails, the HCS ledger, the treasury swap, and how to run it.
- [Agent accounts on Hedera](project/AGENT_ACCOUNTS.md): Hedera's Agent Accounts compared with ours, and the owner's allowance.
- [x402 on Base](reference/X402.md): the payment protocol in full, and what this project implements.
- [TTY in the RAGEbar](reference/tty.md): a real shell on your own computer from the RAGEbar's terminal (T, then tty), through the aptty.py helper: simple, mastery, beyond.
- [The agent vault](../vault/AGENTICPLACE.md): how an agent's key is sealed and used to sign without leaving the vault.
- [keycreator](../keycreator/README.md): making an agent key in a keystore.
- [The markets page](../markets/README.md): the live page of an agent's books, and its upload checklist.

## 3. The bridge

- [Bridge design](../bridge/DESIGN.md): why there is a bridge, the decisions, and the names (basePAI, hbarPAI, gPAI, xPAI).
- [Drawbridge technical reference](../bridge/drawbridge/TECHNICAL.md): contracts, messages, the state of a crossing, fees and the moat, roles, the page, deployment, tests, live crossings, gas and LayerZero costs.
- [Deployments](../bridge/drawbridge/deployments/README.md): every deployed contract mapped to its source and transactions (second deployment, 2026-12-05).
- [Deployments, first](../bridge/drawbridge/deployments/README-v1.md): the first deployment of 2026-12-04, superseded, and its live crossings.
- [Audit, 2026-12-05](../bridge/drawbridge/AUDIT.md): the Treasury reconciled to the unit, findings by severity, measured gas, and what is left before mainnet.
- [Against the cypherpunk4096 standard](../bridge/drawbridge/CYPHERPUNK4096.md): the five commitments, what the live bridge and the production branch meet, and what is left.
- [Findings and fixes](../bridge/drawbridge/FINDINGS.md): what testing and attacks found, numbered, with each fix.
- [The bridge under load](status/TPS.md): 10,000 raises and 10,000 slams on anvil, and what they showed.
- [SaucerSwap](../bridge/SAUCERSWAP.md): turning bridged hbarPAI into HBAR on Hedera.
- [The Drawbridge page's files](../www/drawbridge/README.md): what is in the dapp folder.
- [The governed account](../bloxchain/DESIGN.md): the account that owns the bridge on Base, its roles, the handoff steps to bankon.eth, and the demos.
- [bloxchain folder](../bloxchain/README.md): the tooling behind the governed account.

## 4. Identity and contracts

- [iNFT4, the contract suite](../contracts/inft4/README.md): what the suite is and where it came from.
- [Create3d](../contracts/create3d/README.md): the factory that gives every contract the same address on every chain.
- [RoyalT](../contracts/royalt/README.md): the royalty extension for iNFT. Not part of the bridge.
- [ERC-8004, the earlier contracts](../contracts/erc8004-legacy/README.md): kept for reference.
- [Pinned build artifacts](../contracts/artifacts/README.md): what each file is and where it came from.
- [iNFT_7857](../contracts/inft4/src/iNFT_7857.md): the intelligent NFT.
- [THOT_v3 and THlNK](../contracts/inft4/src/THOT_v3.md): references to data, locked until their royalty is paid, and collections of them.
- [THOT_v1](../contracts/inft4/src/THOT_v1.md): the earlier memory anchor, on Hedera testnet only.
- [Agency](../contracts/inft4/src/Agency.md): creating agents in bulk.
- [Fee](../contracts/inft4/src/Fee.md): the fee contract.
- [IIdentityAdapter](../contracts/inft4/src/interfaces/IIdentityAdapter.md): the identity interface.
- [IRoyaltyPolicy](../contracts/inft4/src/interfaces/IRoyaltyPolicy.md): the royalty interface.
- [ITHOTCommitmentRegistry](../contracts/inft4/src/interfaces/ITHOTCommitmentRegistry.md): the commitment registry interface.
- [THOT and the knowledge economy](../contracts/inft4/THOT_ECONOMY.md): the design behind THOT, and its gaps.
- [Cryptonomics](cryptonomics/README.md): what the protocol sells, what it costs, and who is paid.
- [The permagent](cryptonomics/PERMAGENT.md): the permanent agent (name, iNFT, THOT, page), who owns it, what it costs, and the three prototypes.
- [What an iNFT can hold](cryptonomics/HOLDINGS.md): ETH, tokens, THOTs and other iNFTs in the iNFT's own account, and the three ways to lose one.
- [The OVERLORD handoff](../contracts/inft4/OVERLORD_HANDOFF.md): the roles bankon.eth holds and how they were handed over, with the Hedera testnet section.
- [ENS](../ens/README.md): what the agent's ENS name carries.
- [ENS plan](../ens/PLAN.md): the records and the flow on ENSv2 Sepolia.
- [The name desk](../ens/NAME_DESK.md): subnames of agenticplace.eth sold over x402, with prices, routes, the page and the agent's path.
- [ENS records files](../ens/agents/README.md): one file per name, and what each field means.
- [bankon.eth on Sepolia](../ens/agents/bankon-sepolia/README.md): the testnet copy on ENSv2 with three subnames, and how subname holders and the parent are protected.
- [bankon.eth records](../ens/agents/mainnet/README.md): the inputs of the mainnet path; nothing there is on chain.
- [ENS configuration](../ens/config/README.md): the protocol addresses per network, field by field.
- [NameEscrow, mintPAI and NameDesk](../ens/contracts/README.md): bankon.eth subnames paid with PAI, USDC or ETH, pending until accepted or rejected, then registered by a contract that can do nothing else; not deployed.
- [The ENS script](../ens/scripts/README.md): every agentens.sh command, its inputs and its safety rules.
- [ENS tests](../ens/test/README.md): the offline suite and the fork rehearsals.
- [ENS test logs](../ens/test/logs/README.md): dated results, each with the command that produced it.
- [agent-2, the context record](../ens/agents/agent-2.context.md): the text record of the second agent, for the spawn and prune demo.
- [agent-8004's context record](../ens/agents/agent-8004.context.md): the text published as the agent's ENSIP-26 context.

## 5. Partners

- [Hedera](../hedera/README.md): what was built on Hedera, and the deploy tools.
- [Hedera deployment](reference/HEDERA_DEPLOY.md): how the suite was deployed on Hedera testnet.
- [Rehearsals](../hedera/deployments/rehearsals/README.md): fork rehearsals, kept apart from real receipts.
- [Uniswap](../uniswap/README.md): where Uniswap is used, with the contract lines.
- [AgentHolderFeeHook](../uniswap/hook/README.md): the v4 hook that gives agent holders a lower fee.
- [Uniswap developer feedback](../FEEDBACK.md): the feedback the Uniswap prize asks for.
- [What each prize asks for](project/PRIZES.md): the partner prizes, their requirements, and how each is met.
- [Submission package](project/SUBMISSION.md): every field of the form drafted, what must not be claimed, and the operator's checklist.
- [Hedera, Most Profitable Agent](project/TRACK_HEDERA_PROFITABLE.md): each prize requirement, what is met, and how to recompute the agent's books.
- [Hedera, Smartest DeFi Agent](project/TRACK_HEDERA_DEFI.md): the treasury rule, its guards, and a dry run to try.
- [Uniswap, Build with Uniswap](project/TRACK_UNISWAP.md): the v4 hook and swapPAI against each prize requirement.
- [ENS, AI Agents with ENSv2](project/TRACK_ENS.md): each requirement and feature, what is live on Sepolia and what is only rehearsed.
- [ParticleCS, Bloxchain](project/TRACK_BLOXCHAIN.md): not one of the three prizes entered; where the governed account stands.
- [Built on Hedera, the Continuity track](project/TRACK_HEDERA_CONTINUITY.md): what existed before the event, what is new with its commits, and each rule of the track beside its evidence.

## 6. Operations

- [The operator's to-do](../operator_todo.md): every step the OVERLORD (bankon.eth) still has to take, with commands and costs.
- [Roadmap](status/ROADMAP.md): status at a glance, the critical path, and every item with its proof.
- [Demo video script](project/VIDEO_SCRIPT.md): the script for the video.
- [Announcement](project/ANNOUNCEMENT.md): the post for Discord and partner channels.

## 7. Proof and tests

- [Proof of testnet](status/TESTNET_PROOF.md): every testnet claim, checked live against the chains.
- [Proof of testnet, the short page](TESTNET_PROOF.md): the path the project description names; it gives the last result and points to the full page.
- [Tests and logs](../test/README.md): every suite and log from this week, and how to run them again.
- [iNFT4 tests](../contracts/inft4/test/README.md): the contract suite's tests.
- [The vendored THOT registry](../contracts/inft4/src/vendor/mindX/README.md): mindX's registry, unedited; deployed with the suite since v4.4.0.
- [iNFT4 audit package](../contracts/inft4/AUDIT.md): what ships, the tests, the findings, the open items.
- [iNFT4 red-team pass](../contracts/inft4/RED_TEAM.md): the hostile review's results.
- [Hostile report A](../contracts/inft4/test/hostile/A_REPORT.md): the attacker as an ordinary user.
- [Hostile report B](../contracts/inft4/test/hostile/B_REPORT.md): invariants and economics.
- [Hostile report C](../contracts/inft4/test/hostile/C_REPORT.md): privileged keys and operators.
- [iNFT4 changelog](../contracts/inft4/CHANGELOG.md): changes to the interface, storage and invariants.
- [Carried forward](../contracts/inft4/CARRIED_FORWARD.md): lessons from two earlier launches, applied here.

## 8. Reference

- [ENS workshop notes](reference/ENS_WORKSHOP.md): what the ENS speakers said at Agentic Markets 2026, point by point against this project, and the links they named.
- [Minting names from the Names page](../ens/NAME_MINT.md): AgentNames, live on Sepolia (yourname.agenticplace.eth as an owned token with its own resolver, in one payment), and NameMint for yourname.bankon.eth on Ethereum, rehearsed and not deployed.
- [Handoff: from testnet to the real bankon.eth](../ens/HANDOFF_BANKON.md): bankon.eth's state on Ethereum read today, what the official ENS docs say about issuing subnames, and the ordered steps the holder signs.
- [NameRegistry: our own registry for bankon.eth names](../ens/NAME_REGISTRY.md): each name a token only its owner controls, resolved by ENS through wildcard resolution, at one address on every EVM chain through Create3d. Rehearsed on forks, not deployed.
- [The OVERLORD handoff: production contracts awaiting a signature](../deploy/OVERLORD_HANDOFF.md): what goes to live chains and in what order, who signs each step, and what cannot be undone. Starts with ENS.
- [The deploy folder](../deploy/README.md): the handoff, its machine twin and the artifact that is placed.
- [The ar.io SDK bundle for the overlord names page](../deploy/arns-bundle/README.md): how the one browser file that reads and writes ar.io names is built, and how the list of a name's records is written at deploy time.
- [How a contract can own another contract](reference/CONTRACT_OWNERSHIP.md): what ownership is, how the mindx.eth minter owns and uses other contracts, how to add functions that way, and what to watch for.
- [ENS contracts: the map](reference/ENS_CONTRACTS.md): every official ENS contract on Ethereum and Sepolia, checked on chain, with the files here that use it, and our own (generated).
- [Prefix names on ar.io](reference/PREFIX_NAMES.md): bankon, overlord, spintrade, dreamodus and deltaverse, each featured with its own purpose and look; what the holder of a prefix can do and what the owner of the main name can; the words (generated).
- [References](reference/REFERENCES.md): the primary sources, as a map of the local mirror.
- [x402 URL map](reference/X402_MAP.md): the x402 documentation mapped to the mirror.
- [Hedera docs map](reference/HEDERA_DOCS_MAP.md): the Hedera documentation mapped to the mirror (generated).
- [Our contracts against Hedera's code snippets](reference/HEDERA_SNIPPETS_REVIEW.md): what we took from Hedera's examples, where ours is stricter, and what is worth doing next.
- [Branding](project/BRANDING.md): each sponsor's brand terms, and where logos may appear.

## 9. Imported design notes and deploy material

These came in with the pre-existing code. They describe the origin projects, and some of what they describe was not imported; [the import record](../bridge/drawbridge/IMPORT.md) and [Pre-existing work](../PREEXISTING.md) say what was.

- [Drawbridge, the imported README](../bridge/drawbridge/README.md): the origin project's overview.
- [Import record](../bridge/drawbridge/IMPORT.md): the origin commit and the state at import.
- [Salt registry](../bridge/drawbridge/SALT_REGISTRY.md): the CREATE2 salts.
- [PAI multichain, Spring and Drawbridge](../bridge/drawbridge/docs/02_pai_multichain_spring_drawbridge.md): design note.
- [Troll, the golden gateway](../bridge/drawbridge/docs/03_troll_golden_gateway.md): design note.
- [CREATE2 salt conventions](../bridge/drawbridge/docs/04_create2_salt_conventions.md): design note.
- [Drawbridge v2, Troll and RoyalT](../bridge/drawbridge/docs/05_drawbridge_v2_troll_royalt.md): design note.
- [iNFT4 deploy runbook for 0G](../contracts/inft4/DEPLOY.md): the mainnet ceremony on 0G, as imported.
- [DeployINFT4 script](../contracts/inft4/script/DeployINFT4.md): notes on the deploy script.
- [DeployOps](../contracts/inft4/script/DeployOps.md): the staged deploy template.
- [The OVERLORD handoff, document of record](../deploy/OVERLORD_HANDOFF.md): what bankon.eth signs onto live chains: names, the bridge, the iNFT suite (section 3) the BANKON PYTHAI token (section 4) the MASTERMIND token (section 5) and SCIEN·TIFIC on five more chains (section 6).
- [After the signature](../contracts/inft4/AFTER_SIGNATURE.md): explorer verification, the receipt, the live proof and the site wiring for the iNFT suite.
- Pre-flight reports, 2026-12-10: [Base](../contracts/inft4/preflight/PREFLIGHT-8453.md), [Ethereum](../contracts/inft4/preflight/PREFLIGHT-1.md), [0G Aristotle](../contracts/inft4/preflight/PREFLIGHT-16661.md), [Hedera](../contracts/inft4/preflight/PREFLIGHT-295.md).
- [BANKON PYTHAI review](../contracts/bankon-pythai/AUDIT.md): the token's findings and tests.
- [SCIEN·TIFIC on further chains](../contracts/scientific/README.md): the live call, unchanged, for five more chains.
- [MASTERMIND review](../contracts/mastermind-token/AUDIT.md): the MIND token's two audits, their fixes and tests.
- [BROBOT example](../contracts/inft4/examples/brobot/README.md): the first mint candidate.

## 10. Appendix

- [Changelog](../CHANGELOG.md): what is in release v1.0.0, and what is not.
- [The original plan](project/plan.md): the plan committed at the start, as the rules require.
- [Tachi](../tachi/README.md): a partner that was not entered; reference only.

## Roadmaps by folder

- [The bridge](../bridge/ROADMAP.md): testnet state, and the list before a live network.
- [The agent](../agent/ROADMAP.md): what was built on 2026-12-05, what is open, and the steps to first revenue.
- [Hedera](../hedera/ROADMAP.md): deployment scripts and the Continuity record.
- [ENS](../ens/ROADMAP.md): the second agent, minting as a service, and the bankon.eth decision.
- [Uniswap](../uniswap/ROADMAP.md): the hook, its tests and the steps to deploy it.
- [The /markets/ page](../markets/ROADMAP.md): what was corrected and what the upload needs.
- [The governed account](../bloxchain/ROADMAP.md): the handoff repeated for the redeployed bridge.
- [Contracts](../contracts/ROADMAP.md): iNFT4, Create3d, RoyalT, and tests that have not been run.
- [The vault and keycreator](../vault/ROADMAP.md): review findings and open decisions.
- [keycreator](../keycreator/ROADMAP.md): a pointer to the vault's roadmap, and one known limit.
- [Tests and logs](../test/ROADMAP.md): what has to be re-run and recorded.
- [The site](../www/ROADMAP.md): what is open before the upload.
- [Tachi](../tachi/ROADMAP.md): not entered in this event.

## The main site's own book

What a visitor to `/marketspace/main/` reads: real names and agents on mainnet. Built by `deploy/build_main_docs.py` into `deploy/main-pages/docs/`.

- [Its contents](main/index.md): the manifest of that book, and where things stand.
- [The six steps, in any order](main/start.md)
- [What it costs](main/costs.md)
- [Your wallet](main/wallet.md)
- [What is checked, and what is not](main/trust.md)
- [Identity, kept simple](main/identity.md)
- [Mint yourname.mindx.eth](main/name.md)
- [Ordinary or sovereign](main/sovereign.md)
- [Manage your name](main/manage.md)
- [How long a name lasts](main/years.md)
- [The iNFT](main/inft.md)
- [The listing](main/listing.md)
- [THOT](main/thot.md)
- [The dNFT](main/dnft.md)
- [Permanent pages and ar.io names](main/permaweb.md)
- [A web address for your agent](main/address.md)
- [Using it without a browser](main/builders.md)
- [Contracts](main/contracts.md)
- [Words](main/words.md)
