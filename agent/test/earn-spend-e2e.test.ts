// Earn, spend and the books, end to end and offline. The real agent server (src/server.ts) runs as a child process
// against local stand-ins: a signer socket that records every ledger line, an x402 facilitator that settles, a mirror
// node, and another agent's paid endpoint. A third party buys /signal, a builder account buys /signal, the agent buys
// an input, and the agent's own ledger-write fees are flushed. The recorded lines and the matching account history
// are then given to src/ledger.ts, which must count the third party's payment as the only revenue.
// No key and no network: nothing here signs, and the stand-in signer approves what the real one would check.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createServer as tcp } from "node:net";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePaymentRequiredHeader, encodePaymentRequiredHeader, encodePaymentResponseHeader, encodePaymentSignatureHeader } from "@x402/core/http";
import { booksOf, mirrorId, type MirrorTx, type TopicMessage } from "../src/ledger.js";
import { memoFor } from "../src/txid-rail.js";

const AGENT_DIR = fileURLToPath(new URL("..", import.meta.url));
const market = JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8")) as { prices: Record<string, string>; builderAccounts: string[] };
const AGENT = "0.0.5005", BUYER = "0.0.7777", BUILDER = market.builderAccounts[0], SELLER = "0.0.8888", FACILITATOR = "0.0.7162784";
const NET = "hedera:testnet", WRITE_FEE = 80000, INPUT_PRICE = "1000000";

const dir = mkdtempSync(join(tmpdir(), "ap-e2e-"));
const lines: { line: any; tx: string }[] = []; // what the server asked the signer to write to the topic
const history: MirrorTx[] = []; // the account history a mirror node would show for the same events
const direct = new Map<string, any>(); // transfers a buyer sent itself, no facilitator (the hedera-txid rail), by mirror id
let clock = 1800000000, servers: Server[] = [], child: ChildProcess | undefined, log = "", base = "", admin = "", sellerUrl = "";

