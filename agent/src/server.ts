// server.ts: the AgenticPlace agent. It decides, sells and buys, and it holds NO key.
//
//   cd agent && npx tsx src/server.ts      (start hedera-signerd and vault/signd.py first; tsx resolves only from agent/)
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
import { earnKind } from "./books.js";
import { routeDiscovery } from "./bazaar.js";
import { ucpProfile } from "./ucp.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { paymentMiddleware } from "@x402/hono";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import { decodePaymentResponseHeader, decodePaymentSignatureHeader } from "@x402/core/http";
import type { Network } from "@x402/core/types";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { DEFAULT_FACILITATORS, earnFromAccepted, offersFor, type Market, type Offer } from "./rails.js";
import { BalanceWatch, modeFor, priceFor, type Mode } from "./pricing.js";
import { allowancePolicyFrom, decideDraw } from "./allowance.js";
import { FeeMeter } from "./fees.js";
import { DEFAULT_MAX_AGE_SEC, parseTxId, termsFor, TxidBook, TXID_SCHEME, verifyTxidPayment, type TxidRailConfig } from "./txid-rail.js";
import { accountInfo } from "./saucer/rpc.js";
import type { SettleResponse } from "@x402/core/types";
import { handleMcp, type Tool } from "./mcp.js";
import { A2AEndpoint, agentCard, type Skill } from "./a2a.js";
import { registrationFile } from "./registration.js";
import { uds } from "./uds.js";
import { loginFromEnv } from "./login-wire.js";
import { cors } from "hono/cors";
import { FreeBook, freeNamesApp, hederaMirror, type FreeConfig } from "./free-names.js";
import { createResolver, EnsInputError, ensNetwork } from "./ens-resolve.js";
import { encodeFunctionData, formatUnits, getAddress, isAddress, namehash, parseAbi } from "viem";
import { checkLabel, escrowPrice, NameRefused, offerFor, OrderBook, suggest, tierFor, vet, type NameOffer, type NamesConfig } from "./names.js";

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
// The public base URL other agents use (the agent card and x402 resource URLs carry it).
const PUBLIC_URL = (process.env.PUBLIC_URL ?? `http://127.0.0.1:${PORT}`).replace(/\/$/, "");
const ENS_NAME = process.env.AGENT_ENS ?? `${AGENT}.agenticplace.eth`;

const status = (await uds(SIGNERD, "GET", "/status")).json as { accountId: string; evm?: string; network: string; topicId?: string; allowance?: Record<string, string> };
const network = status.network as Network;

// ── the books ────────────────────────────────────────────────────────────────────────────────────────────────
export type LedgerLine = { v: 1; agent: string; kind: "earn" | "test" | "spend" | "fund"; rail?: "hedera" | "base"; scheme?: typeof TXID_SCHEME; amount: string; asset: string; counterparty?: string; tx?: string; resource: string; thot?: string; mode?: Mode; count?: number; ts: number };
const fees = new FeeMeter(MIRROR);
// One replay guard for every Hedera payment the agent accepts: ids paid on the hedera-txid rail, and ids settled on the
// exact rail, so neither rail can take a payment the other already used (src/txid-rail.ts).
const txids = new TxidBook(process.env.TXID_BOOK ?? join(HERE, "..", "state", "txid-used.jsonl"));
const spentOnExact = (transaction: string | undefined) => { const t = parseTxId(transaction); if (t) txids.spend(t.mirror, "exact"); };
async function book(line: LedgerLine): Promise<void> {
    const r = await uds(SIGNERD, "POST", "/hcs/submit", { line });
    if (r.status !== 200) return void console.error(`ledger: ${r.json.error ?? r.status}`);
    fees.track(r.json.transactionId); // every ledger write costs HBAR: counted in the next fee line
    console.log(`ledger #${r.json.sequence}: ${line.kind} ${line.amount} ${line.asset} ${line.resource}`);
}
// The agent's own Hedera fees, booked as one spend line per period (2.4). The line's own fee lands in the next one.
const FEE_FLUSH_SEC = Number(process.env.FEE_FLUSH_SEC ?? 3600);
setInterval(async () => {
    const f = await fees.flush().catch(() => undefined);
    if (f) await book({ v: 1, agent: AGENT, kind: "spend", rail: "hedera", amount: f.amount, asset: "0.0.0", resource: "hedera:fees", count: f.count, tx: f.txs[0], ts: Date.now() });
}, FEE_FLUSH_SEC * 1000).unref();

// ── adaptive prices (src/pricing.ts): from the agent's own HBAR balance on the mirror node ───────────────────────
const balance = new BalanceWatch(async () => (await accountInfo(MIRROR, status.accountId))!.balance, market.pricing?.refreshSec ?? 60);
const currentMode = async (): Promise<Mode> => modeFor(await balance.balance(), market.pricing);
// ── the owner's budget (src/allowance.ts): top the float up from the owner's HBAR allowance when it runs low ─────
// The decision is made here, without a key; signerd checks every cap again and signs. A draw is the owner's money
// moving to the agent: booked as kind "fund", never as earnings.
const drawPolicy = status.allowance
    ? allowancePolicyFrom({ owner: status.allowance.owner, maxPerDrawTinybar: status.allowance.maxPerDrawTinybar, maxPerDayTinybar: status.allowance.maxPerDayTinybar, floatCeilingTinybar: status.allowance.floatCeilingTinybar, drawBelowTinybar: status.allowance.drawBelowTinybar, drawToTinybar: status.allowance.drawToTinybar })
    : undefined;
