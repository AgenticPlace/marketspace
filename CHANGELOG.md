# Changelog

## 2026-12-07: the bridge's quote checked against receipts; the handoff as requests waiting (local, not uploaded)

- **The Drawbridge quote now matches what the chain charges.** One live crossing each way showed the Hedera quote 4.9 % high (7.061 HBAR shown, 6.730 charged) and the toll 19 to 30 % high. The toll is priced on the gas the contract counts, Hedera's cost on the network's price (not the relay's padded one) and on the gas the latest raise used. The gas station panel and both FAQ pages (1.1618, not 1.618) are corrected with it. Evidence: `test/logs/2026-12-07/drawbridge-quote-vs-receipt.log`.
- **A raise sent by a relayer for a smart account** no longer shows a negative refund; the tracker says the refund is inside the relayed call.
- **OVERLORD page, Requests waiting:** the live deployments waiting for bankon.eth, one row per handoff step, each state read from the chains. The list is `deploy/handoff.json`, served only through the server gate to a session recognised as OVERLORD; it is not in the site's files.
- **Chain choice popup** on the OVERLORD page: before the wallet is moved to another network the page asks *Do you want to connect to "<chain>"?* YES sends the wallet's switch request and reads the chain back; NO, Escape or signing out closes it and changes nothing.
- **Record corrected:** Base handoff step 6 was authorised by bankon.eth with a signed one-call delegation that a relayer sent, not by a transaction it signed itself (`testnet/proof.json`, `bloxchain/`).

## 2026-12-07: our own registry for bankon.eth names, prepared for live chains (not deployed)

- **NameRegistry** (`ens/contracts/src/name_registry.sol`): registry, registrar and resolver in one contract with no imports. Each `label.bankon.eth` is an ERC-721 token that only its owner can move or edit. Anyone mints by paying the price. ENS resolves the names by wildcard resolution (ENSIP-10) once bankon.eth's resolver is set to the registry, one call that the same call undoes.
- **Every EVM chain, one address.** Placed through Create3d from bankon.eth's address with the salt `bankon.names.11wof0o` it is at `0x137B60cE0929E119bf8C9ECE6f9Ae131CfE88888` wherever the factory is (read today: Ethereum, Optimism, Polygon, Arbitrum One, Base, Base Sepolia, Hedera testnet; not BNB Smart Chain, Avalanche or Sepolia). Built for the "paris" EVM.
- **Checked against the earlier name specifications:** labels ENS clients cannot normalise are refused (two hyphens as third and fourth characters, ENSIP-15); `multicall` writes several records in one transaction; `renounceOwnership` lets the owner give its powers up for good; the default reserved list is the name desk's; on Ethereum the default price is the desk's table in USDC. The address was chosen by grinding `bankon.names.` salts: it opens 137 and closes 88888.
- **Collected in the chain's own coin, not in USDC** (operator, 2026-12-07). Names are priced in dollars (the desk's table) and paid for in ETH on Ethereum or HBAR on Hedera at the rate of the moment; exactly the price goes to the payee and any excess returns in the same transaction. The rate comes from a separate contract with no owner: `CoinRate` (`ens/contracts/src/coin_rate.sol`, one Chainlink feed, dollars or bitcoin as the unit) or `HbarRate` (`hbar_rate.sol`, Hedera's own exchange rate at `0x168`). A stale rate stops sales. The owner can fall back to plain coin prices.
- **Rehearsed** on forks of Ethereum and Base: 126 checks, 0 failing (`ens/test/rehearse-name-registry.sh`). Nothing was sent to a real network.
- **Handoff** in `deploy/`: `OVERLORD_HANDOFF.md` (who signs what, and what cannot be undone), `name-registry.json`, the artifact. `ens/scripts/deploy-name-registry.sh` prints every call and sends only with `--send`.
- ENS documentation links on subnames, registries and custom resolvers added to `docs/reference/REFERENCES.md`.

## 2026-12-07: RAGE search on every page, the OVERLORD protocol, the roadmap rewritten (local, not uploaded)

- **RAGE search.** The ragebar that runs on rage.pythai.net is on every page: `/` or the RAGE button opens the full-screen field. `www/ragebar-immersive.js` and `.css` are copied unchanged from GATERAGE/ragebar (1.3.7, Apache-2.0); `www/ap-rage.js` holds this site's settings and loads the field on first use. It asks mindX's ragesearch service (words, meaning and the atlas, joined by rank; the rage articles, RAGE's own documents and the DeltaVerse). The WordPress leg is off: this site has none. Checked locally: "agenticplace" returned 10 results from 2 of 2 legs. The service answers the live site's address only, so on a local copy the search is refused by the browser.
- **The Command field** lists names under bankon.eth as you type (the classic ragebar inside the field), and `rage <words>` opens RAGE search on a question. `/` now opens RAGE search, not the Command field.
- **The OVERLORD protocol.** Operator-only material is no longer on the site: the roadmap's "Blocked on you" section and its two filters, the count of items needing an OK, the operator's to-do page and `overlord/todo.json`. The OVERLORD reads the list after a login333 sign-in: the agent server answers `GET /login333/overlord/todo` only for a session it recognises at the OVERLORD rung or above (`agent/src/login-wire.ts`, 6 tests). The route is not deployed yet. The live site's sign-in now points at the agent server.
- **The roadmap** opens with where we got to (six steps, each with what is still open), the handoff to live chains, and where this goes.
- **Names** opens on `bankon.eth`. A bankon.eth name is still a request held in escrow, not a registration on Ethereum.
- The tool pages share the iNFT page's form style. The landing page opens on the four tools. agenticplace.pythai.net's own landing page forwards to `/marketspace/` (`deploy/docroot/redirect/redirect.py off` restores it).

## 2026-12-06 (evening): four tools, one page each

- The four tools are each one page with one job: [names](www/names.html), the [Drawbridge](www/drawbridge/index.html), the [iNFT minter](www/mint.html) and the [THOT minter](www/thot.html). The menu lists them first. Contracts and the docs moved to the footer.
- Explanations left the tool pages. A "?" beside a field opens a short popup note (the browser's own popover, no script), and each tool has its own explanation page: `www/names-faq.html`, `www/drawbridge/faq.html`, `www/mint-faq.html`, `www/thot-faq.html`. The main FAQ opens with the four.
- Parts that shared a page have their own: agent records (`www/names-records.html`), the name desk with prices, free names, pending requests and paid orders (`www/names-desk.html`), your crossings and find a crossing (`www/drawbridge/crossings.html`), recently minted iNFTs (`www/mint-recent.html`), look up a THOT (`www/thot-lookup.html`). Looking up a name is `www/ens.html`.
- **New: the THOT minter** (`www/thot.html`, `www/thot.js`). It calls `THOT_v1.commit` on Hedera testnet, reads the connected wallet's pillar role, works out the token id as the form is filled and runs a dry run before the wallet opens. Only an address with the pillar role can mint: today that is the address bankon.eth resolves to. Checked against the live contract with a stand-in wallet: the pillar address passes the dry run, another address is refused. No THOT was minted.
- Not done: none of the changed pages was signed with a real wallet extension in this pass. Nothing is uploaded to the live site.

## 2026-12-06 (late): what the public description names

- `docs/TESTNET_PROOF.md` exists again: a short page with the last result that points to the full page in `docs/status/`. The checker writes both.
- `/marketplace` and `/markets/` on agenticplace.pythai.net: forwarding pages to `/marketspace/` are written in `deploy/docroot/`. Not uploaded yet: the site root needs the operator's OK. The earlier pages are not brought back.
- OVERLORD: a page to mint `name.bankon.eth` by hand, from wallet recognition through a signature to the mint (`www/overlord/names.html`). Tested on a mainnet fork; nothing sent on mainnet.
- Names page: a form where a name's owner writes its agent records (endpoints, the ERC-8004 tie) to its own resolver on Sepolia in one wallet step. Tested on a fork; the same call sent live for marketspace.agenticplace.eth.
- Bridge page: says what an empty wallet needs and where to get it; checks that the receiving Hedera account can hold hbarPAI before the wallet opens.

## v1.0.0 · 2026-12-06 · the ETHGlobal Agentic Markets 2026 release

The hackathon version. Everything below is on public testnets and can be used from a browser at
<https://agenticplace.pythai.net/marketspace/>. Nothing is on a mainnet. Nothing is audited.
Every address and transaction is in [`testnet/proof.json`](testnet/proof.json) and is checked live into
[`docs/status/TESTNET_PROOF.md`](docs/status/TESTNET_PROOF.md).

### Live on testnet
| Part | Network | Where |
|---|---|---|
| The agent: account, ERC-8004 identity (agentId 222), the iNFT it owns | Hedera testnet (296) | account `0.0.11711769` |
| Its books: a Consensus Service topic only the agent can write | Hedera testnet | topic `0.0.11711903` |
| iNFT4 suite (iNFT_7857, THOT, Fee, Agency) | Hedera testnet | [`contracts/inft4`](contracts/inft4) |
| The bridge (Drawbridge, Troll, CreditWell, Treasury), PAI, swapPAI | Base Sepolia (84532) and Hedera testnet | [`bridge/drawbridge/deployments/testnet.json`](bridge/drawbridge/deployments/testnet.json) |
| The agent's name and records on ENSv2; protected subnames under a test copy of bankon.eth | Sepolia (11155111) | [`ens/`](ens/README.md) |
| NameEscrow and mintPAI: `yourname.bankon.eth` requests, nine prices by length | Base Sepolia | [`ens/deployments/84532.json`](ens/deployments/84532.json) |
| AgentHolderFeeHook (Uniswap v4): 0.1618% for everyone, 0.0618% for agents and holders | Unichain Sepolia (1301) | [`uniswap/hook`](uniswap/hook) |
| The name desk: quotes, name search, escrow payment steps, sign-in server, ENS lookups | `https://agents.agenticplace.pythai.net` | [`agent/deploy/vps-desk.sh`](agent/deploy/vps-desk.sh) |

### From the browser to the testnets
- One sign-in on the entry page, then a tour of the three tracks: Hedera, ENS, Uniswap.
- Bridge PAI between Base Sepolia and Hedera testnet; deposit USDC for PAI and redeem it; swap through Uniswap.
- Register an agent in ERC-8004 on Hedera, and mint an iNFT there.
- Resolve any ENS name on Sepolia in the browser; check and request `yourname.bankon.eth`.
- Ask the v4 hook what fee an address pays, mint a pass, swap.
- Diagnostics and the OVERLORD page read every contract, lane and limit live.
- The bridge card, from Hedera, lists what the connected wallet really holds there (its account, HBAR and every token, from the mirror node), says which token crosses, and says so plainly when the address has no Hedera account.
- The name chooser also looks up any whole `.eth` name on Ethereum and Sepolia, and a 0x address for its primary name.
- A search bar at the top of the entry page and the name chooser: type a word, see names under bankon.eth with their price, and pick one to open the name desk on it, ready to pay. It is the [ragebar](https://github.com/GATERAGE/ragebar) (Apache-2.0, copied unchanged) pointed at the name desk.
- The site wears the colours and type of agenticplace.pythai.net (dark `#0E1117`, panels `#1b1f23`, green `#00cc00`, Inter and Fira Code), with a light scheme of its own.
- A command field on every page (the `<ultimate-input>` element, skinned): type a name, or `mint`, `quote`, `balance`, `deliveries`, `lookup`, `bridge`. It reads both chains and the name desk; it signs nothing.
- The names page answers as you type: status, price, each way to pay and what happens next.
- The Hedera page opens with four things to do on Hedera testnet and lists every Hedera contract with its HashScan link.
- The ENS page answers as you type, on Sepolia or Ethereum, and looks up a 0x address for its name. The answer is a card: avatar, what the agent does, whether its identity is tied to its registry entry, its addresses with copy buttons, and ways to reach it.
- The mint page is compact: a heading, one line and an "iNFT builder" button that opens the form in place (one column, checks in words, live fee, a dry run before Mint). The chain chooser and explanations are folded below.
- New pages `inft.html?id=` and `dnft.html?id=` read one agent token from Hedera testnet: owner, transferable or soulbound, data, its own account, THOT, ERC-8004 identity; and its versions, locked dNFT and named attributes. Owner actions are dry-run first and disabled for anyone else.
- `ens/HANDOFF_BANKON.md`: the state of the real bankon.eth on Ethereum, what the official ENS docs say about issuing subnames, and the ordered steps for the holder. Nothing was sent on mainnet.
- The register page lists the agents the connected wallet has registered (name, agentId, time, transaction) and lets the owner edit one: the form loads its on-chain file, the change is dry-run, then the wallet signs `setAgentURI`. First registration by the operator's own wallet through the page: agentId 531.
- **Live mint on the Names page.** `AgentNames` (`ens/contracts/src/agent_names.sol`), an ENSv2 registrar on Sepolia at `0x2ECb07C042C1058Abe2285BBDa30d7bD853BD19E`: anyone mints `yourname.agenticplace.eth` by paying the price in one transaction and receives the token and its own resolver. 43 checks on a Sepolia fork; first mint `marketspace.agenticplace.eth`. The page opens on it. Not audited.
- The Names page has a section on names for agents with the official ENS references (ENSIP-25, 26, 28, 31; subnames in ENSv2 and in the Name Wrapper).
- `NameMint` (`ens/contracts/src/name_mint.sol`): anyone mints `yourname.bankon.eth` by paying its price in one transaction on Ethereum; the holder of bankon.eth sets prices, payee and reserved labels and can close it. 66 checks pass on a mainnet fork. The Names page is wired to it and says "not open yet" until its address is put in `www/name-mint.json`. Not deployed, not audited.
- A map of every official ENS contract on Ethereum and Sepolia (98, ENSv1 and ENSv2), each checked for code on chain, with the files here that use it: `docs/reference/ENS_CONTRACTS.md` and `ens/config/contracts.json`, generated by `docs/review/ens_map.py`.
- [Contracts](www/contracts.html): all 35 live testnet contracts in one place, each with its explorer link and the page that uses it.

### Not in this release
- No payment from an outside customer; the agent's one sale is from our own test buyer.
- The public desk host holds no key: x402 sales, `mcp` and `a2a` answer 503 there. The agent itself sells from the operator's machine.
- An accepted `bankon.eth` name is not registered on Ethereum: NameDesk is not deployed and needs the holder's approval.
- The handoff of the testnet bridge and the iNFT roles to bankon.eth: those signatures are the operator's.
- The hook's holder token on Unichain Sepolia is a labelled stand-in for the iNFT, which is on Hedera.
- The 0.0031618 swap rate of the fee rule is not in any contract; the gas part of the rule is.

### Tests
See [`test/README.md`](test/README.md) and `test/logs/2026-12-06/release-v1.0.0-tests.log`.
