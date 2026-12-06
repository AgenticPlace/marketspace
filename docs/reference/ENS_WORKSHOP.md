# ENS workshop notes: "ENSv2 - Identity for Apps, Agents & Beyond"

Kevin Krone (ENS Labs) and Prem Makeig (Unruggable), ETHGlobal Agentic Markets 2026. Published 2026-12-04, 29 minutes: <https://www.youtube.com/watch?v=sCr12VXB-Ek>. Read on 2026-12-06 from the video's automatic captions. These are notes in our own words, with the time each point is made; the transcript itself is not copied here. Captions mishear names and numbers, so anything marked *as heard* needs checking against the source before it is relied on.

## What was said
| Time | Point | Where it meets this project |
|---|---|---|
| 02:26 | One name holds an address per chain; clients read them from Ethereum, whatever chain the address is on | `inft.bankon.eth` holds a Hedera testnet address beside its Ethereum one |
| 04:15 | Forward and reverse resolution; when both agree the name is a primary name | [`agent/src/ens-resolve.ts`](../../agent/src/ens-resolve.ts) does both |
| 07:17 | ENSv2: each name gets its own resolver, deployed once through the Verifiable Factory, and a subname registry only if it wants tokenized subnames. A resolver can be detached from one name and attached to another, keeping its records | `agentens.sh parent` and `agent` do exactly this |
| 09:12 | Enhanced Access Control can let another account change one record and nothing else (example: a payment agent that rotates only the Bitcoin address) | `agentens.sh delegate` grants the agent's signer two keys only |
| 10:23 | Token ids change when roles are granted or revoked: the token is burnt and minted again to the same owner, so a marketplace listing made before a role change goes stale. The name itself continues | Why the marketspace must key on the label, not the token id |
| 13:20 | Aliasing: two names can share one set of records | Not used yet |
| 13:39 | "Agents as namespaces": an agent name with versions beneath it, such as `v1.agent.name.eth` | The shape of `agent8004.bankon.eth`; versions beneath a name are not built |
| 14:36 | The prize: Best integration of AI agents with ENSv2, four prizes of $2,000, $1,500, $1,000 and $500 | [`../project/TRACK_ENS.md`](../project/TRACK_ENS.md) |
| 16:14 | An agent on chain is an ENS profile plus agent records: context (read by other agents), endpoints (for example MCP), addresses, and accounts the agent controls (not payment addresses) | All four are on `agent-8004.agenticplace.eth` |
| 17:43 | ERC-8004: one registry per chain, good for discovery. ERC-8048 with the "721T" profile: anyone's own registry, used for fixed-supply agent collections (*as heard*) | ERC-8004 agentId 222 on Hedera testnet; 721T is not used |
| 19:00 | Profile records: the display name is the text record `alias`; `description`; `avatar` | `alias`, `description` and `avatar` are on both agent names since 2026-12-06 |
| 19:43 | Agent records: `agent-context` and endpoints in ENSIP-26; addresses by coin type in ENSIP-9 and ENSIP-11; controlled accounts in ENSIP-28; text records (string to string) and data records (string to bytes) | Written by `agentens.sh`; encodings in [`../../ens/PLAN.md`](../../ens/PLAN.md) |
| 22:00 | A registry entry may claim an ENS name, but that alone is not verified. The name must carry an `agent-registration` record naming the registry and the agent id, which closes the loop (ENSIP-25) | `agentens.sh verify` checks this loop |
| 24:19 | The standards combine: a 721T collection can also hold an ERC-8004 registration through ERC-8217 (*as heard*) | Not used |
| 26:08 | Enhanced Access Control guarantees who may change a name's records. It does not limit what an agent spends or trades; that is a separate control | Ours is separate: the agent's limits are in its policy and the governed account |
| 27:19 | Advice for builders: give people a reason to want the agent. A swarm that does real work, with identities in a registry and each mapped to a subname, would be a strong project | The name desk and marketspace are our version of this |
| 28:20 | DNS names are not native to ENSv2 yet; that needs a DAO vote | Not relevant to us |

## The iNFT side
The talk treats the name as the agent's profile. Our agents are also iNFTs, whose contract cannot gain fields. [`iNFTAttributes`](../../contracts/inft4/src/iNFTAttributes.sol) gives each iNFT named attributes that follow it when it is sold; the suggested `ens` attribute holds the agent's name, and the name's `agent-registration` record points back. Built and tested, not deployed.

## Links
From the video's description:
- The Agentic Markets 2026 playlist: <https://www.youtube.com/playlist?list=PLd83gEYYuGd4> (the address is cut short in the description as we could read it)
- ETHGlobal: <https://ethglobal.com>, <https://ethglobal.com/events>, <https://x.com/ETHGlobal>

Named in the talk (the speakers posted links in the live chat, which the recording does not show):
- ENSIP-25, ENSIP-26, ENSIP-28: <https://docs.ens.domains/ensip/25>, [`/26`](https://docs.ens.domains/ensip/26), [`/28`](https://docs.ens.domains/ensip/28)
- ENSIP-9 and ENSIP-11 (addresses by coin type): <https://docs.ens.domains/ensip/9>, <https://docs.ens.domains/ensip/11>
- Text records and avatars. The captions give "ENSIP 8" and "ENSIP 2" (*as heard*); in the ENS docs, text records are ENSIP-5 and avatars are ENSIP-12
- ERC-8004; ERC-8048 ("721T"); ERC-8217, with a site heard as "adaptercan.com" and an explorer heard as "8004 scan" (*as heard*, none opened)

## Two things to check
- **The dates.** The description says the hackathon is "held December 3-10". Our plan works to a deadline of 2026-12-06 17:00 UTC. One of the two is wrong, or they mean different things (building window and judging). Check the event page before relying on either.
- **`alias` and `avatar`: done 2026-12-06** on `agent-8004.agenticplace.eth` and `agent8004.bankon.eth`. The avatar is the site icon served from the public repository; point it at the site once the site carries the file.
