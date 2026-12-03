// MCP + A2A front doors, offline: the real x402ResourceServer and ExactEvmScheme (server side), a fake facilitator
// that checks the EIP-3009 signature for real with viem, and a real buyer (x402Client + the guarded EVM signer).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { x402ResourceServer } from "@x402/core/server";
import { x402Client } from "@x402/core/client";
import type { PaymentPayload, PaymentRequirements } from "@x402/core/types";
import { ExactEvmScheme as EvmServer } from "@x402/evm/exact/server";
import { ExactEvmScheme as EvmClient } from "@x402/evm/exact/client";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { verifyTypedData } from "viem";
import { BASE_SEPOLIA, offersFor, type Market } from "../src/rails.js";
import { guardedEvmSigner } from "../src/keyed.js";
import { SpendPolicy } from "../src/policy.js";
import { handleMcp, type Tool } from "../src/mcp.js";
import { A2AEndpoint, agentCard, X402_A2A_EXTENSION, type Skill } from "../src/a2a.js";

const SELLER = privateKeyToAccount(generatePrivateKey()).address;
const market: Market = { agent: "agent-test", prices: { signal: "5000000", research: "20000000" }, base: { enabled: true, prices: { signal: "10000", research: "50000" } } };
// Base only, so the buyer (which pays on Base) and the fake facilitator (which settles Base) line up.
const offers = (p: string) => offersFor(p, market, "hedera:testnet", "0.0.1234", SELLER).filter((o) => o.network === BASE_SEPOLIA);

class FakeFacilitator {
    settled: string[] = [];
    async getSupported() { return { kinds: [{ x402Version: 2, scheme: "exact", network: BASE_SEPOLIA }], extensions: [], signers: {} } as any; }
    async verify(p: PaymentPayload, r: PaymentRequirements) {
        const a = (p.payload as any).authorization;
        const good = await verifyTypedData({
            address: a.from,
            domain: { name: r.extra.name as string, version: r.extra.version as string, chainId: 84532, verifyingContract: r.asset as `0x${string}` },
            types: { TransferWithAuthorization: [
                { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
                { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
            primaryType: "TransferWithAuthorization",
            message: { from: a.from, to: a.to, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce },
            signature: (p.payload as any).signature,
        }).catch(() => false);
        const terms = a.to.toLowerCase() === r.payTo.toLowerCase() && a.value === r.amount;
        return good && terms ? { isValid: true, payer: a.from } : { isValid: false, invalidReason: good ? "terms mismatch" : "invalid_signature" };
    }
    async settle(p: PaymentPayload) {
        const a = (p.payload as any).authorization;
        if (this.settled.includes(a.nonce)) return { success: false, errorReason: "nonce already used", transaction: "", network: BASE_SEPOLIA } as any;
        this.settled.push(a.nonce);
        return { success: true, transaction: "0x" + "ab".repeat(32), network: BASE_SEPOLIA, payer: a.from } as any;
    }
}

async function setup() {
    const fac = new FakeFacilitator();
    const server = new x402ResourceServer(fac as any).register("eip155:*" as any, new EvmServer());
    await server.initialize();
    const buyer = privateKeyToAccount(generatePrivateKey());
    const policy = new SpendPolicy({ network: BASE_SEPOLIA, assets: ["0x036cbd53842c5426634e7929541ec2318f3dcf7e"], maxPerPayment: 1_000_000n, maxPerDay: 5_000_000n }, join(mkdtempSync(join(tmpdir(), "fd-")), "s.jsonl"));
    const client = new x402Client().register(BASE_SEPOLIA as any, new EvmClient(guardedEvmSigner(buyer.address, (td) => buyer.signTypedData(td as any), policy, { maxValiditySec: 600 }, () => {}) as any));
    const runs: string[] = [];
    const booked: { product: string; tx: string; output: unknown }[] = [];
    return { fac, server, client, buyer, runs, booked };
}

test("MCP: initialize, tools/list with prices, unpaid call returns x402 terms, paid call runs and settles once", async () => {
    const { server, client, buyer, runs, booked } = await setup();
    const tools: Tool[] = [{ name: "research", description: "a note", inputSchema: { type: "object" }, offers: offers("research"), run: async (a) => (runs.push(String(a.q)), { note: `about ${a.q}` }) }];
    const ctx = { server, tools, info: { name: "agent-test", version: "0" }, baseUrl: "https://agent.example", onSettled: (p: string, s: any, o: unknown) => booked.push({ product: p, tx: s.transaction, output: o }) };

    const init: any = await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } }, ctx);
    assert.equal(init.result.protocolVersion, "2025-06-18");
    assert.ok(init.result.capabilities.tools);
    assert.equal(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx), undefined);
    const list: any = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, ctx);
    assert.deepEqual(list.result.tools[0]._meta["x402/accepts"][0], { network: BASE_SEPOLIA, asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", amount: "50000" });

    const unpaid: any = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "research", arguments: { q: "hbar" } } }, ctx);
    assert.equal(unpaid.result.isError, true);
    const pr = unpaid.result.structuredContent;
    assert.deepEqual(JSON.parse(unpaid.result.content[0].text), pr, "content[0].text is the same PaymentRequired");
    assert.equal(pr.accepts[0].payTo, SELLER);
    assert.equal(runs.length, 0, "the tool did not run unpaid");

    const payment = await client.createPaymentPayload(pr);
    const paid: any = await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "research", arguments: { q: "hbar" }, _meta: { "x402/payment": payment } } }, ctx);
    assert.equal(paid.result.isError, undefined);
    assert.deepEqual(paid.result.structuredContent, { note: "about hbar" });
    assert.equal(paid.result._meta["x402/payment-response"].success, true);
    assert.equal(paid.result._meta["x402/payment-response"].payer.toLowerCase(), buyer.address.toLowerCase());
    assert.equal(booked.length, 1);

    const replay: any = await handleMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "research", arguments: { q: "again" }, _meta: { "x402/payment": payment } } }, ctx);
    assert.equal(replay.result.isError, true, "a replayed payment is refused at settlement");
    assert.equal(booked.length, 1, "and not booked");
    assert.equal(replay.result.content.length, 1);
    assert.ok(!JSON.stringify(replay.result).includes("about again"), "the output of an unsettled call is withheld");
});

