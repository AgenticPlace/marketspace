// ens.ts: what an ENS name says about an agent, read live and checked, so the agent never needs a counterparty's
// address, endpoint or registry id written into its own files. Every read is one eth_call to the ENS Universal
// Resolver on the chain the name's records are on (ENSv2 on Sepolia or mainnet); nothing is signed or sent.
//
//   profile(name)       ENSIP-26 agent-context and agent-endpoint[mcp|a2a|web], the address records, the ENSIP-28
//                       accounts with each consent proof checked, the ENSIP-31 payment preference
//   accounts(name)      ENSIP-28: accounts-chains, accounts[<chain>], accounts[<chain>][<account>]; a proof is checked
//                       by ERC-1271 on the account's own chain when the account has code, by ecrecover otherwise
//   registration(...)   ENSIP-25 in both directions: the name carries agent-registration[<ERC-7930 registry>][<id>],
//                       and the ERC-8004 entry's registration file names the same ENS name
//   fromRegistry(...)   the ENSIP-25 flow as the spec writes it: start at a registry entry, take the ENS name it
//                       claims, and accept it only if the name attests the entry
//   payee(name, want)   where to pay the name on a chain: its address record for that chain (ENSIP-11 coin type, then
//                       the ENSIP-19 default EVM address), and whether its payment preference lists the asset
//
// Rules taken from the specifications (mirrored under ~/ethglobal-refs/src/ensdomains_ensips/ensips):
//   - ENSIP-28: a proof is refused when expiresAt is zero, has passed, or is more than two years ahead, or when the
//     signature is empty. A verified owned account is not a payment address: payee() never returns one for that
//     reason alone, it only reports whether the address it found is also a verified owned account.
//   - ENSIP-31: a record with one malformed entry is ignored whole. The list is not exclusive: an asset that is not
//     listed may still be accepted, so payee() reports `listed: false` instead of refusing.
//   - ENSIP-19: the Ethereum address record (coin type 60) is not a default for other chains and is not used as one.
import {
    decodeAbiParameters, encodeFunctionData, getAddress, hashTypedData, isAddressEqual, namehash, parseAbi, recoverAddress, toHex,
    type Address, type Hex,
} from "viem";
import { normalize, packetToBytes } from "viem/ens";

export type CallResult = { ok: Hex } | { revert: Hex | null; message: string };
/** The two reads this module needs. `call` returns revert data instead of throwing; it throws only when no node answers. */
export type EnsIo = {
    call(chainId: number, to: Address, data: Hex): Promise<CallResult>;
    code(chainId: number, address: Address): Promise<Hex>;
};
export type EnsConfig = {
    /** The chain the name's records are on; it is also the chainId of the ENSIP-28 consent domain. */
    chainId: number;
    universalResolver: Address;
    /** JSON-RPC URL per chain id: the ENS chain itself, and every chain an account or a registry is on. */
    rpcs: Record<string, string>;
};

export class EnsNotRegistered extends Error {
    constructor(public readonly ensName: string) { super(`${ensName} is not registered: the Universal Resolver finds no resolver for it`); }
}

const UR_ABI = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes result, address resolver)"]);
const RESOLVER_ABI = parseAbi([
    "function addr(bytes32 node, uint256 coinType) view returns (bytes)",
    "function text(bytes32 node, string key) view returns (string)",
    "function data(bytes32 node, string key) view returns (bytes)",
]);
const ERC1271_ABI = parseAbi(["function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)"]);
const ERC721_ABI = parseAbi(["function ownerOf(uint256 id) view returns (address)", "function tokenURI(uint256 id) view returns (string)"]);
const RESOLVER_NOT_FOUND = "0x77209fe8";     // UniversalResolverV2 ResolverNotFound(bytes)
const UNSUPPORTED_PROFILE = "0x7b1c461b";    // UniversalResolverV2 UnsupportedResolverProfile(bytes4)
const ERC1271_MAGIC = "0x1626ba7e";
const TWO_YEARS = 63072000;
export const DEFAULT_EVM_COIN_TYPE = 0x80000000n;

/** ENSIP-11: the coin type of an EVM chain. Ethereum mainnet keeps 60 (ENSIP-9). */
export function coinTypeOf(chainId: number): bigint {
    if (!Number.isInteger(chainId) || chainId <= 0 || chainId >= 0x80000000) throw new Error(`not an EVM chain id: ${chainId}`);
    return chainId === 1 ? 60n : DEFAULT_EVM_COIN_TYPE | BigInt(chainId);
}

