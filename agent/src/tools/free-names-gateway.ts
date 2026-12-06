// free-names-gateway.ts: run the free-name gateway on its own.
//   FREE_NAMES_CONFIG   JSON: {"enabled":true,"parent":"bankon.eth","chainId":11155111,"resolver":"0x…","minLength":10}
//   FREE_NAMES_KEY_FILE file holding the signer's private key (0600); never passed on a command line
//   FREE_NAMES_BOOK     where the names are kept (JSON)      FREE_NAMES_PORT  default 8412
//   FREE_NAMES_ADMIN_TOKEN_FILE  optional: file with the token that allows edits and removals
//   FREE_NAMES_RPC, FREE_NAMES_REGISTRY  optional: refuse a free name that is registered or reserved on chain
//   HEDERA_MIRROR       default https://testnet.mirrornode.hedera.com
import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createPublicClient, http, keccak256, parseAbi, toBytes } from "viem";
import { FreeBook, freeNamesApp, hederaMirror, type FreeConfig } from "../free-names.js";
const need = (k: string) => { const v = process.env[k]; if (!v) { console.error(`${k} is not set`); process.exit(1); } return v; };
const cfg = JSON.parse(need("FREE_NAMES_CONFIG")) as FreeConfig;
const key = readFileSync(need("FREE_NAMES_KEY_FILE"), "utf8").trim() as `0x${string}`;
const tokenFile = process.env.FREE_NAMES_ADMIN_TOKEN_FILE;
const rpc = process.env.FREE_NAMES_RPC, registry = process.env.FREE_NAMES_REGISTRY as `0x${string}` | undefined;
const chain = rpc && registry ? createPublicClient({ transport: http(rpc) }) : undefined;
const STATE = parseAbi(["function getState(uint256 id) view returns ((uint8 status, uint64 expiry, address latestOwner, uint256 tokenId, uint256 resource))"]);
const onChain = chain ? async (label: string) => (await chain.readContract({ address: registry!, abi: STATE, functionName: "getState", args: [BigInt(keccak256(toBytes(label)))] })).status !== 0 : undefined;
const app = freeNamesApp({ onChain, cfg, book: new FreeBook(need("FREE_NAMES_BOOK")), signerKey: key,
    hederaAddress: hederaMirror(process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com"),
    adminToken: tokenFile ? readFileSync(tokenFile, "utf8").trim() : undefined });
const port = Number(process.env.FREE_NAMES_PORT ?? 8412);
serve({ fetch: app.fetch, port, hostname: process.env.FREE_NAMES_HOST ?? "127.0.0.1" });
console.log(`free names of ${cfg.parent} for resolver ${cfg.resolver} on :${port}`);
