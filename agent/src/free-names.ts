// free-names.ts: the free tier of the name desk. Free subnames are not on chain: this gateway holds them and answers
// lookups that the FreeNames resolver contract sends here (ERC-3668, CCIP-Read), signing each answer.
//
// Free names can be edited and removed by the desk. A paid name is registered on chain with its own resolver and
// never reaches this gateway.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { decodeAbiParameters, decodeFunctionData, encodeAbiParameters, encodePacked, getAddress, isAddress, keccak256, namehash, parseAbi, serializeSignature, toHex, type Hex } from "viem";
import { sign } from "viem/accounts";

export type FreeRecord = { owner: string; addresses: Record<string, string>; texts: Record<string, string>; hedera?: string; created: string; edited?: string };
export type FreeConfig = { enabled: boolean; parent: string; chainId: number; resolver: string; minLength: number; reserved?: string[]; ttl?: number };
export class FreeRefused extends Error { constructor(public code: "label" | "reserved" | "taken" | "owner" | "missing", m: string) { super(m); } }

const ABI = parseAbi([
    "function resolve(bytes name, bytes data) view returns (bytes)",
    "function addr(bytes32 node) view returns (address)",
    "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
    "function text(bytes32 node, string key) view returns (string)",
]);

/// The rule of the free tier, the same one the contract enforces: at least minLength characters, a-z and 0-9 only.
export const freeLabel = (raw: string, cfg: FreeConfig): string => {
    const l = String(raw ?? "").trim().toLowerCase();
    if (!/^[a-z0-9]+$/.test(l)) throw new FreeRefused("label", "a free name has letters a-z and digits 0-9 only");
    if (l.length < cfg.minLength) throw new FreeRefused("label", `a free name has at least ${cfg.minLength} characters; shorter names are paid`);
    if (l.length > 63) throw new FreeRefused("label", "a name has at most 63 characters");
    if ((cfg.reserved ?? []).includes(l)) throw new FreeRefused("reserved", `${l} is reserved`);
    return l;
};

export class FreeBook {
    private names: Record<string, FreeRecord> = {};
    constructor(private path: string) { if (existsSync(path)) this.names = JSON.parse(readFileSync(path, "utf8")); }
    private save() { mkdirSync(dirname(this.path), { recursive: true }); const t = `${this.path}.tmp`; writeFileSync(t, JSON.stringify(this.names, null, 2)); renameSync(t, this.path); }
    get(label: string): FreeRecord | undefined { return this.names[label]; }
    list() { return Object.entries(this.names).map(([label, r]) => ({ label, ...r })); }
    claim(label: string, owner: string, now: string): FreeRecord {
        if (this.names[label]) throw new FreeRefused("taken", `${label} is taken`);
        if (!isAddress(owner, { strict: true })) throw new FreeRefused("owner", "the owner is not a valid address (check its checksum)");
        const o = getAddress(owner);
        this.names[label] = { owner: o, addresses: { "60": o }, texts: {}, created: now };
        this.save(); return this.names[label];
    }
    edit(label: string, patch: Partial<Pick<FreeRecord, "owner" | "addresses" | "texts" | "hedera">>, now: string): FreeRecord {
        const r = this.names[label]; if (!r) throw new FreeRefused("missing", `${label} is not a free name here`);
        if (patch.owner) { if (!isAddress(patch.owner, { strict: true })) throw new FreeRefused("owner", "the owner is not a valid address"); r.owner = getAddress(patch.owner); }
        if (patch.addresses) r.addresses = { ...r.addresses, ...patch.addresses };
        if (patch.texts) r.texts = { ...r.texts, ...patch.texts };
        if (patch.hedera !== undefined) r.hedera = patch.hedera || undefined;
        r.edited = now; this.save(); return r;
    }
    remove(label: string) { if (!this.names[label]) throw new FreeRefused("missing", `${label} is not a free name here`); delete this.names[label]; this.save(); }
}

const dnsLabels = (name: Hex): string[] => {
    const b = Buffer.from(name.slice(2), "hex"); const out: string[] = [];
    for (let i = 0; i < b.length && b[i] !== 0;) { const n = b[i]; out.push(b.subarray(i + 1, i + 1 + n).toString("utf8")); i += 1 + n; }
    return out;
};

export type FreeDeps = {
    cfg: FreeConfig; book: FreeBook; signerKey: Hex; now?: () => number;
    /// The EVM address of a Hedera account id, read from Hedera; undefined when it has none or cannot be read.
    hederaAddress?: (accountId: string) => Promise<string | undefined>;
    /// True when the label is registered or reserved on chain, where the free tier must not answer for it.
    onChain?: (label: string) => Promise<boolean>;
    adminToken?: string;
};

