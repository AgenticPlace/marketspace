# recognized: a client page for the permaweb that knows its visitors

A complete page for a new client, ready to publish as it is: a folder of small files with **no dependencies**, made
to be published to Arweave for good and opened under a name of overlord (`<label>_overlord.ar.io`, or the same
name on any ar.io gateway, such as `permagate.io`). The login follows **login333**; the look is its own (a passport:
paper, ink, and a seal drawn from the visitor's address).

| file in `site/` | what it is |
|---|---|
| `site.json` | **the only file a client edits**: name, words, links, rooms, the chains and tokens to read, who is recognized |
| `index.html` | the page and its style. It may run scripts from its own folder only, and read `https:` nodes |
| `app.js` | reads `site.json`, draws the seal, runs the login, shows the holdings, opens the rooms |
| `login.js` | wallet sign-in after login333: the same message text, a one-use nonce, an expiry, a session `{ sub, chain, address, exp, mode }` |
| `crypto.js` | keccak256, secp256k1 recovery, ed25519 (through the browser), base58, EIP-55, Solana token accounts |
| `assets.js` | what the wallet holds, read from public nodes; the ladder |
| `slot.js` | which slot this page is, whose it is, and where its minter is |
| `share.jpg` | the picture for social cards |

## The ladder

`public` → `participant` (a wallet is connected) → `recognized` (it signed in) → `holder` (signed in, and holds what
`recognition.holder` asks for) → `owner` (signed in, and is the wallet the slot belongs to, or is listed in
`recognition.owners`). On the page the last rung reads **overlord of this slot**.

- **A wallet that has not signed is never above participant.** A balance without a signature proves nothing.
- **The slot.** The page reads its own address. Under `<label>_overlord.<gateway>` it knows its slot and its
  gateway, and reads the public list of records (`slot.records`) for the wallet the slot belongs to. That wallet,
  signed in, is the overlord of this slot: sovereign over it and over nothing else. Anyone else is a guest, and is
  offered the minter to mint a slot of their own. (OVERLORD in capitals is bankon.eth alone; this template never
  claims it.)
- **Redirect.** The overlord of the slot gets "Edit this slot", which opens `overlord_overlord.<the same
  gateway>/?edit=<label>`. With `"afterSignIn": "go"` in `site.json` the page goes there by itself two seconds
  after sign-in; the default, `"ask"`, waits for the click.
- **A minter of your choice.** `slot.minterUrl` in `site.json` names the minter by its full `https://` address, in
  place of `overlord_overlord` on the visitor's gateway. An owner on a page with no slot gets "Edit your names", which
  opens that minter. `live/site.json` is the copy served at `agenticplace.pythai.net/marketspace/recognized/`: it
  names the minter there and lists the two wallets that own it.
- **Not under overlord** (the client's own domain): there is no slot; the owners are those in `recognition.owners`,
  or set `slot.label` to say which slot the page stands for.
- **Four answers for every read**, never collapsed to zero: held · none · no contract there · no node answered.
  A holding that could not be read is not counted, and the page says so.

## What recognition is not

The folder is public: every word in `site.json` can be read by anyone. Recognition decides what the page offers;
it is not a lock, and nothing secret belongs in a room. The check is done in the visitor's browser (mode `local`),
which is right for a page and wrong for a server. For sessions a server will honour, run login333 and give its
address in `login.server`: the challenge and the check are then the server's, and the session carries its token.

No transaction is ever asked for. No key or seed is typed here. Seeds are made and kept offline.

## Make it a client's

1. Copy `site/`. Edit `site.json` (and replace `share.jpg`).
2. `node check.mjs` : the signature checks against known answers, the settings file, and every file's size
   against Turbo's free size (107,520 bytes a signed item).
3. Publish the folder from the minter with the wallet that owns the slot, and point the slot at it. Publishing is
   permanent, and it is the owner's own signature: no script here signs for anyone.

Preview: `python3 -m http.server 8144 --bind 127.0.0.1` in `site/`, then open `http://127.0.0.1:8144/`.

## Checked

`node check.mjs` (49 checks; `check-crypto.mjs` compares with viem where it is installed). In a headless browser
with a stand-in wallet: visitor, slot owner, another wallet, a signature over other text (refused), a declined
request, a page with no slot, a session kept over a reload and gone after log out, and a 390 px screen. Solana and
EVM balances were read from the public nodes named in `site.json`. Not checked: real wallet extensions, a contract
wallet (ERC-1271), a login333 server in `login.server`.