/** ERC-7930 version 1 for an EVM chain: an address on it, or the chain alone (its native asset in ENSIP-31). */
export function erc7930(chainId: number, address?: Address | null): Hex {
    let ref = chainId.toString(16); if (ref.length % 2) ref = `0${ref}`;
    const head = `0x00010000${(ref.length / 2).toString(16).padStart(2, "0")}${ref}`;
    return (address ? `${head}14${getAddress(address).slice(2).toLowerCase()}` : `${head}00`) as Hex;
}

export type InteropEntry = { chainType: Hex; chainId: number | null; chainRef: Hex; address: Hex | null; raw: Hex };
/** Parses concatenated ERC-7930 version 1 entries to the end of the value. Returns null when any entry is malformed. */
export function parseErc7930List(value: Hex): InteropEntry[] | null {
    const h = value.slice(2); const out: InteropEntry[] = [];
    if (h.length % 2) return null;
    let i = 0;
    const take = (bytes: number): string | null => { if (i + bytes * 2 > h.length) return null; const s = h.slice(i, i + bytes * 2); i += bytes * 2; return s; };
    while (i < h.length) {
        const start = i;
        const version = take(2), chainType = take(2), refLen = take(1);
        if (version !== "0001" || chainType === null || refLen === null) return null;
        const ref = take(parseInt(refLen, 16)), addrLen = take(1);
        if (ref === null || addrLen === null) return null;
        const addr = take(parseInt(addrLen, 16));
        if (addr === null || (ref.length === 0 && addr.length === 0)) return null;
        const evm = chainType === "0000";
        if (evm && (ref.length === 0 || ref.length > 14 || (addr.length !== 0 && addr.length !== 40))) return null;
        out.push({ chainType: `0x${chainType}`, chainId: evm ? Number(BigInt(`0x${ref}`)) : null, chainRef: `0x${ref}`, address: addr.length ? `0x${addr}` : null, raw: `0x${h.slice(start, i)}` });
    }
    return out;
}

export type OwnedAccount = { chainId: number; address: Address; expiresAt: number | null; verified: boolean; how: string };
export type PaymentPreference = { raw: Hex | null; entries: InteropEntry[]; malformed: boolean };
export type RegistrationCheck = {
    chainId: number; registry: Address; agentId: string; key: string;
    /** The name's side: the ENSIP-25 text record is present and non-empty. */
    nameAttests: boolean;
    /** The registry's side: the entry's registration file lists this name as its ENS service. null when it could not be read on chain. */
    registryNamesIt: boolean | null;
    registryOwner: Address | null; note?: string;
};
export type Profile = {
    name: string; node: Hex; chainId: number; resolver: Address | null;
    address: Address | null; context: string | null; endpoints: Record<string, string>;
    accounts: OwnedAccount[]; paymentPreference: PaymentPreference; registrations: RegistrationCheck[];
};
export type Payee = {
    name: string; chainId: number; address: Address; coinType: string; basis: "chain address record" | "default EVM address record";
    asset: Hex; listed: boolean; preferenceRank: number | null; ownedAccountVerified: boolean;
};

/** JSON-RPC over fetch, one request per call. */
export function httpIo(rpcs: Record<string, string>, timeoutMs = 10000): EnsIo {
    async function rpc(chainId: number, method: string, params: unknown[]): Promise<{ result?: Hex; error?: { message?: string; data?: unknown } }> {
        const url = rpcs[String(chainId)];
        if (!url) throw new Error(`no RPC configured for chain ${chainId}`);
        const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) throw new Error(`chain ${chainId} RPC answered HTTP ${r.status}`);
        return await r.json() as any;
    }
    return {
        async call(chainId, to, data) {
            const j = await rpc(chainId, "eth_call", [{ to, data }, "latest"]);
            if (typeof j.result === "string") return { ok: j.result };
            const d: unknown = typeof j.error?.data === "string" ? j.error.data : (j.error?.data as any)?.data;
            return { revert: typeof d === "string" && /^0x[0-9a-fA-F]*$/.test(d) ? d as Hex : null, message: j.error?.message ?? "eth_call failed" };
        },
        async code(chainId, address) {
            const j = await rpc(chainId, "eth_getCode", [address, "latest"]);
            if (typeof j.result !== "string") throw new Error(`chain ${chainId}: eth_getCode failed: ${j.error?.message ?? "no result"}`);
            return j.result;
        },
    };
}

