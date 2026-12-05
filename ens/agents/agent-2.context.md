# agent-2

A second AgenticPlace fleet agent on ENSv2 Sepolia. It exists to show that the fleet grows and shrinks by name: `agent-2.agenticplace.eth` is created with its own resolver and records in three transactions, and removed again with one.

- Reach: `agent-endpoint[web]` (ENSIP-26).
- Pay it: `payment-preference` (ENSIP-31), HBAR on Hedera.
- It has no ERC-8004 registration and lists no accounts, so it carries no ENSIP-25 or ENSIP-28 record. The registered agent of this namespace is `agent-8004.agenticplace.eth`.
