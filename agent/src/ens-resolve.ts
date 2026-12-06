// ens-resolve.ts: ENS name resolution for the application, the way the ENS documentation asks for it
// (docs.ens.domains/web/resolution, /web/reverse, /resolution/names):
//   - input is normalised (ENSIP-15) before anything is hashed; a name that does not normalise is refused;
//   - resolution goes through the Universal Resolver, by way of viem, so wildcard and offchain (CCIP Read) names work;
//   - a name resolves on Ethereum mainnet by default; Sepolia is offered because this project's own names live there;
//   - a reverse lookup is only reported when the name it gives resolves back to the same address.
import { createPublicClient, getAddress, http, isAddress, type Address } from "viem";
import { mainnet, sepolia } from "viem/chains";
import { normalize } from "viem/ens";

export type EnsNetwork = "mainnet" | "sepolia";
const CHAINS = { mainnet, sepolia };
const DEFAULT_RPC: Record<EnsNetwork, string> = { mainnet: "https://ethereum-rpc.publicnode.com", sepolia: "https://ethereum-sepolia-rpc.publicnode.com" };

export class EnsInputError extends Error {}

export function ensNetwork(raw: string | undefined): EnsNetwork {
    const n = (raw ?? "mainnet").toLowerCase();
    if (n === "mainnet" || n === "ethereum" || n === "1") return "mainnet";
    if (n === "sepolia" || n === "11155111") return "sepolia";
    throw new EnsInputError(`ENS names are resolved on mainnet or sepolia, not ${raw}`);
}

/** Normalise user input into an ENS name, or throw: it must be dot-separated and survive ENSIP-15 normalisation. */
export function ensName(raw: string): string {
    const s = String(raw ?? "").trim();
    if (!s.includes(".") || s.length > 255) throw new EnsInputError("an ENS name has at least one dot, like name.eth");
    try { return normalize(s); } catch { throw new EnsInputError(`${s} is not a valid ENS name`); }
}

export function createResolver(rpcs: Partial<Record<EnsNetwork, string>> = {}) {
    const clients = new Map<EnsNetwork, ReturnType<typeof createPublicClient>>();
    const client = (n: EnsNetwork) => {
        if (!clients.has(n)) clients.set(n, createPublicClient({ chain: CHAINS[n], transport: http(rpcs[n] ?? DEFAULT_RPC[n], { timeout: 15000 }) }) as any);
        return clients.get(n)!;
    };
    /** name -> address. `address` is null when the name has no address record. coinType follows ENSIP-9/11. */
    async function resolve(raw: string, network: EnsNetwork = "mainnet", coinType?: bigint): Promise<{ name: string; network: EnsNetwork; address: Address | null }> {
        const name = ensName(raw);
        const address = await client(network).getEnsAddress({ name, ...(coinType === undefined ? {} : { coinType }) } as any);
        return { name, network, address: address ?? null };
    }
    /** address -> primary name, verified forward by viem; null when none is set or it does not point back. */
    async function reverse(raw: string, network: EnsNetwork = "mainnet"): Promise<{ address: Address; network: EnsNetwork; name: string | null }> {
        if (!isAddress(raw)) throw new EnsInputError("a reverse lookup takes a 0x address");
        const address = getAddress(raw);
        return { address, network, name: (await client(network).getEnsName({ address })) ?? null };
    }
    /** What a form field holds: a 0x address is returned as it is; anything with a dot is resolved. */
    async function toAddress(raw: string, network: EnsNetwork = "mainnet"): Promise<{ address: Address; name?: string }> {
        const s = String(raw ?? "").trim();
        if (isAddress(s)) return { address: getAddress(s) };
        const r = await resolve(s, network);
        if (!r.address) throw new EnsInputError(`${r.name} has no address record on ${network}`);
        return { address: r.address, name: r.name };
    }
    /** What a name says about itself: its address and the profile and agent records (ENSIP-5, ENSIP-26). */
    const PROFILE_KEYS = ["alias", "description", "avatar", "url", "agent-context", "agent-endpoint[web]", "agent-endpoint[mcp]", "agent-endpoint[a2a]"] as const;
    async function profile(raw: string, network: EnsNetwork = "mainnet") {
        const name = ensName(raw); const c = client(network);
        const [address, ...t] = await Promise.all([
            c.getEnsAddress({ name }).catch(() => null),
            ...PROFILE_KEYS.map((key) => c.getEnsText({ name, key }).catch(() => null)),
        ]);
        const text = (i: number) => (t[i] as string | null) || null;
        const endpoints: Record<string, string> = {};
        (["web", "mcp", "a2a"] as const).forEach((k, i) => { const v = text(5 + i); if (v) endpoints[k] = v; });
        return { name, network, address: (address as Address | null) ?? null, alias: text(0), description: text(1), avatar: text(2), url: text(3), context: text(4), endpoints };
    }
    return { resolve, reverse, toAddress, profile };
}
