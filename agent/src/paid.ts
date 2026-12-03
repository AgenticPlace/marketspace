// paid.ts: one paid call, the same for every transport (MCP, A2A). New work, 2026-12-03.
// The order follows x402's own MCP wrapper (x402-foundation/x402 typescript/packages/mcp/src/server/paymentWrapper.ts):
// build requirements -> payment-required response -> match the payload -> verify -> run the product -> settle.
// If settlement fails, the product's output is withheld (transports-v2/mcp.md: "should not return the tool's content").
import type { PaymentPayload, PaymentRequired, PaymentRequirements, SettleResponse } from "@x402/core/types";
import type { Offer } from "./rails.js";

/** Fixed offers, or a function returning the current ones (adaptive prices, src/pricing.ts). */
export type OfferSource = Offer[] | (() => Promise<Offer[]>);
export const resolveOffers = (o: OfferSource) => (typeof o === "function" ? o() : Promise.resolve(o));

export type ResourceServerLike = {
    buildPaymentRequirements(c: { scheme: string; payTo: string; price: any; network: any; maxTimeoutSeconds?: number }): Promise<PaymentRequirements[]>;
    createPaymentRequiredResponse(req: PaymentRequirements[], resource: { url: string; description?: string; mimeType?: string }, error?: string): Promise<PaymentRequired>;
    findMatchingRequirements(available: PaymentRequirements[], payload: PaymentPayload): PaymentRequirements | undefined;
    verifyPayment(payload: PaymentPayload, req: PaymentRequirements): Promise<{ isValid: boolean; invalidReason?: string; payer?: string }>;
    settlePayment(payload: PaymentPayload, req: PaymentRequirements): Promise<SettleResponse>;
};

export type PaidOutcome<T> =
    | { kind: "payment-required"; paymentRequired: PaymentRequired }
    | { kind: "paid"; output: T; settlement: SettleResponse; requirements: PaymentRequirements };

export async function paidCall<T>(
    server: ResourceServerLike,
    offers: OfferSource,
    resource: { url: string; description: string; mimeType: string },
    payload: PaymentPayload | undefined,
    run: () => Promise<T>,
): Promise<PaidOutcome<T>> {
    const accepts = (await Promise.all((await resolveOffers(offers)).map((o) => server.buildPaymentRequirements(o)))).flat();
    const required = (error: string) => server.createPaymentRequiredResponse(accepts, resource, error).then((paymentRequired) => ({ kind: "payment-required" as const, paymentRequired }));
    if (!payload) return required("Payment required to access this resource");
    if (!payload.accepted || typeof payload.accepted !== "object") return required("Malformed payment payload");
    const req = server.findMatchingRequirements(accepts, payload);
    if (!req) return required("No matching payment requirements found");
    const v = await server.verifyPayment(payload, req);
    if (!v.isValid) return required(v.invalidReason ?? "Payment verification failed");
    const output = await run();
    let settlement: SettleResponse;
    try {
        settlement = await server.settlePayment(payload, req);
    } catch (e) {
        return required(`Settlement failed: ${(e as Error).message}`);
    }
    if (!settlement.success) return required(settlement.errorReason ?? "Settlement failed");
    return { kind: "paid", output, settlement, requirements: req };
}
