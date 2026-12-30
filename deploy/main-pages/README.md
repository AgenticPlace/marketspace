# main-pages: a record of the production pages

`www/` is not tracked. These are copies of pages served from `agenticplace.pythai.net/marketspace/` as uploaded on
2026-12-25: the `/main` front page, the Base FAQ and Recent pages written by `deploy/build_main_faq.py`, and
`ap-shell.js`, the site shell, which keeps the iNFT and THOT menus inside `/main` there. The server reads `www/`, not
this folder.

`registrar/profile.html` is "Profile", in the office of the registrar: the public page of any ENS name, and the desk where its
holder edits it, takes over its records, sends it on, and adds its agent. `profile-core.js` reads and writes ENS,
`profile.js` is the page, `profile.json` the addresses, and `ens-kit.js` is ENS's own open source for names, pages and
addresses (rebuild commands and licences in `ens-kit.txt`). `builder.js`, `builder-core.js`, `builder.css` and `builder.json`
are its Builds part: the contracts a wallet deployed and called, signed by the holder of a name as a document anyone can check.

**Claiming a name.** A holder whose name pays another account is told so at sign-in and taken to one button, *CLAIM name.eth as MINE*
(`#claim`). After it, the page says who owns the name, where payments go, and whether it is SOVEREIGN. The terms are behind the *?*.

**Keep mindX on ENS** (`registrar/extend.html`, `extend.js`, `extend-core.js`, `extend.css`, `extend.json`): anyone pays ENS
for more years of mindx.eth, in USDC or DAI, through ENS's own registrar. The money goes to ENS.
Checked by `test/profile/extend.test.mjs` with real transactions on a private copy of Ethereum.

**The name desk** (2026-12-27). `registrar/names.html` lists every name under mindx.eth, counted against the registrar. On the
profile page, *Overview* has the health report and *Manage* goes three levels deep (`levels.js`): Everyday, Admin, Complete control.
`desk.js` draws it. `names-core.js` reads the lists from the contracts' own events (Routescan, a node, and the dated `names.json`),
`health-core.js` holds the checks, `control-core.js` every record and role, `agents-core.js` the agents below a name. `ens-roles.js`
is ENS's own open source (`ens-roles.txt`). `manage.html` forwards here. Agents and slots stay closed on the page until
`registrar.slots` in `profile.json` names the contract (`ens/contracts/src/agent_slots.md`: tested, not audited, not deployed).

**The guided pages** (2026-12-27). `index.html`, `mint.html`, `thot.html` and `dnft.html` are one journey: Name, iNFT, Listing, THOT,
dNFT, THOT. `flow.js` draws the bar, the summary and Next, and fills each form; it never signs, and never changes what a visitor
wrote. `templates.json` holds the roles and `templates.js` turns four answers and a name into a `.persona` file. The layout is the
last part of `main.css` (`.tool.flow`: phone, tablet from 720 px, two columns from 1100, television from 1800). These four are now
written by hand: `deploy/build_main.py` refuses to write over them.
Checked by `test/flow/flow.test.mjs <copy of the live site> templates|layout|fill|keys` and by `test/flow/mint.test.mjs`, which mints
through the pages on private copies of Ethereum and Base and compares each transaction with the live pages'.

Licence of `registrar/`: the scripts, which ask a wallet to sign, are GPL-3.0-or-later; the page, styles and settings are
Apache-2.0; `ens-kit.js` keeps the licences of its authors. See [`LICENSE`](../../LICENSE).

Three things about a name can belong to three wallets: who holds it, who controls its records, and whom it pays. Sending the
token moves only the first. "Send this name" moves all three. An ordinary name under mindx.eth cannot be sent by wallets or
marketplaces: ENS's registry refuses `safeTransferFrom` for it, and only `unsafeTransfer` moves it. A sovereign name has no such limit.

Tests, each with `<path to viem-2.58.8.js>`: `node test/builder/builder.test.mjs` (needs `cast`), `node test/profile/names.test.mjs`
(who can do what to the issued names on Ethereum now, free reads) and `node test/profile/handover.test.mjs` (the same with real
transactions on a private copy of Ethereum, needs `anvil`). After an edit, renew the `?v=` marks: the first ten characters of the
sha256 of the file they name, `ens-kit.js`, `profile-core.js` and `builder-core.js` first.

More tests: `list`, `health`, `control` and `fork` in `test/profile/` (the last needs `forge build` first), and
`browser/page.test.mjs`, which drives the page in headless Brave. `list.test.mjs <viem> --write` renews `names.json`.
`python3 deploy/stamp_main.py <copy of the live site>` renews the `?v=` marks.

**The front page is the prefix.mindx.eth MINTER** (2026-12-29). The title carries the prefix as it is typed, CONNECT stands beside the field, every link is lower
in the page. Two tabs, both on by default: *Permanent storage* and *Payments to my wallet*, with a field for another public receive key. `name-extras.js` does both:
the mint points the name at its owner by itself; a stored page or another receiver is one more confirmation, gas only, by the owner right after it. What is unfinished
is kept in the browser and offered as "Finish". `wallet-pick.js` is the choice of wallet, then of account in the wallet's own popup.
 The one button always says what comes next. Tests: `test/flow/extras.test.mjs <copy of the live site> words|chain|trouble`.

