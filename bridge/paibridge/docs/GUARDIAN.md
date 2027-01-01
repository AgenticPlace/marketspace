# The guardian

The guardian is the person who can stop the bridge. The owner builds; the guardian brakes. They are two keys, held apart, so that no one key
can both change the bridge and silence the one who would stop it.

**In one sentence:** when an alarm sounds, stop first, ask afterwards. A pause ends by itself within 7 days, so a false alarm costs little.

## What a guardian can and cannot do

| Can | Cannot |
|---|---|
| Stop deliveries, a lane, or the issuing of new PAI, for up to 7 days at a time | Create, move, freeze or take anyone's PAI or USDC |
| End a pause early. While there is a guardian, the owner cannot | Stop anyone from redeeming PAI for the USDC in a well |
| Cancel what the owner has proposed, while it waits its public day: new watchers, a lane, a new minter | Propose, raise or change anything |
| Lower a limit | Raise it again. The owner can, after the public day |
| Close a lane for good | Open it again. Nobody can |
| End the owner's powers for good: `lockdown()` | Take those powers, or give them back |

## Who should hold it

- **Not bankon.eth**, not a watcher and not the carrier. The launch refuses all three.
- **Kept somewhere else.** Another device in another place, best a hardware wallet: whatever takes the owner's key must not take this one too. Not on
  the VPS or the laptop that run the watchers.
- **Someone who answers.** It can be the operator with a second device, or a person they trust. What matters is that the alarm reaches them and
  they can sign **within the hour, any day**. If they will be out of reach, see "Handing it over".
- **The same address on Base and on Hedera.** The launch names one address on both. A contract wallet works only if it is the same contract, under your control, on both chains.
- **Holding a little coin on each chain,** for gas. A brake uses 25,000 to 56,000 gas: 0.001 ETH and 10 HBAR last a long time. A new
  address on Hedera exists once it has received HBAR.

Tell the operator the **address** only. Nobody ever needs the key or its words, and no one from this project will ask for them.

## Responsibilities

| When | What |
|---|---|
| **Before launch** | Receive the test alarm on your own phone. Practise the three acts below. Read your address, whole, in the deployer before the owner signs |
| **Always** | Be reachable. Keep the key, its backup and the gas. Act on an alarm first and ask the owner afterwards, by a way you already know, never by replying to the message |
| **Once a month** | Check that the daily "still here" of both machines arrives, that the wallet opens, and that the coin for gas is there |
| **After every brake** | Say what you stopped, on which chain and until when. A pause that is still needed must be signed again before it ends |
| **When it is over** | Lift the pause only when the cause is known and closed, and the owner agrees |

**Never** sign because somebody presses you, on a page you did not open yourself, or anything that is not in the table of calls below. Nobody needs a guardian to "approve", "verify" or "migrate".

## When an alarm sounds

| The alarm | Do | Signatures |
|---|---|---|
| `OTHER BENCHES ARE PROPOSED`, and the owner did not say so beforehand | `cancelBenches` at once: they sit after one day. Then treat the owner's key as stolen | 1 for each chain named |
| `ANOTHER GUARDIAN, OR NONE, IS PROPOSED`, and it is not a planned handover | `lockdown()`. Nothing else stops it, and after one day you are no longer the guardian | 6 |
| `A NEW MINTER IS PROPOSED` or `LOOSER TERMS FOR A MINTER ARE PROPOSED`, and the owner did not say so | `cancelSpan` with the address it names. Then treat the owner's key as stolen | 1 for each chain named |
| `HIGHER LIMITS ARE PROPOSED`, and the owner did not say so | Treat the owner's key as stolen: `lockdown()` ends the raise too | 6 |
| The owner's key is stolen, or you doubt it | `lockdown()` on PAIVerifier, Drawbridge and PAI, **on both chains**. Leave one out and the thief goes on there | 6 |
| A message arrived that the other chain never sent, or there is more PAI than USDC | `halt` on both chains. If it is true: `freezeLane` on both. That is for good | 2, then 2 |
| USDC is under 0.98 for half an hour | Stop the issuing: `node ops/peg.mjs pause mainnet` prints both transactions | 2 |
| Anything you do not understand | `halt` on both chains, then call the owner | 2 |

A quiet machine, a waiting message or an empty moat is for the operator. Nothing is lost, and there is nothing to stop.

## The three acts

1. **Stop deliveries.** `halt(604800)` on **PAIVerifier**, on each chain. Messages wait and nothing is lost. `unhalt()` lets them go on.
2. **Stop new PAI.** `pauseSpan(<the well>, 604800)` on **PAI**, on each chain. Redeeming and crossing go on. `unpauseSpan(<the well>)` lifts it.
   Name the well, not the Drawbridge: with the Drawbridge paused there, crossings that arrive are turned back.
3. **End the owner's powers.** `lockdown()` on **PAIVerifier**, **Drawbridge** and **PAI**, on each chain. **It cannot be undone, by anyone.** Crossing and
   redeeming go on, but nothing can be added or raised again, and the present watchers stay for good. It is for a stolen key, not for a doubt a phone call can settle.

