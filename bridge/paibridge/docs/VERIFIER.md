# PAI's verifier, explained

`core/verifier.sol`, contract **PAIVerifier**. One per chain, for every PAI. Our own code, Apache-2.0, no imports from outside this repo.

## In one paragraph

A blockchain cannot see another blockchain. When PAI is burned on Base, nothing on Hedera knows. Somebody has to watch Base and tell Hedera. That somebody is a
**watcher**: a program with a key. The verifier is the contract on Hedera that decides whether enough of the right watchers have said the same thing.
If yes, the contract that asked goes on and mints. If no, the call reverts and nothing happens.

## Who: PAI is the verifier

With an outside verifier, such as Twinstake or LayerZero Labs, the answer to "who says this burn happened?" is a company. With this contract the answer is **PAI**. In practice "PAI" is these parts, and
each has its own key:

| Who | Part of PAI | Does |
|---|---|---|
| **PAIVerifier** | The voice | The one address on each chain that speaks for PAI on "did it happen?" The same address on every chain |
| **First bench, second bench** | The eyes | People and machines PAI appoints to watch the chains |
| **Owner** | The hand that appoints | Proposes who sits on the benches. Never vouches |
| **Guardian** | The brake | Stops, cancels, locks. Never appoints |
| **Watch, Nuntius** | The askers | PAI's messengers. The launch uses Nuntius, in-house; the Watch belongs to the LayerZero route, which was set aside |
| **Drawbridge** | The mint | Acts on the answer, inside its own limits |
| **Carrier** | The feet | Brings signatures. Can be anyone, needs no trust |
| basePAI, hbarPAI, ethPAI, later makerPAI's PAI | Those served | Every PAI asks the same verifier, and is told apart by the asker's address in the digest |

PAI is therefore its own witness. That is the independence wanted, and also its price: when an outside company vouches, a thief must fool them; when PAI vouches for itself,
**a thief must become PAI**, by taking enough of its keys. So who holds the benches matters more than any line of code. Today one operator holds every key. The launch goes
ahead with that, on the operator's decision, and is capped because of it: see [INDEPENDENCE.md](INDEPENDENCE.md).

## Why it exists

| Why | |
|---|---|
| The dangerous moment of a bridge is the mint | PAI minted on one chain without a burn on the other has no dollar behind it. The only thing in between is the claim "it was burned". Most large bridge losses are a false claim that was believed: see [exploits](exploits/README.md) |
| Kelp, April 2026, $292M | The route needed one verifier. That one was fooled, and that was enough. So here two groups must agree |
| Outside verifiers belong to others | They can stop, change hands or leave. LayerZero's testnet verifier stopped signing on Hedera on 2026-12-25, and two crossings of our first testnet stack were left waiting because of it. See [INDEPENDENCE.md](INDEPENDENCE.md) |
| One contract, not one per bridge | The code that says yes or no is written, tested and audited once. Every PAI uses the same one, and one halt stops them all |

## Where it sits

```
 SENDING CHAIN (Base)                                RECEIVING CHAIN (Hedera)

 PAI burned                                          PAIVerifier  <--- benches of watchers
   |                                                     ^
 Drawbridge ---> messenger emits PacketSent              | verify(statement, first, second)
                      |                                  |
        watchers read | it from their own nodes      Watch  or  Nuntius  (the "asker")
                      |                                  ^            |
                      +--- sign ---> carrier brings -----+            v
                                     message + signatures        Drawbridge ---> PAI minted
```

Two contracts are written to ask it. Only Nuntius is deployed with it:

| Asker | For | What it does with a yes |
|---|---|---|
| **Watch** (`spans/evm-layerzero/watch.sol`) | PAI over LayerZero | Tells LayerZero's library that our verifier attests the message. LayerZero Labs must attest it too |
| **Nuntius** (`spans/evm-house/nuntius.sol`) | In-house PAI, no LayerZero | Delivers the message to the Drawbridge itself |

It is in `core/` because it knows no bridge method: it is handed 32 bytes and does not know what they mean. A later asker, makerPAI for one, needs no change here.

## What it holds

It holds no coin and no PAI, and cannot mint, move or redirect anything. It stores:

- **Two benches.** Each is a list of up to 15 watcher addresses and a quorum, the number that must sign.
- **Proposed benches** and when each may take its seat.
- **The halt:** until when nothing passes, and when each watcher last used its halt.
- **Owner, guardian, and the powers given up** (from `core/base/governed.sol`).

