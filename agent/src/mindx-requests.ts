// mindx-requests.ts: requests for <label>.mindx.eth, held until the holder of mindx.eth confirms them. New, 2026-12-14.
//
// A wallet signed in with login333 asks for a label. The request is pending. Only a session whose wallet the
// recognition rule `mindx-owner` finds holding mindx.eth (ENSv2, read at that moment) can confirm or decline it. A
// confirmed request is issued by that holder on Ethereum from the page (a resolver, then the registry's register); the
// server marks it issued only when the registry itself shows the requester as the owner. Nothing here signs or sends.
//   GET  /login333/mindx/requests              every request: label, wallet, status, times (public)
//   POST /login333/mindx/request    (Bearer)   {label, note?}         ask for a name for the signed-in wallet
//   POST /login333/mindx/withdraw   (Bearer)   {label}                the asker takes back a pending request
//   POST /login333/mindx/decide     (Bearer)   {label, decision}      holder of mindx.eth: "confirm" or "decline"
//   POST /login333/mindx/issued     (Bearer)   {label, tx}            holder: the name is on chain; checked before it is marked
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { getAddress, isHex, type Address } from "viem";

export type Status = "pending" | "confirmed" | "declined" | "withdrawn" | "issued";
export type Request = {
    label: string; owner: Address; note?: string; status: Status; at: string;
    decidedAt?: string; decidedBy?: Address; issuedAt?: string; tx?: string;
    history: { at: string; status: Status; by: Address; tx?: string }[];
};
export type RequestConfig = { parent: string; chainId: number; registry: Address; holderRule: string; openPerWallet: number; openTotal: number; noteMax: number; reserved: string[] };
export class Refused extends Error { constructor(public code: 400 | 401 | 403 | 404 | 409 | 429 | 503, m: string) { super(m); } }

const OPEN: Status[] = ["pending", "confirmed"];
export const validLabel = (l: string) => /^[a-z0-9-]{1,63}$/.test(l) && !l.startsWith("-") && !l.endsWith("-");
export const labelOf = (raw: unknown, parent: string) => { let v = String(raw ?? "").trim().toLowerCase(); if (v.endsWith("." + parent)) v = v.slice(0, -(parent.length + 1)); return v; };

export class RequestBook {
    private rows: Request[] = [];
    constructor(private path: string) { if (existsSync(path)) this.rows = (JSON.parse(readFileSync(path, "utf8")) as { requests: Request[] }).requests ?? []; }
    private save() { mkdirSync(dirname(this.path), { recursive: true }); const t = `${this.path}.tmp`; writeFileSync(t, JSON.stringify({ requests: this.rows }, null, 1)); renameSync(t, this.path); }
    list() { return this.rows.map((r) => ({ ...r })); }
    open(label: string) { return this.rows.find((r) => r.label === label && OPEN.includes(r.status)); }
    add(r: Omit<Request, "history">) { const row = { ...r, history: [{ at: r.at, status: r.status, by: r.owner }] }; this.rows.push(row); this.save(); return row; }
    move(row: Request, status: Status, by: Address, at: string, extra: Partial<Request> = {}) {
        Object.assign(row, extra, { status }); row.history.push({ at, status, by, ...(extra.tx ? { tx: extra.tx } : {}) }); this.save(); return row;
    }
}

type Session = (t: string | undefined | null) => { evm?: `0x${string}` } | null;
type Recognise = (evm: `0x${string}`) => Promise<{ recognized: { id: string }[] }>;
type App = { get: (p: string, h: (c: any) => any) => unknown; post: (p: string, h: (c: any) => any) => unknown };

/** The rules, apart from HTTP, so a test can drive them. ownerOf reads the registry: ZERO when free, null when unreadable
 *  (no registry yet, or the node is down), so a request can still be made before mindx.eth's registry exists. */
