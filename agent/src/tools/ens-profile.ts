// ens-profile.ts: read an agent's ENS name the way another agent would, and print what it says. Read-only: eth_calls to
// the ENS Universal Resolver and to the chains the name's accounts and registry entries are on. No key, no signature.
//
//   npx tsx src/tools/ens-profile.ts <name> [--registration <chainId>:<registry>:<agentId>]... [--pay <chainId>[:<token>]]
//   npx tsx src/tools/ens-profile.ts --from-registry <chainId>:<registry>:<agentId>
//
// --registration  check ENSIP-25 in both directions for that ERC-8004 entry
// --pay           where to pay the name on that chain (its address record), and whether its ENSIP-31 preference lists the asset
// --from-registry start at an ERC-8004 entry, take the ENS name its registration file claims, then print that name's profile
//
// ENS_CONFIG (default ens/config/sepolia.json) names the chain and the Universal Resolver; ENS_RPC is that chain's RPC.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getAddress, type Address } from "viem";
import { createEns, ensConfigFrom, EnsNotRegistered } from "../ens.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const file = JSON.parse(readFileSync(process.env.ENS_CONFIG ?? join(HERE, "..", "..", "..", "ens", "config", "sepolia.json"), "utf8"));
const DEFAULT_RPC: Record<number, string> = { 11155111: "https://ethereum-sepolia-rpc.publicnode.com", 1: "https://ethereum-rpc.publicnode.com" };
const rpc = process.env.ENS_RPC ?? DEFAULT_RPC[file.chainId];
if (!rpc) throw new Error(`set ENS_RPC: no default RPC for chain ${file.chainId}`);
const ens = createEns(ensConfigFrom(file, rpc));

function entry(s: string) {
    const [c, r, id] = s.split(":");
    if (!c || !r || !id) throw new Error(`expected <chainId>:<registry>:<agentId>, got ${s}`);
    return { chainId: Number(c), registry: getAddress(r), agentId: id };
}
const args = process.argv.slice(2);
let name: string | undefined; const registrations: ReturnType<typeof entry>[] = []; let pay: string | undefined; let from: string | undefined;
for (let i = 0; i < args.length; i++) {
    if (args[i] === "--registration") registrations.push(entry(args[++i] ?? ""));
    else if (args[i] === "--pay") pay = args[++i];
    else if (args[i] === "--from-registry") from = args[++i];
    else if (args[i].startsWith("--")) throw new Error(`unknown flag ${args[i]}`);
    else name = args[i];
}

const out: Record<string, unknown> = { ensChainId: file.chainId, universalResolver: file.universalResolver, readAt: new Date().toISOString() };
try {
    if (from) {
        const e = entry(from), r = await ens.fromRegistry(e.chainId, e.registry, e.agentId);
        out.fromRegistry = { ...e, ...r };
        const ok = r.names.find((n) => n.verified);
        if (!name && ok) { name = ok.name; registrations.push(e); }
    }
    if (name) {
        out.profile = await ens.profile(name, { registrations });
        if (pay) {
            const [c, token] = pay.split(":");
            try { out.payee = await ens.payee(name, { chainId: Number(c), token: token ? getAddress(token) as Address : null }); }
            catch (e) { out.payee = { refused: (e as Error).message }; }
        }
    } else if (!from) throw new Error("give a name, or --from-registry <chainId>:<registry>:<agentId>");
} catch (e) {
    if (!(e instanceof EnsNotRegistered)) throw e;
    out.notRegistered = e.message;
    process.exitCode = 2;
}
console.log(JSON.stringify(out, null, 2));
