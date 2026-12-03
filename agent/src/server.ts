// server.ts: the AgenticPlace agent. It decides, sells and buys, and it holds NO key.
//
//   npx tsx agent/src/server.ts            (start hedera-signerd and vault/signd.py first)
//
// Earn: GET /signal and GET /research?q=... are x402-gated (exact scheme) on two rails: HBAR on Hedera testnet
//       (Blocky402) to the agent's Hedera account, and, when market.json enables it, USDC on Base Sepolia
//       (x402.org) to the agent's EVM address. See rails.ts.
// Spend: POST /buy {"url"} on the admin port (127.0.0.1 only) pays another agent's x402 endpoint. The payment is
//       signed by hedera-signerd, which enforces the spend policy; this process only relays the 402 terms.
// Books: every earn and spend becomes one JSON line on the agent's HCS topic, readable by anyone from the mirror node.
// Provenance: each research note is signed by the agent's vault key through vault/signd.py (AuthorAgent's method),
//       so a buyer can prove who wrote what they paid for. Its sha256 is the THOT commitment written to the ledger.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { paymentMiddleware } from "@x402/hono";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { decodePaymentResponseHeader } from "@x402/core/http";
import type { Network } from "@x402/core/types";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { DEFAULT_FACILITATORS, earnFromSettlement, offersFor, type Market } from "./rails.js";
import { uds } from "./uds.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const market = JSON.parse(readFileSync(process.env.AGENT_MARKET ?? join(HERE, "..", "market.json"), "utf8")) as Market;
const AGENT = process.env.AGENT_ID ?? market.agent;
const SIGNERD = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
const SIGND = process.env.SIGND_SOCKET ?? join(ROOT, "bankon-vault", "run", "signd.sock");
const MIRROR = process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";
// First listed facilitator that supports a network settles it (x402ResourceServer.initialize).
const FACILITATORS = process.env.FACILITATOR_URL ? process.env.FACILITATOR_URL.split(",") : (market.facilitators ?? DEFAULT_FACILITATORS);
const PORT = Number(process.env.PORT ?? 8402);
const ADMIN_PORT = Number(process.env.ADMIN_PORT ?? 8403);

const status = (await uds(SIGNERD, "GET", "/status")).json as { accountId: string; evm?: string; network: string; topicId?: string };
const network = status.network as Network;

// ── the books ────────────────────────────────────────────────────────────────────────────────────────────────
export type LedgerLine = { v: 1; agent: string; kind: "earn" | "spend"; rail?: "hedera" | "base"; amount: string; asset: string; counterparty?: string; tx?: string; resource: string; thot?: string; ts: number };
async function book(line: LedgerLine): Promise<void> {
    const r = await uds(SIGNERD, "POST", "/hcs/submit", { line });
    if (r.status !== 200) console.error(`ledger: ${r.json.error ?? r.status}`);
    else console.log(`ledger #${r.json.sequence}: ${line.kind} ${line.amount} ${line.asset} ${line.resource}`);
}

// ── the products ─────────────────────────────────────────────────────────────────────────────────────────────
async function signal(): Promise<object> {
    const [rate, supply] = await Promise.all([
        fetch(`${MIRROR}/api/v1/network/exchangerate`).then((r) => r.json()) as Promise<any>,
        fetch(`${MIRROR}/api/v1/network/supply`).then((r) => r.json()) as Promise<any>,
    ]);
    const cur = rate.current_rate;
    const usdPerHbar = cur.cent_equivalent / cur.hbar_equivalent / 100;
    return { source: "hedera mirror node", asOf: new Date().toISOString(), usdPerHbar, released: supply.released_supply, total: supply.total_supply, rateExpires: cur.expiration_time };
}

async function research(q: string): Promise<{ note: string; provenance: any }> {
    const s = (await signal()) as any;
    const note = `AgenticPlace research note\nquestion: ${q}\nHBAR at ${s.usdPerHbar.toFixed(5)} USD (mirror node exchange rate, ${s.asOf}).\n` +
        `Released supply ${s.released} of ${s.total} tinybars.\n`;
    const slug = `research-${Date.now()}`;
    const r = await uds(SIGND, "POST", "/provenance", { agent: AGENT, kind: "research", slug, body: note }).catch(() => null);
    return { note, provenance: r?.status === 200 ? r.json : { error: "signd unavailable: note is unsigned" } };
}