`lockdown()` does not reach the messenger's price: a thief with the owner's key could still set one that stops crossings. PAI can still be redeemed for what the well on its own chain holds.

## Every call

Addresses: `deployments/mainnet.json` once it is launched; until then [the handoff](OVERLORD_HANDOFF.md). Times are in seconds, 604800 (7 days) at most. A lane is named by the **other** side: on Base
use `30316` (Hedera), on Hedera use `30184` (Base). Value is always 0.

| Contract | Call | What it does | Begins with |
|---|---|---|---|
| PAIVerifier | `halt(uint64)` | Stops every delivery on this chain | `0x1b0aa93b` |
| PAIVerifier | `unhalt()` | Lets them go on | `0xcb3e64fd` |
| PAIVerifier | `cancelBenches(bytes32)` | Drops proposed watchers. Read the number from `pendingBenches()` | `0x111b6d06` |
| PAIVerifier, Drawbridge, PAI | `lockdown()` | Ends the owner's powers on this contract, **for good** | `0x3e8a0bc9` |
| Drawbridge | `pauseLane(uint32,uint64)` | Stops one lane, out and in. Messages wait | `0xd7911254` |
| Drawbridge | `unpauseLane(uint32)` | Lets it go on | `0x2e86ea17` |
| Drawbridge | `freezeLane(uint32)` | Closes a lane **for good**. Arrivals are turned back; answers still settle | `0x9668da72` |
| Drawbridge | `cancelLane(uint32)` | Drops a lane that is not open yet | `0x476fa5c5` |
| Drawbridge | `cancelConfig(bytes32)` | Drops a proposed LayerZero setting. Not needed on this bridge: its own messenger has no such settings, so applying one always fails. The number is in its `ConfigProposed` event | `0x3a76fa92` |
| Drawbridge | `lowerLimits(uint32,uint128,uint128,uint128)` | Lowers a lane's limits: out, in, allowance. Drops a waiting raise | `0x886dfd17` |
| PAI | `pauseSpan(address,uint64)` | Stops one minter: the well, or the Drawbridge | `0x526b2db6` |
| PAI | `unpauseSpan(address)` | Lets it go on | `0x1347ba38` |
| PAI | `lowerSpan(address,uint128,uint128)` | Lowers a minter's limit and allowance | `0x101f68ec` |
| PAI | `cancelSpan(address)` | Drops a proposed minter, or a waiting raise | `0xb53f89cb` |

"Begins with" is how the data your wallet shows must start. To make the data for a call: `cast calldata "halt(uint64)" 604800`. Or, once the sources are verified, use *Write contract* on Basescan
or Hashscan with your own wallet.

## Practise before the launch

1. **See it work.** `node PAIbridge.deployer/launch.mjs`, go through launch day there, then `node test/live/guardian.mjs`. It sends every call in the table as the guardian on local copies of Base and
   Hedera mainnet, shows what each did, and tries what the owner and a stranger must not be able to do.
2. **Do it yourself, with the wallet you will really use.** The owner names your address guardian of the *test network* deployment (`setGuardian` on the three contracts, on both chains; ten minutes later
   anyone calls `applyGuardian`). Then `halt(3600)` and `unhalt()`, and `pauseSpan` and `unpauseSpan` on the well. A guardian has done these there before ([the run](runs/2026-12-28-testnet-house.md#brakes)).

Never try `lockdown()` or `freezeLane` on a deployment you mean to keep.

## If the guardian's key is lost, or stolen

| | What happens | What to do |
|---|---|---|
| **Lost** | Nothing stops. The owner can still pause, freeze, lower and cancel, but cannot end a pause early, and nobody can lock down | The owner names a new one (below) |
| **Stolen** | The thief can take no money. They can pause again and again, close the lanes for good, and lock the owner out for good. PAI on Hedera that came from Base could then be redeemed only for what Hedera's own well holds | The owner names a new one at once; the thief can answer with `lockdown()`. Then the way on is a new version, and people leave by redeeming |
| **Lost together with the owner's key, and stolen** | After one unnoticed day a thief can add a minter and empty the wells | Only watching prevents it. That is why the two are kept apart |

## Handing it over

The owner calls `setGuardian(<new address>)` on PAIVerifier, Drawbridge and PAI, on both chains: 6 signatures. It waits one day in public and raises the alarm above, so tell the present guardian
first. Then anyone calls `applyGuardian()` on each: 6 more. Until that is done the old guardian still answers.

## The card to keep with the key

```
I am the guardian of the PAI bridge. I stop things. I move no money.
1  Is the alarm real? If I cannot tell in ten minutes, I treat it as real.
2  Stop:   PAIVerifier  halt(604800)   on Base and on Hedera
3  Call the owner, on a number I already had.
4  Owner's key stolen:  lockdown()  on PAIVerifier, Drawbridge, PAI, on both chains. For good.
5  I never give anyone the key or its words.
```
