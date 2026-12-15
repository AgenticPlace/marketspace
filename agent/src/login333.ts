// login333.ts: wallet sign-in for AgenticPlace, ported from BANKON's login333 (~/login333 server/core.mjs, MIT,
// the estate's own login). New work here, 2026-12-03: in TypeScript, as a Hono sub-app, with a recognition hook that
// turns holdings into a rung, and login333's family design kept: the core is chain-agnostic, and each chain row
// (CAIP-2 id) names a module in src/login333-modules/ (evm for every eip155 chain; hedera for native 0.0.N accounts).
// The chains signed in on are the ones AgenticPlace services (login333-chains.json); expanding is a row, or a module.
//
// The login333 fundamentals, kept as they are:
//   - the SERVER writes and keeps the message (EIP-4361 / CAIP-122 shape). The client sends back only the nonce and
//     the signature, so the text it signed cannot be swapped;
//   - nonces are single-use (deleted on the first verify, right or wrong) and expire in 10 minutes;
//   - sessions are stateless HMAC-SHA256 tokens whose subject is a CAIP-10 account (eip155:296:0x…, hedera:testnet:0.0.N);
//   - how a signature is checked is the module's business (EVM: EOA locally, ERC-1271/6492 over RPC; Hedera: the
//     account's key from the mirror node);
//   - signing costs nothing and moves nothing.
//
//   GET  /health                         { ok, service, chains, modules }
//   GET  /chains                         the chains signed in on: [{ id, name, module, testnet }]
//   GET  /challenge?chain=<id>&address=  { nonce, message, chain, address, expires }
//   POST /verify { nonce, signature }    { ok, token, sub, chain, address, mode, exp, recognition? }
//   GET  /session    (Bearer)            { sub, chain, address, exp }
//   GET  /recognize  (Bearer) [?name=]   what the signed-in wallet is recognised as (holdings → rung), see recognition.ts
import crypto from "node:crypto";
import { Hono } from "hono";
import { MODULES, type ChainRow, type LoginModule } from "./login333-modules/index.js";

export type { ChainRow } from "./login333-modules/index.js";
export type Session = { sub: string; chain: string; address: string; exp: number };
export type Recognizer = (evmAddress: `0x${string}`, names?: string[]) => Promise<unknown>; // names: what the caller says it holds, checked on the chain
export type Login333Options = {
    domain: string; // the host the wallet shows; must be the page's real host or wallets warn
    uri?: string;
    statement?: string;
    secret?: string; // set it, or sessions end at restart
    chains: ChainRow[];
    modules?: Record<string, LoginModule>; // defaults to MODULES (evm, hedera)
    origins?: string[]; // cross-origin pages allowed to call (the static site)
    nonceMinutes?: number;
    sessionHours?: number;
    recognize?: Recognizer; // holdings are read for the account's EVM address (a Hedera account's alias or long-zero address)
    now?: () => number; // tests
};

const err = (code: number, message: string) => Object.assign(new Error(message), { code });

