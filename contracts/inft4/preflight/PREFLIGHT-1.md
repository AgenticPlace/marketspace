# Pre-flight: iNFT4 suite on Ethereum (1)

Read 2026-12-10 02:16 UTC by `contracts/inft4/preflight/preflight.py`. Read-only: nothing was sent.

**GO**, with 2 for the OVERLORD to accept.

| | Check | Detail |
|---|---|---|
| ok | the RPC answers as chain 1 | it said 1 |
| ok | Nick's CREATE2 proxy is on the chain | 0x4e59b44847b379578588920cA78FbF26c0B4956C |
| ok | the code at the factory address is the canonical Create3d | 0xa5A2581d564248801cc5e06DbB764c99c170320A |
| WARN | bankon.eth has delegated code on this chain (EIP-7702) | 0xef010063c0c19a282a1b52b07dd5a65b58948a07dae32b: whoever controls the delegate can act as the admin of the suite (audit C21). Accept it in writing or clear the delegation before signing |
| ok | the oracle is a plain account, separate from bankon.eth | 0x8eFfa9e36E32BFD9360326B43988Bf54cC5f22dF |
| ok | every contract has its salt label | nine labels |
| ok | source proof: the 9 deployments in the list are what this tree builds now | solc 0.8.24, cancun, via IR, 200 runs |
| ok | the suite's addresses | all free |
| WARN | the Agency's launch values | seat 310,000 and creation 222,400 gas units; floor 50,000,000 per gas in the chain's own unit (wei); 25 agencies a day; 10 agents each. Marked provisional until the OVERLORD confirms them |
| ok | bankon.eth can pay for the list at the gas price now | holds 0.005878 ETH; the list is 21,858,822 gas, about 0.002864 ETH with a fifth added, at 0.1092 gwei |
| ok | the explorer's standard input is prepared for every contract | contracts/inft4/standard-input/, for etherscan |
