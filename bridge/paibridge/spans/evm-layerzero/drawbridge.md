# `drawbridge.sol`: the bridge

Moves PAI by burning it on one chain and minting it on the other. The same contract stands on every chain at the same address, and each is the others' peer. It holds no PAI and no USDC. It extends
[`LzClient`](lz.md) for messages and [`Governed`](../../core/base/governed.md) for its owner and guardian. The launch runs it over [`Nuntius`](../evm-house/nuntius.md).

## A crossing

| Step | Where | What |
|---|---|---|
| `raise` | origin | burns the sender's PAI, records the crossing, sends **TRANSIT** |
| arrival | destination | mints and answers **CONFIRM**, or mints nothing, cancels for good, and answers **BOUNCE** |
| CONFIRM | origin | closes the crossing; that much may now come back on this lane |
| BOUNCE | origin | mints the PAI back to the sender, returns the room in the outbound limit, closes the crossing |
| `slam` | origin | only after 30 days without an answer: sends **RECLAIM**. The destination confirms if it minted, or cancels and bounces |

The origin never refunds on a timer. Only the destination knows whether it minted, so only its answer settles a crossing. That is why nothing can be both minted and refunded.

### Messages

`abi.encode`, fixed width, first word the kind:

| Kind | Fields |
|---|---|
| 1 TRANSIT | id, recipient (32 bytes), amount, time raised, fare |
| 2 CONFIRM, 3 BOUNCE | id |
| 4 RECLAIM | id, fare |

`id = keccak256(abi.encode(chain id, this contract, nonce, sender, recipient, amount))`.

### When an arrival bounces

Cancelled before · the lane is frozen · older than `RECLAIM_DELAY` · the recipient is not a 20-byte address · over the net cap · over the inbound limit · the token refuses the mint.

### When an arrival waits instead

It reverts, nothing is recorded, and it can be brought again: the lane is paused · the delivery brings less coin than the message's fare · the moat cannot pay the answer · **`DB/await-confirm`**, where the
amount is over the net cap but PAI sent there may be coming straight back before its own CONFIRM · **`DB/mint-refused`**, where the token refused in a transaction sent by a contract.

`DB/mint-refused` is there because delivering is open to everyone. On Hedera a contract could first use up what the token service allows in one transaction, then deliver someone else's message, and the refused mint would bounce
it. A refusal therefore counts only when a plain account made the delivery, with nothing before it. A contract may still deliver whatever the token accepts.

## A lane's account

| | Meaning |
|---|---|
| `books[eid].net` | confirmed out minus come in |
| `books[eid].inFlight` | burned here, not yet settled |
| `allowances[eid]` | how far `net` may go below zero |
| `outLimits`, `inLimits` | value per window, see [`Limit`](../../core/base/limits.md). None set: nothing passes |

**Net cap:** a lane brings in at most what was confirmed to have left on it plus its allowance. If the other chain, its token or its verifiers failed completely, that is all it could take. At launch the allowance is 0 on Base and 500 PAI on Hedera.

**Answers are bound to their lane.** A CONFIRM or BOUNCE counts only from the chain the crossing went to and only while it is open. Otherwise `AnswerIgnored` is emitted, which is an alarm. `landed` is kept per source
chain, so one lane cannot touch another's arrivals. (Secret Network, June 2026: a missing check of the channel.)

## Coin

`msg.value` of `raise` = messenger fee (with the return fare inside) + toll. Below that it reverts; the rest returns. The toll is described in [`troll.md`](../../core/troll.md).

The **fare** is the coin the far side needs to answer, in that chain's own unit. It is written in the message, so whoever delivers must bring it. It joins the moat, and the moat pays the answer. A change of fare never affects a
crossing already raised. A frozen lane may not draw on the moat at all.

`quoteRaise` gives the messenger's fee. `gate(eid)` says whether a crossing can be raised now and why not; `available(eid)` how much may pass out and in. A page reads both chains before it asks for a signature.

## Governing

| | Who | When |
|---|---|---|
| `proposeLane` → `activateLane` | owner, then anyone | after `LANE_DELAY`, once verifiers are pinned |
| `setLimits` → `applyLimits` | owner, then anyone | tighter: at once. Looser on an open lane: after `LANE_DELAY`. On a lane not yet open: at once, so check the terms when it opens |
| `proposeConfig` → `applyConfig` | owner, then anyone | after `LANE_DELAY`; reverts if it would leave an open lane unpinned |
| `setFare`, `setEnforcedOptions` | owner | at once |
| `pauseLane`, `lowerLimits`, `cancelLane`, `cancelConfig` | owner or guardian | at once. A pause lasts at most 7 days |
| `freezeLane` | owner or guardian | at once and **for good** |
| `unpauseLane` | guardian; owner while there is none | at once |

An open lane can never be pointed at another peer or removed. Powers are explained in [`governed.md`](../../core/base/governed.md).

**Freezing strands PAI that came by bridge.** Its USDC is in the other chain's well, and it cannot go back over a frozen lane. To retire a version: set the outbound limit on Base and the inbound limit on Hedera to
zero, leave Hedera → Base open until the PAI on Hedera is no more than the USDC in its well, and only then freeze.

