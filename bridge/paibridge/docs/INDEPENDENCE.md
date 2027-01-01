# Who verifies, and who controls what

PAI depends on nobody else's keys. This page says what that means today, what was set aside to get there, and what is still outside our hands.

## The decision

On 2026-12-28 the operator decided: **no outside party signs for PAI.** Not LayerZero Labs, not Twinstake. The launch therefore runs on Nuntius
(`spans/evm-house/nuntius.sol`), PAI's own messenger, and on PAI's own verifier (`core/verifier.sol`, explained in [VERIFIER.md](VERIFIER.md)).
No LayerZero contract, verifier or executor is named, called or needed.

**What a verifier is.** When PAI is burned on one chain, the other chain cannot see it. Watchers read the first chain and sign, for the second,
"this message was really sent". Ours sit on two benches. A message counts only with a quorum of **both**: two of three on each.

## What PAI depends on today

| What | Who controls it | What they could do | Way out |
|---|---|---|---|
| The watchers' keys | Us: bench one on the VPS, bench two on the laptop | A quorum of both benches can forge, up to the lane's ceiling | More operators: see below |
| The messenger and verifier | Us. The deployed code cannot be changed; benches change only after a public day | A fault in it is ours alone | An outside audit |
| Delivery | Our carrier. It cannot forge or alter | Only delay: anyone may deliver a signed message | None needed |
| Backing | Circle, which issues USDC | Freeze a well | makerPAI |
| Nodes the watchers read | Public RPC operators; on Hedera, Hedera's own relay and mirror node | Lie to a watcher that trusts them. Each watcher needs every one of its sources to agree | Our own nodes, different per bench |
| Dollar prices | Chainlink, for reading only. No PAI moves by them | Mislead a reader | Begun: the house basket in `oracle/baskets` uses pools only |
| hbarPAI | Hedera's token service | A fault there could create tokens | None while PAI is native on Hedera. Base accepts back only what it sent |
| The chains | Base's sequencer, Hedera's council | Stop or reorder | None. More chains spread it |
| The machines | Hostinger (the VPS), the laptop's owner | Stop a bench: crossings wait | A second machine per bench |

## What was set aside, and what bounds it

This page used to say Nuntius goes live only when four things are true. Two are not, and the launch goes ahead on the operator's decision:

| Condition | Today |
|---|---|
| An outside party has audited Nuntius and the verifier | **No.** Reviewed in-house only: tests, a mutation run, fork rehearsals, a model-checked storm (`docs/HAMMER.md`), and a run on public testnets |
| Different people, machines and nodes on each bench | **Machines: yes. People: no.** One operator holds both benches |
| The lane's limits are at launch size | Yes: 100 PAI a day each way, 500 PAI at most living on Hedera |
| There is a deployer for it | Yes: `script/DeployHouse.s.sol`, through `PAIbridge.deployer/server.mjs` |

**What that can cost.** Whoever takes both machines, or the operator's hand on both, can sign a message that was never sent. On local chains with
all six keys stolen, six forged arrivals of 200 PAI brought in 200: the ceiling of 500 stopped the rest, and on Base nothing can arrive that did
not leave. So the most a forger takes is the lane's ceiling, at the daily limit, until the guardian halts the verifier. **That is why the caps
stay where they are until an outside audit, however well it runs.**

One machine alone can forge nothing. It can stop crossings by going silent.

Kelp lost $292M in April 2026 through a single verifier ([our record](exploits/README.md)). Two benches are two locks only while they are kept apart.

## To make it stronger

1. **An outside audit** of `nuntius.sol`, `verifier.sol` and the Drawbridge on it. Until then the caps do not move.
2. **A second operator on one bench**: a person who is not the operator, with a machine of their own. Then no single person can forge.
3. **Nodes of our own**, different for each bench, and a mirror node on Hedera, so that no node operator can lie to both.
4. **makerPAI** for backing beyond USDC. It will be the definitive source of PAI; the baskets in `oracle/` are its prices in the making.

Other limits of Nuntius: a stolen owner key cannot forge, and new benches wait a day in public where the guardian can cancel them
(`ops/readback.mjs` alarms the moment one is proposed); but it can set a price that stops crossings.

## The other stack

**Since 2026-12-29 it can be launched again, as an option:** [LAYERZERO.md](LAYERZERO.md). The decision above stays the default. What follows is why.

A first design crossed over LayerZero V2, with LayerZero Labs and a second outside verifier required together. It is still in the repo and
still tested (`spans/evm-layerzero/`), and its settings are kept in `records/mainnet-layerzero/`. What we learned about the outside verifiers:
Horizen signed 3 messages on Hedera in 30 days; Twinstake's verifier needs one of two keys, was run by Nethermind until August 2026, and we
found no public statement of who holds its keys now. Our own Watch (`spans/evm-layerzero/watch.sol`) was to stand beside LayerZero Labs.
The operator chose to depend on neither.

## Whose code

LayerZero's verifier contracts (`DVN.sol`, `MultiSig.sol`) are published under LZBL-1.2, which is not an open source licence. **None of it is
copied here.** Nuntius keeps the packet layout and the call names the Drawbridge already used, so one set of tools reads both routes. The code is
our own, under Apache-2.0.

## What was run

`checks/all.sh --forks`. In it: `anvil/house.mjs` (the real Drawbridge over Nuntius on two local chains with the real service: answers, refunds,
missing watchers, forged messages, stolen keys, a lying node, signatures handed between machines), `anvil/forks.mjs` (launch day on copies of
Base and Hedera mainnet with our own watchers only) and `PAIbridge.deployer/check.mjs` (the same through the deployer, stopped and resumed).

On public networks since 2026-12-28: Base Sepolia and Hedera Testnet, with the benches on two real machines. Crossings both ways, a bench taken away, a halt,
forged deliveries, all as meant ([the run](runs/2026-12-28-testnet-house.md)). Not yet on a mainnet: see [LAUNCH.md](LAUNCH.md).