const body = (q: IncomingMessage) => new Promise<any>((res) => { let s = ""; q.on("data", (c) => (s += c)); q.on("end", () => res(s ? JSON.parse(s) : {})); });
const json = (r: ServerResponse, o: unknown, status = 200) => { r.writeHead(status, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
const freePort = () => new Promise<number>((res) => { const s = tcp(); s.listen(0, "127.0.0.1", () => { const p = (s.address() as any).port; s.close(() => res(p)); }); });
const listen = (h: (q: IncomingMessage, r: ServerResponse) => void, where: string | number) => new Promise<Server>((res) => { const s = createServer(h); servers.push(s); typeof where === "string" ? s.listen(where, () => res(s)) : s.listen(where, "127.0.0.1", () => res(s)); });
/** A transfer as the mirror node records it when a facilitator settles it and pays the fee. */
function transfer(from: string, to: string, amount: string): string {
    const s = clock++, fee = 120000;
    history.push({ transaction_id: `${FACILITATOR}-${s}-000000001`, consensus_timestamp: `${s + 2}.000000001`, name: "CRYPTOTRANSFER", result: "SUCCESS", charged_tx_fee: fee,
        transfers: [{ account: from, amount: -Number(amount) }, { account: to, amount: Number(amount) }, { account: FACILITATOR, amount: -fee }, { account: "0.0.98", amount: fee }] });
    return `${FACILITATOR}@${s}.000000001`;
}
async function until<T>(what: string, f: () => T | undefined, ms = 15000): Promise<T> {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const v = f(); if (v !== undefined) return v; }
    throw new Error(`timed out waiting for ${what}\n${log}`);
}

before(async () => {
    const sock = join(dir, "signerd.sock");
    await listen(async (q, r) => {
        const b = await body(q);
        if (q.url === "/status") return json(r, { accountId: AGENT, evm: "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", network: NET, topicId: "0.0.7777" });
        if (q.url === "/hcs/submit") {
            const s = clock++;
            history.push({ transaction_id: `${AGENT}-${s}-000000001`, consensus_timestamp: `${s + 2}.000000001`, name: "CONSENSUSSUBMITMESSAGE", result: "SUCCESS", charged_tx_fee: WRITE_FEE, transfers: [{ account: AGENT, amount: -WRITE_FEE }, { account: "0.0.98", amount: WRITE_FEE }] });
            lines.push({ line: typeof b.line === "string" ? JSON.parse(b.line) : b.line, tx: `${AGENT}@${s}.000000001` });
            return json(r, { transactionId: `${AGENT}@${s}.000000001`, sequence: String(lines.length) });
        }
        if (q.url === "/x402/pay") { // the real signer decodes the transfer and applies the spend policy (test/guard.test.ts)
            const accepted = decodePaymentRequiredHeader(b.paymentRequired).accepts[0];
            return json(r, { paymentSignature: encodePaymentSignatureHeader({ x402Version: 2, accepted, payload: { transaction: "stand-in", payer: AGENT } } as any), accepted });
        }
        json(r, {}, 404);
    }, sock);
    const world = await freePort(); // facilitator, mirror node and the other agent's shop on one port
    await listen(async (q, r) => {
        const url = q.url ?? "";
        if (url.endsWith("/supported")) return json(r, { kinds: [{ x402Version: 2, scheme: "exact", network: NET, extra: { feePayer: FACILITATOR } }, { x402Version: 2, scheme: "exact", network: "eip155:84532" }], extensions: [], signers: {} });
        if (url === "/verify") { const b = await body(q); return json(r, { isValid: true, payer: b.paymentPayload.payload.payer }); }
        if (url === "/settle") {
            const b = await body(q), payer = b.paymentPayload.payload.payer as string;
            return json(r, { success: true, transaction: transfer(payer, b.paymentRequirements.payTo, b.paymentRequirements.amount), network: NET, payer });
        }
        if (url.startsWith("/api/v1/accounts/")) return json(r, { account: AGENT, balance: { balance: 10_000_000_000 } }); // 100 HBAR: list prices
        if (url.startsWith("/api/v1/transactions/")) {
            const id = url.split("/").pop()!, known = direct.get(id);
            return known ? json(r, { transactions: [known] }) : json(r, { transactions: [{ transaction_id: id, charged_tx_fee: WRITE_FEE }] });
        }
        if (url.includes("exchangerate")) return json(r, { current_rate: { cent_equivalent: 146460, hbar_equivalent: 30000, expiration_time: 1 } });
        if (url.includes("supply")) return json(r, { released_supply: "1", total_supply: "2" });
        if (url === "/feed") { // another agent's x402 product
            const terms = { scheme: "exact", network: NET, asset: "0.0.0", amount: INPUT_PRICE, payTo: SELLER, maxTimeoutSeconds: 180, extra: { feePayer: FACILITATOR } };
            if (!q.headers["payment-signature"]) { r.writeHead(402, { "payment-required": encodePaymentRequiredHeader({ x402Version: 2, resource: { url: sellerUrl, description: "feed", mimeType: "application/json" }, accepts: [terms] } as any) }); return r.end("{}"); }
            r.writeHead(200, { "content-type": "application/json", "payment-response": encodePaymentResponseHeader({ success: true, transaction: transfer(AGENT, SELLER, INPUT_PRICE), network: NET, payer: AGENT } as any) });
            return r.end(JSON.stringify({ feed: "ok" }));
        }
        json(r, {}, 404);
    }, world);
    const [port, adminPort] = [await freePort(), await freePort()];
    base = `http://127.0.0.1:${port}`; admin = `http://127.0.0.1:${adminPort}`; sellerUrl = `http://127.0.0.1:${world}/feed`;
    child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
        cwd: AGENT_DIR,
        env: { PATH: process.env.PATH, HOME: process.env.HOME, SIGNERD_SOCKET: sock, SIGND_SOCKET: join(dir, "none.sock"), FACILITATOR_URL: `http://127.0.0.1:${world}`, HEDERA_MIRROR: `http://127.0.0.1:${world}`,
            PORT: String(port), ADMIN_PORT: String(adminPort), PUBLIC_URL: "https://agent.example", FEE_FLUSH_SEC: "2", TXID_BOOK: join(dir, "txid-used.jsonl") },
    });
    child.stdout!.on("data", (c) => (log += c));
    child.stderr!.on("data", (c) => (log += c));
    await until("the server to listen", () => (/selling on/.test(log) ? true : undefined), 90000);
});

