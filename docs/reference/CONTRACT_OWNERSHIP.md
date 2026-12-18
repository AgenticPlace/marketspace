# How a contract can own another contract

And how the mindx.eth minter, [SovereignNames](../../ens/contracts/src/sovereign_names.md), does it. Written 2026-12-16.
The minter is tested on a copy of Ethereum and not deployed. No outside audit.

## The short answer

"Owner" is not a special power in Ethereum. It is **an address written in a contract's storage**, and a rule in that
contract's code: *only this address may call these functions*.

```solidity
address public owner;

modifier onlyOwner() {
    if (msg.sender != owner) revert NotOwner();
    _;
}

function setOption(string calldata name, uint256 value) external onlyOwner { … }
```

`msg.sender` is whoever makes the call. It can be a wallet, or another contract. The rule does not care which. So if the
address in `owner` is a contract, that contract is the owner.

There is one catch. A wallet can sign any call. **A contract can make only the calls its code was written to make.** If a
contract is made the owner of something and has no function that calls it, the thing is owned and nobody can use that
ownership, ever. That is a common way to lose control of a contract.

So an owning contract needs two things:

1. its address in the other contract's `owner`;
2. a function that passes calls on, and a rule about who may use it.

The minter has the second in `execute`.

## Who is in charge of what

```
 the mindx.eth wallet           signs
        │  controller
        ▼
 SovereignNames (the minter)    execute(target, data)
        │  owner
        ▼
 the owned contract             setOption(…), withdraw(), …
```

1. The mindx.eth wallet signs a transaction to the minter: `execute(target, data)`.
2. The minter checks that the caller is its `controller`.
3. The minter calls `target` with `data`. The owned contract sees `msg.sender` = **the minter**.
4. The owned contract checks `msg.sender == owner`. It is, so the call runs.

The wallet itself can no longer call the owned contract's owner functions directly. It has to go through the minter.

## What the minter has for this

| Call | Who | What |
|---|---|---|
| `execute(target, data)` | the controller | makes the minter call `target` with `data`, and returns the answer. ETH sent with it is passed on |
| `owns(target)` | anyone, free | true when `target` says its `owner()` is the minter |

Each use is recorded in the event `Executed(target, value, data)`, so everyone can see what the minter was told to do.

**What `execute` refuses**

| Refused | Why |
|---|---|
| mindx.eth's names registry, ENS's .eth registry, the keeper, ENS's factory, the resolver code | no name can be made, changed or removed this way, and no price avoided. A sovereign name is exactly as safe as without `execute` |
| the minter itself | its own settings have their own functions |
| an address with no code | such a call "succeeds" and does nothing, and ETH sent with it would be lost |
| more ETH than was sent with the call | what the minter holds from sales leaves only through `redeem`, to the payee |
| a call back into the minter's protected functions while it runs | stops one action from being slipped inside another |

If the owned contract refuses, its own reason comes back, and nothing changes.

## Taking ownership

### A contract that already exists

Most owned contracts follow one of two patterns.

**One step** (OpenZeppelin `Ownable`): the present owner calls `transferOwnership(minter)`. It is done at once. A wrong
address cannot be undone.

**Two steps** (`Ownable2Step`), safer:

1. The present owner calls `transferOwnership(minter)`. That is only an offer.
2. The controller has the minter call `acceptOwnership()` through `execute`.

```bash
MINTER=0xA9E475Bee8487eFcA94f68A61ebE9A93330fCC7b
# print the data for the inner call
cast calldata 'acceptOwnership()'
# try it first: nothing is sent
cast call  $MINTER 'execute(address,bytes)' $TARGET $(cast calldata 'acceptOwnership()') --from <the mindx.eth address> --rpc-url $RPC
# check afterwards
cast call  $MINTER 'owns(address)(bool)' $TARGET --rpc-url $RPC
```

The real transaction is the same call, signed in the mindx.eth wallet: to the minter, with the data that
`cast calldata 'execute(address,bytes)' $TARGET $(cast calldata 'acceptOwnership()')` prints.

### A new contract

Either deploy it from any wallet with the minter's address as its first owner, or let the minter deploy it: `execute`
on the [Create3d factory](../../contracts/create3d/README.md), with `deploy(salt, creationCode)`.

**Give the owner as a constructor argument.** A contract that sets `owner = msg.sender` in its constructor would belong to
the factory's one-time helper, and to nobody in practice.

```solidity
constructor(address firstOwner) { owner = firstOwner; }   // firstOwner = the minter
```

## Using it

Changing an option on an owned contract is two calls, one inside the other:

```bash
INNER=$(cast calldata 'setOption(string,uint256)' limit 42)
cast calldata 'execute(address,bytes)' $TARGET $INNER     # the data to sign, sent to the minter
```

**Money an owned contract earns.** If it pays out to its owner, the ETH arrives in the minter and waits for `redeem`, like
sales do. Tokens sent to the minter are taken out with `rescue` or `rescueNFT`.

