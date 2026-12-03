// mcp.ts: a minimal MCP server (JSON-RPC 2.0 over HTTP POST) whose tools are paid with x402. New work, 2026-12-03.
// No MCP SDK dependency: only initialize, ping, tools/list and tools/call are needed. Payment follows the x402 MCP
// transport (x402-foundation/x402 specs/transports-v2/mcp.md):
//   unpaid call   -> result { isError: true, structuredContent: PaymentRequired, content[0].text: same as JSON }
//   paid call     -> params._meta["x402/payment"] = PaymentPayload
//   settled       -> result._meta["x402/payment-response"] = SettleResponse
import type { PaymentPayload, SettleResponse } from "@x402/core/types";
import { paidCall, resolveOffers, type OfferSource, type ResourceServerLike } from "./paid.js";

export const MCP_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"]; // newest first; we answer with the client's if listed

export type Tool = {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    offers: OfferSource;
    run: (args: Record<string, unknown>) => Promise<unknown>;
};

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: any };
const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/** Returns the JSON-RPC response, or undefined for a notification (the HTTP layer answers 202). */
export async function handleMcp(
    msg: Rpc,
    ctx: { server: ResourceServerLike; tools: Tool[]; info: { name: string; version: string }; baseUrl: string; onSettled?: (tool: string, s: SettleResponse, output: unknown, accepted: { network: string; asset: string; amount: string }) => void },
): Promise<object | undefined> {
    if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "invalid request");
    const notification = msg.id === undefined;
    switch (msg.method) {
        case "initialize": {
            const asked = String(msg.params?.protocolVersion ?? "");
            return ok(msg.id, {
                protocolVersion: MCP_VERSIONS.includes(asked) ? asked : MCP_VERSIONS[0],
                capabilities: { tools: { listChanged: false } },
                serverInfo: ctx.info,
                instructions: "Paid tools: call once to get x402 terms (HBAR on Hedera or USDC on Base Sepolia), then call again with _meta[\"x402/payment\"].",
            });
        }
        case "notifications/initialized":
        case "notifications/cancelled":
            return undefined;
        case "ping":
            return ok(msg.id, {});
        case "tools/list":
            return ok(msg.id, {
                tools: await Promise.all(ctx.tools.map(async (t) => ({
                    name: t.name,
                    description: t.description,
                    inputSchema: t.inputSchema,
                    _meta: { "x402/accepts": (await resolveOffers(t.offers)).map((o) => ({ network: o.network, asset: o.price.asset, amount: o.price.amount })) },
                }))),
            });
        case "tools/call": {
            const tool = ctx.tools.find((t) => t.name === msg.params?.name);
            if (!tool) return err(msg.id, -32602, `unknown tool ${msg.params?.name}`);
            const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
            const payload = msg.params?._meta?.["x402/payment"] as PaymentPayload | undefined;
            const resource = { url: `${ctx.baseUrl}/mcp#${tool.name}`, description: tool.description, mimeType: "application/json" };
            const out = await paidCall(ctx.server, tool.offers, resource, payload, () => tool.run(args));
            if (out.kind === "payment-required") {
                return ok(msg.id, { isError: true, structuredContent: out.paymentRequired, content: [{ type: "text", text: JSON.stringify(out.paymentRequired) }] });
            }
            ctx.onSettled?.(tool.name, out.settlement, out.output, out.requirements);
            return ok(msg.id, {
                content: [{ type: "text", text: JSON.stringify(out.output) }],
                structuredContent: out.output,
                _meta: { "x402/payment-response": out.settlement },
            });
        }
        default:
            return notification ? undefined : err(msg.id, -32601, `method not found: ${msg.method}`);
    }
}
