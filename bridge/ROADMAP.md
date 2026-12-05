# The bridge: roadmap

Written 2026-12-05 (UTC). The project roadmap is [docs/status/ROADMAP.md](../docs/status/ROADMAP.md). The audit is
[drawbridge/AUDIT.md](drawbridge/AUDIT.md) and the standard it is held to is
[drawbridge/CYPHERPUNK4096.md](drawbridge/CYPHERPUNK4096.md).

## Where it stands

- **On testnet:** the second deployment is live on Base Sepolia and Hedera testnet at the same addresses
  ([deployments](drawbridge/deployments/README.md)). The Treasury is reconciled to the unit on both chains. The first
  deployment is wound down. The owner is agent-8004 and the guardian is bankon.eth. Its source is on the branch
  `testnet`.
- **For production:** the contracts on `main` are the next deployment and are not deployed. They import nothing, every
  harmful owner power can be given up for good, the bridge has no LayerZero delegate, and LayerZero settings change only
  behind a public delay. 100 tests passed before the merge into `main`; they have not been re-run since.

## Before the hackathon deadline

- Re-run the ten bridge suites on `main`, one file at a time.
- The pages in a browser against the second deployment's addresses.

## Before a live network

1. A cap on net inbound PAI per lane, so one compromised lane cannot drain the others.
2. A well on every chain, starting with Hedera (a new hbarPAI that accepts a well as a minter). Then a frozen lane
   stops crossings and not redemption.
3. Pin each lane's LayerZero libraries and at least two verifiers (`proposeConfig`, then `applyConfig` after the delay).
4. A minimum crossing size, and the crossing record cut to two storage slots.
5. Update `bloxchain/base-handoff.ts` for two-step ownership (offer, then accept).
6. Deploy from `main`, verify every contract, and commit each standard-JSON build input.
7. Serve viem from our own origin in the pages, not from a CDN.
8. Give up the owner powers that are no longer needed, and state which remain.

## Waiting on the operator

- The word to hand the testnet bridge to its owners.
- Funding and an explicit OK for any new deployment (about 340 HBAR on Hedera).

## Later, by the operator's decision

ethPAI, injPAI and Arc: a new PAI per chain, after the hackathon.