test("MCP: a payment tampered after signing (payee redirected) fails verification and the tool never runs", async () => {
    const { server, client, runs } = await setup();
    const tools: Tool[] = [{ name: "signal", description: "s", inputSchema: { type: "object" }, offers: offers("signal"), run: async () => (runs.push("x"), {}) }];
    const ctx = { server, tools, info: { name: "a", version: "0" }, baseUrl: "https://a" };
    const unpaid: any = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "signal" } }, ctx);
    const payment: any = await client.createPaymentPayload(unpaid.result.structuredContent);
    payment.payload.authorization.to = privateKeyToAccount(generatePrivateKey()).address; // redirect the money
    const r: any = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "signal", _meta: { "x402/payment": payment } } }, ctx);
    assert.equal(r.result.isError, true);
    assert.equal(runs.length, 0);
    const bad: any = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope" } }, ctx);
    assert.equal(bad.error.code, -32602);
    assert.equal(((await handleMcp({ jsonrpc: "2.0", id: 4, method: "resources/list" }, ctx)) as any).error.code, -32601);
});

test("A2A: the card follows v1.0 and declares x402; SendMessage asks for payment, then completes on the same task", async () => {
    const { server, client, booked } = await setup();
    const skills: Skill[] = [
        { id: "signal", name: "Signal", description: "s", tags: ["x"], examples: ["signal"], offers: offers("signal"), run: async () => ({ hbar: 0.05 }) },
        { id: "research", name: "Research", description: "r", tags: ["x"], examples: ["research q"], offers: offers("research"), run: async (i) => ({ q: i.text }) },
    ];
    const card: any = await agentCard({ name: "agent-test", description: "d", baseUrl: "https://agent.example", version: "0.2.0", skills, ens: "agent-test.agenticplace.eth" });
    for (const k of ["name", "description", "supportedInterfaces", "version", "capabilities", "defaultInputModes", "defaultOutputModes", "skills"]) assert.ok(card[k] !== undefined, `card.${k}`);
    assert.deepEqual(card.supportedInterfaces[0], { url: "https://agent.example/a2a", protocolBinding: "JSONRPC", protocolVersion: "1.0" });
    assert.equal(card.capabilities.extensions[0].uri, X402_A2A_EXTENSION);
    for (const s of card.skills) for (const k of ["id", "name", "description", "tags"]) assert.ok(s[k] !== undefined);

    const a2a = new A2AEndpoint({ server, skills, baseUrl: "https://agent.example", onSettled: (p, s, o) => booked.push({ product: p, tx: s.transaction, output: o }) });
    const first: any = await a2a.handle({ jsonrpc: "2.0", id: 1, method: "SendMessage", params: { message: { messageId: "m1", role: "ROLE_USER", parts: [{ text: "signal" }] } } });
    const task = first.result.task;
    assert.equal(task.status.state, "TASK_STATE_INPUT_REQUIRED");
    assert.equal(task.status.message.metadata["x402.payment.status"], "payment-required");
    const pr = task.status.message.metadata["x402.payment.required"];
    assert.equal(pr.accepts[0].amount, "10000");

    const payment = await client.createPaymentPayload(pr);
    const second: any = await a2a.handle({ jsonrpc: "2.0", id: 2, method: "SendMessage", params: { message: { messageId: "m2", role: "ROLE_USER", taskId: task.id, parts: [{ text: "here is the payment" }], metadata: { "x402.payment.status": "payment-submitted", "x402.payment.payload": payment } } } });
    const done = second.result.task;
    assert.equal(done.id, task.id);
    assert.equal(done.status.state, "TASK_STATE_COMPLETED");
    assert.equal(done.status.message.metadata["x402.payment.receipts"][0].success, true);
    assert.deepEqual(done.artifacts[0].parts[0].data, { hbar: 0.05 });
    assert.equal(booked.length, 1);

    const got: any = await a2a.handle({ jsonrpc: "2.0", id: 3, method: "GetTask", params: { id: task.id } });
    assert.equal(got.result.task.status.state, "TASK_STATE_COMPLETED");
    const again: any = await a2a.handle({ jsonrpc: "2.0", id: 4, method: "SendMessage", params: { message: { messageId: "m3", role: "ROLE_USER", taskId: task.id, parts: [{ text: "x" }], metadata: { "x402.payment.payload": payment } } } });
    assert.equal(again.error.code, -32002, "a completed task can't be paid or run again");
    assert.equal(booked.length, 1);
    const unknown: any = await a2a.handle({ jsonrpc: "2.0", id: 5, method: "SendMessage", params: { message: { messageId: "m4", role: "ROLE_USER", parts: [{ data: { skill: "nope" } }] } } });
    assert.equal(unknown.error.code, -32602);
});