It keeps **no list of what it has verified**. Whether a statement counts once is the asker's duty: Nuntius marks each message delivered before it hands it on;
LayerZero's endpoint does the same for the Watch.

## How a message is verified, step by step

1. **It is sent.** The Drawbridge burns PAI and gives its message to the messenger, which emits `PacketSent`. The packet has an 81-byte header (version, number, source
   chain, sender, destination chain, receiver), an id (`guid`) and the message.
2. **A watcher sees it.** It asks *every* node on its list. All must show the same bytes, in the same block, in a transaction that succeeded. One that differs: it does not sign.
3. **It waits.** The block must be as deep as the receiving chain asks (`depth`, or LayerZero's `confirmations`), and still be the block at that height. This guards against a
   chain that drops recent blocks.
4. **It makes the statement**, the 32 bytes that stand for exactly this message at exactly this depth:
   ```
   in-house   keccak256(abi.encode("PAI Nuntius v1",      headerHash, payloadHash, depth))
   LayerZero  keccak256(abi.encode("Drawbridge Watch v2", headerHash, payloadHash, confirmations))
   ```
   `payloadHash` is the hash of `guid` and message together.
5. **It makes the digest and signs it** as an ordinary Ethereum signed message:
   ```
   digest = keccak256(abi.encode("PAI Verifier v1", chainId, verifier, asker, statement))
   ```
   The watcher works this out itself. It never signs a hash that a node handed to it.
6. **Somebody carries it.** Signatures are public and good for nothing but this one message, so the carrier needs no trust. Anyone may be the carrier.
7. **The asker asks.** `verify(statement, first, second)`, with one list of signatures for each bench. The verifier builds the digest again with `msg.sender` as asker, and checks, in order:

   | Check | If it fails | What it stops |
   |---|---|---|
   | Not halted | `Halt` | Anything, while an alarm is looked into |
   | Benches are seated | `NoBenches` | A new verifier with nobody on it saying yes |
   | At least a quorum of signatures, per bench | `TooFewSignatures` | One bench, or one key, deciding alone |
   | Each is 65 bytes, in its one valid form, and recovers to an address | `BadSignature` | One signature dressed up as two; the zero address passing as a signer |
   | Each signer sits on *this* bench | `NotOnBench` | Strangers, removed watchers, first-bench keys counted for the second |
   | Signers strictly ascending | `NotOnBench` | The same watcher counted twice. One comparison does it, with no storage |
8. **It returns nothing, or reverts.** There is no true/false to forget to look at: a caller that ignores the result is still safe.

## Why it is built this way

**Two benches, not one list.** With one list of six and a quorum of four, any four keys will do, even four held by one careless person. Two benches say *which* keys: some from here
**and** some from there. Put different people, machines and nodes on each, and a thief must break into both. The contract makes sure no key sits on both. It cannot see
whether two keys belong to one person; that part is up to us.

**A quorum of more than half.** With two of four, one pair could sign one story and the other pair another. With more than half, any two quorums share a watcher.

**Why the digest names so much.** Each part closes one way to reuse a signature:

| Part | Without it |
|---|---|
| `chainId` | A signature for Hedera would also pass on Base |
| `verifier` | It would pass on an older or a test copy of the verifier |
| `asker` | A signature for the Watch would also pass for Nuntius |
| `headerHash` | It would pass for another message number, chain or receiver |
| `payloadHash` | The amount or the receiver of the PAI could be swapped |
| `depth` | A signature made after 2 blocks would still count after we ask for 20 |

**No upgrade.** The code cannot be changed after deployment. Nuntius and the Watch each fix their verifier's address for good. A new verifier means a new messenger, in public.

**Signatures, not one transaction per watcher.** Watchers need no coin on any chain and send nothing, so their keys can sit on a machine that only signs. One transaction carries them all.

## Who can do what

| Who | Can | Cannot |
|---|---|---|
| A watcher | Sign. Halt everything for up to a day, once a week | Pass anything alone. End a halt |
| Owner | Seat the first benches. Propose others. Halt for up to 7 days. Give powers up | Vouch for a message. Change benches without the public delay. End a halt while there is a guardian |
| Guardian | Halt, end a halt, cancel proposed benches, `lockdown()` | Propose or seat benches, or vouch |
| Anyone | Bring signatures. Seat proposed benches once the delay is over | |

**Changing benches:** `proposeBenches` → the delay passes in public (one day on mainnet, ten minutes on testnet) → anyone calls `seatBenches`. Before that, `cancelBenches` stops it. The very first
benches sit at once, because there is nothing yet to protect.

**`lockdown()`** is the guardian's answer to a stolen owner key. It ends the owner's power over benches for good. The present benches go on working, but can never be changed again.

## What if

| | What happens |
|---|---|
| One watcher is off | Nothing, if its bench has a spare. With one watcher on a bench, that lane waits |
| A whole bench is off | Messages wait. Nothing is lost, and they pass when it returns |
| A whole bench's keys are stolen | The thief can pass nothing without the other bench. Halt, then propose a new bench |
| **Both benches' quorums are stolen** | **The thief can vouch for a lie.** The verifier cannot stop it; the asker's limits do. Local test: six forged arrivals of 200 PAI, 200 got in, a ceiling of 500 stopped the rest. Over LayerZero, LayerZero Labs must be fooled as well |
| The owner's key is stolen | New benches can only be proposed, and wait. The guardian cancels or locks down |
| Owner and guardian are both stolen and nobody notices for the whole delay | The thief seats his own benches. Only watching prevents this |
| A node lies | The watcher's nodes disagree and it does not sign. If *all* of a watcher's nodes lie alike, it is fooled: give each different ones |
| A stolen watcher key halts again and again | One day in seven. Propose a bench without it |
| `depth` is raised while a message waits | Old signatures stop counting. The watchers sign again by themselves |

## What it does not do

- It does not prove anything mathematically. It trusts a majority of each bench. A light client or a validity proof would need no trust in people; it costs much more, is far more
  code to get wrong, and Hedera offers no simple way to do it for Base. It could later become another asker or a third check.
- It does not check that the message makes sense: amount, limits and age are the Drawbridge's part.
- It does not know who is behind a key.
- It is **not audited** by an outside party.

## Where it runs

| Network | Address | State |
|---|---|---|
| Base Sepolia and Hedera Testnet | `0x534e6284Bb56da0aECaa524951D8370ACcF579aF` | Live since 2026-12-28, asked by Nuntius. Two of three on each bench: bench one on the server, bench two on the laptop ([the run](runs/2026-12-28-testnet-house.md)) |
| Base and Hedera, mainnet | `0xf01D8aaB4cca6333DEF38aD933dEB5a7c1E1952F`, once deployed | **Not deployed.** Its six watchers have no keys yet ([the handoff](OVERLORD_HANDOFF.md)) |

## Run it

```
# a bench: one program; repeat --keystore and --password-file for each of its keys. Give each bench its own nodes
node ops/house.mjs watch --config <file> --keystore <file> --password-file <file>
node ops/house.mjs carry --config <file> --keystore <file> --password-file <file>             # the carrier
```

As services: [ops/units](../ops/units/README.md). `ops/watch.mjs` is the watcher of the LayerZero route.

| File | What |
|---|---|
| `core/verifier.sol` | The contract |
| `ops/verifier.mjs` | The same digest and statements for the services, and putting signatures in order |
| `script/DeployVerifier.s.sol` | For the LayerZero route: deploys it and the Watch. The launch uses `script/DeployHouse.s.sol`, which on mainnet refuses a quorum under two |
| `test/Verifier.t.sol`, `Watch.t.sol`, `Nuntius.t.sol` | 53 tests |
| `checks/mutants.sh` | Takes out each check above, one at a time: a test must then fail |
| `test/Pound.t.sol` | Anyone does anything in any order; a separate model says what must happen, and one disagreement fails it |
| `anvil/hammer.mjs 10000 --house` | Many crossings, each signed by both benches, with lies thrown in |
| `anvil/chaos-hammer.mjs` | The real bridge while benches change, watchers halt, the moat is emptied, gas is starved, strangers call everything, and reclaims race late deliveries |
| `checks/chisel.py` | Chips every comparison, number and statement, one at a time. What no test feels is a fracture. Usage and settings of all these: [HAMMER.md](HAMMER.md) |
| `anvil/house.mjs` | The whole path on two local chains, with stolen keys, lies and a lying node |
| `test/live/forgery.mjs` | Forged deliveries against the live testnets, each beside a real one that is accepted |
