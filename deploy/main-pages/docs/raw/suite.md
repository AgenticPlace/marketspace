# For programs and models

The book also exists as files a program or a language model can read directly. They are built with the pages, from the same sources.

| File | What it is |
|---|---|
| [suite/mainnet.json](suite/mainnet.json) | the map as data: every contract, its chain, address, state and signer, with a link to its raw source and that file's sha256 |
| [llms.txt](llms.txt) | a short index: each chapter and each source, with a link to its plain text |
| [llms-full.txt](llms-full.txt) | every chapter as one text |
| `raw/<chapter>.md` | one chapter as Markdown |
| `raw/<contract>.sol` | one contract's source, alone |

## Reading the map

- `groups[].state` is `live`, `planned` or `superseded`. Treat only `live` as deployed.
- `groups[].contracts[].address` on a planned group is where it will be, not where it is. `testnetAddress` is where it runs on the test networks.
- `mints[]` lists each thing a person mints: the chain, the contract, the call, and what is paid.
- `signers` says who signs what. No program signs for any of them.
- `pontifex` names the matching suite in the DeltaVerse contract deployer, where there is one.

The same check the book is held to: `python3 deploy/check_mainnet_map.py` reads the chains and refuses a state they do not show.

## In the contract builder and the deployer

The map follows the vocabulary of the `deltaverse.suite/1` format: a group is a suite, a contract carries its source and its description. The Base group is the `inft4-canonical` suite there. The names and bridge groups have no suite there yet; each can be made from its Foundry project with that tool's own `suite.mjs from`.

## What it must not be used for

The map is a description. It is not a permission. A model that reads it knows what exists; it does not thereby know that anything is safe, audited or approved. **No outside audit** applies to every contract in it.
