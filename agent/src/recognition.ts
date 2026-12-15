// recognition.ts: what a signed-in wallet is recognised as, read live from what it holds or controls. New work,
// 2026-12-03, on login333's lineage model (~/login333 server/lineage.mjs: "a lineage is a row"): every rule is a row
// of agent/recognition.json, checked with one eth_call (or two) on the chain it names. Nothing about a wallet is
// hard-coded: bankon.eth is recognised because ENS says this wallet owns or is named bankon.eth, not because its
// address is in a list.
//
// Rule kinds:
//   ens-owner     the name's owner (NameWrapper.ownerOf(namehash), else Registry.owner) is the wallet
//   ens-primary   the wallet's ENS primary name (reverse record, forward-checked) equals the name, or any name for "*"
//   ens-v2-owner  ENSv2's .eth registry names the wallet as the name's owner (a name registered on, or moved to, ENSv2)
//   ens-subname   the wallet owns a live label.<name> in <name>'s own ENSv2 registry. A registry cannot list what a
//                 wallet holds, so the label comes from the wallet's primary name or from a name the caller claims
//                 (recognize(address, [names])); a claim is only where to look, the registry's answer decides
//   role          a view on a contract (owner(), getRecovery(), ownerOf(id), ...) returns the wallet
//   erc721        balanceOf(wallet) >= min (default 1)
//   erc20         balanceOf(wallet) >= min (base units)
//   erc1155       balanceOfBatch over an id range, any > 0 (login333's lineage check)
// A row whose check fails (RPC down) is reported with its error and grants nothing.
import { createPublicClient, getAddress, http, namehash, parseAbi, type Address, type PublicClient } from "viem";
import { normalize } from "viem/ens";
import { arbitrum, base, baseSepolia, hederaTestnet, mainnet, optimism, polygon, sepolia, type Chain } from "viem/chains";

const KNOWN: Record<number, Chain> = Object.fromEntries([mainnet, sepolia, base, baseSepolia, hederaTestnet, optimism, arbitrum, polygon].map((c) => [c.id, c]));

export type Rule = {
    id: string; label: string; rung: string; chain: number;
    kind: "ens-owner" | "ens-primary" | "ens-v2-owner" | "ens-subname" | "role" | "erc721" | "erc20" | "erc1155";
    name?: string; contract?: Address; fn?: string; args?: (string | number)[]; min?: string; ids?: [number, number]; note?: string;
    only?: Address; // the rule counts for this wallet alone, whoever else the chain names (there is one OVERLORD)
};
export type Rung = { id: string; rank: number; label: string; by?: string };
export type RecognitionConfig = { base?: string; rungs: Rung[]; chains: Record<string, { name: string; rpc: string }>; rules: Rule[]; ens?: { nameWrapper: Address; registry: Address; ethRegistry?: Address } };
export type Hit = { id: string; label: string; rung: string; chain: number; detail?: string; amount?: string; ids?: string[] }; // amount: base units held; ids: ERC-1155 ids held

const ABI = parseAbi([
    "function ownerOf(uint256) view returns (address)",
    "function owner(bytes32) view returns (address)",
    "function balanceOf(address) view returns (uint256)",
    "function balanceOfBatch(address[], uint256[]) view returns (uint256[])",
    "function findOwner(string) view returns (address)",
    "function getSubregistry(string) view returns (address)",
]);
const ZERO = "0x0000000000000000000000000000000000000000";
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
/** The label of label.<parent>, or null for anything else (deeper names, other parents, odd characters). */
const labelUnder = (name: string, parent: string) => {
    const n = name.trim().toLowerCase(), end = "." + parent.toLowerCase();
    if (!n.endsWith(end)) return null;
    const l = n.slice(0, -end.length);
    return LABEL.test(l) ? l : null;
};