if (drawPolicy) {
    // The mirror node trails consensus by seconds: after a draw, wait two balance refreshes before deciding again,
    // so a stale balance can't trigger a second draw. One draw at a time.
    const refreshMs = (market.pricing?.refreshSec ?? 60) * 1000;
    let busy = false, quietUntil = 0;
    setInterval(async () => {
        if (busy || Date.now() < quietUntil) return;
        const d = decideDraw(await balance.balance(), drawPolicy);
        if (d.action !== "draw") return;
        busy = true;
        const r = await uds(SIGNERD, "POST", "/allowance/draw", { amountTinybar: d.amount.toString() }).finally(() => { busy = false; });
        quietUntil = Date.now() + 2 * refreshMs;
        if (r.status !== 200) return void console.error(`allowance draw refused: ${r.json.error ?? r.status}`);
        console.log(`allowance: ${d.reason} (${r.json.transactionId})`);
        await book({ v: 1, agent: AGENT, kind: "fund", rail: "hedera", amount: r.json.amountTinybar, asset: "0.0.0", counterparty: drawPolicy.owner, resource: "allowance:draw", tx: r.json.transactionId, ts: Date.now() });
    }, refreshMs).unref();
}
const liveOffers = (p: string) => async (): Promise<Offer[]> => {
    const mode = await currentMode();
    return offersFor(p, market, network, status.accountId, status.evm, (list) => priceFor(list, mode, market.pricing));
};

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

async function research(q: string): Promise<{ note: string; provenance: any; inference?: string }> {
    const s = (await signal()) as any;
    // Paid inference (2.4): when market.inference is enabled, the analysis is bought from an x402 endpoint through the
    // same buy path as any purchase, so its cost is a spend line on the ledger. Paused in conserve mode.
    let analysis = "", inference: string | undefined;
    if (market.inference?.enabled) {
        if ((await currentMode()) === "conserve") inference = "paused: low balance (conserve mode)";
        else {
            const r = await buy(`${market.inference.url}${market.inference.url.includes("?") ? "&" : "?"}q=${encodeURIComponent(q)}`, "inference");
            if (r.settled?.success) { analysis = `analysis: ${String(r.body).slice(0, 2000)}\n`; inference = market.inference.url; }
            else inference = `unavailable: ${r.refused ?? r.error ?? r.status}`;
        }
    }
    const note = `AgenticPlace research note\nquestion: ${q}\nHBAR at ${s.usdPerHbar.toFixed(5)} USD (mirror node exchange rate, ${s.asOf}).\n` +
        `Released supply ${s.released} of ${s.total} tinybars.\n` + analysis;
    const slug = `research-${Date.now()}`;
    const r = await uds(SIGND, "POST", "/provenance", { agent: AGENT, kind: "research", slug, body: note }).catch(() => null);
    return { note, provenance: r?.status === 200 ? r.json : { error: "signd unavailable: note is unsigned" }, inference };
}

// ── the shop (x402 seller) ───────────────────────────────────────────────────────────────────────────────────
const app = new Hono();
// NO_SALES=1: this host holds no key, so a sale could not be written to the ledger. Every route that takes a payment
// answers 503 before anything is charged. Quotes, name search, the escrow's payment steps, sign-in, ENS lookups and
// the agent's public files stay open. Used on the public desk host (agent/deploy/vps-desk.sh).
if (process.env.NO_SALES === "1") {
    const paid = /^\/(signal|research|mcp|a2a|buy|names\/claim)(\/|$)/;
    app.use("*", async (c, next) => {
        if (!paid.test(new URL(c.req.url).pathname)) return next();
        c.header("Access-Control-Allow-Origin", "*");
        return c.json({ error: "Nothing is sold from this host: it holds no key, so a sale could not be written to the agent's ledger. Names under bankon.eth are paid into the escrow contract: ask /names/quote." }, 503);
    });
}
const x402Server = new x402ResourceServer(FACILITATORS.map((url) => new HTTPFacilitatorClient({ url })))
    .register("hedera:*", new ExactHederaScheme())
    .register("eip155:*", new ExactEvmScheme());
