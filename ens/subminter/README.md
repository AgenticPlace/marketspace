# ENS subminter (built files)

Mint and run `<label>.mindx.eth` names from any page, project or agent. Built from PARSEC
`src/lib/ens/subminter/` with `node scripts/build-ens-subminter.mjs <this folder>`. Edit it there, not here.

| File | For |
|---|---|
| `ens-subminter.js` | `import` it, or use its `<ens-subminter>` element |
| `embed.html`, `embed.css`, `embed.js` | an iframe |
| `ens-subminter-mcp.mjs` | an agent: `node ens-subminter-mcp.mjs` speaks MCP over stdio |

```html
<ens-subminter></ens-subminter>
<script type="module">import { defineEnsSubminter } from './ens-subminter.js'; defineEnsSubminter();</script>
```

It holds no key. An agent gets an unsigned, dry-run transaction, and the key holder signs it.

bankon.eth deploys and runs the registrar, and mindx.eth's holder allows it. Until both have signed
(`/overlord/?tool=launch&launch=names:1`), it answers "not open yet".
Full guide: PARSEC `docs/ens.md`. Rehearsal on a copy of mainnet: `node ens/test/subminter-fork.mjs`.