after(() => {
    child?.kill();
    for (const s of servers) s.close();
    rmSync(dir, { recursive: true, force: true });
});

/** Buys a product over HTTP as `payer`: reads the 402, answers with a payment for the Hedera offer. */
async function buyFromAgent(path: string, payer: string): Promise<Response> {
    const first = await fetch(base + path);
    assert.equal(first.status, 402);
    const accepted = decodePaymentRequiredHeader(first.headers.get("payment-required")!).accepts.find((a) => a.network === NET)!;
    return fetch(base + path, { headers: { "payment-signature": encodePaymentSignatureHeader({ x402Version: 2, accepted, payload: { transaction: "stand-in", payer } } as any) } });
}

test("earn, test payment, spend and fee lines reach the ledger, and the books count only the third party's payment as revenue", { timeout: 150000 }, async () => {
    const sold = await buyFromAgent("/signal", BUYER);
    assert.equal(sold.status, 200, log);
    assert.equal(typeof ((await sold.json()) as any).usdPerHbar, "number");
    const earn = await until("the earn line", () => lines.find((l) => l.line.kind === "earn"));
    assert.deepEqual({ ...earn.line, ts: 0 }, { v: 1, agent: "agent-8004", kind: "earn", rail: "hedera", amount: market.prices.signal, asset: "0.0.0", mode: "normal", counterparty: BUYER, tx: earn.line.tx, resource: "/signal", ts: 0 });

    assert.equal((await buyFromAgent("/signal", BUILDER)).status, 200);
    const self = await until("the builder's payment", () => lines.find((l) => l.line.counterparty === BUILDER));
    assert.equal(self.line.kind, "test", "a builder account's payment is never booked as earn");

    const bought = await fetch(admin + "/buy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: sellerUrl }) });
    assert.equal(bought.status, 200);
    assert.equal(((await bought.json()) as any).settled.success, true);
    const spend = await until("the spend line", () => lines.find((l) => l.line.kind === "spend" && l.line.resource !== "hedera:fees"));
    assert.deepEqual([spend.line.amount, spend.line.counterparty, spend.line.resource, spend.line.rail], [INPUT_PRICE, SELLER, `data:${sellerUrl}`, "hedera"]);

    const fee = await until("the fee line", () => lines.find((l) => l.line.resource === "hedera:fees"));
    assert.equal(fee.line.kind, "spend");
    assert.equal(BigInt(fee.line.amount), BigInt(fee.line.count) * BigInt(WRITE_FEE), "the fee line is the sum of the ledger writes it covers");

    // The recomputation a judge would do: the topic's lines against the account's history.
    const stamp = new Map(history.map((t) => [t.transaction_id, t.consensus_timestamp]));
    const messages: TopicMessage[] = lines.map((l, i) => ({ sequence_number: i + 1, consensus_timestamp: stamp.get(mirrorId(l.tx)!)!, payer_account_id: AGENT, message: Buffer.from(JSON.stringify(l.line)).toString("base64") }));
    const b = booksOf(AGENT, history, messages, market.builderAccounts);
    const of = (kind: string, resource?: string) => b.lines.find((l) => l.kind === kind && (resource === undefined || l.resource === resource))!;
    assert.equal(of("earn").check.status, "verified");
    assert.equal(of("test").check.status, "verified");
    assert.equal(of("spend", `data:${sellerUrl}`).check.status, "verified");
    assert.equal(b.revenue, BigInt(market.prices.signal));
    assert.deepEqual(b.payers, [BUYER]);
    assert.equal(b.tests.count, 1);
    assert.equal(b.inputs, BigInt(INPUT_PRICE));
    assert.equal(b.fees, BigInt(lines.length * WRITE_FEE), "every ledger write is a cost, whether or not a fee line has booked it yet");
    assert.equal(b.operatingResult, BigInt(market.prices.signal) - BigInt(INPUT_PRICE) - b.fees);
    assert.equal(b.statement.funding, BigInt(market.prices.signal), "the builder's test payment is owner money in the statement");
    assert.equal(b.unbooked.length, 0);
});

test("hedera-txid rail: a plain HBAR transfer, proven by its id and the memo's secret, buys one call and is booked as earn", { timeout: 60000 }, async () => {
    const first = await fetch(base + "/signal");
    assert.equal(first.status, 402);
    const terms = JSON.parse(first.headers.get("x-hedera-txid")!);
    assert.deepEqual([terms.scheme, terms.payTo, terms.amount], ["hedera-txid", AGENT, market.prices.signal]);

    const secret = "e2e-secret-".padEnd(40, "x"), s = Math.floor(Date.now() / 1000) - 5, fee = 100000;
    const mid = `${BUYER}-${s}-000000042`, sdk = `${BUYER}@${s}.000000042`;
    const t = { transaction_id: mid, consensus_timestamp: `${s + 2}.000000001`, name: "CRYPTOTRANSFER", result: "SUCCESS", charged_tx_fee: fee, scheduled: false, nonce: 0,
        memo_base64: Buffer.from(memoFor(secret)).toString("base64"),
        transfers: [{ account: BUYER, amount: -Number(terms.amount) - fee }, { account: AGENT, amount: Number(terms.amount) }, { account: "0.0.98", amount: fee }] };
    direct.set(mid, t);
    history.push(t as MirrorTx);

    const wrong = await fetch(base + "/signal", { headers: { "x-payment-txid": sdk, "x-payment-secret": "y".repeat(40) } });
    assert.equal(wrong.status, 402, "the wrong secret is refused");
    assert.ok(wrong.headers.get("payment-required"), "a refusal still carries the standard PAYMENT-REQUIRED header");
    assert.ok(wrong.headers.get("x-hedera-txid"));
    assert.match(((await wrong.json()) as any).error, /memo does not commit/);
    const paid = await fetch(base + "/signal", { headers: { "x-payment-txid": sdk, "x-payment-secret": secret } });
    assert.equal(paid.status, 200, log);
    assert.equal(typeof ((await paid.json()) as any).usdPerHbar, "number");
    assert.equal(JSON.parse(paid.headers.get("x-payment-response-txid")!).payer, BUYER);
    const again = await fetch(base + "/signal", { headers: { "x-payment-txid": mid, "x-payment-secret": secret } });
    assert.equal(again.status, 402, "one id, one call, in either form");
    assert.match(((await again.json()) as any).error, /already bought/);

    const line = await until("the txid earn line", () => lines.find((l) => l.line.scheme === "hedera-txid"));
    assert.deepEqual([line.line.kind, line.line.amount, line.line.counterparty, line.line.tx], ["earn", market.prices.signal, BUYER, mid]);
    const stamp = new Map(history.map((h) => [h.transaction_id, h.consensus_timestamp]));
    const messages: TopicMessage[] = lines.map((l, i) => ({ sequence_number: i + 1, consensus_timestamp: stamp.get(mirrorId(l.tx)!)!, payer_account_id: AGENT, message: Buffer.from(JSON.stringify(l.line)).toString("base64") }));
    const checked = booksOf(AGENT, history, messages, market.builderAccounts).lines.find((l) => l.tx === mid)!;
    assert.equal(checked.check.status, "verified", checked.check.detail);
    // The exact-rail settlements from the first test share the replay book.
    assert.match(readFileSync(join(dir, "txid-used.jsonl"), "utf8"), /"via":"exact"[\s\S]*"via":"hedera-txid"/);
});