const rails = market.base?.enabled ? "HBAR or Base USDC" : "HBAR";
// x402 route accepts with a dynamic price per option: each request is quoted at the current mode's price.
function httpAccepts(p: string) {
    return offersFor(p, market, network, status.accountId, status.evm).map((o, i) => ({
        ...o,
        price: async () => (await liveOffers(p)())[i].price,
    }));
}
// The name desk (src/names.ts): one paid route per price tier, so the 402 for a name carries that name's price.
const names = (market as any).names as NamesConfig | undefined;
const nameProducts = names?.enabled ? names.tiers.map((t) => t.product) : [];
const nameRoutes = Object.fromEntries(nameProducts.map((p) => [`GET /names/claim/${p}`, { description: `Register a subname of ${names!.offers.filter((o) => o.enabled).map((o) => o.parent).join(" or ")} (${p}), pay once in ${rails}`, accepts: httpAccepts(p) }]));
const routes = {
    ...nameRoutes,
    "GET /signal": { description: `Hedera network signal (mirror-node data), pay per call in ${rails}`, accepts: httpAccepts("signal"), ...routeDiscovery("signal") },
    "GET /research": { description: `A research note signed by the agent's vault key, pay per call in ${rails}`, accepts: httpAccepts("research"), ...routeDiscovery("research") },
};

await x402Server.initialize(); // reads each facilitator's /supported once; MCP and A2A settle through it directly