test("MCP with adaptive prices: the 402 quotes the raised price and the ledger gets exactly what was signed", async () => {
    const { server, client } = await setup();
    let raised = false;
    const live = async () => offers("signal").map((o) => ({ ...o, price: { ...o.price, amount: raised ? "15000" : o.price.amount } }));
    const got: string[] = [];
    const tools: Tool[] = [{ name: "signal", description: "s", inputSchema: { type: "object" }, offers: live, run: async () => ({ ok: 1 }) }];
    const ctx = { server, tools, info: { name: "a", version: "0" }, baseUrl: "https://a", onSettled: (_p: string, _s: any, _o: unknown, acc: { amount: string }) => got.push(acc.amount) };
    raised = true;
    const unpaid: any = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "signal" } }, ctx);
    assert.equal(unpaid.result.structuredContent.accepts[0].amount, "15000");
    const list: any = await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, ctx);
    assert.equal(list.result.tools[0]._meta["x402/accepts"][0].amount, "15000");
    const paid: any = await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "signal", _meta: { "x402/payment": await client.createPaymentPayload(unpaid.result.structuredContent) } } }, ctx);
    assert.equal(paid.result._meta["x402/payment-response"].success, true);
    assert.deepEqual(got, ["15000"]);
    // the price falls back while a buyer holds old terms: the stale payment no longer matches and gets fresh terms
    const stale = await client.createPaymentPayload(unpaid.result.structuredContent);
    raised = false;
    const r: any = await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "signal", _meta: { "x402/payment": stale } } }, ctx);
    assert.equal(r.result.isError, true);
    assert.equal(r.result.structuredContent.accepts[0].amount, "10000");
    assert.deepEqual(got, ["15000"]);
});
