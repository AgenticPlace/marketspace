# The OVERLORD handoff: the PAI bridge, Base ⇄ Hedera

Document of record for what waits for a signature, what is still missing, and what cannot be taken back. A live deployment is the
OVERLORD's signature, never a script's and never an agent's. Nothing described here is on a mainnet yet, and no outside auditor has read it.

- **Signer:** bankon.eth, `0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169`, on both chains
- **Steps in full:** [LAUNCH.md](LAUNCH.md) · **Machine twin:** [handoff.json](handoff.json) · **The testnet run:** [2026-12-28](runs/2026-12-28-testnet-house.md)

## Is it ready? Ask, do not trust this page

```
BRIDGE_GUARDIAN=0x… BRIDGE_HOUSE_PAYEE=0x… node ops/handoff.mjs mainnet
```

It reads the files and both chains, signs nothing, and says READY or names what is waiting and for whom.

**The same, in a browser:** [watcher.pythai.net](https://watcher.pythai.net), signed in as bankon.eth, opens on this handoff ([all about that site](WATCHER.md)). The bar on every page leads to the
deployer, the DEX, the bridge and the carrier, and its switch goes from **Testnet** to **Mainnet**. Until the contracts are live there, the mainnet DEX says so and
sells nothing. The mainnet deployer offers nothing to sign until the watchers, the guardian and the carrier are named.

To name them there: put the watchers in `networks/mainnet.json`, commit, and send it (`ops/units/watcher/send.sh`); write `BRIDGE_GUARDIAN` and `BRIDGE_HOUSE_PAYEE`
in `/etc/paibridge/deployer-mainnet.env` on the server; restart `pai-deployer@mainnet`.

**Two machines should agree on a real launch.** A page from a server is only as honest as that server. During the day of waiting, run
`BRIDGE_GUARDIAN=0x… node ops/handoff.mjs mainnet --proposed` on the laptop: it compares the code and every setting on both chains with the laptop's own files. Open the lanes only when it says "as proposed". Or launch from the laptop altogether, as below.

## What is ready

| | Shown by |
|---|---|
| The contracts are pinned, byte for byte | `records/BYTECODE`; the deployer refuses anything else |
| It has run on public testnets, both ways, with the watchers on two real machines | [the run](runs/2026-12-28-testnet-house.md): 92 transactions, forged deliveries all refused |
| Launch day itself, start to finish, on copies of both mainnets | `node PAIbridge.deployer/check.mjs`, passed 2026-12-28: stopped after 7 signatures and continued, none asked for twice |
| Every address is known and free on both chains | below; `ops/handoff.mjs` looks again each time |

## What is waiting

| | Who | What to do |
|---|---|---|
| 1. The guardian | **OVERLORD** | Name an address that is not bankon.eth, held somewhere else, whose holder can act within the hour. What they may do and must do: [GUARDIAN.md](GUARDIAN.md) |
| 2. Six watchers and the carrier, for mainnet | operator | `node ops/key.mjs new <name>` on the machine that will use it: `one-1..3` and `carrier` on the VPS, `two-1..3` on the laptop. The testnet keys are not reused. Put the six addresses in `networks/mainnet.json` and commit |
| 3. Alarms that reach a person | operator | `ops/alarm.json` on both machines, then `node ops/alarm.mjs --test` |
| 4. 100 USDC on Hedera, in bankon.eth's account | **OVERLORD** | For the Hedera well, on day two |
| 5. Coin for the carrier | operator | A day's deliveries on each chain, no more |
| 6. The page's home | **OVERLORD** | Say where the bridge page is published |
| 7. The server's bench and carrier on mainnet | operator | They run for testnet now. The steps: [ops/units](https://github.com/PrivateMap/PAIbridge/blob/house-launch/ops/units/README.md#from-testnet-to-mainnet) |
| 8. No outside audit | **OVERLORD** | Accept it, or wait for one. The caps are set for this: 100 PAI a day each way, 500 PAI on Hedera |

## In order: read, compile, arm, sign

```
node PAIbridge.deployer/launch.mjs                                                          rehearse: no wallet, no money
BRIDGE_GUARDIAN=0x… BRIDGE_HOUSE_PAYEE=0x… node PAIbridge.deployer/launch.mjs mainnet        the real thing
```

Open the address it prints. The bar at the top always says the one next thing.

| | Stage | What you do | It is done when |
|---|---|---|---|
| 1 | **Load** | Read each contract: the `.sol` on the left, its `.md` on the right. Tick it as read. **Edit** opens either as a text field, to try a change; **Revert** brings back what is committed, **Download** saves your draft | Every contract is ticked and no draft is open |
| 2 | **Compile** | Press Compile. It takes a minute or two in your own browser | All 13 say "the same". With a draft open, it shows which contracts your change touches |
| 3 | **Arm** | Connect bankon.eth, press **Arm both chains** to ask them everything, read the whole sequence, tick the line, press **ARM** | Both chains say GO and the button says ARMED. Nothing has been signed |
| 4 | **Launch** | Sign one step at a time, Base first, then Hedera. Come back a day later for the rest | Both chains say Live |
| 5 | **Use** | Press Read back | "As written" |

**An edit is for review and is never launched.** While a `.sol` draft is open, ARM and every signature are shut, because what would be signed is the
committed source and not what you see. To launch a change: download it, put it in the repository, run `checks/build-hashes.sh --write`,
`checks/all.sh --forks` and the rehearsal again. A reload disarms the page too.

## The signatures

One confirmation at a time. Each is checked on the chain before the next is asked for. Stop whenever you like: it continues where the chain is.

| | Base | Hedera |
|---|---|---|
| Day one | 19 | 22, the first of them the Create3d factory |
| One day passes. Anyone can read what was proposed | | |
| Day two: open the lane, then the exchange | 2 | 3 |
| Gas used in the rehearsal | 14.4 million | 15.7 million |
| Paid in besides gas | 0.001 ETH, the moat | 35 HBAR to create the token, 60 HBAR for the moat |

<!-- sequence -->
**Day one**

| Base | Hedera |
|---|---|
| 1. Deploy verifier | 1. Deploy the Create3d factory |
| 2. Seat the two benches of watchers (verifier) | 2. Deploy verifier |
| 3. Name the guardian (verifier) | 3. Seat the two benches of watchers (verifier) |
| 4. Deploy nuntius | 4. Name the guardian (verifier) |
| 5. Set how deep a watcher waits on the other chain (nuntius) | 5. Deploy nuntius |
| 6. Set the messenger's price for a lane (nuntius) | 6. Set how deep a watcher waits on the other chain (nuntius) |
| 7. Name the Drawbridge as the messenger's one client (nuntius) | 7. Set the messenger's price for a lane (nuntius) |
| 8. Deploy treasury | 8. Name the Drawbridge as the messenger's one client (nuntius) |
| 9. Deploy troll | 9. Deploy treasury |
| 10. Deploy creditwell | 10. Deploy troll |
| 11. Deploy pai | 11. Deploy creditwell |
| 12. Deploy drawbridge | 12. Deploy pai |
| 13. Propose the lane (drawbridge) | 13. Deploy drawbridge |
| 14. Set its daily limits (drawbridge) | 14. Create hbarPAI (pai) |
| 15. Set its return fare (drawbridge) | 15. Propose the lane (drawbridge) |
| 16. Set its delivery gas (drawbridge) | 16. Set its daily limits (drawbridge) |
| 17. Fill the moat (troll) | 17. Set its return fare (drawbridge) |
| 18. Name the guardian (drawbridge) | 18. Set its delivery gas (drawbridge) |
| 19. Name the guardian (pai) | 19. Fill the moat (troll) |
|  | 20. Name the guardian (drawbridge) |
|  | 21. Name the guardian (pai) |
|  | 22. Associate the well with USDC (creditwell) |

**Day two, at least a day later**

| Base | Hedera |
|---|---|
| 20. Open the lane (drawbridge) | 23. Open the lane (drawbridge) |
| 21. Deploy the exchange | 24. Deploy the exchange |
|  | 25. Associate the exchange with USDC and PAI (swap) |
<!-- /sequence -->

`ops/handoff.mjs` turns this into coin at the gas price of the moment and compares it with what the owner holds.

## Where it lands

The factory, the signer and the salt decide the address, so it is the same on both chains. Another signer lands somewhere else.

| Contract | Address |
|---|---|
| PAIVerifier | `0xf01D8aaB4cca6333DEF38aD933dEB5a7c1E1952F` |
| Nuntius, the messenger | `0x43Af11E40E156B0A2BcFD36557c8300D2D0F4139` |
| Treasury | `0x3eAf09F5CdB74350Ed580c1d3B47bDd2B21E6fc3` |
| Troll, the toll and the moat | `0x97047A1ff98aE5D08d837F744d6173E059C6E5B4` |
| Well: 1 USDC in, 1 PAI out | `0xdb4a16a00d33CcFAc766De1ABA1382D6867e5AfA` |
| PAI | `0xa3b5CD8A96673f91dd983B05AFCE553871f87847` |
| Drawbridge | `0xDEc3a55110f0Db386F5b0df211fF8d7683aB5da3` |
| Exchange | `0xaa3DBC6a9BE1f19685BDe911391f8b1FF99EBb32` |

On Hedera the PAI address is the contract in front of the token; the token itself gets its number when it is created.

## What cannot be taken back

- **A contract, once placed.** Its code cannot be changed. A repair is a new version at a new address.
- **The coin spent:** gas, and the 35 HBAR for the token.
- **The guardian's `lockdown()`.** It ends the owner's powers for good. Redeeming PAI for USDC goes on.
- **The waiting depth** can be raised, never lowered.
- **PAI that people hold.** Once the wells are open, 1 USDC is owed for each PAI for as long as it exists.

Until the lanes open on day two, stopping costs only the coin already spent.

## Before the first signature

- [ ] `ops/handoff.mjs mainnet` says READY, and you can tick the five things it asks
- [ ] `checks/all.sh --forks` passed on this commit
- [ ] You rehearsed it yourself once: `node PAIbridge.deployer/launch.mjs`
- [ ] The guardian in the deployer is the address you meant, read whole
- [ ] The wallet shows bankon.eth, and the chain the page names

## Afterwards, it is done only when the chain says so

`node ops/readback.mjs mainnet` says "as written", the addresses are in `deployments/mainnet.json` and committed, the sources show as verified
on Basescan and Hashscan, and 1 PAI has gone to Hedera and come back. Then update this page: move the launch to "Live already, do not deploy again".

## What this follows

| Earlier handoff | What was kept from it |
|---|---|
| SCIEN·TIFIC and SHAMBA LUV (DeltaVerse) | The same signer and Create3d factory; one salt, one address on every chain; address and salt recorded before signing; read the state back, never "it compiled" |
| The iNFT suite on Base (AgenticPlace, 17 of 17 checks held when read again on 2026-12-27) | Check, deploy, open, as separate steps; a record that outlives the tab; one-way doors listed together |
| DeltaVerse's contract deployer and builder | Load, compile in your own browser, arm, launch; edited code is refused; a line is green only when the chain shows it |

What differs: a bridge has watchers. Their keys, a guardian and an alarm must exist before the first signature, and most of what is waiting above is that.