export function createEns(cfg: EnsConfig, io: EnsIo = httpIo(cfg.rpcs), now: () => number = () => Math.floor(Date.now() / 1000)) {
    const norm = (name: string) => normalize(name.trim().replace(/\.$/, ""));

    // One record through the Universal Resolver. null: the resolver has no such record type. Throws EnsNotRegistered
    // when the name has no resolver, and a plain Error for any other revert.
    async function read(name: string, inner: Hex): Promise<{ result: Hex; resolver: Address } | null> {
        const n = norm(name);
        const r = await io.call(cfg.chainId, cfg.universalResolver, encodeFunctionData({ abi: UR_ABI, functionName: "resolve", args: [toHex(packetToBytes(n)), inner] }));
        if ("ok" in r) {
            const [result, resolver] = decodeAbiParameters([{ type: "bytes" }, { type: "address" }], r.ok);
            return { result, resolver };
        }
        const sel = r.revert?.slice(0, 10).toLowerCase();
        if (sel === RESOLVER_NOT_FOUND) throw new EnsNotRegistered(n);
        if (sel === UNSUPPORTED_PROFILE) return null;
        throw new Error(`resolving ${n} failed: ${r.message}${sel ? ` (${sel})` : ""}`);
    }
    async function text(name: string, key: string): Promise<string | null> {
        const r = await read(name, encodeFunctionData({ abi: RESOLVER_ABI, functionName: "text", args: [namehash(norm(name)), key] }));
        if (!r || r.result === "0x") return null;
        const [v] = decodeAbiParameters([{ type: "string" }], r.result);
        return v === "" ? null : v;
    }
    async function data(name: string, key: string): Promise<Hex | null> {
        const r = await read(name, encodeFunctionData({ abi: RESOLVER_ABI, functionName: "data", args: [namehash(norm(name)), key] }));
        if (!r || r.result === "0x") return null;
        const [v] = decodeAbiParameters([{ type: "bytes" }], r.result);
        return v === "0x" ? null : v;
    }
    /** The address record for a coin type (ENSIP-9). Only 20-byte, non-zero values are returned. */
    async function addr(name: string, coinType: bigint = 60n): Promise<{ address: Address | null; resolver: Address | null }> {
        const r = await read(name, encodeFunctionData({ abi: RESOLVER_ABI, functionName: "addr", args: [namehash(norm(name)), coinType] }));
        if (!r) return { address: null, resolver: null };
        if (r.result === "0x") return { address: null, resolver: r.resolver };
        const [v] = decodeAbiParameters([{ type: "bytes" }], r.result);
        const ok = v.length === 42 && !/^0x0{40}$/.test(v);
        return { address: ok ? getAddress(v) : null, resolver: r.resolver };
    }

    function consentDigest(name: string, accountChainId: number, account: Address, expiresAt: bigint): Hex {
        return hashTypedData({
            domain: { name: "ENS Name Owned Accounts", version: "1", chainId: cfg.chainId },
            types: { Consent: [{ name: "node", type: "bytes32" }, { name: "accountChainId", type: "uint256" }, { name: "account", type: "address" }, { name: "expiresAt", type: "uint256" }] },
            primaryType: "Consent",
            message: { node: namehash(norm(name)), accountChainId: BigInt(accountChainId), account, expiresAt },
        });
    }

    // ENSIP-28 verification steps 2 to 4 for one listed account. Never throws: a failure is this account's verdict only.
    async function checkAccount(name: string, chainId: number, account: Address): Promise<OwnedAccount> {
        const fail = (how: string, expiresAt: number | null = null): OwnedAccount => ({ chainId, address: account, expiresAt, verified: false, how });
        let proof: Hex | null;
        try { proof = await data(name, `accounts[${chainId}][${account.toLowerCase()}]`); } catch (e) { return fail(`proof not read: ${(e as Error).message}`); }
        if (!proof) return fail("no proof record");
        let expiresAt: bigint, signature: Hex;
        try { [expiresAt, signature] = decodeAbiParameters([{ type: "uint256" }, { type: "bytes" }], proof); } catch { return fail("proof record is not (uint256 expiresAt, bytes signature)"); }
        const t = BigInt(now());
        if (expiresAt === 0n) return fail("expiresAt is zero");
        const exp = expiresAt > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(expiresAt);
        if (signature === "0x") return fail("empty signature", exp);
        if (t >= expiresAt) return fail("the proof has expired", exp);
        if (expiresAt > t + BigInt(TWO_YEARS)) return fail("expiresAt is more than two years ahead", exp);
        const digest = consentDigest(name, chainId, account, expiresAt);
        try {
            const code = await io.code(chainId, account);
            if (code !== "0x") {
                const r = await io.call(chainId, account, encodeFunctionData({ abi: ERC1271_ABI, functionName: "isValidSignature", args: [digest, signature] }));
                const good = "ok" in r && r.ok.slice(0, 10).toLowerCase() === ERC1271_MAGIC;
                return { chainId, address: account, expiresAt: exp, verified: good, how: good ? `ERC-1271 on chain ${chainId}` : "the account's isValidSignature did not return the ERC-1271 value" };
            }
            const who = await recoverAddress({ hash: digest, signature });
            const good = isAddressEqual(who, account) && !/^0x0{40}$/.test(who);
            return { chainId, address: account, expiresAt: exp, verified: good, how: good ? "ecrecover" : `the signature recovers ${who}, not the account` };
        } catch (e) { return fail(`not checked: ${(e as Error).message}`, exp); }
    }

    /** ENSIP-28. With no `chains`, the chains are read from the name's own accounts-chains record. */
    async function accounts(name: string, chains?: number[]): Promise<OwnedAccount[]> {
        let ids = chains;
        if (!ids) {
            const c = await data(name, "accounts-chains");
            ids = [];
            if (c && (c.length - 2) % 64 === 0) for (let i = 2; i < c.length; i += 64) { const v = BigInt(`0x${c.slice(i, i + 64)}`); if (v > 0n && v < 0x80000000n) ids.push(Number(v)); }
        }
        const out: OwnedAccount[] = [];
        for (const chainId of ids) {
            const list = await data(name, `accounts[${chainId}]`);
            if (!list || (list.length - 2) % 64 !== 0) continue;
            const addrs: Address[] = [];
            for (let i = 2; i < list.length; i += 64) addrs.push(getAddress(`0x${list.slice(i + 24, i + 64)}`));
            out.push(...await Promise.all(addrs.map((a) => checkAccount(name, chainId, a))));
        }
        return out;
    }

    async function paymentPreference(name: string): Promise<PaymentPreference> {
        const raw = await data(name, "payment-preference");
        if (!raw) return { raw: null, entries: [], malformed: false };
        const entries = parseErc7930List(raw);
        return entries ? { raw, entries, malformed: false } : { raw, entries: [], malformed: true };
    }

    // The registration file of an ERC-8004 entry, when the registry stores it on chain as a data: URI.
    async function registryEntry(chainId: number, registry: Address, agentId: string): Promise<{ owner: Address | null; ens: string[] | null; note?: string }> {
        const id = BigInt(agentId);
        const o = await io.call(chainId, registry, encodeFunctionData({ abi: ERC721_ABI, functionName: "ownerOf", args: [id] }));
        const owner = "ok" in o ? getAddress(decodeAbiParameters([{ type: "address" }], o.ok)[0]) : null;
        if (!owner) return { owner: null, ens: null, note: `the registry has no agent ${agentId}` };
        const u = await io.call(chainId, registry, encodeFunctionData({ abi: ERC721_ABI, functionName: "tokenURI", args: [id] }));
        if (!("ok" in u)) return { owner, ens: null, note: "the registry did not return an agent URI" };
        const uri = decodeAbiParameters([{ type: "string" }], u.ok)[0];
        const m = /^data:application\/json(;charset=[^;,]+)?(;base64)?,(.*)$/s.exec(uri);
        if (!m) return { owner, ens: null, note: "the agent URI is not an on-chain data: URI; its file was not fetched" };
        try {
            const file = JSON.parse(m[2] ? Buffer.from(m[3], "base64").toString("utf8") : decodeURIComponent(m[3]));
            const services: unknown[] = Array.isArray(file.services) ? file.services : Array.isArray(file.endpoints) ? file.endpoints : [];
            return { owner, ens: services.filter((s: any) => String(s?.name).toUpperCase() === "ENS" && typeof s.endpoint === "string").map((s: any) => String(s.endpoint)) };
        } catch { return { owner, ens: null, note: "the agent URI does not hold JSON" }; }
    }

    /** ENSIP-25, both directions, for one registry entry the caller names. */
    async function registration(name: string, chainId: number, registry: Address, agentId: string): Promise<RegistrationCheck> {
        if (/[\[\]]/.test(agentId)) throw new Error("agentId must not contain [ or ] (ENSIP-25)");
        const n = norm(name), key = `agent-registration[${erc7930(chainId, registry)}][${agentId}]`;
        const nameAttests = (await text(n, key)) !== null;
        let entry: Awaited<ReturnType<typeof registryEntry>>;
        try { entry = await registryEntry(chainId, registry, agentId); } catch (e) { entry = { owner: null, ens: null, note: `registry not read: ${(e as Error).message}` }; }
        const registryNamesIt = entry.ens === null ? null : entry.ens.some((e) => { try { return norm(e) === n; } catch { return false; } });
        return { chainId, registry: getAddress(registry), agentId, key, nameAttests, registryNamesIt, registryOwner: entry.owner, ...(entry.note ? { note: entry.note } : {}) };
    }

    /** ENSIP-25 from the registry's side: the ENS names the entry claims, each accepted only if the name attests the entry. */
    async function fromRegistry(chainId: number, registry: Address, agentId: string): Promise<{ owner: Address | null; names: { name: string; verified: boolean }[]; note?: string }> {
        const entry = await registryEntry(chainId, registry, agentId);
        const key = `agent-registration[${erc7930(chainId, registry)}][${agentId}]`;
        const names: { name: string; verified: boolean }[] = [];
        for (const claimed of entry.ens ?? []) {
            let verified = false;
            try { verified = (await text(claimed, key)) !== null; } catch { verified = false; }
            names.push({ name: claimed, verified });
        }
        return { owner: entry.owner, names, ...(entry.note ? { note: entry.note } : {}) };
    }

    async function profile(name: string, opts: { registrations?: { chainId: number; registry: Address; agentId: string }[]; endpoints?: string[] } = {}): Promise<Profile> {
        const n = norm(name);
        const a = await addr(n);                             // throws EnsNotRegistered before anything else is asked
        const protocols = opts.endpoints ?? ["mcp", "a2a", "web"];
        const [context, urls, accts, pref, regs] = await Promise.all([
            text(n, "agent-context"),
            Promise.all(protocols.map((p) => text(n, `agent-endpoint[${p}]`))),
            accounts(n),
            paymentPreference(n),
            Promise.all((opts.registrations ?? []).map((r) => registration(n, r.chainId, r.registry, r.agentId))),
        ]);
        const endpoints: Record<string, string> = {};
        protocols.forEach((p, i) => { const u = urls[i]; if (u && /^(https?|ipfs):\/\//.test(u)) endpoints[p] = u; });
        return { name: n, node: namehash(n), chainId: cfg.chainId, resolver: a.resolver, address: a.address, context, endpoints, accounts: accts, paymentPreference: pref, registrations: regs };
    }

    /**
     * Where to pay `name` on `chainId`, in `token` (null or absent: the chain's native asset). Throws when the name
     * publishes no receiving address for that chain: an address is never guessed from another chain's record.
     */
    async function payee(name: string, want: { chainId: number; token?: Address | null }): Promise<Payee> {
        const n = norm(name), ct = coinTypeOf(want.chainId);
        let found = (await addr(n, ct)).address, basis: Payee["basis"] = "chain address record", used = ct;
        if (!found && ct !== 60n) { found = (await addr(n, DEFAULT_EVM_COIN_TYPE)).address; basis = "default EVM address record"; used = DEFAULT_EVM_COIN_TYPE; }
        if (!found) throw new Error(`${n} publishes no receiving address for chain ${want.chainId} (address record for coin type ${ct}${ct === 60n ? "" : `, or the default EVM coin type ${DEFAULT_EVM_COIN_TYPE}`})`);
        const asset = erc7930(want.chainId, want.token ?? null);
        const pref = await paymentPreference(n);
        const rank = pref.entries.findIndex((e) => e.raw.toLowerCase() === asset.toLowerCase());
        const owned = (await accounts(n, [want.chainId])).some((a) => a.verified && isAddressEqual(a.address, found!));
        return { name: n, chainId: want.chainId, address: found, coinType: used.toString(), basis, asset, listed: rank >= 0, preferenceRank: rank >= 0 ? rank : null, ownedAccountVerified: owned };
    }

    return { text, data, addr, accounts, paymentPreference, registration, fromRegistry, profile, payee, consentDigest };
}

/** Builds the config from an ens/config/<network>.json file (universalResolver, chainId, accountRpcs) and the ENS chain's RPC. */
export function ensConfigFrom(file: { chainId: number; universalResolver: string; accountRpcs?: Record<string, string> }, rpc: string): EnsConfig {
    return { chainId: file.chainId, universalResolver: getAddress(file.universalResolver), rpcs: { ...(file.accountRpcs ?? {}), [String(file.chainId)]: rpc } };
}
