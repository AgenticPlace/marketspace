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

## The RAGE bar

Every page of this book carries a **RAGE** button. It opens a search field at the bottom right; the `/` key opens it too, and Esc closes it.

Each question is searched two ways at once, and each says whether it answered and how long it took.

| Search | Where it runs | What it finds |
|---|---|---|
| **this book** | in your browser | the book, cut at its headings into a few hundred pieces, ranked with BM25. Nothing about the question leaves the browser |
| **words**, **atlas**, **meaning** | RAGE search, mindX's service on deltaverse.pythai.net | articles on rage.pythai.net: by their words, by their place in the atlas, and by meaning |

- The book's pieces are in [`rage-index.json`](https://agenticplace.pythai.net/marketspace/main/docs/rage-index.json), written by the same build as the pages, so a program can rank them the same way.
- RAGE search speaks the **ragesearch/1** standard: `GET https://deltaverse.pythai.net/ragesearch/search?q=words&legs=fast` answers with each search's result and the joined list. Your words go there only when you type in the field.
- The field is a client written for this book, in the manner of the ragebar of rage.pythai.net. The full ragebar and the Command field are switched off on the rest of the site since 2026-12-18.
- The sparks round the field are AgenticPlace's colours: green while a search is out, amber when RAGE answers. They stop when the field is idle, and are off for a reader who has asked for less motion.

