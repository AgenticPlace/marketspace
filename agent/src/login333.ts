// login333.ts: wallet sign-in for AgenticPlace, ported from BANKON's login333 (~/login333 server/core.mjs, MIT,
// the estate's own login). New work here, 2026-12-03: the EVM family only (Ethereum, Sepolia, Base, Hedera EVM),
// in TypeScript, as a Hono sub-app, with a recognition hook that turns holdings into a rung.
//
// The login333 fundamentals, kept as they are:
//   - the SERVER writes and keeps the message (EIP-4361 / CAIP-122 shape). The client sends back only the nonce and
//     the signature, so the text it signed cannot be swapped;
//   - nonces are single-use (deleted on the first verify, right or wrong) and expire in 10 minutes;
//   - sessions are stateless HMAC-SHA256 tokens whose subject is a CAIP-10 account (eip155:<chainId>:<address>);
//   - EOAs are recovered locally; smart-contract wallets (ERC-1271 / ERC-6492) are checked over the chain's RPC;
//   - signing costs nothing and moves nothing.
//
//   GET  /health                         { ok, service, chains }
//   GET  /challenge?chain=<id>&address=  { nonce, message, chain, address, expires }
//   POST /verify { nonce, signature }    { ok, token, sub, chain, address, mode, exp, recognition? }
//   GET  /session    (Bearer)            { sub, chain, address, exp }
//   GET  /recognize  (Bearer)            what the signed-in wallet is recognised as (holdings → rung), see recognition.ts
import crypto from "node:crypto";
import { Hono } from "hono";
import { createPublicClient, getAddress, http, isAddress, recoverMessageAddress, type Hex } from "viem";

export type ChainRow = { id: number; name: string; rpc: string };
export type Session = { sub: string; chain: string; address: `0x${string}`; exp: number };
export type Recognizer = (address: `0x${string}`) => Promise<unknown>;
export type Login333Options = {
    domain: string; // the host the wallet shows; must be the page's real host or wallets warn
    uri?: string;
    statement?: string;
    secret?: string; // set it, or sessions end at restart
    chains: ChainRow[];
    origins?: string[]; // cross-origin pages allowed to call (the static site)
    nonceMinutes?: number;
    sessionHours?: number;
    recognize?: Recognizer;
    now?: () => number; // tests
};

const err = (code: number, message: string) => Object.assign(new Error(message), { code });

