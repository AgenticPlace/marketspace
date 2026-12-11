# The bankon.eth name minter, stored (backburner since 2026-12-09)

The `yourname.bankon.eth` / `yourname.agenticplace.eth` minter is on the backburner. The live Names page
(`https://agenticplace.pythai.net/marketspace/names.html`) now mints undernames of the ar.io name `overlord`.
This folder keeps the minter's front end exactly as it was served, because `www/` is not in the repository.

## What is here

| File | What it did |
|---|---|
| `names.html`, `names.js` | The Names page: request `yourname.bankon.eth` from the name desk (x402, USDC on Base Sepolia) or mint `yourname.agenticplace.eth` |
| `name-mint.js`, `name-mint.json` | Direct mint from the visitor's wallet through AgentNames on Sepolia |
| `names-escrow.js` | NameEscrow on Base Sepolia: pay, accept, reject, refund |
| `name-records.js`, `names-records.html` | agenticrecords: write a name's records, send it, sell it through NameMarket |
| `names-desk.html` | Prices, free names, pending requests, orders |
| `names-faq.html` | The FAQ |
| `ens.html`, `ens.js` | Look up a name live from ENSv2 on Sepolia |
| `ens/index.html`, `ens/bankon.js` | The `yourname.bankon.eth` landing page |
| `overlord/names.html`, `overlord/names.js` | The OVERLORD's hand mint of `yourlabel.bankon.eth` on Ethereum (Name Wrapper) |
| `live/` | The ar.io minter that replaced it, exactly as uploaded to the live site on 2026-12-10 |
| `arns-v0/` | The ar.io undername minter (`overlord-names.*` and its scripts) as it stood before it became the Names page |

Elsewhere in the repository:
- The contracts, scripts, tests and documents are in `ens/`. Start with `ens/NAME_MINT.md` and `ens/NAME_DESK.md`.
- The name desk server is in `agent/src/` (`server.ts` `/names*`, `names.ts`, `free-names.ts`). Its bankon.eth offer is switched off in `agent/market.json`.
- The mainnet owner's minting page is `deploy/docroot/overlord/src/bankon.html`, `bankon.js` and `bankon-core.js`.
- Tag `names-minter-v1` is the last commit with `www/` in the repository. Its copies of the scripts are byte-identical to the ones here.

## To bring it back

1. Copy these files into `www/`. They keep the cache-busting version strings they were served with. Run `python3 docs/review/stamp.py` to refresh them.
2. Set the offer's `enabled` back to `true` in `agent/market.json` and redeploy the desk with `agent/deploy/vps-desk.sh`.
3. Put the NAMES entries back into `www/ap-shell.js`.

Nothing here is audited.
