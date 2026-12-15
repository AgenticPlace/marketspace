# After the last signature: verify, record, wire the site

Prepared 2026-12-09. Nothing here has been run against a live chain. A chain is **finished** only when all three
parts below are done for it. Until then say **deployed**, never **verified**: verified means the explorer shows the
source with its checkmark.

The addresses and the constructor arguments are in `deploy/docroot/overlord/src/inft.json` (each deployment step has
`at` and `source.args`). The explorer's input for each contract is in `standard-input/<Contract>.json`, made by
`script/standard-input.sh` from this tree. Compiler: solc 0.8.24, optimizer 200 runs, via IR, EVM cancun
(BANKON PYTHAI: no IR, EVM shanghai).

## 1. Explorer verification (blocks "done")

SCIEN·TIFIC is on four chains and its source is on none of their explorers. That is the gap this step closes: do it
the same day as the deployment, one contract at a time, and tick the table.

| Chain | Explorer | How |
|---|---|---|
| Ethereum (1) | etherscan.io | Etherscan API V2 with your own key: `forge verify-contract <address> <artifact> --chain 1 --constructor-args <source.args> --etherscan-api-key "$ETHERSCAN_API_KEY" --watch`. If this Foundry (0.3.0) still calls the retired V1 address, use the explorer's form: "Solidity (Standard-Json-Input)", upload `standard-input/<Contract>.json`, paste `source.args` without `0x` |
| Base (8453) | basescan.org | The same, `--chain 8453`. One Etherscan V2 key serves both |
| Hedera (295) | hashscan.io | Sourcify, no key: `forge verify-contract <address> <artifact> --chain-id 295 --verifier sourcify --verifier-url https://server-verify.hashscan.io`. This is how the testnet suite (296) was verified |
| 0G Aristotle (16661) | chainscan.0g.ai | Not tried from this tree. Read 0G's current instructions on the day; the form that takes Standard-Json-Input works with the same file and arguments |

Never put an API key on a command line that is logged or in a file that is tracked: export it in your own shell.

Every contract is placed through Create3d, so an explorer sees it as created by a contract. Some explorers then ask
for the constructor arguments by hand: they are `source.args`.

| Contract | Ethereum | Base | 0G | Hedera |
|---|---|---|---|---|
| iNFT_7857 | | | | |
| THOT_v3 | | | | |
| THlNK | | | | |
| Agency | | | | |
| ERC6551Registry | | | | |
| iNFTAccount | | | | |
| iNFTEvolution | | | | |
| dNFTEvolution | | | | |
| iNFTAttributes | | | | |
| THOTCommitmentRegistry | | | | |
| BANKON PYTHAI | | not deployed | not deployed | not deployed |

## 2. The receipt

One file per chain: `deployments/<chainId>/inft4.json`, written by hand from the page's own lines ("Step n is on
<chain>: <hash> (block …, … gas)") or by `script/receipt.py <chainId>`, which reads the chain and fills in what the
chain can tell: every address with its code hash, every role's holder, the Agency's launch values, whether the Agency
can mint, the commitment registry, and the block and UTC time it was read. Transaction hashes are added from the
page's lines; the script does not guess them.

**Do not verify against these.** The files under `deployments/mainnet-rehearsal/` are from local copies of the
chains: their transaction hashes and blocks never existed on a live network. The addresses in them are the real
ones, because an address depends only on the factory, the deployer and the salt. An earlier project's record once
carried rehearsal addresses under chain "1"; that is why a live chain's folder is written only from the live chain.

## 3. Live proof, small and public

After the Agency is opened on a chain, one agency of two agents bought from an ordinary wallet proves the fee, the
caps and the mint path on the real network. Record its transaction in the receipt. A sealed mint needs the
kairos-oracle's signature (`~/.deltaverse/identity-aas`, its own key, never bankon.eth's).

## 3a. The canonical tokens' records (later, not part of the list)

Tokens 1 to 3 (savante, jaimla, luvai) are minted with no `tokenURI` (operator's decision of 2026-12-11). When a
bundle is uploaded and has an image, bankon.eth, as holder, sets its record, one signature per token and chain:

    cast send <iNFT_7857> "setTokenURI(uint256,string)" <tokenId> "ipfs://<record cid>" --rpc-url <chain>   # signed in bankon.eth's wallet

The record is ERC-721 (`name`, `description`, `image`) or, if wanted, HIP-412 (`HIP412@2.0.0`: also `type`, and
optionally `creator`, `checksum`); see `src/iNFT_7857.md`, "Token metadata". Check it with Hedera's metadata validator
first. It emits ERC-4906 `MetadataUpdate`, can be changed again later, and leaves `metadataRoot` at zero.

## 4. The site (agenticplace.pythai.net/marketspace)

The site is `www/`, published file by file with the operator's OK each time. Since 2026-12-15 the token pages (`mint`,
`mint-recent`, `inft`, `dnft`, `thot`, `thot-lookup`) read any chain listed in `www/chains.json`. No page has to be edited after a signature:

    python3 deploy/wire_site.py inft <chainId> --check     # what the chain says, nothing written
    python3 deploy/wire_site.py inft <chainId>             # writes www/chains.json, or refuses and says why

It refuses unless the contracts it lists have code, the Agency may mint and is not paused, and its fee goes to bankon.eth. It never
writes from a local copy. Then upload `chains.json` and read one token back from the live page.

- **The chain is in the link.** Token 5 on Base is not token 5 on Hedera testnet, so links carry `?chain=`. A link without one
  opens `chains.json` "home", which stays 296. `wire_site.py home <chainId>` moves it, and old links that name no chain then change meaning.
- `registry.html`, `register.html` and `pai.html` stay on 296: their ERC-8004 agents, ledger and PAI are testnet records.
- `markets/config.json`, `agent/*.json` and `testnet/proof.json` are unchanged. A mainnet proof file is new, written from the receipts.
- `mint-faq.html` and `thot-faq.html` name Hedera testnet in their text: correct it the day the first chain is wired.

The Agency's constructor changed in v4.4.0 (launch values) and it has new reads (`seatCap`, `agenciesPerDay`,
`GAS_PRICE_FLOOR`, `agenciesOnDay`): the mint page shows how many mints are left that day and uses `quote`, which
already applies the floor.
