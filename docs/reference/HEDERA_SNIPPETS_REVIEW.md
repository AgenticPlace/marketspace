# Our contracts against Hedera's code snippets

A review of the bridge and the contract suite against [hedera-dev/hedera-code-snippets](https://github.com/hedera-dev/hedera-code-snippets) (mirror commit `9092a65`) and four Hedera docs pages the operator named on 2026-12-05: [Pyth](https://docs.hedera.com/evm/integrations/oracles/pyth), [LayerZero and OFT](https://docs.hedera.com/evm/integrations/cross-chain/layerzero), [hybrid HTS + EVM](https://docs.hedera.com/evm/tutorials/hedera/hybrid-hts-evm) and [ERC-721 with Foundry](https://docs.hedera.com/evm/tutorials/advanced/erc721-foundry/part1-mint-burn). Where each lives in the local mirror is in the [Hedera docs map](HEDERA_DOCS_MAP.md).

The rule applied: take what the snippets do better; keep ours where ours is stricter. The snippets were read as examples, and no code was copied.

**Scope:** this pass read the snippets listed below and compared them with `hpai_hedera.sol`, `drawbridge.sol`, the page's Hedera handling and the iNFT4 suite's shape. The hybrid HTS + EVM and ERC-721 pages were located and matched to their snippets, not read line by line. The HCS, account, SDK and wallet snippets were not compared.

## What changed because of it

| Snippet | What it shows | What we did |
|---|---|---|
| `convert-usd-hbar-system-contract` | The exchange-rate system contract at `0x168` converts tinybars and tinycents at the rate the network prices fees with. Its own comments say it is not a live price oracle | The bridge card now shows the total cost on Hedera in dollars from `0x168`, labelled as a guide. Read live 2026-12-05: 1 USD = 22.89 HBAR. It is not used for any amount of money |

## Where ours is stricter, and stays

| Snippet or page | Theirs | Ours |
|---|---|---|
| `hts-evm-mint-nfts` (`MyHTSToken`, `…PFWD`, `…KYC`): an HTS token created and managed by a contract | `Ownable`; the contract holds supply, admin, pause, freeze and wipe keys; string `require`s; an HBAR withdraw for the owner | `HPAI`: no owner and no admin key; only the supply and wipe keys, held by the contract; only the bridge can mint or burn; every HTS response other than SUCCESS reverts with a typed error; amounts are bounded to int64 before any cast and dust is refused; name and symbol are checked before the payable create |
| LayerZero page: `HTSConnector` (an OFT whose contract holds the HTS supply key), `OFTAdapter` | A standard OFT: send and receive, the owner sets peers | `DrawbridgeV2` + `HPAI`: the same shape (the contract holds the supply key and mints or burns HTS on a LayerZero message) plus what an OFT does not have: every crossing is confirmed back and closes, a failed mint bounces, a reclaim path, daily limits per lane, a delay on new lanes, a guardian's freeze, and a toll that pays for the confirmation. **Cost of ours:** it is not the OFT interface, so OFT-aware tools do not recognise it |
| `foundry-erc721-mint-burn`, `hardhat-erc-721-mint-burn` | An OpenZeppelin ERC-721 with `Ownable` mint and burn, tested and deployed with Foundry | iNFT4 goes well past this (per-token soulbound or transferable, sealed keys, token-bound accounts, its own hostile reviews; see the iNFT4 audit package). Nothing to take |
| `smallest-hbar-units-smart-contracts` | Inside the EVM, HBAR is in tinybars (8 decimals); over JSON-RPC it is in weibars (18) | Already handled: `toWire` in the page and the signer, and the endpoint quote is converted before a wallet sees it |

## Checked, and the snippet does not match what we measured

| Snippet | Its claim | What our own transactions show |
|---|---|---|
| `excess-gas-partial-refunds` | Hedera charges `max(gas consumed, 80% of the gas limit)`, and `eth_estimateGas` returns static, too-large values | 14 of our Hedera testnet transactions read from the mirror node on 2026-12-05 were all charged exactly the gas consumed, including ones that used 8% and 17% of their limit. So the page's +30% margin on the estimate costs nothing extra on testnet today. Not checked on mainnet: read it there before a mainnet deploy |

## Worth doing next (not done)

| Source | Idea | Why not yet |
|---|---|---|
| `foundry-mainnet-fork-tutorial` (the hedera-forking library) | Run `HPAI` against Hedera's own HTS emulation on a fork. Our tests use a hand-written `MockHTS` | It installs a library and needs `ffi`; an install needs the operator's OK |
| `hss-schedule-sc-calls` (the schedule service at `0x16b`) | A contract schedules its own later call: a moat top-up, or the reclaim of a stuck crossing after its delay, with no keeper | A contract change to a deployed bridge |
| Pyth page (pull price feeds on Hedera) | A second opinion on price for "redeem as HBAR": refuse a swap when the pool's price is far from Pyth's | swapPAI uses no oracle on purpose; on thin testnet pools a check like this would be useful, and it is a design decision |
| LayerZero page (OFT) | An OFT-compatible face on the bridge so OFT tools list PAI | A new contract and a new audit surface |
| `hts-fungible-token-metadata` | Token metadata (icon, description) on the hbarPAI HTS token, so wallets and explorers show it properly | hbarPAI has no admin or metadata key, by design, so its metadata cannot be set after creation; this is for the next deployment |
