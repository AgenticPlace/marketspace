# The Names page as served (2026-12-10)

`https://agenticplace.pythai.net/marketspace/names.html` is the overlord.ar.io minter: it took the place of the
bankon.eth minter (stored one folder up, on the backburner). `www/` is not in the repository, so this folder keeps
the files exactly as they were uploaded, sha256-equal to the live copies on 2026-12-10.

| File | What it is |
|---|---|
| `names.html`, `names.js` | The minter: slots under `overlord`, mint, publish, page maker, submissions to the OVERLORD |
| `pai-oracle.js` | Any amount in PAI, 1 PAI = 1 USDC |
| `names-ledger.js` | Every transaction from the page, kept in the browser, CSV and JSON |
| `names-submit.js` | A signed request to the OVERLORD on Arweave, for wallets that cannot mint |
| `names-bind.js` | The name bound to an iNFT and its THOT (`named-nft-binding`, `iNFTAttributes`) |
| `names-ens.js` | The backburner note on the old bankon.eth pages |
| `overlord-publish.js`, `overlord-x402.js`, `overlord-landing.js` | Turbo upload, x402 payment, the landing page maker |
| `arns-mint.json`, `arns-records.json` | The names we mint under, and a snapshot of overlord's records |
| `overlord-names.html` | The old address, redirecting to `names.html` |
| `names-faq.html` | The Names FAQ |
| `ap-shell.js`, `ap-uif.js`, `ap-rage.js`, `ap-search.js` | The site menu and search, offering `_overlord` names (command field cache version `UIF_V = '16'`) |
| `mint.js`, `register.js` | The iNFT mint takes the name handed over by a landing page; registration links to the new Names page |
| `llms.txt`, `sitemap.xml` | What agents and search engines are told |

The OVERLORD's gated copy of the same minter is `deploy/docroot/overlord/private/mint*.php`, built from `www/` by
`deploy/docroot/overlord/build.py` (not uploaded: the live `/overlord/` entrance is an older build).
Since 2026-12-14 `ap-search.js` and `ap-rage.js` also need these beside them: `ragebar.js`, `ragebar.css`, `ragebardock.js`,
`ragebardock.css`, `ragebarclient.js`, `ragebar-site.css`, `ragewindows.js`, `ragewindows.css`. They are copies from
GATERAGE/ragebarclient 0.3.0 (`src/`, and `examples/marketspace.css` as `ragebar-site.css`); change them there.
The five files changed that day are sha256-equal to the live copies of 2026-12-14.

To serve these again: copy them into `www/` and run `python3 docs/review/stamp.py`.
