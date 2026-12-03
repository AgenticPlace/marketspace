# The AgenticPlace agent runtime

An agent that earns HBAR by selling over x402, pays other agents over x402, and keeps its books on a Hedera Consensus Service topic. **The process that decides never holds a key.** This is the design mindX's AuthorAgent uses: it asks a loopback service to sign and never sees the key.

```
   other agents ──HTTP 402/x402──►  agent/src/server.ts   (keyless: sells, buys, books)
                                        │ Unix sockets, owner-only (0600), no TCP
                ┌───────────────────────┴───────────────────────┐
                ▼                                               ▼
   agent/src/signerd.ts  (Hedera: x402 payments, HCS)    vault/signd.py  (EIP-191 provenance)
   key from the BANKON vault over an inherited pipe;     decrypts per request and locks again;
   spend policy enforced here (agent/policy.json)        signs only "AgenticPlace <agent> …"
                └──────────────── BANKON vault (bankon-vault/store) ───────┘
```

| Piece | Holds the key? | Job |
|---|---|---|
| `src/server.ts` | no | Sells `GET /signal` and `GET /research` (x402 `exact`, HBAR, Blocky402 facilitator). Buys through `POST /buy {url}`, on 127.0.0.1 only. Books every earn and spend on HCS |
| `src/signerd.ts` | **yes** (memory only) | Signs x402 payments and HCS messages. Refuses anything outside `policy.json`: network, asset, a per-payment cap, a rolling 24 h cap, and payees, never the agent itself. It decodes every transaction it signs and checks the agent's net outflow equals the asked amount |
| `vault/signd.py` | no (decrypts per request) | Provenance signatures on research notes. A buyer can verify who wrote what they paid for, and the note's sha256 is the THOT commitment in the ledger line |

## Run (Hedera testnet)
```bash
cd agent && pnpm install && cd ..
vault/.venv/bin/python vault/signd.py &                                                     # provenance
vault/.venv/bin/python vault/agentvault.py run-with-key --agent agent-8004 -- \
  node --import tsx agent/src/signerd.ts &                                                  # keyed signer
curl --unix-socket bankon-vault/run/hedera-signerd.sock -X POST http://x/hcs/create-topic -d '{"memo":"agent-8004 books"}'   # once
(cd agent && npx tsx src/server.ts)                                                          # the agent
curl -i http://127.0.0.1:8402/signal                                                         # → 402 with terms
curl -X POST http://127.0.0.1:8403/buy -d '{"url":"https://<another agent>/data/x"}'          # spend
```
`node --import tsx` matters: plain `tsx` forks a child process that would not inherit the key pipe.

## Ledger line (one HCS message per earn or spend)
```json
{"v":1,"agent":"agent-8004","kind":"earn","amount":"20000000","asset":"0.0.0","counterparty":"0.0.x","tx":"0.0.x@...","resource":"/research","thot":"0x<sha256 of the note>","ts":1796270000000}
```
Anyone can read it: `https://testnet.mirrornode.hedera.com/api/v1/topics/<topicId>/messages`. The topic's submit key is the agent's key, so only the agent can write its books.

## Tests
| Test | Result (2026-12-03) |
|---|---|
| `npx tsx --test test/*.test.ts`: policy and guarded signer, offline, signing real Hedera transfers with a throwaway key | 5/5 |
| `test/run/agent-signerd.sh`: the real daemon under `run-with-key`, attacked | 11/11. Covers: an owner-only socket; an in-policy payment signed; refusals for over-cap, self-payment, mainnet terms, a burst past the daily cap and a ledger write without a topic; the key absent from output, state and the process environment |
| `vault/.venv/bin/python -m pytest test/vault -q`: `signd` and `agentsign` | 10/10 |

Built from the BlockyDevs x402 workshop's reference (`wad2026-x402-workshop`, Apache-2.0, read, not copied) and `@x402/*` 2.16.0. The difference: spend caps live in the process holding the key, not in the agent.
