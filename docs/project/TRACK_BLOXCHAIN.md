# ParticleCS: Best Governed Agentic App with Bloxchain Protocol

Written 2026-12-05 (UTC). The prize text is paraphrased in [PRIZES.md](PRIZES.md); the live prize page is the
authority. The folder is [`bloxchain/`](../../bloxchain/README.md); its open items are in
[bloxchain/ROADMAP.md](../../bloxchain/ROADMAP.md).

**This prize is not among the three we enter.** ETHGlobal allows three partner prizes and the operator chose Hedera,
ENS and Uniswap. This page records where the work stands if that choice changes.

## What it does here

A governed account, `0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2`, is meant to own the bridge on Base. The bridge's
seven owner functions are the only calls the account allows, each waits out a timelock, and a recovery key can cancel.
So no single key can change the bridge at once.

## The requirements

| Requirement | State | Evidence |
|---|---|---|
| Latest public packages and the official addresses | Met | `@bloxchain/sdk` 2.0.2 and `@bloxchain/contracts` 2.0.0, pinned; the account is a clone made by the official factory |
| An officially supported network, at least one governed account | Met | The account is live on Sepolia and Base Sepolia |
| A public repository with setup, architecture and explorer links | Met | [bloxchain/README.md](../../bloxchain/README.md), [DESIGN.md](../../bloxchain/DESIGN.md) |
| A video showing one allowed and one rejected action, enforced on chain | Not met | No video. The drill in `base-handoff.ts` produces both on a fork |
| A root `FEEDBACK.md` and the builder feedback form | Not checked | [FEEDBACK.md](../../FEEDBACK.md) exists for Uniswap; the Bloxchain form has not been sent |

## Where the handoff stands

- **Sepolia:** the account is configured, steps 1 to 6 of 8. Its owner is still agent-8004; the handover to bankon.eth
  is open.
- **Base Sepolia:** the account owns the **first** bridge, which is wound down. The bridge was redeployed on
  2026-12-05 at `0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa` and is owned by agent-8004. Two things are left: add the
  new bridge to the account's whitelist, then transfer the bridge to the account. The scripts for both exist
  (`base-handoff.ts`, `base-rebind.sh`); the fork rehearsal of the second has not been run, because it needs the
  agent's signature from the vault.
- **On `main`** the production bridge changes owner in two steps (offer, then accept). `base-handoff.ts` still calls
  the one-step transfer that the testnet bridge has, so it must be updated before it is used with a production
  deployment.

## What the operator must do

1. Give the OK for the whitelist batches and the bridge transfer on Base Sepolia.
2. Sign bankon.eth's handover steps. Claude never holds that key.
3. If this prize is to be entered: drop one of the three partners, record the video, and send the feedback form.