## What a stranger can do, and what it costs them

| Attempt | Result |
|---|---|
| Forge, change or repeat a message | refused: both benches' signatures, one delivery per header, `landed` written once |
| Choose the gas so that the mint fails and the bounce goes through | not possible: tried at 1,280 gas amounts, no bounce |
| Send to impossible addresses to use up the lane | each one is refunded and returns its room; the fees are lost |
| Cross back and forth to use up the day | possible with real PAI and real fees; others wait for the refill |
| Re-enter through a refund | the only calls out are to the messenger, the Troll and, last, the sender. The books are done before |

## Accepted limits

- Crossings held up together (a watcher offline for a day) can exceed the inbound limit when they arrive together. The later ones bounce and are refunded.
- Coin sent here without a call that uses it stays here.
- A recipient that is a contract unable to use PAI keeps it for good. The page warns; the contract cannot know.

Tests: `test/Drawbridge.*.t.sol`, `Caps`, `ThirdChain`, `Pinned`, `Outsider`; `anvil/hammer.mjs` ran 10,000 crossings with 2,574 forged messages on 2026-12-28, none believed, books exact to the unit.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `activateLane(uint32 eid)` | changes | `0x624da883` |
| `applyConfig(bytes call)` | changes | `0x76fd15b7` |
| `applyGuardian()` | changes | `0xb9b43944` |
| `applyLimits(uint32 eid)` | changes | `0x9239aa3e` |
| `cancelConfig(bytes32 id)` | changes | `0x3a76fa92` |
| `cancelLane(uint32 eid)` | changes | `0x476fa5c5` |
| `freezeLane(uint32 eid)` | changes | `0x9668da72` |
| `lockdown()` | changes | `0x3e8a0bc9` |
| `lowerLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint128 allowance)` | changes | `0x886dfd17` |
| `lzReceive(Origin origin, bytes32 guid, bytes message, address executor, bytes extraData)` | payable | `0x13137d65` |
| `pauseLane(uint32 eid, uint64 seconds_)` | changes | `0xd7911254` |
| `proposeConfig(bytes call)` → bytes32 id | changes | `0x529aaa13` |
| `proposeLane(uint32 eid, bytes32 peer)` | changes | `0x5480582f` |
| `raise(uint32 dstEid, bytes32 to, uint128 amt, bytes options)` → bytes32 id | payable | `0xa0434647` |
| `renounce(uint256 powers)` | changes | `0x7de6b1db` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `setEnforcedOptions(EnforcedOptionParam[] params)` | changes | `0xb98bd070` |
| `setFare(uint32 eid, uint128 fare)` | changes | `0xc3f40c03` |
| `setGuardian(address g)` | changes | `0x8a0dac4a` |
| `setLimits(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance)` | changes | `0x8b0ba8cf` |
| `slam(bytes32 id, bytes options)` | payable | `0xc39858ac` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `unpauseLane(uint32 eid)` | changes | `0x2e86ea17` |
| `ACK_GAS()` → uint128 | view | `0xfb55cad4` |
| `DUST_UNIT()` → uint256 | view | `0x8774aad6` |
| `GATE_DOWN()` → bytes32 | view | `0xefcdd19d` |
| `GATE_FROZEN()` → bytes32 | view | `0xeb1433b7` |
| `GATE_MOAT_DRY()` → bytes32 | view | `0x090f33fe` |
| `GATE_NO_LANE()` → bytes32 | view | `0x5b63c3b4` |
| `GATE_NO_LIMIT()` → bytes32 | view | `0xb99892ca` |
| `GATE_PAUSED()` → bytes32 | view | `0x0f77f0a9` |
| `GATE_WINDOW_FULL()` → bytes32 | view | `0xfb399411` |
| `LANE_DELAY()` → uint64 | view | `0x7534f71c` |
| `MAX_PAUSE()` → uint64 | view | `0x999d55fb` |
| `MIN_CROSSING()` → uint128 | view | `0x55b0a228` |
| `MIN_VERIFIERS()` → uint256 | view | `0x53e2ba17` |
| `POWER_GUARDIAN()` → uint256 | view | `0x0af6353c` |
| `POWER_LANES()` → uint256 | view | `0x97bd9c0d` |
| `POWER_LIMITS()` → uint256 | view | `0x6b542a86` |
| `POWER_OPTIONS()` → uint256 | view | `0xa7d62bd9` |
| `POWER_VERIFIERS()` → uint256 | view | `0xd88f9e74` |
| `RECLAIM_DELAY()` → uint256 | view | `0x35f90b29` |
| `ackCapacity(uint32 eid)` → uint256 | view | `0x045d900c` |
| `ackFee(uint32 eid)` → uint256 | view | `0x80147223` |
| `allowInitializePath(Origin origin)` → bool | view | `0xff7bd03d` |
| `allowances(uint32)` → uint128 | view | `0x0f185973` |
| `available(uint32 eid)` → uint256 out_, uint256 in_ | view | `0xd57b4fca` |
| `books(uint32)` → int128 net, uint128 inFlight | view | `0x68d748ca` |
| `combineOptions(uint32 eid, uint16 msgType, bytes extra)` → bytes | view | `0xbc70b354` |
| `configReadyAt(bytes32)` → uint64 | view | `0x4a52ff06` |
| `crossings(bytes32)` → address from, uint32 dstEid, uint48 openedAt, uint8 gate, uint128 amt | view | `0xfce6baea` |
| `endpoint()` → address | view | `0x5e280f11` |
| `enforcedOptions(uint32, uint16)` → bytes | view | `0x5535d461` |
| `fares(uint32)` → uint128 | view | `0x5526203f` |
| `gate(uint32 eid)` → bool down, bytes32 reason, uint256 canSend, uint256 returnFares | view | `0xcfda799d` |
| `guardian()` → address | view | `0x452a9320` |
| `inFlight()` → uint256 sum | view | `0x388b170b` |
| `inLimits(uint32)` → uint128 limit, uint64 window, uint128 used, uint64 at | view | `0x86466dd4` |
| `isComposeMsgSender(Origin, bytes, address sender)` → bool | view | `0x82413eac` |
| `landed(uint32, bytes32)` → uint8 | view | `0xbf896472` |
| `laneCount()` → uint256 | view | `0x4a55afd1` |
| `laneEids(uint256)` → uint32 | view | `0xbb29ca08` |
| `lanes(uint32)` → bytes32 peer, uint64 activatesAt, bool active, bool frozen, uint64 pausedUntil | view | `0x2db165bb` |
| `nextGuardian()` → address | view | `0x4818e84d` |
| `nextGuardianAt()` → uint64 | view | `0xbd67c9f7` |
| `nextNonce(uint32, bytes32)` → uint64 | pure | `0x7d25a05e` |
| `nonce()` → uint256 | view | `0xaffed0e0` |
| `oAppVersion()` → uint64 senderVersion, uint64 receiverVersion | pure | `0x17442b70` |
| `outLimits(uint32)` → uint128 limit, uint64 window, uint128 used, uint64 at | view | `0xeec613cd` |
| `owner()` → address | view | `0x8da5cb5b` |
| `pai()` → address | view | `0xdd432107` |
| `peers(uint32)` → bytes32 | view | `0xbb0b6a53` |
| `pendingLimits(uint32)` → uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance, uint64 appliesAt | view | `0x7fb70dc7` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `quoteRaise(uint32 dstEid, bytes options)` → uint256 | view | `0x245c5577` |
| `renounced()` → uint256 | view | `0xd232c220` |
| `requirePinned(uint32 eid)` | view | `0x4e2c39db` |
| `troll()` → address | view | `0x86d51252` |
| `receive()` | payable | |

