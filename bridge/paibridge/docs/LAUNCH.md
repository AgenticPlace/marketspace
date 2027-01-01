# Launch: Base ⇄ Hedera on mainnet

What must be true before the first mainnet signature, then the steps in order. The owner signs every transaction in a wallet;
nothing here holds the owner's key. What is still missing, and whether it is ready: [OVERLORD_HANDOFF.md](OVERLORD_HANDOFF.md).

## Before: all of these

| | What | How to know |
|---|---|---|
| 1 | Everything passes on this commit | `checks/all.sh --forks` exits 0 |
| 2 | The long runs passed and are recorded | `test/results/<date>/`: hammer 10,000 over Nuntius, chisel, the deep fuzz |
| 3 | The same bytecode on a second machine | `checks/build-hashes.sh` on the VPS prints "the same bytecode" |
| 4 | **A crossing has completed on public testnets**, both ways, with the services on the two real machines | `docs/runs/<date>-testnet-house.md` |
| 5 | Seven keys exist, each made on its own machine | `node ops/key.mjs address <name>` for `one-1..3`, `carrier` (VPS), `two-1..3` (laptop) |
| 6 | The benches are in `networks/mainnet.json` and committed | `verifier.first` = the VPS's three, `verifier.second` = the laptop's three, both quorums 2 |
| 7 | [A guardian](GUARDIAN.md) key that is not the owner's, held where the owner's is not | Its holder can reach `halt`, `pauseLane`, `cancelBenches`, `lockdown` within the hour |
| 8 | Alarms reach a person | `node ops/alarm.mjs --test` arrives on every channel, from both machines |
| 9 | Pause, halt and lockdown were rehearsed by the people who would do them | On Anvil: `node anvil/rig.mjs --serve` |
| 10 | The owner holds enough coin | The deployer says how much before the first signature. Hedera also needs 35 HBAR for the token and 60 for the moat |
| 11 | The page is built and has a home | `node ui/build.mjs` |
| 12 | USDC is a dollar, and somebody is watching it | `node ops/peg.mjs` prints the price and exits 0; `paibridge-peg.timer` runs on the laptop. The guardian has tried `node ops/peg.mjs pause testnet` |
| 13 | 100 USDC on Hedera for its well | The owner's Hedera account holds it, and is associated with USDC |
| 14 | The server's services know mainnet | `pai-bench` and `pai-carrier` there name the **testnet** keys and network. They must be pointed at mainnet's: [how](../ops/units/README.md#from-testnet-to-mainnet) |

Row 4 was met on 2026-12-28 ([the run](runs/2026-12-28-testnet-house.md)). In row 2 the chisel is still open ([where it stands](../test/results/2026-12-28/README.md)). The others are to be checked on the day.

## Day one

Rehearse it first: `node PAIbridge.deployer/launch.mjs` runs the same page on copies of both chains, with no wallet and no money.

```
BRIDGE_GUARDIAN=0x… BRIDGE_HOUSE_PAYEE=<the carrier's address> node PAIbridge.deployer/launch.mjs mainnet
```

The same page is at [watcher.pythai.net](https://watcher.pythai.net), under **Deployer**, with the switch on **Mainnet**. [Which of the two to use](OVERLORD_HANDOFF.md#is-it-ready-ask-do-not-trust-this-page).

Open the address it prints. For each chain it shows GO or NO-GO with the reason, then asks for one signature at a time, and checks
each on the chain before the next. Stop whenever you like: it continues where the chain is.

1. **Base.** 19 signatures: the verifier, the benches, the guardian, Nuntius, its depth and price, then the token, well, toll,
   treasury and Drawbridge, the lane proposed, limits, fare, the moat.
2. **Hedera.** The Create3d factory first (it is not there yet), then the same, then two more: create hbarPAI at the token service,
   and let the well hold USDC.
3. Both chains now say **Waiting**. The lanes may open one day later. During that day anyone can read what was proposed.
4. On the laptop, `BRIDGE_GUARDIAN=0x… node ops/handoff.mjs mainnet --proposed` must say
   "as proposed". The watchers and the carrier cannot run yet: they start from the deployment record, which is written when the lanes open.

## Day two

5. In the deployer: **Open the lanes**, then the exchange: two signatures on Base, three on Hedera. It records the addresses in `deployments/mainnet.json`. Commit that file.
   Launched from the server, the record is there, in `/var/lib/pai-deployer/deployments/mainnet.json`: copy it into the laptop's `deployments/` first. Then start the services on both
   machines (`ops/units/README.md`). Until they run, a crossing would only wait.
6. `node ops/readback.mjs mainnet` says "as written". Verify the sources on Basescan and Hashscan.
7. The operator's own first crossings, 1 PAI each: deposit on Base, cross to Hedera, cross back, redeem. Watch each one in
   `node ops/waiting.mjs mainnet`.
8. **Fill Hedera's well:** the owner deposits 100 USDC there and keeps the PAI ([why](COLLATERAL.md)).
9. Publish the page. Start the hourly comparison of the page with the build.

## Afterwards

- The caps stay: 100 PAI a day each way, 500 PAI on Hedera. They move only after an outside audit.
- Prices move. `node ops/readback.mjs mainnet` says when a fare no longer covers its answer; the fare and the messenger's price are
  the owner's to set.
- A depth can be raised, never lowered. Base waits 60 blocks and until the chain calls
  the block `safe`, which is written to Ethereum: usually a few minutes, up to about a quarter of an hour. Hedera waits 10.
- When an alarm sounds: `security/THREATS.md`.
