// names.ts (tool): the name desk from a terminal. Keyless.
//   node --import tsx src/tools/names.ts quote <label> [owner] [--agent URL]   what a name costs and where to pay
//   node --import tsx src/tools/names.ts orders                                 paid orders in this agent's order book
//   node --import tsx src/tools/names.ts fulfil <label>                         write the records file for one paid order and
//                                                                               print the command that registers it
// Buying is an ordinary x402 purchase: an agent pays the claim URL through its own signer (POST /buy {url}).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { OrderBook, recordsFor } from "../names.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const AGENT_DIR = join(HERE, "..", "..");
const args = process.argv.slice(2);
const flag = (n: string) => { const i = args.indexOf(n); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const parentArg = flag("--parent");
const agentUrl = (flag("--agent") ?? process.env.AGENT_URL ?? "http://127.0.0.1:8402").replace(/\/$/, "");
const book = new OrderBook(process.env.NAME_ORDERS ?? join(AGENT_DIR, "state", "name-orders.jsonl"));
const [cmd, label, owner] = args;

if (cmd === "quote" && label) {
    const r = await fetch(`${agentUrl}/names/quote?label=${encodeURIComponent(label)}${owner ? `&owner=${owner}` : ""}${parentArg ? `&parent=${parentArg}` : ""}`);
    console.log(JSON.stringify(await r.json(), null, 2));
    process.exit(r.ok ? 0 : 1);
} else if (cmd === "orders") {
    for (const o of book.all()) console.log(`${o.name}  owner ${o.owner}  paid ${o.amount ?? "?"} ${o.asset ?? ""} by ${o.payer ?? "?"}  tx ${o.tx ?? "?"}`);
    if (!book.all().length) console.log("no paid orders");
} else if (cmd === "fulfil" && label) {
    const o = book.all().find((x) => x.label === label || x.name === label);
    if (!o) { console.error(`no paid order for ${label}`); process.exit(1); }
    const parent = o.name.slice(o.label.length + 1);
    const offer = (JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8")).names.offers as any[]).find((x) => x.parent === parent);
    if (offer?.kind === "wrapper") {
        // A wrapped ENSv1 parent: the desk account calls NameDesk.register(label, owner).
        console.log(`${o.name}: registered by the NameDesk contract ${offer.desk || "(not deployed: set names.offers[].desk)"} on chain ${offer.chainId}.`);
        console.log("Dry run, then send from the desk account with the operator's OK:");
        console.log(`  cast call ${offer.desk || "<NameDesk>"} 'register(string,address)' ${o.label} ${o.owner} --from <desk account> --rpc-url <chain ${offer.chainId} RPC>`);
        process.exit(0);
    }
    const file = join(AGENT_DIR, "state", "name-orders", `${o.label}.json`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(recordsFor(o), null, 2) + "\n");
    console.log(`records written: agent/state/name-orders/${o.label}.json`);
    console.log(`The desk's account must hold the register role on ${parent} (ens/PLAN.md section 3a, service-grant).`);
    console.log("Dry run, then send with the operator's OK:");
    console.log(`  NAME=${parent} AGENT=${o.label} RECORDS=agent/state/name-orders/${o.label}.json ens/scripts/agentens.sh agent --simulate`);
} else {
    console.error("usage: names.ts quote <label> [owner] [--parent NAME] [--agent URL] | orders | fulfil <label or full name>");
    process.exit(2);
}
