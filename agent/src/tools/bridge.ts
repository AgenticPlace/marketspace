// bridge.ts (tool): decide whether to bridge Base USDC revenue to Hedera; keyless. New work, 2026-12-03.
//   AGENT_ADDRESS=0x8004… node --import tsx src/tools/bridge.ts             # decide and print, nothing signed
//   AGENT_ADDRESS=0x8004… node --import tsx src/tools/bridge.ts --execute   # ask signerd, then log to HCS
// signerd re-checks everything (src/bridge.ts inspectBridgeTxs + caps) before it signs.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, getAddress, http, parseAbi } from "viem";
import { baseSepolia } from "viem/chains";
import { bridgePolicyFrom, decideBridge } from "../bridge.js";
import { uds } from "../uds.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const cfg = JSON.parse(readFileSync(join(HERE, "..", "..", "policy.json"), "utf8")).bridge;
const SIGNERD = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
const agent = process.env.AGENT_ADDRESS;
if (!agent) throw new Error("set AGENT_ADDRESS");
if (!cfg.well || !cfg.drawbridge) throw new Error("policy.bridge has no well or drawbridge address: fill them from bridge/drawbridge/deployments/testnet.json");
const p = bridgePolicyFrom(cfg);
const pub = createPublicClient({ chain: baseSepolia, transport: http(cfg.rpc) });
const balance = await pub.readContract({ address: getAddress(p.usdc), abi: parseAbi(["function balanceOf(address) view returns (uint256)"]), functionName: "balanceOf", args: [getAddress(agent)] });
const status = await uds(SIGNERD, "GET", "/status").then((r) => r.json).catch(() => ({}));
const spent = BigInt(status?.bridge?.bridged24h ?? 0);
const d = decideBridge(balance, spent, p);
console.log(JSON.stringify({ balanceUsdc: balance.toString(), bridged24h: spent.toString(), ...d, amountUsdc: d.amountUsdc.toString(), enabledInSigner: !!status?.bridge }, null, 2));
if (!process.argv.includes("--execute") || d.action !== "bridge") process.exit(0);
const r = await uds(SIGNERD, "POST", "/bridge/raise", { amountUsdc: d.amountUsdc.toString() });
console.log(JSON.stringify(r.json));
if (r.status === 200) {
    const line = { v: 1, agent: "agent-8004", kind: "bridge", rail: "base", amount: d.amountUsdc.toString(), asset: `eip155:84532/${p.usdc}`, to: `eid:${p.dstEid}`, crossing: r.json.crossingId, tx: r.json.hashes?.[2], reason: d.reason, ts: Date.now() };
    await uds(SIGNERD, "POST", "/hcs/submit", { line });
}
