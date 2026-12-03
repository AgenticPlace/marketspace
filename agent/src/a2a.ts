// a2a.ts: the agent's A2A card and a minimal A2A JSON-RPC endpoint, paid with x402. New work, 2026-12-03.
// Card fields follow the A2A specification v1.0 (a2a-protocol.org/latest/specification §4.4.1, read 2026-12-03):
//   name, description, supportedInterfaces[{url, protocolBinding, protocolVersion}], version, capabilities{extensions},
//   defaultInputModes, defaultOutputModes, skills[{id, name, description, tags, examples}]; served at
//   /.well-known/agent-card.json (§8.2). Methods: SendMessage, GetTask. Task states are v1.0's TASK_STATE_*.
// Payment follows the x402 A2A transport (x402-foundation/x402 specs/transports-v2/a2a.md): metadata keys
//   x402.payment.status / .required / .payload / .receipts, and the extension uri below declared in capabilities.
//   That transport doc still shows A2A 0.3 names ("input-required"); here they map to TASK_STATE_INPUT_REQUIRED etc.
import { randomUUID } from "node:crypto";
import type { PaymentPayload, SettleResponse } from "@x402/core/types";
import { paidCall, resolveOffers, type OfferSource, type ResourceServerLike } from "./paid.js";

export const X402_A2A_EXTENSION = "https://github.com/google-a2a/a2a-x402/v0.1";

export type Skill = {
    id: string;
    name: string;
    description: string;
    tags: string[];
    examples: string[];
    offers: OfferSource;
    run: (input: { text: string; data?: Record<string, unknown> }) => Promise<unknown>;
};

export async function agentCard(o: { name: string; description: string; baseUrl: string; version: string; skills: Skill[]; ens?: string; ledgerTopic?: string }) {
    return {
        name: o.name,
        description: o.description,
        supportedInterfaces: [{ url: `${o.baseUrl}/a2a`, protocolBinding: "JSONRPC", protocolVersion: "1.0" }],
        provider: { organization: "AgenticPlace", url: "https://agenticplace.pythai.net" },
        version: o.version,
        documentationUrl: "https://github.com/AgenticPlace/marketspace/tree/main/agent",
        capabilities: {
            streaming: false,
            pushNotifications: false,
            extensions: [{ uri: X402_A2A_EXTENSION, description: "Supports payments using the x402 protocol for on-chain settlement.", required: true }],
        },
        defaultInputModes: ["text/plain", "application/json"],
        defaultOutputModes: ["application/json"],
        skills: await Promise.all(o.skills.map(async (s) => ({
            id: s.id, name: s.name, description: s.description, tags: s.tags, examples: s.examples,
            // not part of the A2A schema: what each skill costs now, for agents that read it before asking
            "x402/accepts": (await resolveOffers(s.offers)).map((x) => ({ network: x.network, asset: x.price.asset, amount: x.price.amount, payTo: x.payTo })),
        }))),
        // also not schema: where the agent's books and name live
        "agenticplace/ledger": o.ledgerTopic ? `hedera:testnet/topic/${o.ledgerTopic}` : undefined,
        "agenticplace/ens": o.ens,
    };
}

type Task = { id: string; contextId: string; skill: string; input: { text: string; data?: Record<string, unknown> }; status: any; artifacts?: any[] };
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const agentMsg = (task: Task, text: string, metadata: Record<string, unknown>) => ({ messageId: randomUUID(), contextId: task.contextId, taskId: task.id, role: "ROLE_AGENT", parts: [{ text }], metadata });

export class A2AEndpoint {
    private tasks = new Map<string, Task>();
    constructor(private ctx: { server: ResourceServerLike; skills: Skill[]; baseUrl: string; onSettled?: (skill: string, s: SettleResponse, output: unknown, accepted: { network: string; asset: string; amount: string }) => void; maxTasks?: number }) {}

    private pickSkill(text: string, data?: Record<string, unknown>): Skill | undefined {
        const asked = typeof data?.skill === "string" ? data.skill : text.trim().split(/\s+/)[0]?.toLowerCase();
        return this.ctx.skills.find((s) => s.id === asked) ?? (data?.skill ? undefined : this.ctx.skills.find((s) => s.id === "research"));
    }

    private remember(t: Task) {
        this.tasks.set(t.id, t);
        const max = this.ctx.maxTasks ?? 1000;
        while (this.tasks.size > max) this.tasks.delete(this.tasks.keys().next().value!);
    }

    async handle(msg: Rpc): Promise<object> {
        if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "invalid request");
        if (msg.method === "GetTask") {
            const t = this.tasks.get(String(msg.params?.id));
            return t ? ok(msg.id, { task: this.view(t) }) : err(msg.id, -32001, "task not found");
        }
        if (msg.method !== "SendMessage") return err(msg.id, -32601, `method not found: ${msg.method}`);
        const m = msg.params?.message;
        if (!m || !Array.isArray(m.parts)) return err(msg.id, -32602, "params.message with parts is required");
        const text = m.parts.map((p: any) => (typeof p.text === "string" ? p.text : "")).join(" ").trim();
        const data = m.parts.find((p: any) => p.data && typeof p.data === "object")?.data as Record<string, unknown> | undefined;
        const payload = m.metadata?.["x402.payment.payload"] as PaymentPayload | undefined;

        let task = m.taskId ? this.tasks.get(String(m.taskId)) : undefined;
        if (m.taskId && !task) return err(msg.id, -32001, "task not found");
        if (task && ["TASK_STATE_COMPLETED", "TASK_STATE_FAILED"].includes(task.status.state)) return err(msg.id, -32002, "task is already terminal");
        if (!task) {
            const skill = this.pickSkill(text, data);
            if (!skill) return err(msg.id, -32602, `unknown skill; one of: ${this.ctx.skills.map((s) => s.id).join(", ")}`);
            task = { id: randomUUID(), contextId: m.contextId ?? randomUUID(), skill: skill.id, input: { text, data }, status: {} };
        }
        const skill = this.ctx.skills.find((s) => s.id === task!.skill)!;
        const resource = { url: `${this.ctx.baseUrl}/a2a#${skill.id}`, description: skill.description, mimeType: "application/json" };
        const out = await paidCall(this.ctx.server, skill.offers, resource, payload, () => skill.run(task!.input));
        const now = new Date().toISOString();
        if (out.kind === "payment-required") {
            const failed = payload !== undefined;
            task.status = {
                state: "TASK_STATE_INPUT_REQUIRED",
                timestamp: now,
                message: agentMsg(task, failed ? `Payment not accepted: ${out.paymentRequired.error}` : `Payment is required for ${skill.name}.`, {
                    "x402.payment.status": failed ? "payment-failed" : "payment-required",
                    "x402.payment.required": out.paymentRequired,
                }),
            };
        } else {
            task.artifacts = [{ artifactId: randomUUID(), name: skill.id, parts: [{ data: out.output, mediaType: "application/json" }] }];
            task.status = {
                state: "TASK_STATE_COMPLETED",
                timestamp: now,
                message: agentMsg(task, "Payment settled.", { "x402.payment.status": "payment-completed", "x402.payment.receipts": [out.settlement] }),
            };
            this.ctx.onSettled?.(skill.id, out.settlement, out.output, out.requirements);
        }
        this.remember(task);
        return ok(msg.id, { task: this.view(task) });
    }

    private view(t: Task) {
        return { id: t.id, contextId: t.contextId, status: t.status, artifacts: t.artifacts, metadata: { skill: t.skill } };
    }
}