**Events:** `AnswerIgnored(bytes32 id, uint32 srcEid, uint8 kind)` · `Bounced(bytes32 id)` · `ConfigApplied(bytes32 id)` · `ConfigCancelled(bytes32 id)` · `ConfigProposed(bytes32 id, bytes call, uint64 readyAt)` · `EnforcedOptionSet(EnforcedOptionParam[] _enforcedOptions)` · `FareSet(uint32 eid, uint128 fare)` · `GateClosed(bytes32 id, uint256 inFlightAfter)` · `GateConfirmed(bytes32 id)` · `GateOpened(bytes32 id, address from, uint32 dstEid, bytes32 to, uint256 amt)` · `GuardianProposed(address guardian, uint64 appliesAt)` · `GuardianSet(address guardian)` · `InboundLimited(bytes32 id, uint32 srcEid, uint256 amt)` · `LaneActivated(uint32 eid, bytes32 peer)` · `LaneCancelled(uint32 eid)` · `LaneFrozen(uint32 eid)` · `LanePaused(uint32 eid, uint64 until)` · `LaneProposed(uint32 eid, bytes32 peer, uint64 activatesAt)` · `LimitsPending(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance, uint64 appliesAt)` · `LimitsSet(uint32 eid, uint128 outLimit, uint128 inLimit, uint64 window, uint128 allowance)` · `Lockdown(address guardian)` · `Lowered(uint32 srcEid, address to, uint256 amt)` · `NetCapped(bytes32 id, uint32 srcEid, uint256 amt)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PeerSet(uint32 eid, bytes32 peer)` · `PowersRenounced(uint256 powers, uint256 renounced)` · `ReclaimRequested(bytes32 id)` · `Slammed(bytes32 id, address to, uint256 amt)`

**Errors:** `CoinNotSent(address to, uint256 amount)` · `ConfigFailed()` · `ConfigNotAllowed()` · `ConfigNotReady()` · `InvalidOptions(bytes options)` · `NoPeer(uint32 eid)` · `NotEnoughNative(uint256 balance)` · `NotPinned(uint32 eid, bytes32 what)` · `OnlyEndpoint(address addr)` · `OnlyPeer(uint32 eid, bytes32 sender)` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)`