/// The answer to one lookup: abi.encode(result, expires, signature), as FreeNames.answer expects.
export const answerLookup = async (d: FreeDeps, sender: string, callData: Hex): Promise<Hex> => {
    if (getAddress(sender) !== getAddress(d.cfg.resolver)) throw new FreeRefused("missing", "this gateway answers for one resolver only");
    const outer = decodeFunctionData({ abi: ABI, data: callData });
    if (outer.functionName !== "resolve") throw new FreeRefused("missing", "not a resolve request");
    const [name, data] = outer.args as unknown as [Hex, Hex];
    const labels = dnsLabels(name); const label = labels[0] ?? "";
    const full = labels.join(".");
    let rec = labels.slice(1).join(".") === d.cfg.parent && /^[a-z0-9]+$/.test(label) && label.length >= d.cfg.minLength ? d.book.get(label) : undefined;
    const inner = decodeFunctionData({ abi: ABI, data });
    const args = (inner.args ?? []) as unknown as any[];
    if (rec && args[0] !== namehash(full)) rec = undefined;
    let result: Hex;
    if (inner.functionName === "text") {
        result = encodeAbiParameters([{ type: "string" }], [rec?.texts[args[1] as string] ?? ""]);
    } else {
        const coin = args.length === 2 ? String(args[1]) : "60";
        let a = rec?.addresses[coin];
        // A name tied to a Hedera account answers with the address Hedera reports for it now.
        if (rec?.hedera && d.hederaAddress && (coin === "60" || coin === String(0x80000000 + 296) || coin === String(0x80000000 + 295))) a = (await d.hederaAddress(rec.hedera)) ?? a;
        result = args.length === 2
            ? encodeAbiParameters([{ type: "bytes" }], [(a ?? "0x") as Hex])
            : encodeAbiParameters([{ type: "address" }], [(a ?? "0x0000000000000000000000000000000000000000") as Hex]);
    }
    const expires = BigInt(Math.floor((d.now?.() ?? Date.now()) / 1000) + (d.cfg.ttl ?? 300));
    const hash = keccak256(encodePacked(["bytes2", "address", "uint256", "uint64", "bytes32", "bytes32"],
        ["0x1900", getAddress(d.cfg.resolver), BigInt(d.cfg.chainId), expires, keccak256(callData), keccak256(result)]));
    const sig = serializeSignature(await sign({ hash, privateKey: d.signerKey }));
    return encodeAbiParameters([{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }], [result, expires, sig]);
};

export const hederaMirror = (base: string) => {
    const cache = new Map<string, { at: number; v?: string }>();
    return async (id: string): Promise<string | undefined> => {
        if (!/^0\.0\.\d+$/.test(id)) return undefined;
        const hit = cache.get(id); if (hit && Date.now() - hit.at < 60_000) return hit.v;
        try {
            const r = await fetch(`${base}/api/v1/accounts/${id}`); const j: any = r.ok ? await r.json() : {};
            const v = isAddress(j.evm_address ?? "") ? getAddress(j.evm_address) : undefined;
            cache.set(id, { at: Date.now(), v }); return v;
        } catch { return hit?.v; }
    };
};

export const freeNamesApp = (d: FreeDeps) => {
    const app = new Hono();
    const iso = () => new Date(d.now?.() ?? Date.now()).toISOString();
    const refuse = (c: any, e: unknown) => e instanceof FreeRefused
        ? c.json({ error: e.message, code: e.code }, e.code === "taken" ? 409 : e.code === "missing" ? 404 : 400)
        : c.json({ error: (e as Error).message }, 500);
    const admin = (c: any) => !!d.adminToken && c.req.header("authorization") === `Bearer ${d.adminToken}`;
    app.use("*", cors({ origin: "*", allowHeaders: ["content-type", "authorization"] }));
    const lookup = async (c: any, sender: string, data: string) => {
        try { return c.json({ data: await answerLookup(d, sender, data as Hex) }); }
        catch (e) { return c.json({ message: (e as Error).message }, 400); }
    };
    app.get("/ccip/:sender/:data", (c) => lookup(c, c.req.param("sender"), c.req.param("data").replace(/\.json$/, "")));
    app.post("/ccip", async (c) => { const b = await c.req.json().catch(() => ({})); return lookup(c, String(b.sender ?? ""), String(b.data ?? "")); });
    app.get("/names/free", (c) => c.json({ parent: d.cfg.parent, minLength: d.cfg.minLength, price: "free",
        terms: "A free name is kept by the desk, not on chain. The desk can edit or remove it. A paid name is registered on chain to its owner and cannot be taken back.",
        count: d.book.list().length }));
    app.get("/names/free/:label", (c) => { const r = d.book.get(c.req.param("label").toLowerCase()); return r ? c.json({ name: `${c.req.param("label").toLowerCase()}.${d.cfg.parent}`, ...r }) : c.json({ error: "not a free name here" }, 404); });
    app.post("/names/free/claim", async (c) => {
        try {
            const b = await c.req.json().catch(() => ({}));
            const label = freeLabel(b.label, d.cfg);
            if (d.onChain && await d.onChain(label)) throw new FreeRefused("taken", `${label}.${d.cfg.parent} is registered on chain`);
            return c.json({ name: `${label}.${d.cfg.parent}`, tier: "free", ...d.book.claim(label, String(b.owner ?? ""), iso()) }, 201);
        } catch (e) { return refuse(c, e); }
    });
    app.put("/names/free/:label", async (c) => {
        if (!admin(c)) return c.json({ error: "only the desk edits a free name" }, 401);
        try { return c.json(d.book.edit(c.req.param("label").toLowerCase(), await c.req.json().catch(() => ({})), iso())); } catch (e) { return refuse(c, e); }
    });
    app.delete("/names/free/:label", (c) => {
        if (!admin(c)) return c.json({ error: "only the desk removes a free name" }, 401);
        try { d.book.remove(c.req.param("label").toLowerCase()); return c.json({ removed: `${c.req.param("label").toLowerCase()}.${d.cfg.parent}` }); } catch (e) { return refuse(c, e); }
    });
    return app;
};
export { toHex };