export function requests(cfg: RequestConfig, book: RequestBook, recognise: Recognise, ownerOf: (label: string) => Promise<Address | null>, now = () => new Date().toISOString()) {
    const ZERO = "0x0000000000000000000000000000000000000000";
    const reserved = new Set(cfg.reserved);
    const find = (raw: unknown) => {
        const l = labelOf(raw, cfg.parent);
        if (!validLabel(l)) throw new Refused(400, "Use 1 to 63 characters: a to z, 0 to 9 and hyphens, with no hyphen first or last.");
        return l;
    };
    const holder = async (me: `0x${string}`) => {
        let r; try { r = await recognise(me); } catch { throw new Refused(503, "Recognition could not be read. Try again."); }
        if (!r.recognized.some((h) => h.id === cfg.holderRule)) throw new Refused(403, `Only the holder of ${cfg.parent} can do this.`);
    };
    return {
        list: () => book.list(),
        async ask(me: `0x${string}`, raw: unknown, note?: unknown) {
            const l = find(raw), owner = getAddress(me), text = String(note ?? "").trim();
            if (reserved.has(l)) throw new Refused(409, `${l}.${cfg.parent} is reserved for mindX's own agents.`);
            if (text.length > cfg.noteMax) throw new Refused(400, `Keep the note under ${cfg.noteMax} characters.`);
            const there = book.open(l);
            if (there) throw new Refused(409, there.owner === owner ? `You have already asked for ${l}.${cfg.parent}.` : `${l}.${cfg.parent} has already been asked for.`);
            const all = book.list().filter((r) => OPEN.includes(r.status));
            if (all.filter((r) => r.owner === owner).length >= cfg.openPerWallet) throw new Refused(429, `A wallet can have ${cfg.openPerWallet} requests waiting at once.`);
            if (all.length >= cfg.openTotal) throw new Refused(429, "Too many requests are waiting. Try again later.");
            const held = await ownerOf(l);
            if (held && held !== ZERO) throw new Refused(409, `${l}.${cfg.parent} is taken, by ${held}.`);
            return book.add({ label: l, owner, ...(text ? { note: text } : {}), status: "pending", at: now() });
        },
        async withdraw(me: `0x${string}`, raw: unknown) {
            const l = find(raw), row = book.open(l);
            if (!row || row.owner !== getAddress(me)) throw new Refused(404, `You have no request waiting for ${l}.${cfg.parent}.`);
            if (row.status !== "pending") throw new Refused(409, "mindX has already confirmed it; it can no longer be withdrawn here.");
            return book.move(row, "withdrawn", getAddress(me), now());
        },
        async decide(me: `0x${string}`, raw: unknown, decision: unknown) {
            await holder(me);
            const l = find(raw), row = book.open(l);
            if (!row) throw new Refused(404, `No request is waiting for ${l}.${cfg.parent}.`);
            if (decision !== "confirm" && decision !== "decline") throw new Refused(400, 'The decision is "confirm" or "decline".');
            if (decision === "confirm" && row.status === "confirmed") return row;
            const at = now();
            return book.move(row, decision === "confirm" ? "confirmed" : "declined", getAddress(me), at, { decidedAt: at, decidedBy: getAddress(me) });
        },
        async issued(me: `0x${string}`, raw: unknown, tx: unknown) {
            await holder(me);
            const l = find(raw), row = book.open(l);
            if (!row || row.status !== "confirmed") throw new Refused(404, `No confirmed request for ${l}.${cfg.parent}.`);
            if (!isHex(tx) || String(tx).length !== 66) throw new Refused(400, "Give the transaction hash of the registration.");
            const held = await ownerOf(l);
            if (held === null) throw new Refused(503, "The registry could not be read. Try again.");
            if (held !== row.owner) throw new Refused(409, `The registry shows ${l}.${cfg.parent} held by ${held}, not by ${row.owner}.`);
            const at = now();
            return book.move(row, "issued", getAddress(me), at, { issuedAt: at, tx: String(tx) });
        },
    };
}

/** Mounts the routes on login333's app (so they share its CORS and its sessions). */
export function mountRequests(login: { app: App; session: Session }, rules: ReturnType<typeof requests>) {
    const body = async (c: any) => { const t = await c.req.text(); if (t.length > 4096) throw new Refused(400, "Request too large."); try { return JSON.parse(t || "{}"); } catch { throw new Refused(400, "The request body is not JSON."); } };
    const who = (c: any) => {
        const s = login.session(c.req.header("authorization"));
        if (!s) throw new Refused(401, "Sign in first.");
        if (!s.evm) throw new Refused(403, "This sign-in has no Ethereum address.");
        return s.evm;
    };
    const run = (f: (c: any) => Promise<unknown>) => async (c: any) => {
        try { return c.json({ request: await f(c) }); }
        catch (e: any) { return e instanceof Refused ? c.json({ error: e.message }, e.code) : c.json({ error: "Something went wrong here. Nothing was changed." }, 500); }
    };
    login.app.get("/mindx/requests", (c: any) => c.json({ requests: rules.list().map(({ history, ...r }) => r) }));
    login.app.post("/mindx/request", run(async (c) => { const me = who(c), b = await body(c); return rules.ask(me, b.label, b.note); }));
    login.app.post("/mindx/withdraw", run(async (c) => { const me = who(c), b = await body(c); return rules.withdraw(me, b.label); }));
    login.app.post("/mindx/decide", run(async (c) => { const me = who(c), b = await body(c); return rules.decide(me, b.label, b.decision); }));
    login.app.post("/mindx/issued", run(async (c) => { const me = who(c), b = await body(c); return rules.issued(me, b.label, b.tx); }));
}
