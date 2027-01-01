# `IHTS.sol`: the Hedera Token Service, as far as we call it

The interface of the system contract at `0x167`. Four calls: create a token, mint, transfer, wipe. Structs and signatures match Hedera's `IHederaTokenService.sol` field for field, and **their order is the ABI**: swap two fields
and the call means something else.

Every call returns a response code instead of reverting. 22 is SUCCESS. [`hbarPAI`](hbar_pai.md) checks each one; an unchecked code would be a transfer that "worked" without happening.

Amounts are `int64` and decimals `int32`. Key types are bits: 0 admin, 1 KYC, 2 freeze, 3 wipe, 4 supply, 5 fee schedule, 6 pause. `tokenSupplyType` false means no fixed maximum.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `createFungibleToken(IHTS.HederaToken token, int64 initialTotalSupply, int32 decimals)` → int64 responseCode, address tokenAddress | payable | `0x0fb65bf3` |
| `mintToken(address token, int64 amount, bytes[] metadata)` → int64 responseCode, int64 newTotalSupply, int64[] serialNumbers | changes | `0xe0f4059a` |
| `transferToken(address token, address sender, address recipient, int64 amount)` → int64 responseCode | changes | `0xeca36917` |
| `wipeTokenAccount(address token, address account, int64 amount)` → int64 responseCode | changes | `0xefef57f9` |
