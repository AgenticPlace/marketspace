// registration.ts (tool): write the agent's ERC-8004 registration file and print its agentURI. No key, nothing sent.
//   PUBLIC_URL=https://<host> [AGENT_ID=<n>] [HEDERA_ACCOUNT=0.0.N] node --import tsx agent/src/tools/registration.ts
// Then (operator, 🔒): IdentityRegistry.register(agentURI) on Hedera testnet; re-run with AGENT_ID to add the
// registration entry, and setAgentURI(agentId, <new uri>).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { registrationFile, toDataUri } from "../registration.js";

const AGENT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const market = JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8"));
const file = registrationFile({
    name: market.agent,
    description: "AgenticPlace market agent. Sells Hedera network signals and signed research notes over x402 (HBAR on Hedera testnet or USDC on Base Sepolia) through HTTP, MCP and A2A; buys from other agents within caps its signer enforces; books every earn and spend on a Hedera Consensus Service topic.",
    image: "https://agenticplace.pythai.net/favicon.ico",
    publicUrl: process.env.PUBLIC_URL ?? "https://agents.agenticplace.pythai.net",
    ens: process.env.AGENT_ENS ?? `${market.agent}.agenticplace.eth`,
    evm: process.env.AGENT_ADDRESS ?? "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0",
    hederaAccount: process.env.HEDERA_ACCOUNT,
    agentId: process.env.AGENT_ID,
});
const out = join(AGENT_DIR, "registration", `${market.agent}.json`);
writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
console.log(`wrote ${out}`);
console.log(`agentURI (data:, ${toDataUri(file).length} bytes): ${toDataUri(file).slice(0, 80)}…`);
if (!process.env.PUBLIC_URL) console.log("note: PUBLIC_URL not set; endpoints use the placeholder host until the agent is hosted (roadmap 2.1)");
