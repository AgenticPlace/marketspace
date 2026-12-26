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

Licence of `registrar/`: the scripts, which ask a wallet to sign, are GPL-3.0-or-later; the page, styles and settings are
Apache-2.0; `ens-kit.js` keeps the licences of its authors. See [`LICENSE`](../../LICENSE).

Three things about a name can belong to three wallets: who holds it, who controls its records, and whom it pays. Sending the
token moves only the first. "Send this name" moves all three. An ordinary name under mindx.eth cannot be sent by wallets or
marketplaces: ENS's registry refuses `safeTransferFrom` for it, and only `unsafeTransfer` moves it. A sovereign name has no such limit.

Tests, each with `<path to viem-2.58.8.js>`: `node test/builder/builder.test.mjs` (needs `cast`), `node test/profile/names.test.mjs`
(who can do what to the issued names on Ethereum now, free reads) and `node test/profile/handover.test.mjs` (the same with real
transactions on a private copy of Ethereum, needs `anvil`). After an edit, renew the `?v=` marks: the first ten characters of the
sha256 of the file they name, `ens-kit.js`, `profile-core.js` and `builder-core.js` first.
