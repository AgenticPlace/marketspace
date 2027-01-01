# `nuntius.sol`: PAI's own messenger

Carries the Drawbridge's messages between chains with nobody else's contracts, keys or service. One per chain. It answers the same calls as LayerZero's endpoint, so the same Drawbridge runs on either; which one is
fixed when the Drawbridge is deployed. No LayerZero code is used.

## A message's way

1. **`send`**: only `client`, the Drawbridge, may call. The receiver must be the client's own address, which is the same on every chain. The fee must match `quote` exactly. A nonce per destination is counted up and
   `PacketSent` is emitted. Nothing else is stored.
2. **Off chain**: each watcher finds the event on its own nodes, waits `depth` blocks, checks it, and signs.
3. **`deliver`**: anyone brings header, message and both benches' signatures. In order: the header is ours and for us; that chain is served; not delivered before; [`PAIVerifier`](../../core/verifier.md) accepts. The message
   is marked delivered **before** the client is called, so a client that calls back in cannot have it twice. If the client reverts, the mark is undone with everything else and the message may be brought again.

## The bytes

| Header (81 bytes, exactly) | |
|---|---|
| version | 1 byte, always 1 |
| nonce | 8 |
| source endpoint id | 4 |
| sender | 32, must be the client |
| destination endpoint id | 4, must be this chain |
| receiver | 32, must be the client |

    guid       =  keccak256(nonce ++ source ++ client ++ destination ++ client)        all fixed width
    statement  =  keccak256(abi.encode("PAI Nuntius v1", keccak256(header), keccak256(guid ++ message), depth))

`guid ++ message` is packed, but only the last part varies in length, so two different messages cannot give the same bytes. (Packing two variable fields is what emptied Butter in May and Wanchain in July 2026.)
A message counts as used by its **header**, every byte of which is signed and fixed; bytes added at the end are refused. Aramid paid one withdrawal up to 18 times in November 2026 because its key covered unsigned bytes.

`options` are not signed. They only say what the sender paid for. The coin a delivery must carry is written in the message itself and the Drawbridge insists on it.

## Price

    fee  =  (gas asked + overhead) × gasPrice  +  coin handed over × coinRate / 10¹⁸        rounded up

per destination, in this chain's own unit. Above `MAX_FEE` it reverts; so does more coin than `maxDrop`, a price of zero, or a request without gas. Options are LayerZero type 3 with one kind of instruction; anything else, a
wrong size or a byte left over is `BadOptions`. Several instructions add up.

`collect()` sends all fees to `payee`, which pays for the deliveries. Anyone may call it; only the payee gains.

## Settings

| | Who | Bound |
|---|---|---|
| `nameClient` | owner | once |
| `raiseDepth` | owner | only upward, at most `MAX_DEPTH`. Depth is part of what is signed, so messages in flight are signed again |
| `setPrice` | owner, keeper | `MAX_FEE` |
| `setKeeper`, `setPayee` | owner | |

The verifier, the endpoint id and the highest fee are fixed for good. Who may vouch is the verifier's part.

## The endpoint's face

`getSendLibrary`, `getReceiveLibrary`, `isDefaultSendLibrary` and `getAppUlnConfig` answer what the Drawbridge asks before it opens a lane: this contract is both libraries, there are no defaults, and the two benches appear as
required verifiers 1 and 2. Until benches sit and a depth is set, no lane opens.

## What a stranger can do

Deliver a true message, early or late, and pay for it. Not forge, change, repeat, redirect or reorder to any effect: the Drawbridge accepts messages in any order.

Tests: `test/Nuntius.t.sol`, `test/Pound.t.sol`, `test/Outsider.t.sol`; on local chains `anvil/house.mjs`, `anvil/hammer.mjs`; on copies of both mainnets `anvil/forks.mjs`.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `acceptOwnership()` | changes | `0x79ba5097` |
| `collect()` | changes | `0xe5225381` |
| `deliver(bytes header, bytes message, bytes[] first, bytes[] second)` | payable | `0x1af21330` |
| `nameClient(address c)` | changes | `0x049f88d4` |
| `raiseDepth(uint32 there, uint64 d)` | changes | `0x703244df` |
| `renounceOwnership()` | changes | `0x715018a6` |
| `send(MessagingParams p, address)` → MessagingReceipt r | payable | `0x2637a450` |
| `setKeeper(address k)` | changes | `0x748747e6` |
| `setPayee(address p)` | changes | `0x410459ad` |
| `setPrice(uint32 there, Nuntius.Price p)` | changes | `0xb0f9b5dc` |
| `transferOwnership(address next)` | changes | `0xf2fde38b` |
| `EID()` → uint32 | view | `0xfab35d70` |
| `MAX_DEPTH()` → uint64 | view | `0xa27154ba` |
| `MAX_FEE()` → uint256 | view | `0xbc063e1a` |
| `VERIFIER()` → address | view | `0x08c84e70` |
| `client()` → address | view | `0x109e94cf` |
| `delivered(bytes32)` → bool | view | `0xe495f1d4` |
| `depth(uint32 there)` → uint64 | view | `0xf37e9b81` |
| `eid()` → uint32 | view | `0x416ecebf` |
| `getAppUlnConfig(address app, uint32 there)` → UlnConfig c | view | `0x39e3f938` |
| `getReceiveLibrary(address, uint32)` → address, bool | view | `0x402f8468` |
| `getSendLibrary(address, uint32)` → address | view | `0xb96a277f` |
| `isDefaultSendLibrary(address, uint32)` → bool | pure | `0xdc93c8a2` |
| `keeper()` → address | view | `0xaced1661` |
| `outNonce(uint32 there)` → uint64 | view | `0xaa901210` |
| `owner()` → address | view | `0x8da5cb5b` |
| `payee()` → address | view | `0xae90b213` |
| `pendingOwner()` → address | view | `0xe30c3978` |
| `prices(uint32 there)` → uint128 gasPrice, uint128 coinRate, uint64 overhead, uint128 maxDrop | view | `0x655750ac` |
| `quote(MessagingParams p, address)` → MessagingFee | view | `0xddc28c58` |
| `statement(bytes header, bytes message)` → bytes32 | view | `0x268d73a8` |

**Events:** `ClientNamed(address client)` · `Collected(address payee, uint256 amount)` · `Delivered(bytes32 guid, uint32 srcEid, uint64 nonce, address by)` · `DepthSet(uint32 there, uint64 depth)` · `KeeperSet(address keeper)` · `OwnershipTransferStarted(address previousOwner, address newOwner)` · `OwnershipTransferred(address previousOwner, address newOwner)` · `PacketSent(bytes encodedPayload, bytes options, address sendLibrary)` · `PayeeSet(address payee)` · `PriceSet(uint32 there, uint128 gasPrice, uint128 coinRate, uint64 overhead, uint128 maxDrop)`

**Errors:** `AlreadyDelivered(bytes32 headerHash)` · `BadHeader()` · `BadOptions()` · `CollectFailed()` · `DropTooLarge(uint256 drop, uint256 maxDrop)` · `FeeAboveMax(uint256 fee, uint256 maxFee)` · `NotClient(address who)` · `NotServed(uint32 there)` · `OwnableInvalidOwner(address owner)` · `OwnableUnauthorizedAccount(address account)` · `WrongFee(uint256 sent, uint256 fee)`