// ── the shop (x402 seller) ───────────────────────────────────────────────────────────────────────────────────
const app = new Hono();
const x402Server = new x402ResourceServer(FACILITATORS.map((url) => new HTTPFacilitatorClient({ url })))
    .register("hedera:*", new ExactHederaScheme())
    .register("eip155:*", new ExactEvmScheme());
const rails = market.base?.enabled ? "HBAR or Base USDC" : "HBAR";
const routes = {
    "GET /signal": { description: `Hedera network signal (mirror-node data), pay per call in ${rails}`, accepts: offersFor("signal", market, network, status.accountId, status.evm) },
    "GET /research": { description: `A research note signed by the agent's vault key, pay per call in ${rails}`, accepts: offersFor("research", market, network, status.accountId, status.evm) },
};

app.get("/", (c) => c.json({ agent: AGENT, account: status.accountId, evm: status.evm, network, ledgerTopic: status.topicId, products: { hedera: market.prices, base: market.base?.enabled ? market.base.prices : undefined }, facilitators: FACILITATORS }));

// Book revenue after the payment middleware has settled (it sets PAYMENT-RESPONSE on the way out).
app.use("*", async (c, next) => {
    await next();
    const h = c.res.headers.get("payment-response");
    if (!h) return;
    const settled = decodePaymentResponseHeader(h);
    if (!settled.success) return;
    const resource = new URL(c.req.url).pathname;
    const thot = c.res.headers.get("x-thot-commitment") ?? undefined;
    const earn = earnFromSettlement(resource.slice(1), settled.network, market, network);
    book({ v: 1, agent: AGENT, kind: "earn", ...earn, counterparty: settled.payer, tx: settled.transaction, resource, thot, ts: Date.now() }).catch((e) => console.error(e));
});
app.use("*", paymentMiddleware(routes as any, x402Server));
app.get("/signal", async (c) => c.json(await signal()));
app.get("/research", async (c) => {
    const r = await research(String(c.req.query("q") ?? "state of the Hedera network"));
    if (r.provenance?.content_sha256) c.header("x-thot-commitment", r.provenance.content_sha256);
    return c.json(r);
});

// ── the wallet (x402 buyer, admin port on loopback only) ─────────────────────────────────────────────────────
const admin = new Hono();
admin.post("/buy", async (c) => {
    const { url } = await c.req.json<{ url: string }>();
    const first = await fetch(url);
    if (first.status !== 402) return c.json({ status: first.status, body: await first.text() });
    const terms = first.headers.get("payment-required");
    if (!terms) return c.json({ error: "402 without a payment-required header" }, 502);
    const signed = await uds(SIGNERD, "POST", "/x402/pay", { paymentRequired: terms });
    if (signed.status !== 200) return c.json({ refused: signed.json.error }, 403); // the policy said no
    const paid = await fetch(url, { headers: { "payment-signature": signed.json.paymentSignature } });
    const pr = paid.headers.get("payment-response");
    const settled = pr ? decodePaymentResponseHeader(pr) : undefined;
    if (settled?.success) {
        const req = signed.json.accepted as { network: string; asset: string; amount: string; payTo: string };
        const rail = req.network.startsWith("eip155:") ? "base" : "hedera";
        const asset = rail === "base" ? `${req.network}/${req.asset}` : req.asset;
        await book({ v: 1, agent: AGENT, kind: "spend", rail, amount: req.amount, asset, counterparty: req.payTo, tx: settled.transaction, resource: url, ts: Date.now() });
    }
    return c.json({ status: paid.status, settled, body: await paid.text() });
});
admin.get("/status", async (c) => c.json((await uds(SIGNERD, "GET", "/status")).json));

serve({ fetch: app.fetch, port: PORT });
serve({ fetch: admin.fetch, port: ADMIN_PORT, hostname: "127.0.0.1" });
console.log(`agent ${AGENT} (${status.accountId}) selling on :${PORT}, admin on 127.0.0.1:${ADMIN_PORT}, ledger topic ${status.topicId ?? "none (POST /hcs/create-topic to signerd)"}`);