// ── MCP and A2A front doors: the same products, the same x402 terms, booked to the same ledger ─────────────────────
const bookSettled = (via: "mcp" | "a2a") => (product: string, s: SettleResponse, output: unknown, accepted: { network: string; asset: string; amount: string }) => {
    const earn = earnFromAccepted(accepted, network); // the amount the buyer signed, right under adaptive prices
    const thot = (output as any)?.provenance?.content_sha256 as string | undefined;
    spentOnExact(s.transaction);
    book({ v: 1, agent: AGENT, kind: earnKind(s.payer, market.builderAccounts), ...earn, counterparty: s.payer, tx: s.transaction, resource: `${via}:${product}`, thot, ts: Date.now() }).catch((e) => console.error(e));
};
const productOffers = liveOffers;
const tools: Tool[] = [
    { name: "signal", description: routes["GET /signal"].description, inputSchema: { type: "object", properties: {}, additionalProperties: false }, offers: productOffers("signal"), run: () => signal() },
    { name: "research", description: routes["GET /research"].description, inputSchema: { type: "object", properties: { q: { type: "string", description: "the question" } }, additionalProperties: false }, offers: productOffers("research"), run: (a) => research(String(a.q ?? "state of the Hedera network")) },
];
const skills: Skill[] = [
    { id: "signal", name: "Hedera network signal", description: routes["GET /signal"].description, tags: ["hedera", "market-data", "x402"], examples: ["signal"], offers: productOffers("signal"), run: () => signal() },
    { id: "research", name: "Signed research note", description: routes["GET /research"].description, tags: ["research", "hedera", "provenance", "x402"], examples: ["research what is the HBAR supply today?"], offers: productOffers("research"), run: (i) => research(String(i.data?.q ?? i.text.replace(/^research\s*/i, "")) || "state of the Hedera network") },
];
const a2a = new A2AEndpoint({ server: x402Server, skills, baseUrl: PUBLIC_URL, onSettled: bookSettled("a2a") });
const card = async () => agentCard({ name: AGENT, description: `AgenticPlace market agent: sells Hedera signals and signed research over x402 (${rails}); books every earn and spend on HCS.`, baseUrl: PUBLIC_URL, version: "0.2.0", skills, ens: ENS_NAME, ledgerTopic: status.topicId });
app.get("/.well-known/agent-card.json", async (c) => c.json(await card()));
// ERC-8004 registration file; on the agent's own domain it also proves control of the endpoint domain (spec: optional
// /.well-known/agent-registration.json with a matching registrations entry). AGENT_ID is set once registered.
app.get("/.well-known/agent-registration.json", async (c) =>
    c.json(registrationFile({ name: AGENT, description: (await card()).description, image: "https://agenticplace.pythai.net/favicon.ico", publicUrl: PUBLIC_URL, ens: ENS_NAME, evm: status.evm ?? "", hederaAccount: status.accountId, agentId: process.env.AGENT_ID })),
);
// UCP business profile (src/ucp.ts): the MCP and A2A doors and the x402 terms per rail, from the same offersFor() the 402
// uses, so the profile cannot drift from what buyers are asked to pay.
app.get("/.well-known/ucp", (c) => {
    const rails = offersFor("signal", market, network, status.accountId, status.evm).map((o) => ({
        id: `x402-${o.network.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, network: o.network, payTo: o.payTo, asset: o.price.asset, facilitators: FACILITATORS,
    }));
    c.header("Cache-Control", "public, max-age=60");
    return c.json(ucpProfile({ publicUrl: PUBLIC_URL, rails }));
});
app.post("/mcp", async (c) => {
    const msg = await c.req.json().catch(() => null);
    const r = await handleMcp(msg, { server: x402Server, tools, info: { name: AGENT, version: "0.2.0" }, baseUrl: PUBLIC_URL, onSettled: bookSettled("mcp") });
    return r === undefined ? c.body(null, 202) : c.json(r);
});
app.post("/a2a", async (c) => c.json(await a2a.handle(await c.req.json().catch(() => null))));
// Wallet sign-in for the AgenticPlace pages (login333, src/login333.ts) and what the wallet is recognised as from its
// holdings (src/recognition.ts, agent/recognition.json). Signing is free; nothing is sent on chain.
const { login: login333 } = loginFromEnv();
app.route("/login333", login333.app);

app.get("/", async (c) => c.json({ mode: await currentMode(), prices: { signal: (await liveOffers("signal")()).map((o) => o.price.amount), research: (await liveOffers("research")()).map((o) => o.price.amount) }, agent: AGENT, account: status.accountId, evm: status.evm, network, ledgerTopic: status.topicId, products: { hedera: market.prices, base: market.base?.enabled ? market.base.prices : undefined }, facilitators: FACILITATORS, txidRail: txidOpen ? { scheme: TXID_SCHEME, maxAgeSec: TXID_MAX_AGE, how: "GET a product without payment: the 402 carries the terms in x-hedera-txid" } : undefined }));

// Book revenue after the payment middleware has settled (it sets PAYMENT-RESPONSE on the way out).
app.use("*", async (c, next) => {
    await next();
    const h = c.res.headers.get("payment-response");
    if (!h) return;
    const settled = decodePaymentResponseHeader(h);
    if (!settled.success) return;
    spentOnExact(settled.transaction);
    const resource = new URL(c.req.url).pathname;
    const thot = c.res.headers.get("x-thot-commitment") ?? undefined;
    const sig = c.req.header("payment-signature");
    if (!sig) return;
    const earn = earnFromAccepted(decodePaymentSignatureHeader(sig).accepted, network); // what the buyer signed
    book({ v: 1, agent: AGENT, kind: earnKind(settled.payer, market.builderAccounts), ...earn, mode: await currentMode(), counterparty: settled.payer, tx: settled.transaction, resource, thot, ts: Date.now() }).catch((e) => console.error(e));
    // A settled claim at the name desk becomes a paid order.
    const claim = resource.match(/^\/names\/claim\/([a-z0-9]+)$/);
    if (claim && names?.enabled) {
        const u = new URL(c.req.url), label = String(u.searchParams.get("label") ?? ""), owner = (await ownerOf(String(u.searchParams.get("owner") ?? "")).catch(() => undefined)) ?? String(u.searchParams.get("owner") ?? "");
        try { orders.add({ v: 1, name: `${label}.${offerFor(names, u.searchParams.get("parent") ?? undefined).parent}`, label, owner, product: claim[1], payer: settled.payer, tx: settled.transaction, network: settled.network, amount: earn.amount, asset: earn.asset, ts: Date.now() }); }
        catch (e) { console.error(`name desk: a paid claim for ${label} could not be recorded: ${(e as Error).message}`); }
    }
});
// ── ENS name resolution: free, read-only ──────────────────────────────────────────────────────────────────────
//   GET /ens/resolve?name=nick.eth[&network=sepolia][&coinType=60]   name -> address
//   GET /ens/reverse?address=0x…[&network=sepolia]                    address -> primary name (verified forward)
const ensResolver = createResolver({ mainnet: process.env.ENS_RPC_1, sepolia: process.env.ENS_RPC_11155111 ?? process.env.ENS_RPC });
const ensAnswer = async (c: any, f: () => Promise<object>) => {
    try { return c.json(await f()); } catch (e) { return e instanceof EnsInputError ? c.json({ error: e.message }, 400) : c.json({ error: `the name could not be resolved right now: ${(e as Error).message.split("\n")[0]}` }, 502); }
};
app.use("/ens/*", cors({ origin: "*" }));
app.get("/ens/resolve", (c) => ensAnswer(c, () => ensResolver.resolve(String(c.req.query("name") ?? ""), ensNetwork(c.req.query("network")), c.req.query("coinType") ? BigInt(c.req.query("coinType")!) : undefined)));
app.get("/ens/profile", (c) => ensAnswer(c, () => ensResolver.profile(String(c.req.query("name") ?? ""), ensNetwork(c.req.query("network")))));
app.get("/ens/reverse", (c) => ensAnswer(c, () => ensResolver.reverse(String(c.req.query("address") ?? ""), ensNetwork(c.req.query("network")))));
// An owner given to the name desk may be an ENS name; it is resolved on mainnet before anything else is checked.
const ownerOf = async (raw: string | undefined) => {
    if (raw !== undefined && /^0x[0-9a-fA-F]{40}$/.test(raw.trim())) {
        // An address in mixed case carries a checksum; a wrong one is most likely a typing mistake, so it is refused.
        if (!isAddress(raw.trim())) throw new NameRefused("owner", "the owner address has a wrong checksum: give it all in lower case, or correctly checksummed");
        return getAddress(raw.trim()) as string;
    }
    if (raw === undefined || !raw.includes(".")) return raw;
    try { return (await ensResolver.toAddress(raw)).address as string; } catch (e) { throw new NameRefused("owner", e instanceof EnsInputError ? e.message : `the owner name ${raw} could not be resolved right now`); }
};

// ── the name desk ──────────────────────────────────────────────────────────────────────────────────────────
// Free: /names (what is sold), /names/quote (one name), /names/orders (what has been paid for).
// Paid: /names/claim/<product>?label=&owner=. Everything is checked BEFORE the payment middleware runs, so a name that
// is invalid, reserved, taken or priced in another tier is refused with no payment asked or taken.
const orders = new OrderBook(process.env.NAME_ORDERS ?? join(HERE, "..", "state", "name-orders.jsonl"));
// One RPC per chain a parent lives on: ENS_RPC_<chainId>, or a public endpoint.
const ENS_RPCS: Record<number, string> = { 11155111: "https://ethereum-sepolia-rpc.publicnode.com", 1: "https://ethereum-rpc.publicnode.com" };
const ensRpc = (chainId: number) => process.env[`ENS_RPC_${chainId}`] ?? (chainId === 11155111 ? process.env.ENS_RPC : undefined) ?? ENS_RPCS[chainId];
const OWNER_ABI = parseAbi(["function findOwner(string label) view returns (address)", "function owner(bytes32 node) view returns (address)"]);
// A name is taken while its parent's registry names an owner for it: ENSv2 UserRegistry.findOwner(label), or for a
// wrapped ENSv1 parent the ENS registry's owner(namehash).
const nameRegistered = async (name: string, offer: NameOffer) => {
    const url = ensRpc(offer.chainId);
    if (!url) throw new Error(`no RPC for chain ${offer.chainId}`);
    const data = offer.kind === "wrapper"
        ? encodeFunctionData({ abi: OWNER_ABI, functionName: "owner", args: [namehash(name)] })
        : encodeFunctionData({ abi: OWNER_ABI, functionName: "findOwner", args: [name.slice(0, name.indexOf("."))] });
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: offer.registry, data }, "latest"] }), signal: AbortSignal.timeout(10000) });
    const j = (await r.json()) as { result?: string; error?: { message?: string } };
    if (!j.result || j.result.length !== 66) throw new Error(j.error?.message ?? "no answer from the registry");
    return BigInt(j.result) !== 0n;
};
// What a buyer does to request a name through the escrow. Every way to pay is a list of transactions the buyer sends
// on the escrow's chain. PAI goes straight to the escrow; USDC and the chain's coin go through mintPAI, which turns
// them into PAI first (USDC at the CreditWell 1:1, the coin through Uniswap) and pays the escrow for the buyer.
const PAY_ABI = parseAbi([
    "function approve(address spender, uint256 amount) returns (bool)",
    "function request(string label, address owner) returns (uint256)",
    "function payWithUSDC(string label, address owner) returns (uint256)",
    "function payWithCoin(string label, address owner, bytes path, uint256 amountIn, uint256 deadline) payable returns (uint256)",
    "function quoteExactOutput(bytes path, uint256 amountOut) returns (uint256 amountIn, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);
const FEE_BUDGET = 500_000_000_000_000n; // 0.0005 of the coin for swapPAI's fee; what is not used returns in the same transaction
type PayStep = { what: string; to: string; data: string; value?: string };
const escrowQuote = async (label: string, owner: string | undefined, e: NonNullable<NameOffer["escrow"]>) => {
    const whole = escrowPrice(label, e), units = BigInt(whole) * 10n ** BigInt(e.decimals);
    const own = owner as `0x${string}` | undefined, esc = e.address as `0x${string}`;
    const need = <T,>(f: (o: `0x${string}`) => T) => (own ? f(own) : "give an owner to get this calldata");
    const options: { coin: string; amount: string; note?: string; steps?: PayStep[]; unavailable?: string }[] = [{
        coin: e.symbol, amount: whole,
        steps: [
            { what: `allow the escrow to take ${whole} ${e.symbol}`, to: e.token, data: encodeFunctionData({ abi: PAY_ABI, functionName: "approve", args: [esc, units] }) },
            { what: "request the name", to: e.address, data: need((o) => encodeFunctionData({ abi: PAY_ABI, functionName: "request", args: [label, o] })) as string },
        ],
    }];
    const m = e.mint;
    if (m?.address) {
        const mint = m.address as `0x${string}`, usdcUnits = (units + 10n ** 12n - 1n) / 10n ** 12n;
        options.push({ coin: "USDC", amount: whole, note: "1 USDC becomes 1 PAI at the CreditWell", steps: [
            { what: `allow mintPAI to take ${whole} USDC`, to: m.usdc, data: encodeFunctionData({ abi: PAY_ABI, functionName: "approve", args: [mint, usdcUnits] }) },
            { what: "pay in USDC and request the name", to: m.address, data: need((o) => encodeFunctionData({ abi: PAY_ABI, functionName: "payWithUSDC", args: [label, o] })) as string },
        ] });
        try {
            // How much of the coin buys exactly the price on Uniswap now, plus 3% for movement; what the swap gives over the price returns as PAI.
            const hex = (x: string, n: number) => x.replace(/^0x/, "").padStart(n, "0");
            const outPath = `0x${hex(m.usdc, 40)}${hex(m.poolFee.toString(16), 6)}${hex(m.weth, 40)}` as `0x${string}`; // exact-output paths run backwards
            const inPath = `0x${hex(m.weth, 40)}${hex(m.poolFee.toString(16), 6)}${hex(m.usdc, 40)}` as `0x${string}`;
            const r = await fetch(m.rpc, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(10000),
                body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: m.quoter, data: encodeFunctionData({ abi: PAY_ABI, functionName: "quoteExactOutput", args: [outPath, usdcUnits] }) }, "latest"] }) });
            const j = (await r.json()) as { result?: string; error?: { message?: string } };
            if (!j.result || j.result.length < 66) throw new Error(j.error?.message ?? "no quote");
            const amountIn = (BigInt(j.result.slice(0, 66)) * 103n) / 100n, value = amountIn + FEE_BUDGET;
            options.push({ coin: m.coin, amount: formatUnits(amountIn, 18), note: `about this much ${m.coin}, swapped on Uniswap; anything over the price returns as ${e.symbol}`, steps: [
                { what: `pay about ${formatUnits(amountIn, 18)} ${m.coin} and request the name`, to: m.address, value: `0x${value.toString(16)}`,
                  data: need((o) => encodeFunctionData({ abi: PAY_ABI, functionName: "payWithCoin", args: [label, o, inPath, amountIn, BigInt(Math.floor(Date.now() / 1000) + 1800)] })) as string },
            ] });
        } catch (err) { options.push({ coin: m.coin, amount: "?", unavailable: `no Uniswap quote right now: ${(err as Error).message.split("\n")[0]}` }); }
    }
    options.push({ coin: "HBAR", amount: "?", unavailable: "not built: it needs this escrow and a swap into hbarPAI on Hedera" });
    return {
        price: { amount: whole, units: units.toString(), token: e.symbol, tokenAddress: e.token, chainId: e.chainId, network: e.network },
        pay: {
            how: "escrow", escrow: e.address, approver: e.approver,
            what: "The payment is held by the escrow, in PAI, until the approver accepts or rejects the request. A rejection returns all of it as PAI; so does 7 days without a decision, on the requester's own withdrawal.",
            options, steps: options[0].steps,
        },
    };
};
const refusal = (c: any, e: unknown) => e instanceof NameRefused
    ? c.json({ error: e.message, code: e.code }, e.code === "taken" ? 409 : e.code === "disabled" || e.code === "parent" ? 404 : 400)
    : c.json({ error: `the name registry could not be read, so nothing is sold right now: ${(e as Error).message}` }, 503);
// The free tier: names of 10 or more letters and digits, kept by this desk and resolved through CCIP-Read. Off until
// market.json names.free is enabled, names its FreeNames resolver, and FREE_NAMES_KEY_FILE holds the signer's key.
const free = (names as any)?.free as FreeConfig | undefined;
const freeOpen = !!(free?.enabled && free.resolver && process.env.FREE_NAMES_KEY_FILE);
if (freeOpen && free) {
    const tokenFile = process.env.FREE_NAMES_ADMIN_TOKEN_FILE;
    app.route("/", freeNamesApp({
        cfg: free, book: new FreeBook(process.env.FREE_NAMES_BOOK ?? join(HERE, "..", "state", "free-names.json")),
        signerKey: readFileSync(process.env.FREE_NAMES_KEY_FILE!, "utf8").trim() as `0x${string}`,
        hederaAddress: hederaMirror(process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com"),
        adminToken: tokenFile ? readFileSync(tokenFile, "utf8").trim() : undefined,
    }));
}
if (names?.enabled) {
    app.use("/names/*", cors({ origin: "*", allowHeaders: ["payment-signature", "content-type"], exposeHeaders: ["payment-required", "payment-response"] }));
    app.use("/names", cors({ origin: "*" }));
    const pricesOf = async (product: string) => (await liveOffers(product)()).map((o) => ({ network: o.network, amount: o.price.amount, asset: o.price.asset, payTo: o.payTo }));
    app.get("/names", async (c) => c.json({
        offers: names.offers.map((o) => ({ parent: o.parent, network: o.network, chainId: o.chainId, onSale: o.enabled, note: o.note, minLength: o.minLength ?? names.minLength, term: o.term, pay: o.escrow ? "escrow" : "x402", escrow: o.escrow })),
        minLength: names.minLength, mode: await currentMode(),
        free: free ? { parent: free.parent, minLength: free.minLength, open: freeOpen } : undefined,
        live: (names as any).live ?? [],
        tiers: await Promise.all(names.tiers.map(async (t) => ({ ...t, prices: await pricesOf(t.product) }))),
        note: "The price is paid once and includes the registry's gas, which the desk pays. A name is registered to the owner address given with the claim.",
    }));
    app.get("/names/quote", async (c) => {
        try {
            const v = await vet(String(c.req.query("label") ?? ""), await ownerOf(c.req.query("owner")), undefined, names, orders, nameRegistered, c.req.query("parent"));
            if (v.offer.escrow) return c.json({ name: v.name, available: true, term: v.offer.term, ...(await escrowQuote(v.label, v.owner, v.offer.escrow)) });
            const q = `?parent=${v.offer.parent}&label=${v.label}&owner=${v.owner ?? "<0x address>"}`;
            return c.json({ name: v.name, available: true, product: v.tier.product, prices: await pricesOf(v.tier.product), claim: `${PUBLIC_URL}/names/claim/${v.tier.product}${q}` });
        } catch (e) { return refusal(c, e); }
    });
    // Search: the name asked for and near variants, each with whether it can be had and what it costs. Read-only, and
    // answered for every listed parent, on sale or not.
    app.get("/names/search", async (c) => {
        const parent = c.req.query("parent");
        const offer = parent ? names.offers.find((o) => o.parent === parent.trim().toLowerCase()) : names.offers.find((o) => o.enabled);
        if (!offer) return c.json({ error: `this desk does not list names under ${parent}`, code: "parent" }, 404);
        const results = await Promise.all(suggest(String(c.req.query("q") ?? "")).map(async (label) => {
            const name = `${label}.${offer.parent}`;
            try {
                checkLabel(label, names, offer);
                if (orders.has(name)) return { name, label, status: "ordered" };
                if (await nameRegistered(name, offer)) return { name, label, status: "registered" };
                const price = offer.escrow ? `${escrowPrice(label, offer.escrow)} ${offer.escrow.symbol}` : (await pricesOf(tierFor(label, names).product)).map((p) => `${p.amount} ${p.network}`).join(" or ");
                return { name, label, status: "available", price };
            } catch (e) { return { name, label, status: e instanceof NameRefused ? (e.code === "reserved" ? "reserved" : "not valid") : "unknown", why: (e as Error).message }; }
        }));
        return c.json({ parent: offer.parent, onSale: offer.enabled, results });
    });
    app.get("/names/orders", (c) => c.json({ orders: orders.all().map((o) => ({ name: o.name, owner: o.owner, tx: o.tx, network: o.network, ts: o.ts })) }));
    app.use("/names/claim/:product", async (c, next) => {
        try { await vet(String(c.req.query("label") ?? ""), (await ownerOf(String(c.req.query("owner") ?? ""))) ?? "", c.req.param("product"), names, orders, nameRegistered, c.req.query("parent")); } catch (e) { return refusal(c, e); }
        await next();
    });
}
// ── the hedera-txid fallback rail (src/txid-rail.ts): pay with a plain HBAR transfer, prove it with its id ─────────
// No facilitator: the mirror node judges. Registered before the exact-scheme middleware, so a request carrying
// x-payment-txid is answered here and never reaches it; every other request goes on, and a 402 coming back for a
// product gains an x-hedera-txid header with this rail's terms. On when market.json txidRail.enabled is true.
const txidCfg = (market as any).txidRail as TxidRailConfig | undefined;
const txidOpen = !!txidCfg?.enabled && network.startsWith("hedera:");
const TXID_MAX_AGE = txidCfg?.maxAgeSec ?? DEFAULT_MAX_AGE_SEC;
const txidProducts: Record<string, { product: string; respond: (c: any) => Promise<Response> }> = {
    "/signal": { product: "signal", respond: signalResponse },
    "/research": { product: "research", respond: researchResponse },
};
if (txidOpen) app.use("*", async (c, next) => {
    const path = new URL(c.req.url).pathname, p = txidProducts[path];
    if (!p || c.req.method !== "GET") return next();
    const price = (await liveOffers(p.product)()).find((o) => o.network === network)!.price.amount;
    const terms = JSON.stringify(termsFor({ network, payTo: status.accountId, amount: price, maxAgeSec: TXID_MAX_AGE }));
    // The check accepts the list price: adaptive pricing only raises it (src/pricing.ts), so a buyer who paid the price
    // quoted before the mode changed is not left with nothing delivered.
    const floor = market.prices[p.product];
    const txId = c.req.header("x-payment-txid");
    if (!txId) {
        await next();
        if (c.res.status === 402) { c.res = new Response(c.res.body, c.res); c.res.headers.set("x-hedera-txid", terms); }
        return;
    }
    // A refusal is still a standard x402 402: the exact-scheme middleware writes PAYMENT-REQUIRED (transports-v2/http.md),
    // and this rail adds its terms and the reason.
    const refuse = async (reason: string, retryAfterSec?: number) => {
        await next();
        const h = new Headers(c.res.headers);
        h.set("content-type", "application/json");
        h.set("x-hedera-txid", terms);
        if (retryAfterSec) h.set("retry-after", String(retryAfterSec));
        c.res = new Response(JSON.stringify({ error: reason, scheme: TXID_SCHEME }), { status: 402, headers: h });
    };
    const id = parseTxId(txId);
    if (!id) return refuse("x-payment-txid is not a Hedera transaction id");
    if (!txids.reserve(id.mirror)) return refuse("this transaction id has already bought a call");
    let v;
    try {
        v = await verifyTxidPayment({ mirror: MIRROR, txId, secret: c.req.header("x-payment-secret") ?? "", payTo: status.accountId, price: floor, maxAgeSec: TXID_MAX_AGE });
    } catch (e) {
        txids.release(id.mirror);
        return c.json({ error: `the payment could not be checked right now: ${(e as Error).message}` }, 502);
    }
    if (!v.ok) { txids.release(id.mirror); return refuse(v.reason, v.retryAfterSec); }
    let res: Response;
    try { res = await p.respond(c); } catch (e) { txids.release(id.mirror); throw e; } // the buyer may retry with the same id
    if (res.status >= 400) { txids.release(id.mirror); return res; }
    txids.spend(id.mirror, TXID_SCHEME);
    const thot = res.headers.get("x-thot-commitment") ?? undefined;
    book({ v: 1, agent: AGENT, kind: earnKind(v.payer, market.builderAccounts), rail: "hedera", scheme: TXID_SCHEME, amount: v.paid, asset: "0.0.0", mode: await currentMode(), counterparty: v.payer, tx: v.txId, resource: path, thot, ts: Date.now() }).catch((e) => console.error(e));
    res.headers.set("x-payment-response-txid", JSON.stringify({ success: true, scheme: TXID_SCHEME, network, transaction: v.txId, payer: v.payer, paid: v.paid }));
    return res;
});
app.use("*", paymentMiddleware(routes as any, x402Server));
for (const product of nameProducts) {
    // Reached only with a verified payment. The middleware settles it after this handler; the order is written once
    // the settlement has succeeded (the booking step above), with the payer and the transaction. Registration on
    // chain is the desk's next step (src/tools/names.ts).
    app.get(`/names/claim/${product}`, async (c) => {
        try {
            const v = await vet(String(c.req.query("label") ?? ""), (await ownerOf(String(c.req.query("owner") ?? ""))) ?? "", product, names!, orders, nameRegistered, c.req.query("parent"));
            return c.json({ ordered: v.name, owner: v.owner, status: "paid: the desk registers the name to the owner next", orders: `${PUBLIC_URL}/names/orders` });
        } catch (e) { return refusal(c, e); }
    });
}
async function signalResponse(c: any): Promise<Response> { return c.json(await signal()); }
async function researchResponse(c: any): Promise<Response> {
    const r = await research(String(c.req.query("q") ?? "state of the Hedera network"));
    if (r.provenance?.content_sha256) c.header("x-thot-commitment", r.provenance.content_sha256);
    return c.json(r);
}
app.get("/signal", signalResponse);
app.get("/research", researchResponse);

// ── the wallet (x402 buyer, admin port on loopback only) ─────────────────────────────────────────────────────
const admin = new Hono();
// One buy path for everything the agent pays for (other agents' data, paid inference). Discretionary buys pause in
// conserve mode; the signer's caps apply regardless.
type BuyResult = { status?: number; settled?: { success: boolean; transaction: string }; body?: string; refused?: string; error?: string };
async function buy(url: string, purpose: "data" | "inference"): Promise<BuyResult> {
    if ((await currentMode()) === "conserve") return { refused: "conserve mode: balance under pricing.minTinybar, discretionary spending paused" };
    const first = await fetch(url);
    if (first.status !== 402) return { status: first.status, body: await first.text() };
    const terms = first.headers.get("payment-required");
    if (!terms) return { error: "402 without a payment-required header" };
    const signed = await uds(SIGNERD, "POST", "/x402/pay", { paymentRequired: terms });
    if (signed.status !== 200) return { refused: signed.json.error }; // the policy said no
    const paid = await fetch(url, { headers: { "payment-signature": signed.json.paymentSignature } });
    const pr = paid.headers.get("payment-response");
    const settled = pr ? decodePaymentResponseHeader(pr) : undefined;
    if (settled?.success) {
        const req = signed.json.accepted as { network: string; asset: string; amount: string; payTo: string };
        const rail = req.network.startsWith("eip155:") ? "base" : "hedera";
        const asset = rail === "base" ? `${req.network}/${req.asset}` : req.asset;
        await book({ v: 1, agent: AGENT, kind: "spend", rail, amount: req.amount, asset, counterparty: req.payTo, tx: settled.transaction, resource: `${purpose}:${url}`, ts: Date.now() });
    }
    return { status: paid.status, settled, body: await paid.text() };
}
admin.post("/buy", async (c) => {
    const { url } = await c.req.json<{ url: string }>();
    const r = await buy(url, "data");
    return c.json(r, r.refused ? 403 : r.error ? 502 : 200);
});
admin.get("/status", async (c) => c.json((await uds(SIGNERD, "GET", "/status")).json));

serve({ fetch: app.fetch, port: PORT });
serve({ fetch: admin.fetch, port: ADMIN_PORT, hostname: "127.0.0.1" });
console.log(`agent ${AGENT} (${status.accountId}) selling on :${PORT}, admin on 127.0.0.1:${ADMIN_PORT}, ledger topic ${status.topicId ?? "none (POST /hcs/create-topic to signerd)"}`);