export function createLogin333(o: Login333Options) {
    const now = o.now ?? Date.now;
    const defaultUri = o.uri ?? `https://${o.domain}`;
    const statement = o.statement ?? "AgenticPlace invites you to sign. Your signature shows this wallet is yours; it is free, sends no transaction and approves no spending.";
    const secret = o.secret ? Buffer.from(o.secret) : crypto.randomBytes(32);
    const nonceTtl = (o.nonceMinutes ?? 10) * 60e3, sessionTtl = (o.sessionHours ?? 12) * 3600e3;
    const modules = o.modules ?? MODULES;
    for (const c of o.chains) if (!modules[c.module]) throw new Error(`chain ${c.id} names module "${c.module}", which this server does not have`);
    const chains = new Map(o.chains.map((c) => [c.id, c]));
    const nonces = new Map<string, { chain: string; address: string; message: string; exp: number }>();
    const sweep = () => { const t = now(); for (const [k, v] of nonces) if (v.exp < t) nonces.delete(k); };
    // a bare number is shorthand for an EVM chain: "11155111" → "eip155:11155111"
    const findChain = (q: string | null | undefined) => { const k = String(q ?? "").trim(); return chains.get(/^\d+$/.test(k) ? `eip155:${k}` : k); };

    // Local development: when this server's own domain is a loopback host, a page on any loopback port may call it,
    // and the message names that page's host, so the wallet shows the address the user is really on.
    const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/;
    const devLocal = LOOPBACK.test(`http://${o.domain}`);
    const localPage = (origin: string | undefined | null) => (devLocal && origin && LOOPBACK.test(origin) ? origin : null);

    function message(chain: ChainRow, m: LoginModule, address: string, nonce: string, issued: Date, exp: Date, page?: string | null): string {
        const domain = page ? page.replace(/^https?:\/\//, "") : o.domain, uri = page ?? defaultUri;
        return `${domain} wants you to sign in with your ${m.accountKind} account:\n${address}\n\n${statement}\n\n` +
            `URI: ${uri}\nVersion: 1\nChain ID: ${m.chainLine(chain)}\nNonce: ${nonce}\nIssued At: ${issued.toISOString()}\nExpiration Time: ${exp.toISOString()}`;
    }
    function challenge(chainQ: string | null | undefined, addressQ: string | null | undefined, origin?: string | null) {
        sweep();
        const chain = findChain(chainQ);
        if (!chain) throw err(404, `Unknown chain: ${chainQ}. Signed in on: ${[...chains.keys()].join(", ")}`);
        const m = modules[chain.module]!;
        const address = m.normalize(String(addressQ ?? ""), chain);
        if (!address) throw err(400, `That is not a ${chain.name} address.`);
        const nonce = crypto.randomBytes(12).toString("base64url");
        const issued = new Date(now()), exp = new Date(issued.getTime() + nonceTtl);
        const msg = message(chain, m, address, nonce, issued, exp, localPage(origin));
        nonces.set(nonce, { chain: chain.id, address, message: msg, exp: exp.getTime() });
        return { nonce, message: msg, chain: { id: chain.id, name: chain.name, module: chain.module }, address, expires: exp.toISOString() };
    }
    async function verify(body: { nonce?: unknown; signature?: unknown }) {
        const nonce = String(body?.nonce ?? ""), signature = String(body?.signature ?? "").trim();
        const n = nonces.get(nonce);
        nonces.delete(nonce); // one use, right or wrong
        if (!n || n.exp < now()) throw err(400, "This sign-in request was already used or has expired. Start again.");
        if (!signature || signature.length > 4096) throw err(400, "No usable signature.");
        const chain = chains.get(n.chain)!;
        const r = await modules[chain.module]!.verify({ chain, address: n.address, message: n.message, signature });
        if (!r.ok) throw err(401, `The signature was not accepted: ${r.reason}.`);
        const sub = `${n.chain}:${n.address}`, exp = now() + sessionTtl;
        const out: Record<string, unknown> = { ok: true, token: mint({ sub, exp, evm: r.evm }), sub, chain: n.chain, address: n.address, mode: r.mode, exp };
        if (r.evm && r.evm !== n.address) out.evm = r.evm;
        if (o.recognize && r.evm) out.recognition = await o.recognize(r.evm).catch((e) => ({ error: String(e?.message ?? e) }));
        return out;
    }
    function mint(p: { sub: string; exp: number; evm?: string }): string {
        const b = Buffer.from(JSON.stringify(p)).toString("base64url");
        return `${b}.${crypto.createHmac("sha256", secret).update(b).digest("base64url")}`;
    }
    function session(token: string | undefined | null): (Session & { evm?: `0x${string}` }) | null {
        const [b, s] = String(token ?? "").replace(/^Bearer\s+/i, "").split(".");
        if (!b || !s) return null;
        const want = crypto.createHmac("sha256", secret).update(b).digest("base64url");
        if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
        try {
            const p = JSON.parse(Buffer.from(b, "base64url").toString()) as { sub: string; exp: number; evm?: `0x${string}` };
            if (!(p.exp > now())) return null;
            const i = p.sub.lastIndexOf(":");
            return { sub: p.sub, chain: p.sub.slice(0, i), address: p.sub.slice(i + 1), exp: p.exp, ...(p.evm ? { evm: p.evm } : {}) };
        } catch { return null; }
    }

    const app = new Hono();
    const origins = o.origins ?? [];
    app.use("*", async (c, next) => {
        const origin = c.req.header("origin");
        if (origin && (origins.includes("*") || origins.includes(origin) || localPage(origin))) {
            c.header("Access-Control-Allow-Origin", origin); c.header("Vary", "Origin");
            c.header("Access-Control-Allow-Headers", "content-type, authorization"); c.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
        }
        c.header("Cache-Control", "no-store");
        if (c.req.method === "OPTIONS") return c.body(null, 204);
        await next();
    });
    const fail = (c: any, e: any) => c.json({ error: e?.message ?? String(e) }, e?.code ?? 500);
    const listed = () => [...chains.values()].map((x) => ({ id: x.id, name: x.name, module: x.module, testnet: !!x.testnet }));
    app.get("/health", (c) => c.json({ ok: true, service: "login333", chains: listed(), modules: Object.keys(modules) }));
    app.get("/chains", (c) => c.json(listed()));
    app.get("/challenge", (c) => { try { return c.json(challenge(c.req.query("chain"), c.req.query("address"), c.req.header("origin"))); } catch (e) { return fail(c, e); } });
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
        if (!o.recognize || !s.evm) return c.json({ address: s.address, recognized: [] });
        try { return c.json(await o.recognize(s.evm, (c.req.queries("name") ?? []).filter((n) => n.length <= 255).slice(0, 3))); } catch (e) { return fail(c, e); }
    });
    return { app, challenge, verify, session, chains: listed };
}
