# bloxchain/: agent-8004's governed treasury on Bloxchain Protocol (ParticleCS)

Status 2026-12-05 (read live at 11:03 UTC): **live on two testnets, and the Base handoff has to be repeated for the redeployed bridge.**
- **Sepolia:** the governed account `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2` is configured, steps 1–6 of 8. Its owner is still agent-8004; bankon.eth's handover (steps 7 and 8) is open.
- **Base Sepolia:** the same account was set up to own the first Drawbridge `0xEA9a…cA39` (steps 1–5 of 7, 2026-12-04) and still owns it. The bridge was redeployed on 2026-12-05 at `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa`. That bridge is owned by agent-8004 for now, and the account's whitelist does not name it yet. Two things are left before the handover: whitelist the new bridge in the account, then transfer the bridge to the account. The exact steps are in [DESIGN.md](DESIGN.md#what-is-left-on-base-sepolia-exact-steps).
- **Installed:** the official packages, pinned and installed with `--ignore-scripts`: `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0 (MPL-2.0, PracticalParticle), with viem 2.58.8.
- **Every real transaction needs the operator's OK.** No script in this folder holds a key.

## Files
| File | What it does |
|---|---|
| [DESIGN.md](DESIGN.md) | The design, every step with its transaction, and the steps that are left |
| `rehearse.ts` | The Sepolia design end to end on an anvil fork (`npm run rehearse:fork`, 61 checks) |
| `live-step4.ts`, `live-step5.ts` | Sepolia guard batch and role batch: prepare, check, verify |
| `live-step8.ts` | The handover approval, on Sepolia or with `CHAIN=base` on Base Sepolia |
| `base-handoff.ts` | Base Sepolia: the batches (`plan`), `prepare`, `submit`, `verify`, `state` (which also lists what is left) and the fork-only `drill` |
| `base-rebind.sh` | Base Sepolia, for a redeployed bridge: `fork` (rehearsal), `live` (whitelist batches), `bridge` (hand the bridge to the account), `approve` (the handover approval) |
| `overlord-fork.ts` | Every action on the OVERLORD page against an anvil fork of Base Sepolia (`test/run/overlord-fork.sh`) |

**Type-check:** this folder has no TypeScript compiler of its own. From the repository root, with the one in `agent/`:
`agent/node_modules/.bin/tsc --noEmit --target ES2022 --module NodeNext --moduleResolution NodeNext --strict --skipLibCheck --typeRoots agent/node_modules/@types --types node bloxchain/*.ts`

**Why a separate folder:** `agent/` was installed with pnpm. npm's arborist crashes on pnpm's `node_modules/.pnpm` layout ("Cannot read properties of null (reading 'matches')", seen 2026-12-03), and the local pnpm install has broken links. So this tooling has its own npm lockfile and doesn't touch the agent's dependency tree.

**Official addresses** are the same on every supported network ([official-deployed-addresses.json](https://github.com/PracticalParticle/Bloxchain-Protocol/blob/main/official-deployed-addresses.json)):
- `BasicFactory` `0xd0b7fb73518a6f02a06213c909ecb9f410c48da8`
- `BasicAccount` `0xcd82b509a099b69e612ebc8c20bbe9f900b17402`

Code at both addresses was read live on Sepolia and Base Sepolia on 2026-12-03.