export function createRecognizer(cfg: RecognitionConfig, clients?: Record<number, PublicClient>) {
    const pubs = new Map<number, PublicClient>();
    const pub = (id: number): PublicClient => {
        if (clients?.[id]) return clients[id];
        if (!pubs.has(id)) {
            const c = cfg.chains[String(id)];
            if (!c) throw new Error(`no RPC for chain ${id}`);
            pubs.set(id, createPublicClient({ chain: KNOWN[id], transport: http(c.rpc, { timeout: 8000 }) }) as PublicClient); // chain gives ENS its Universal Resolver
        }
        return pubs.get(id)!;
    };
    const rank = new Map(cfg.rungs.map((r) => [r.id, r]));

    async function check(rule: Rule, me: Address, claimed: string[]): Promise<string | (Pick<Hit, "detail" | "amount" | "ids">) | null> {
        const p = pub(rule.chain);
        const eq = (a: string) => getAddress(a) === me;
        if (rule.only && !eq(rule.only)) return null;
        switch (rule.kind) {
            case "ens-owner": {
                const node = namehash(normalize(rule.name!));
                const reg = await p.readContract({ address: cfg.ens!.registry, abi: ABI, functionName: "owner", args: [node] });
                let owner = reg;
                if (getAddress(reg) === getAddress(cfg.ens!.nameWrapper)) owner = await p.readContract({ address: cfg.ens!.nameWrapper, abi: ABI, functionName: "ownerOf", args: [BigInt(node)] });
                return eq(owner) ? `owns ${rule.name}${owner !== reg ? " (wrapped)" : ""}` : null;
            }
            case "ens-primary": {
                const name = await p.getEnsName({ address: me }); // viem forward-checks the reverse record
                if (!name) return null;
                return rule.name === "*" || name.toLowerCase() === rule.name!.toLowerCase() ? `primary name ${name}` : null; // "*": any name
            }
            case "ens-v2-owner": {
                const who = await p.readContract({ address: cfg.ens!.ethRegistry!, abi: ABI, functionName: "findOwner", args: [rule.name!.replace(/\.eth$/, "")] });
                return eq(who) ? `owns ${rule.name}` : null;
            }
            case "ens-subname": {
                const home = await p.readContract({ address: cfg.ens!.ethRegistry!, abi: ABI, functionName: "getSubregistry", args: [rule.name!.replace(/\.eth$/, "")] });
                if (home === ZERO) return null; // the parent issues no names yet
                const primary = await p.getEnsName({ address: me }).catch(() => null); // a claim still counts when the reverse record cannot be read
                const labels = [...new Set([primary ?? "", ...claimed].map((n) => labelUnder(n, rule.name!)).filter((l): l is string => !!l))];
                for (const l of labels) if (eq(await p.readContract({ address: home, abi: ABI, functionName: "findOwner", args: [l] }))) return `owns ${l}.${rule.name}`;
                return null;
            }
            case "role": {
                const abi = parseAbi([`function ${rule.fn} view returns (address)` as string]);
                const fname = rule.fn!.split("(")[0];
                const args = (rule.args ?? []).map((a) => (typeof a === "number" || /^\d+$/.test(String(a)) ? BigInt(a) : a));
                const who = await p.readContract({ address: rule.contract!, abi, functionName: fname, args } as any) as string;
                return eq(who) ? `${fname}() of ${rule.contract}` : null;
            }
            case "erc721":
            case "erc20": {
                const bal = await p.readContract({ address: rule.contract!, abi: ABI, functionName: "balanceOf", args: [me] });
                const t = bal.toString();
                return bal >= BigInt(rule.min ?? "1") ? { detail: `holds ${t.length > 24 ? `${t[0]}.${t.slice(1, 3)}e${t.length - 1}` : t} (base units)`, amount: t } : null;
            }
            case "erc1155": {
                const [a, b] = rule.ids!; const ids: bigint[] = []; for (let i = a; i <= b; i++) ids.push(BigInt(i));
                const bals = await p.readContract({ address: rule.contract!, abi: ABI, functionName: "balanceOfBatch", args: [ids.map(() => me), ids] });
                const held = ids.filter((_, k) => bals[k] > 0n);
                return held.length ? { detail: `holds ids ${held.join(",")}`, ids: held.map(String) } : null;
            }
        }
    }

    async function recognize(address: string, names: string[] = []) {
        const me = getAddress(address), claimed = names.slice(0, 3); // names the caller says it holds: where to look, never proof
        const results = await Promise.all(cfg.rules.map(async (r) => {
            try { const d = await check(r, me, claimed); return d ? { hit: { id: r.id, label: r.label, rung: r.rung, chain: r.chain, ...(typeof d === "string" ? { detail: d } : d) } as Hit } : null; }
            catch (e: any) { return { error: { id: r.id, error: String(e?.shortMessage ?? e?.message ?? e).slice(0, 160) } }; }
        }));
        const recognized: Hit[] = results.flatMap((x) => (x && "hit" in x && x.hit ? [x.hit] : []));
        const errors: { id: string; error: string }[] = results.flatMap((x) => (x && "error" in x && x.error ? [x.error] : []));
        // signing in alone is the base rung; the highest rung any row grants wins
        const base = (cfg.base && rank.get(cfg.base)) || cfg.rungs.reduce((m, r) => (r.rank < m.rank ? r : m), cfg.rungs[0]!);
        const top = recognized.map((h) => rank.get(h.rung)).filter((r): r is Rung => !!r).reduce((m, r) => (r.rank > m.rank ? r : m), base);
        return { address: me, rung: top, recognized, errors };
    }
    return { recognize };
}
