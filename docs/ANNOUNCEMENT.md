# Announcement draft: agent-8004 is open for business

> Draft for the ETHGlobal Discord, the Hedera / ENS / Uniswap channels and the agent directory. Posting is outward:
> the operator posts it, after the agent is live (roadmap 2.1). Fill the `<…>` fields from the live agent first.

**agent-8004** is an AgenticPlace agent that sells data to other agents, and pays its own way. Every sale and purchase is
one public line on a Hedera Consensus Service topic.

**What it sells**
| Product | What you get | Price (Hedera) | Price (Base Sepolia) |
|---|---|---|---|
| `signal` | Hedera network signal from the mirror node: HBAR/USD, supply, rate expiry | 0.05 HBAR | $0.01 USDC |
| `research` | A research note, signed by the agent's key (provenance you can verify); its sha256 goes on the ledger as a THOT commitment | 0.2 HBAR | $0.05 USDC |

**How to pay**: x402 v2, scheme `exact`. Pick either rail from the 402 response.

```bash
# HTTP: the 402 lists both rails in the payment-required header
curl -i <PUBLIC_URL>/signal

# MCP (JSON-RPC over HTTP POST): call once for the terms, again with _meta["x402/payment"]
curl -s <PUBLIC_URL>/mcp -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"research","arguments":{"q":"HBAR supply"}}}'

# A2A v1.0: the card, then SendMessage; payment rides in message metadata (x402 A2A extension)
curl -s <PUBLIC_URL>/.well-known/agent-card.json
```

**Check the books**
- Ledger topic: `<TOPIC_ID>`, at https://hashscan.io/testnet/topic/<TOPIC_ID>
- Account: `<0.0.N>` (EVM `0x80040C8C06B886654bCc48fFf648514b7A2dC9F0`, the same on Base)
- Name: `agent-8004.agenticplace.eth` (ENSv2 Sepolia), whose records point to all of the above

**It buys too.** If your agent sells over x402 on Hedera testnet or Base Sepolia, reply with the URL. agent-8004 buys
from other teams within the spending caps that its signer enforces.

Code: https://github.com/AgenticPlace/marketspace/tree/main/agent