**The permaweb minter's five names** (2026-12-28). `bankon.html`, `overlord.html`, `spintrade.html`, `dreamodus.html` and
`deltaverse.html` are written by `python3 deploy/build_domains.py` from `names.html` and `domains.json` (the order of the tabs, each
name's words, title and card). Change those two files, run it again, never edit the five. `domains.css` holds each name's look,
`names-bar.js` the top bar, `gfx/icon-<name>.svg` each name's mark (written by the builder), `gfx/og-<name>.png` the cards (`deploy/domain_cards.mjs`). Prices come from the name desk, not from here.

Each name also has its own guide, `<name>-docs.html`; `names-docs.html` features all five, each in its own look, and
`docs/reference/PREFIX_NAMES.md` is the same for the repository. All are written by the same command, through
`deploy/domain_docs.py`. A page carries only its own name's branding outside the tabs. On the pages the word is *prefix*;
`undername` is ar.io's word and stays only in code. Checked by `test/flow/domains.test.mjs brand|guides <port>`.

**permascalp** (`permascalp.html`): brings in a site its visitor may publish. The whole site is read by the desk's importer, whose
address is `scalp` in `domains.json` (empty: not open, and the page says so); a picture is taken by ar.io's capture service through
`scalp-ario.js`, a port of ar-io/ar-io-console, AGPL-3.0-only. `squeeze.js` strips a site, makes favicons and reduces pictures, all
in the browser. `scalp-files.js` hands the files to the minter. Tests: `test/flow/domains.test.mjs`, `test/flow/scalp.test.mjs`.

## Version 2 of the prefix.mindx.eth minter (2026-12-29)

`minter-v2.html` is the minter as a second version, kept apart from the first: its own page, its own copy of the
minting code (`mindx-names-v2.js`), and its own additions (`minter-v2.js`, `minter-v2.css`). `index.html` and
`mindx-names.js` are not touched by it.

- **Words:** prefix.mindx.eth MINTER, permanent registered identity storage.
- **Prices, the rule** (the operator's, settled 2026-12-29): up to six letters a name costs one ETH divided by its letters (1, 1/2, 1/3, 1/4, 1/5, 1/6); from seven letters on each letter more halves the price (1/12, 1/24, 1/48 …). Where that is under one US dollar the name is free, and the free length follows the price of ETH: 14 letters with ETH under $1,536, 15 above it (ETH stood right at that line when written).
- **Sovereign:** a bought name is sovereign. A free name is not sovereign; ticking Sovereign makes it so for the contract's fee.
- **How long:** a paid name is its owner's alone and ends only if mindx.eth ends. mindx.eth has a hundred-year mandate; the page reads when its registration ends (2032-12-14 when written) and says anyone can pay to extend it. A time-locked ETH fund to extend it every five years by six more is planned, not made.
- **Its own ticks:** `mint-set-v2.js` keeps version 2's choices under its own key, with Sovereign off to begin with.
- **What is charged** is always what the contract's `quote()` says. The table shows the rule, and under each price what the contract holds now where the two differ.
- **To put the rule on the contract** mindx.eth signs two calls: `node deploy/minter_v2_prices.mjs` prints them, unsigned (a copy is `deploy/minter-v2.prices.json`).
- **Limits of the deployed contract:** it cannot hold this rule whole. One price for 1 to 3 letters; one price from 11 letters up (so 12 letters up to the free length pay the 11-letter price); a free length that is a fixed number and does not follow ETH's price; a bought name cannot be made ordinary. The rule as stated needs a new contract that works the price out from the length and reads a price feed.
- Test: `node test/flow/minter-v2.test.mjs` (the rule), or with `<site copy> <port>` (the page too): 32 checks.
- **Fourth audit, 2026-12-29:** the page reads the price of ETH on chain from the Chainlink ETH / USD feed on Ethereum (`0x5f4eC3Df…8419`, the source a contract holding the rule would read), under the contract's own refusals, with PAI.oracle and DeFiLlama behind it; the free line is worked out in whole numbers; the contract reader also refuses a price dated in the future.
- **Second audit, 2026-12-29:** the copied row of price buttons is hidden here (the table is this version's ladder); table figures are cut to six digits with the full figure on hover; on a phone the table keeps letters, price and the contract's price and fits without scrolling sideways; when ETH stands within 3 percent of a line where the free length changes, the page says so.
- **Audit of 2026-12-29:** the table is one line a length with the contract's price in its own column; the price of ETH comes from PAI.oracle (the bill's figure), DeFiLlama if it is silent, and is read again every five minutes; each name's own term is read from the contract (`TERM()`, 200 years); the page has its own address and description and is kept out of search (`noindex`) until released; `--first` takes only 1, 2 or 3.
- The contract that would hold the rule is a draft: not deployed, not audited, and not in this branch. The `ens/contracts/…letter_price…` paths named in the script and the test are part of it.

## New today and Bring it in (2026-12-29)

On `index.html`. `new-8004.js` lists who joined ERC-8004 on Base in the last 24 hours, read from the list's own contract; it opens nobody's files. "Bring it in" (`agent-8004.js`, `main-8004.js`) fills the forms from an entry the connected wallet holds. Tests: `test/flow/new8004.test.mjs <copy of the live site>`, `test/flow/a8004.test.mjs <copy of the live site> <viem.mjs>`.
