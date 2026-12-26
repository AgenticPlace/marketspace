# main-pages: a record of the production pages

`www/` is not tracked. These are copies of pages served from `agenticplace.pythai.net/marketspace/` as uploaded on
2026-12-25: the `/main` front page, the Base FAQ and Recent pages written by `deploy/build_main_faq.py`, and
`ap-shell.js`, the site shell, which keeps the iNFT and THOT menus inside `/main` there. The server reads `www/`, not
this folder.

`builder.html` (with `builder.js`, `builder-core.js`, `builder.css`, `builder.json`) is "Your builds": the holder of a
.eth name signs in, sees the contracts the wallet deployed and called on Ethereum and Base, adds notes, and signs a
record that anyone can check. `ap-holdings.js` offers it in the sign-in card, and says "The name this wallet shows" for an
ENS primary name, which a wallet may keep after it has given the name away. Tests, read only, against the real chains:
`node test/builder/builder.test.mjs <path to viem-2.58.8.js>` (needs `cast`). After an edit, renew the `?v=` marks: the first
ten characters of the sha256 of the file they name, `builder-core.js` first.
