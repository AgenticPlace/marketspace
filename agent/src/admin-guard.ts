// admin-guard.ts: who may use the agent's admin port. New work, 2026-12-14 (x402 audit, AgenticPlace/x402 AUDIT.md).
//
// The admin port (127.0.0.1 only) spends the agent's money: POST /buy pays any x402 URL, within signerd's caps. A web
// page the operator visits can reach 127.0.0.1 too: a "simple" cross-site POST (text/plain body, mode no-cors) needs
// no preflight, and Hono's c.req.json() parses it whatever the content-type. So a browser request is refused:
//   - any Origin or Sec-Fetch-Site other than same-origin/none: browsers add these to every cross-site request;
//   - a Host that is not loopback: a DNS-rebinding page arrives with its own host name.
// curl and the agent's own tools send neither header, so the documented `curl -X POST 127.0.0.1:8403/buy` still works.
// When ADMIN_TOKEN is set, every request must also carry "authorization: Bearer <token>" (other users on the host).
import { timingSafeEqual } from "node:crypto";

export type AdminHeaders = { get(name: string): string | null | undefined };

export function adminRefusal(h: AdminHeaders, port: number, token?: string): string | undefined {
    const origin = h.get("origin");
    if (origin) return "browser requests are refused on the admin port";
    const site = h.get("sec-fetch-site");
    if (site && site !== "none" && site !== "same-origin") return "browser requests are refused on the admin port";
    const host = (h.get("host") ?? "").toLowerCase();
    if (![`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(host)) return "the admin port answers only to a loopback host";
    if (token) {
        const got = Buffer.from(String(h.get("authorization") ?? "")), want = Buffer.from(`Bearer ${token}`);
        if (got.length !== want.length || !timingSafeEqual(got, want)) return "missing or wrong admin token";
    }
    return undefined;
}
