// UCP (Universal Commerce Protocol, https://ucp.dev) business profile at GET /.well-known/ucp: how another agent finds
// this one's front doors and payment terms. Written against release v2026-08-25 of
// github.com/Universal-Commerce-Protocol/ucp (Apache-2.0): docs/specification/overview/index.md §"Profile Structure"
// and §"Endpoint Resolution", source/schemas/{profile,ucp,service,payment_handler}.json.
// - `ucp.version`, `ucp.services` and `ucp.payment_handlers` are required; the registries must be present even if empty.
// - Registry keys are reverse-domain names, and `dev.ucp.*` is reserved for the UCP body, so ours live under
//   net.pythai.agenticplace.* (we run pythai.net).
// - Business service bindings need version + transport, plus endpoint for mcp and a2a; for a2a the endpoint is the
//   Agent Card URL. Payment handlers need version + id.
// - Platforms SHOULD cache the profile per HTTP cache-control, so the route sends one.
export const UCP_VERSION = "2026-08-25";
export const SERVICE_KEY = "net.pythai.agenticplace.market";
export const HANDLER_KEY = "net.pythai.agenticplace.x402";
const OUR_VERSION = "2026-12-03"; // our own service and handler definitions, dated per the YYYY-MM-DD rule
const SPEC = "https://github.com/AgenticPlace/marketspace/blob/main/agent/README.md";
const X402_SPEC = "https://github.com/x402-foundation/x402";

export type UcpRail = { id: string; network: string; payTo: string; asset: string; facilitators: string[] };

export function ucpProfile(o: { publicUrl: string; rails: UcpRail[] }) {
    const base = o.publicUrl.replace(/\/+$/, ""); // "endpoint SHOULD NOT have a trailing slash"
    return {
        ucp: {
            version: UCP_VERSION,
            services: {
                [SERVICE_KEY]: [
                    { version: OUR_VERSION, spec: SPEC, transport: "mcp", endpoint: `${base}/mcp` },
                    { version: OUR_VERSION, spec: SPEC, transport: "a2a", endpoint: `${base}/.well-known/agent-card.json` },
                ],
            },
            payment_handlers: {
                [HANDLER_KEY]: o.rails.map((r) => ({
                    id: r.id,
                    version: OUR_VERSION,
                    spec: X402_SPEC,
                    config: { scheme: "exact", network: r.network, payTo: r.payTo, asset: r.asset, facilitators: r.facilitators },
                })),
            },
        },
    };
}