export function createLogin333(o: Login333Options) {
    const now = o.now ?? Date.now;
    const uri = o.uri ?? `https://${o.domain}`;
    const statement = o.statement ?? "Sign in to AgenticPlace. This proves you hold this wallet. It costs nothing and moves nothing.";
    const secret = o.secret ? Buffer.from(o.secret) : crypto.randomBytes(32);
    const nonceTtl = (o.nonceMinutes ?? 10) * 60e3, sessionTtl = (o.sessionHours ?? 12) * 3600e3;
    const chains = new Map(o.chains.map((c) => [c.id, c]));
    const nonces = new Map<string, { chain: number; address: `0x${string}`; message: string; exp: number }>();
    const sweep = () => { const t = now(); for (const [k, v] of nonces) if (v.exp < t) nonces.delete(k); };

    function message(chain: ChainRow, address: string, nonce: string, issued: Date, exp: Date): string {
        return `${o.domain} wants you to sign in with your Ethereum account:\n${address}\n\n${statement}\n\n` +
            `URI: ${uri}\nVersion: 1\nChain ID: ${chain.id}\nNonce: ${nonce}\nIssued At: ${issued.toISOString()}\nExpiration Time: ${exp.toISOString()}`;
    }
    function challenge(chainQ: string | null | undefined, addressQ: string | null | undefined) {
        sweep();
        const id = Number(String(chainQ ?? "").replace(/^eip155:/, ""));
        const chain = chains.get(id);
        if (!chain) throw err(404, `Unknown chain: ${chainQ}. Known: ${[...chains.keys()].join(", ")}`);
        if (!addressQ || !isAddress(addressQ, { strict: false })) throw err(400, `That is not an EVM address.`);
        const address = getAddress(addressQ);
        const nonce = crypto.randomBytes(12).toString("base64url");
        const issued = new Date(now()), exp = new Date(issued.getTime() + nonceTtl);
        const msg = message(chain, address, nonce, issued, exp);
        nonces.set(nonce, { chain: chain.id, address, message: msg, exp: exp.getTime() });
        return { nonce, message: msg, chain: { id: `eip155:${chain.id}`, name: chain.name }, address, expires: exp.toISOString() };
    }
    async function verify(body: { nonce?: unknown; signature?: unknown }) {
        const nonce = String(body?.nonce ?? ""), signature = String(body?.signature ?? "").trim() as Hex;
        const n = nonces.get(nonce);
        nonces.delete(nonce); // one use, right or wrong
        if (!n || n.exp < now()) throw err(400, "This sign-in request was already used or has expired. Start again.");
        if (!/^0x[0-9a-fA-F]+$/.test(signature)) throw err(400, "The signature is not hex.");
        let mode = "";
        try { if (getAddress(await recoverMessageAddress({ message: n.message, signature })) === n.address) mode = "eoa"; } catch { /* not a 65-byte EOA signature */ }
        if (!mode) {
            const chain = chains.get(n.chain)!;
            const pub = createPublicClient({ transport: http(chain.rpc, { timeout: 10_000 }) });
            const ok = await pub.verifyMessage({ address: n.address, message: n.message, signature }).catch(() => false);
            if (ok) mode = "contract"; // ERC-1271, or ERC-6492 for a wallet not deployed yet
        }
        if (!mode) throw err(401, "The signature was not accepted for this address.");
        const sub = `eip155:${n.chain}:${n.address}`, exp = now() + sessionTtl;
        const out: Record<string, unknown> = { ok: true, token: mint({ sub, exp }), sub, chain: `eip155:${n.chain}`, address: n.address, mode, exp };
        if (o.recognize) out.recognition = await o.recognize(n.address).catch((e) => ({ error: String(e?.message ?? e) }));
        return out;
    }
    function mint(p: { sub: string; exp: number }): string {
        const b = Buffer.from(JSON.stringify(p)).toString("base64url");
        return `${b}.${crypto.createHmac("sha256", secret).update(b).digest("base64url")}`;
    }
    function session(token: string | undefined | null): Session | null {
        const [b, s] = String(token ?? "").replace(/^Bearer\s+/i, "").split(".");
        if (!b || !s) return null;
        const want = crypto.createHmac("sha256", secret).update(b).digest("base64url");
        if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
        try {
            const p = JSON.parse(Buffer.from(b, "base64url").toString()) as { sub: string; exp: number };
            if (!(p.exp > now())) return null;
            const i = p.sub.lastIndexOf(":");
            return { sub: p.sub, chain: p.sub.slice(0, i), address: p.sub.slice(i + 1) as `0x${string}`, exp: p.exp };
        } catch { return null; }
    }

    const app = new Hono();
    const origins = o.origins ?? [];
    app.use("*", async (c, next) => {
        const origin = c.req.header("origin");
        if (origin && (origins.includes("*") || origins.includes(origin))) {
            c.header("Access-Control-Allow-Origin", origin); c.header("Vary", "Origin");
            c.header("Access-Control-Allow-Headers", "content-type, authorization"); c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        }
        c.header("Cache-Control", "no-store");
        if (c.req.method === "OPTIONS") return c.body(null, 204);
        await next();
    });
    const fail = (c: any, e: any) => c.json({ error: e?.message ?? String(e) }, e?.code ?? 500);
    app.get("/health", (c) => c.json({ ok: true, service: "login333", chains: [...chains.values()].map((x) => ({ id: `eip155:${x.id}`, name: x.name })) }));
    app.get("/challenge", (c) => { try { return c.json(challenge(c.req.query("chain"), c.req.query("address"))); } catch (e) { return fail(c, e); } });
    app.post("/verify", async (c) => {
        const text = await c.req.text();
        if (text.length > 16384) return c.json({ error: "Request too large." }, 413);
        let body: any; try { body = JSON.parse(text || "{}"); } catch { return c.json({ error: "The request body is not JSON." }, 400); }
        try { return c.json(await verify(body)); } catch (e) { return fail(c, e); }
    });
    app.get("/session", (c) => { const s = session(c.req.header("authorization")); return s ? c.json(s) : c.json({ error: "Not signed in." }, 401); });
    app.get("/recognize", async (c) => {
        const s = session(c.req.header("authorization"));
        if (!s) return c.json({ error: "Sign in first." }, 401);
        if (!o.recognize) return c.json({ address: s.address, recognized: [] });
        try { return c.json(await o.recognize(s.address)); } catch (e) { return fail(c, e); }
    });
    return { app, challenge, verify, session };
}
