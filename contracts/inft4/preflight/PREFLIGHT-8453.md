# Pre-flight: iNFT4 suite on Base (8453)

Read 2026-12-10 02:16 UTC by `contracts/inft4/preflight/preflight.py`. Read-only: nothing was sent.

**GO**, with 1 for the OVERLORD to accept.

| | Check | Detail |
|---|---|---|
| ok | the RPC answers as chain 8453 | it said 8453 |
| ok | Nick's CREATE2 proxy is on the chain | 0x4e59b44847b379578588920cA78FbF26c0B4956C |
| ok | the code at the factory address is the canonical Create3d | 0xa5A2581d564248801cc5e06DbB764c99c170320A |
| ok | bankon.eth is a plain account on this chain | nonce 20 |
| ok | the oracle is a plain account, separate from bankon.eth | 0x8eFfa9e36E32BFD9360326B43988Bf54cC5f22dF |
| ok | every contract has its salt label | nine labels |
| ok | source proof: the 9 deployments in the list are what this tree builds now | solc 0.8.24, cancun, via IR, 200 runs |
| ok | the suite's addresses | all free |
| WARN | the Agency's launch values | seat 310,000 and creation 222,400 gas units; floor 5,000,000 per gas in the chain's own unit (wei); 25 agencies a day; 10 agents each. Marked provisional until the OVERLORD confirms them |
| ok | bankon.eth can pay for the list at the gas price now | holds 0.021332 ETH; the list is 21,845,538 gas, about 0.000157 ETH with a fifth added, at 0.0060 gwei |
| ok | the explorer's standard input is prepared for every contract | contracts/inft4/standard-input/, for etherscan |
