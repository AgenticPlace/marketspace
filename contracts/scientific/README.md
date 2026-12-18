# SCIEN·TIFIC on further chains

Name SCIEN, symbol TIFIC. Live on Ethereum, Optimism, Base and Arbitrum One since 2026-07-22. This folder sends the same
creation call to Injective, 0G Aristotle, Hedera, Polygon and Avalanche, with the Injective testnet first as a rehearsal.

| | |
|---|---|
| Address, every chain | `0x99999923fAb5D50Df0F3b2F89a49d18EC82Bea79` |
| Placed by | the CREATE2 proxy `0x4e59b44847b379578588920cA78FbF26c0B4956C`, salt `deltaverse.scientific.crexx0c7` |
| The whole call | 3,093 bytes, keccak `0xd1cd1ab3…8a24`, identical in all four live transactions |
| Code once deployed | 2,785 bytes, keccak `0xd47edfc0…ef7e`, identical on all four live chains |
| Supply | 2^256-1 units on each chain, all to bankon.eth. No mint, no burn, no fee |
| Not audited from outside | in-house tests are in the DeltaVerse repository |

**Do not change `Scientific.sol` or `foundry.toml`.** CREATE2 makes the address from the bytes. A comment, a compiler
setting or a renamed file changes the bytes, and the token would land somewhere else. `deploy/publish_inft.py` builds the
source and refuses to write a list unless the call equals the live one.

## CREATE2 here, Create3d elsewhere

SCIEN·TIFIC is tied to its bytes, so its code must be the same on every chain. Create3d tokens (MASTERMIND, BANKON
PYTHAI) are not: their address holds even when a chain needs different code, as an Injective MultiVM token does. Neither
depends on which chain is deployed first.

## Check it

```bash
bash contracts/scientific/script/rehearse.sh          # copies of all six networks; or name chain ids
python3 deploy/publish_inft.py                        # rebuilds the signing list and its proof
```

`config/mainnet.json` holds the chains, each network's own gas estimate and the hashes above.
