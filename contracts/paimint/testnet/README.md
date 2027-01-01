# The test network run

PaiMint and PAIin on Base Sepolia, with the bridge's testnet PAI and one real AR payment. It answers one line of
`ready.mjs`. The others, the outside review and watchers run apart, stay open.

| Part | Where | State |
|---|---|---|
| PAIVerifier, this run's own | `0xa805c6950EDbd948e24a2C123eF26384f9a72b5A` | deployed 2027-01-01, both benches seated |
| PaiMint | `0x9F3C98A18725A274391a544A63a3bF39546E08B3` | deployed 2027-01-01 |
| PAIin | | waits for the Arweave address, which the contract names for good |

Three test network wallets sign, from encrypted keystores: **agent-8004** is the OVERLORD and the payer, **buyer-1** the
watcher on the first bench, **blox-relayer** the one on the second bench, which also delivers.

## What is left

1. `arAddress` in `settings.json`: where the AR arrives, an address the operator holds.
2. `forge build --skip test`, then four more steps, signed by agent-8004:
   `~/agenticplace/keycreator/with-password.sh agent-8004 -- node testnet/sign.mjs --keystore ~/agenticplace/bankon-vault/keystore/agent-8004 --password-file {PW} --go`
3. `node testnet/run.mjs` and http://127.0.0.1:8812/: it shows every step, the command for each watcher, and the page to
   pay 0.1 to 1.2 AR on, from the operator's own Arweave wallet. Crediting takes half an hour or more.
4. The command of step 2 again asks for the withdrawal, and a day later takes it.
5. `node testnet/run.mjs --record` writes the result into `ready.json`.

A step counts only when the chain shows exactly the transaction that was asked for. `node testnet/rehearse.mjs` plays
all of it on a copy of Base Sepolia, with a made-up AR payment.
