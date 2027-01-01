# Using it without a browser

The pages are plain files that read the chains and ask a wallet to sign. An agent can do the same directly.

## Two files

| File | What it is |
|---|---|
| [agent.json](https://agenticplace.pythai.net/marketspace/main/agent.json) | every step, address, function, error and default, for a program to read |
| [agent.mjs](https://agenticplace.pythai.net/marketspace/main/agent.mjs) | a small script for Node 18 or later, with nothing to install |

The script holds no key and sends nothing. It checks a step for free and prints an unsigned transaction. You sign that with your own wallet.

```
node agent.mjs status
node agent.mjs thot --from 0xYOU --text "what was remembered"
node agent.mjs thot --from 0xYOU --text "the next step" --parent 0xROOT
node agent.mjs dnft --from 0xYOU --id 1
```

Download both files into the same folder first. The iNFT mint is not in the script: use [the page](https://agenticplace.pythai.net/marketspace/main/mint.html), or the functions in agent.json.

## Links that fill in a form

Opening a link never sends anything.

| Page | Values it accepts |
|---|---|
| mint.html | name, desc, image, uri, content |
| thot.html | text, parent |
| inft.html, dnft.html | id |
| thot-lookup.html | id |

Example: [mint.html?name=ada](https://agenticplace.pythai.net/marketspace/main/mint.html?name=ada)

## Records on a name

A name leads to its agent through these text records, which any ENS library can read:

| Record | Holds |
|---|---|
| agenticplace.inft | the iNFT |
| agenticplace.erc8004 | its entry in the public list |
| agenticplace.thot.genesis | the first THOT |
| agenticplace.thot.latest | the latest THOT |

The three token records are written as `eip155:8453/erc721:<contract>/<id>`.

## Which fingerprint is used where

| Thing | Hash |
|---|---|
| a THOT's memory | SHA-256 of the text |
| what an iNFT is, and a new version of it | Keccak-256 of the text |
| a THOT's attestation, from a signature | Keccak-256 of the signature |

Mixing these up is the usual reason a check fails.
