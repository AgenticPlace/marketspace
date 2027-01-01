# `troll.sol`: the toll and the moat

One per Drawbridge, and only that Drawbridge can call it.

## The toll

`collect(payer, callFee)` is called inside `raise()`. `callFee` is the crossing's own gas fee as the Drawbridge measured it.

    Tfee   =  Phi.fee(callFee)               the golden ratio's digits, see base/phi.md
    toll   =  callFee + Tfee
    moat   +=  callFee + 61.8% of the Tfee
    Treasury   the rest of the Tfee          the remainder, so rounding loses nothing

Too little value reverts `TollUnpaid`. What is above the toll goes back to the Drawbridge, which returns it to the payer.

## The moat

Coin that pays for answers. A crossing carries its own fare; the delivery puts it here and `fundAck(id, fee)` takes out what the answer costs. The moat covers the difference when a fare has become too small.
If it holds too little, `TROLL/moat-dry` reverts the whole delivery. The message waits, and anyone can send coin here or deliver it with more.

`moat` equals the balance, unless coin was forced in without a call (a self-destructing contract, or a plain HBAR transfer on Hedera). Such coin is held and never used.

Nobody can withdraw. The only way out is an answer, whose price the messenger caps.

## Can a stranger drain it?

Each answer costs the moat at most one messenger fee and needs a message signed by both benches. An honest sending chain attaches a fare that covers it. A **frozen** lane pays its own way: the Drawbridge
refuses to draw on the moat for it.

## Interface, as compiled

| Function | | Selector |
|---|---|---|
| `collect(address payer, uint256 callFee)` → uint256 refund | payable | `0x6b8357ac` |
| `fundAck(bytes32 crossingId, uint256 fee)` | changes | `0x0faa8b56` |
| `PHI_INV_WAD()` → uint256 | view | `0x8f2bfde2` |
| `PHI_WAD()` → uint256 | view | `0x3acccfa0` |
| `WAD()` → uint256 | view | `0x6a146024` |
| `drawbridge()` → address | view | `0x96d7a29d` |
| `moat()` → uint256 | view | `0xf7cd45fb` |
| `tfeeOf(uint256 callFee)` → uint256 | pure | `0x81fad31e` |
| `tollOf(uint256 callFee)` → uint256 | pure | `0x29802384` |
| `treasury()` → address | view | `0x61d027b3` |
| `receive()` | payable | |

**Events:** `AckFunded(bytes32 crossingId, uint256 fee)` · `TollTaken(address payer, uint256 callFee, uint256 toll, uint256 toMoat, uint256 toTreasury)`

**Errors:** `CoinNotSent(address to, uint256 amount)` · `NotDrawbridge()` · `TollUnpaid()`
