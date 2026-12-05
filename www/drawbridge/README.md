# www/drawbridge/: the Drawbridge pages and scripts

The client page for the bridge, with the scripts the Diagnostics and OVERLORD pages share. The site's header, footer and stylesheet come from `www/ap-shell.js` and `www/ap.css`, and sign-in from `www/ap-login.js`, so this folder is served as part of `www/` and not on its own.

| File | What it is |
|---|---|
| `index.html` | the client page: the Bridge card (connect, cost, progress, result), then balances and recent crossings, find and reclaim a crossing, and the log |
| `drawbridge-cross.js` | connects a wallet directly (EIP-6963, no server needed); wallet actions: quote, cross (to your own or another address), send, redeem, track (viem 2.58.8 pinned on esm.sh; the wallet signs; no key is here) |
| `drawbridge.js` | read-only panels: lanes, contracts checked live, recent crossings, the agent's limits (zero dependencies). Used by `../diagnostics/` and `../overlord/` |
| `governance.js` | read-only panels: who holds each role, the handoff steps, bridge and governance events. Used by `../diagnostics/` and `../overlord/` |
| `gasstation.js` | the gas station panel on `../diagnostics/` |
| `faq.html` | the bridge FAQ, for people using it |
| `technical.html` | **generated** from `bridge/drawbridge/TECHNICAL.md` by `python3 docs/review/build.py` |

Each script looks its panels up by id and skips the ones a page does not have.

Outside the site it only talks to public endpoints: the chains' RPCs, the Hedera mirror node, LayerZero Scan, and the login333 server (`<meta name="login333">`, default same-origin `/login333`). For local testing, `?rpc=http://127.0.0.1:<port>` points the page at a fork; overrides are accepted only with a local RPC.

Full reference: [technical.html](technical.html) (source: [bridge/drawbridge/TECHNICAL.md](../../bridge/drawbridge/TECHNICAL.md)).

`www/pai.html` (with `www/pai.js`) is the PAI page: deployment status, contract addresses, source links and live backing figures.

## Search and sharing

`docs/review/seo.py` (run by `docs/review/build.py`) writes one block into the `<head>` of every page in `www/`: description, canonical address, robots, the icons, Open Graph and X/Twitter card tags, and JSON-LD (WebApplication on this page, FAQPage on the FAQs, breadcrumbs elsewhere). It also writes `www/sitemap.xml`, `www/robots.txt` and `www/site.webmanifest`. The addresses are absolute and assume the site is served at `https://agenticplace.pythai.net/marketspace/` (`SITE` in the script). The icon is the DeltaVerse chain-link $ mark (`www/gfx/fav/`); the sharing image is `www/gfx/og-drawbridge.png` (1200×630). OVERLORD and the Sepolia console are marked `noindex` and left out of the sitemap. A host reads `robots.txt` only at its root, so the `Sitemap:` line has to be added to the host's own `/robots.txt` when the site is uploaded.
