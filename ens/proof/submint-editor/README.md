# The submint editor: proof of each step

The submint editor is the Profile page of the office of the registrar. The holder of a name under `mindx.eth`, or of
`mindx.eth` itself, uses it to claim, edit, show and hand over the name from their own wallet:
[open it](https://agenticplace.pythai.net/marketspace/main/registrar/profile.html?name=mindx.eth).

Step 1 is the name arriving with its holder. From step 2 on, each was signed by the holder of `mindx.eth` or of the name itself,
in their own wallet. Nothing here asks for belief: follow a link, or
read all of it back from Ethereum with one command.

```
node test/profile/proof.test.mjs <path to viem-2.58.8.js>
```

## The steps on Ethereum

Times are UTC. The fee is Ethereum's own, in ETH.

| | Time | What happened | Call | Block | Fee | Transaction |
|---|---|---|---|---|---|---|
| 1 | 2026-12-25 11:20 | mindx.eth arrives in the wallet of its holder | `safeTransferFrom` | 26707041 | 0.000170 | [0xab4b…b12f](https://etherscan.io/tx/0xab4b94be14b3ee0cfbe1c30c1bb1e23be53d9b1603ac86fd9697dc56c2a5b12f) |
| 2 | 2026-12-25 12:45 | bankon.mindx.eth is issued by the holder of mindx.eth, without payment | `issue` | 26707459 | 0.001223 | [0x314e…b176](https://etherscan.io/tx/0x314ed2606f64a82ce0bbcebf16827524366906b1516bf167883969e37403b176) |
| 3 | 2026-12-26 00:46 | incredible.mindx.eth is minted and paid for | `mint` | 26711037 | 0.001028 | [0xd50c…6e31](https://etherscan.io/tx/0xd50c94ecdf0a6f7805a1ee6b868c1ba818fa757009ccc83723d06e667b086e31) |
| 4 | 2026-12-26 11:48 | bankon.mindx.eth is edited by its holder: description and web address | `multicall` | 26714326 | 0.000228 | [0xb7f8…6950](https://etherscan.io/tx/0xb7f86087d6b2215ff97771bfbc9d167214d5c2aeb52cdd32a0a52291edd16950) |
| 5 | 2026-12-26 12:11 | bankon.mindx.eth gets its banner | `setText` | 26714440 | 0.000238 | [0x7afa…856f](https://etherscan.io/tx/0x7afa1fcedc11f353b1606ec8b73bb86c9fed4d95a0b4a4ee1e49661f8292856f) |
| 6 | 2026-12-26 12:35 | mindx.eth is claimed, 1 of 2: a place for its records that only its holder controls, with the profile copied in | `deployProxy` | 26714559 | 0.000949 | [0x83cf…7538](https://etherscan.io/tx/0x83cfb303ff84748a4468c7ab3f1f352c3b6dee38d5e710db697eee742ddd7538) |
| 7 | 2026-12-26 12:35 | mindx.eth is claimed, 2 of 2: the name is pointed at it | `setResolver` | 26714560 | 0.000084 | [0x3f24…b44c](https://etherscan.io/tx/0x3f243ae42d939a74257fe34d85c410950ef68c33d5b34c6f9de0b7a76f28b44c) |
| 8 | 2026-12-26 12:48 | the holder shows as mindx.eth | `setName` | 26714627 | 0.000236 | [0xcebb…d2e9](https://etherscan.io/tx/0xcebbd6874e902867a046604bb682655537cd6b4887106efbda13d5c287fad2e9) |

Step 3 also paid the price of the name, 0.000632 ETH. The same data, for a program: [`proof.json`](proof.json).

## What Ethereum says now

Read 2026-12-26 12:54:56 UTC.

| Name | Holder | Pays | Holder controls its records | SOVEREIGN | Holder shows as |
|---|---|---|---|---|---|
| mindx.eth | [0x6660…0666](https://etherscan.io/address/0x66604f48ef245f60C5E0cF8f94446cd6832f0666) | its holder | YES | YES | mindx.eth |
| bankon.mindx.eth | [0x92d7…4871](https://etherscan.io/address/0x92d7795EF1e654543b15a3945ABe9a6B620b4871) | its holder | YES | NO | no name |
| incredible.mindx.eth | [0x92d7…4871](https://etherscan.io/address/0x92d7795EF1e654543b15a3945ABe9a6B620b4871) | its holder | YES | YES | no name |

SOVEREIGN is granted by `mindx.eth` for a name that is paid for. Names of 13 characters or more are free and not sovereign by
default. Neither is a name `mindx.eth` issued without payment, such as `bankon.mindx.eth`. `mindx.eth` is a `.eth` name on
ENS's own registry, where nobody holds the power to remove or redirect one while it is registered.

## The tests

| What was tested | Where | Result | Run it |
|---|---|---|---|
| Every transaction above, read back from Ethereum: sender, contract, function, contents, block, time, gas | Ethereum | [11 of 11](results/transactions.txt) | `test/profile/proof.test.mjs` |
| Who can and cannot change, remove or move the names, asked of ENS’s contracts by free trial calls | Ethereum | [20 of 20](results/names-on-ethereum.txt) | `test/profile/names.test.mjs` |
| The live profile pages in a browser | Live site | [4 of 4](results/live-pages.txt) | by hand |
| The live files against the repository, by SHA-256 | Live site | [14 of 15](results/live-files.txt) | by hand |
| Claiming, editing, handing over, making sovereign: real transactions | Private copy | [25 of 25](results/claim-and-handover.txt) | `test/profile/handover.test.mjs` |
| A stranger pays ENS for more years of mindx.eth, in USDC and DAI: real transactions | Private copy | [16 of 16](results/extend.txt) | `test/profile/extend.test.mjs` |
| The claim and its next step, clicked through in a browser | Private copy | [25 of 25](results/browser.txt) | by hand |
| The history of builds and its signed record | Ethereum and Base | [14 of 14](results/builder.txt) | `test/builder/builder.test.mjs` |

**Ethereum** and **Live site** tests read the real thing. A **private copy** is Ethereum's state copied to one computer at that
moment: transactions there are real to the contracts and reach nobody. "By hand" runs have no script in this repository.

The live site ran commit `5ca3d93` when it was read. One of its files, `builder-core.js`, had gone missing from the web server
after its upload was verified, and is counted as a failure above. The claim card, the ownership panel and *Keep mindX on ENS*
are newer than that commit: they were tested on the private copy, and were not on the live site when this was written.

## Pictures

| The claim (private copy) | After it (private copy) | The live page |
|---|---|---|
| ![The claim card](claim.png) | ![The ownership panel](owner.png) | ![The live profile of mindx.eth](live-mindx-eth.png) |

Text and data: Apache-2.0. Copyright (c) 2026 BANKON. All rights preserved.
