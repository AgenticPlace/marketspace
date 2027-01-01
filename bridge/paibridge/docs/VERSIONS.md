# Versions: how mature each part is

Three stages, in this order:

| Stage | What it tells a visitor |
|---|---|
| **alpha** | Early. Expect faults and changes |
| **beta** | All of it runs, where nothing real can be lost. It may still change |
| **v1.0.0** | Production |

The number after the word is the round: alpha1, alpha2, beta1.

## Where each part stands, 2026-12-29

| Part | Where | Stage |
|---|---|---|
| PAIbridge on the test networks | watcher.pythai.net, `?network=testnet` | **beta1** |
| PAIbridge on mainnet ("livenet") | not launched yet | **alpha1**, when it launches |
| Marketspace | agenticplace.pythai.net/marketspace | **v1.0.0** (production 1) |
| Marketspace on mainnet, as visitors see it | agenticplace.pythai.net/marketspace/main | **alpha1** |
| Marketspace on mainnet, the next round | being built on localhost | **alpha2** |

The stages are the operator's decision. A stage is not a test result and not an audit. What was tested is in [LAUNCH.md](LAUNCH.md), and how it measures against the standard is in [CYPHERPUNK4096.md](CYPHERPUNK4096.md).

**The stage and the money are two things.** Mainnet is alpha1 although the test networks are at beta1: the code is the same, but on mainnet it will hold real USDC for the first time. That is why it starts with small limits.

## Where it is written

- **The bridge page:** `STAGE` in `ui/app.js`. It shows in the tag beside the name ("Testnet beta1") and in the sentence on the landing.
- **The marketspace:** `VERSION` in `ap-shell.js`, shown in the footer of every page.

This is not the `version` in `networks/` and `stacks/`. That one (`h1`, `lz1`) is part of the salt that decides the contracts' addresses. Do not change it to raise a stage.
