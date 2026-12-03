# bloxchain/: agent-8004's governed treasury on Bloxchain Protocol (ParticleCS)

Status 2026-12-03: **scaffold only**.
- **Installed:** the official packages, pinned and installed with `--ignore-scripts`: `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0 (MPL-2.0, PracticalParticle), with viem 2.58.8.
- **Next:** the design is in progress (docs/ROADMAP.md 3.5). Nothing is deployed, and every real Sepolia transaction needs the operator's OK.

**Why a separate folder:** `agent/` was installed with pnpm. npm's arborist crashes on pnpm's `node_modules/.pnpm` layout ("Cannot read properties of null (reading 'matches')", seen 2026-12-03), and the local pnpm install has broken links. So this tooling has its own npm lockfile and doesn't touch the agent's dependency tree.

**Official addresses** are the same on every supported network ([official-deployed-addresses.json](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)):
- `BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`
- `BasicAccount` `0xcd82b509a099b69e612ebc8c20bbe9f900b17402`

Code at both addresses was read live on Sepolia and Base Sepolia on 2026-12-03.
