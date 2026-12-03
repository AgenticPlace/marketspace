// x402 Bazaar discovery metadata for the agent's paid routes, so a facilitator that catalogs (Blocky402 testnet does:
// GET https://api.testnet.blocky402.com/discovery/resources) can list /signal and /research where other agents search.
// Shape: x402 specs/extensions/bazaar.md (mirrored at ~/ethglobal-refs/src/x402-foundation_x402/specs/extensions/
// bazaar.md): `extensions.bazaar = { info: { input, output }, schema }` in the 402, with `info` valid against `schema`
// (§"Schema Validation"); `serviceName` and `tags` on the resource follow §"Validation Rules" (printable ASCII, ≤ 32
// chars, ≤ 5 tags, deduplicated case-insensitively), applied here so a facilitator never has to drop them.
export type BazaarHttpGet = {
    info: { input: { type: "http"; method: "GET"; queryParams?: Record<string, string> }; output: { type: "json"; example: object } };
    schema: object;
};

const PRINTABLE = /^[\x20-\x7e]+$/;
export function cleanServiceName(s: string): string | undefined {
    return s.length > 0 && s.length <= 32 && PRINTABLE.test(s) ? s : undefined;
}
export function cleanTags(tags: string[]): string[] {
    const seen = new Set<string>(), out: string[] = [];
    for (const t of tags) {
        if (!t || t.length > 32 || !PRINTABLE.test(t) || seen.has(t.toLowerCase())) continue;
        seen.add(t.toLowerCase());
        out.push(t);
        if (out.length === 5) break;
    }
    return out;
}

/** A GET endpoint's bazaar block. `query` maps each parameter to an example value; all are optional strings. */
export function bazaarGet(query: Record<string, string>, outputExample: object, outputSchema: object): BazaarHttpGet {
    const names = Object.keys(query);
    const input: BazaarHttpGet["info"]["input"] = { type: "http", method: "GET", ...(names.length ? { queryParams: query } : {}) };
    return {
        info: { input, output: { type: "json", example: outputExample } },
        schema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: {
                input: {
                    type: "object",
                    properties: {
                        type: { type: "string", const: "http" },
                        method: { type: "string", enum: ["GET"] },
                        ...(names.length ? { queryParams: { type: "object", properties: Object.fromEntries(names.map((n) => [n, { type: "string" }])), additionalProperties: false } } : {}),
                    },
                    required: ["type", "method"],
                    additionalProperties: false,
                },
                output: { type: "object", properties: { type: { type: "string" }, example: outputSchema }, required: ["type"] },
            },
            required: ["input"],
        },
    };
}

// The agent's two products. Examples are real output shapes from server.ts signal() and research().
export const SIGNAL_EXAMPLE = { source: "hedera mirror node", asOf: "2026-12-03T23:00:00.000Z", usdPerHbar: 0.17, released: "4200000000000000000", total: "5000000000000000000", rateExpires: 1796342400 };
export const SIGNAL_SCHEMA = {
    type: "object",
    properties: { source: { type: "string" }, asOf: { type: "string" }, usdPerHbar: { type: "number" }, released: { type: "string" }, total: { type: "string" }, rateExpires: { type: "number" } },
    required: ["source", "asOf", "usdPerHbar"],
};
export const RESEARCH_EXAMPLE = { note: "AgenticPlace research note\nquestion: state of the Hedera network\nHBAR at 0.17000 USD ...", provenance: { content_sha256: "0x…", signature: "0x…" } };
export const RESEARCH_SCHEMA = { type: "object", properties: { note: { type: "string" }, provenance: { type: "object" }, inference: { type: "string" } }, required: ["note", "provenance"] };

export function routeDiscovery(product: "signal" | "research") {
    return product === "signal"
        ? { serviceName: cleanServiceName("AgenticPlace agent-8004"), tags: cleanTags(["hedera", "market-data", "hbar", "agent", "erc-8004"]), mimeType: "application/json", extensions: { bazaar: bazaarGet({}, SIGNAL_EXAMPLE, SIGNAL_SCHEMA) } }
        : { serviceName: cleanServiceName("AgenticPlace agent-8004"), tags: cleanTags(["research", "hedera", "provenance", "agent", "erc-8004"]), mimeType: "application/json", extensions: { bazaar: bazaarGet({ q: "state of the Hedera network" }, RESEARCH_EXAMPLE, RESEARCH_SCHEMA) } };
}