**Giving it back.** `execute` with `transferOwnership(newOwner)`. With two steps the new owner then accepts.

## Adding functions and options

The minter's own code can never change. New features go in new contracts beside it, which it owns:

| You want | How |
|---|---|
| settings that pages or agents read, such as limits or a list of partners | a small contract with `setX` functions for its owner. The pages read it |
| a service with its own fee, such as a profile or a badge for names | a contract that sells it and pays its owner. It can ask the names registry who owns a name |
| another way to sell names, for example for USDC | a contract that takes the payment and registers the name. It also needs the right to register, which the mindx.eth wallet gives it **on the names registry** (`grantRootRoles`), not through the minter. Such a contract can register any free name, so it needs the same care as the minter |
| replace a feature | deploy the new one, point the pages at it, close the old one |

**What owning does not do.** The minter does not gain the owned contract's functions as its own: a buyer cannot call them on
the minter's address. And the minter does not ask an owned contract anything during a mint. Prices, reserved labels and
the fee stay in the minter.

### Why not let the minter run other contracts' code as its own?

Ethereum has a second kind of call, `delegatecall`, which runs another contract's code **with the caller's own storage,
money and rights**. Upgradeable contracts and plugins often work that way. The minter does not have it, on purpose: one bad
plugin could then take what the minter holds and remove ordinary names. With `execute` each contract keeps its own
storage and can do only what its own code allows.

| | `call`, what `execute` uses | `delegatecall`, not offered |
|---|---|---|
| Whose storage changes | the target's | the caller's |
| Who the next contract sees as the caller | the minter | whoever called the minter |
| A mistake in the target can harm | the target | everything |

## How it was attacked

[`sovereign_execute.t.sol`](../../ens/contracts/test/sovereign_execute.t.sol): 15 Foundry tests on a copy of Ethereum, after the
exact nine launch transactions, against ENS's real contracts.

```bash
cd ens/contracts && MAINNET_RPC=<an Ethereum RPC> forge test --match-path test/sovereign_execute.t.sol
```

| Attack | Result |
|---|---|
| 1,000 random callers, targets and data | only the controller gets through |
| 1,000 random calls at each kind of protected address | always refused, whatever the data |
| 2,880 random calls in sequence: unregister, transfer, approve, grant rights, redeem, take control | no name, setting, right or approval changed; the ETH held never fell |
| a hostile contract the minter owns, trying 12 ways to take a name, a payment or a setting while it is being called | none worked |
| entering `execute` from inside a mint, by a controller that is a contract | refused |
| an address with extra bits, to slip past the list | refused |
| a target that fails or returns a huge answer | undone, and the minter goes on working |
| **pushing a name into the minter during a call** | **worked at first: the name would have been stuck for good. Fixed:** the minter accepts only a name it is registering itself |

ENS's registry looks only at who calls it directly. It has no forwarder or stand-in account through which another
contract could act as the minter, so refusing its address is enough. Tests show what was tried, not that nothing is
left. There has been no outside audit.

## Know before using it

- **Approvals outlive the controller.** If one controller has the minter approve a token to somebody, or offer the ownership of something, that stands after `setController`. Before taking over a minter, read its `Executed` events and undo what should not stand.
- **Nobody should approve a token to the minter.** It never asks for that. If somebody did, the controller could take those tokens through `execute`.
- **The controller is the real owner.** Whoever controls the mindx.eth key controls everything the minter owns. One stolen key loses them all.
- **The controller is a fixed address.** If mindx.eth is sold or moved, the right to remove names follows the name, and the controller does not. `setController` moves it, and everything the minter owns with it.
- **Giving up the controller freezes what it owns.** After `setController(0)` nobody can ever use `execute`. Hand the owned contracts on first, unless freezing them is the point.
- **Read a contract before owning it or calling it.** `execute` is as careful as the person signing. Try every call with `cast call` first.
- **Tokens the minter holds.** The controller could also send tokens anywhere through `execute`. That is no new power: it already chooses the payee.
- **Do not let the minter own a contract that has no way to change its owner**, unless that is meant to be for good.
- **`owns` believes the target.** It repeats what `owner()` says. A hostile contract can claim any owner; it means nothing about trust. A contract that uses roles instead of `owner()` shows as not owned.
- **A program that signs with the mindx.eth key** should have `execute` switched off, or limited to named contracts and functions.

## Tested

`ens/test/rehearse-mindx-mainnet.sh`, section 10, on a copy of Ethereum: 32 checks with
[`test_owned.sol`](../../ens/contracts/test/test_owned.sol), a two-step contract with options. They cover offering and
accepting, setting an option, ETH in and out, the target's reason for a refusal, calls back in, every refused address, a
contract the minter deploys itself, and handing ownership back. There is no button for `execute` on the gated page yet.

## See also

- [SovereignNames](../../ens/contracts/src/sovereign_names.md): every call of the minter
- [The names registry](../../ens/vendor/registry/UserRegistry.md): who may register and remove
- [Create3d](../../contracts/create3d/README.md): how addresses are chosen before a contract exists
