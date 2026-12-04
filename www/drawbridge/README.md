# www/drawbridge/: the Drawbridge dapp

A self-contained folder: everything the Drawbridge needs to run as a dapp, kept apart from the rest of the site so it can be lifted out and hosted on its own.

| File | What it is |
|---|---|
| `index.html` | the page: lanes, contracts checked live, the drawbridge DOWN/UP state, cross, send, redeem, find and reclaim a crossing |
| `drawbridge.js` | read-only: contract code, crossing events, the agent's HCS ledger lines (zero dependencies) |
| `drawbridge-cross.js` | wallet actions (viem 2.58.8 pinned on esm.sh; the wallet signs; nothing is keyed here) |
| `faq.html` | the bridge FAQ, for people using it |
| `technical.html` | **generated** from `bridge/drawbridge/TECHNICAL.md` by `python3 docs/review/build.py` |
| `ap.css`, `ap-login.js` | **copies** of `www/ap.css` and `www/ap-login.js`, refreshed by the same build; edit the originals |

Outside this folder it only talks to public endpoints: the chains' RPCs, the Hedera mirror node, LayerZero Scan, and the login333 server (`<meta name="login333">`, default same-origin `/login333`). The old URL `www/drawbridge.html` redirects here, query string included (`?from=hedera`, `?rpc=` for local forks).

Full reference: [technical.html](technical.html) (source: [bridge/drawbridge/TECHNICAL.md](../../bridge/drawbridge/TECHNICAL.md)).
