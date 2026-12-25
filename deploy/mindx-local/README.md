# mindx-local: the mindx.eth names deployer on this machine

    node deploy/mindx-local/server.mjs        then open http://127.0.0.1:7879/

One page, apart from every other deployer: step 0 moves mindx.eth to the plan's holder (`transfer.js`), then the steps
of `deploy/mindx-names.json`, with the script the gated page uses (`deploy/docroot/overlord/src/mindx.js`). It answers
127.0.0.1 and localhost only, holds no key and sends nothing: the wallet signs. `ap.css` is the site's stylesheet as
served on 2026-12-24.

`page/` is a copy for the record of the public mindX names page as it stood on 2026-12-24 (`www/` at the repository
root is not tracked): `mindx.html`, `mindx-names.js`, and `mindx-ledger.js`, mindX's own transaction list. The split
from the OVERLORD names page and the chain toggle are live; the free-name minting in `mindx-names.js` is not uploaded
yet. The server reads the root `www/`, not this copy.
