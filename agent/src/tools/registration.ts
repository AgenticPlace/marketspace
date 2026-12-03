// registration.ts (tool): write the agent's ERC-8004 registration file and print its agentURI. No key, nothing sent.
//   PUBLIC_URL=https://<host> [AGENT_ID=<n>] [HEDERA_ACCOUNT=0.0.N] node --import tsx agent/src/tools/registration.ts
// Then (operator, 🔒): IdentityRegistry.register(agentURI) on Hedera testnet; re-run with AGENT_ID to add the
// registration entry, and setAgentURI(agentId, <new uri>).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentRegistrationInput, registrationFile, toDataUri } from "../registration.js";

const AGENT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const market = JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8"));
const file = registrationFile(agentRegistrationInput(market, process.env));
const out = join(AGENT_DIR, "registration", `${market.agent}.json`);
writeFileSync(out, JSON.stringify(file, null, 2) + "\n");
console.log(`wrote ${out}`);
console.log(`agentURI (data:, ${toDataUri(file).length} bytes): ${toDataUri(file).slice(0, 80)}…`);
if (!process.env.PUBLIC_URL) console.log("note: PUBLIC_URL not set; endpoints use the placeholder host until the agent is hosted (roadmap 2.1)");
