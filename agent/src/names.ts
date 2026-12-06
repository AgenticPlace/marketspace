// names.ts: the name desk. The agent sells subnames of its parent ENS name, paid over x402.
//   quote    free: is the label valid, is it free, what does it cost, where to pay
//   claim    paid: the buyer pays the price for the label's length; the desk records a paid order
//   fulfil   the desk's account, which holds the register role on the parent's subname registry, registers the name
// This module is pure: label rules, tiers and the order book. The server wires it to x402; a tool fulfils orders.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type NameTier = { maxLength?: number; product: string }; // the first tier whose maxLength fits; the last has none
/** One parent name the desk sells under.
 *  kind "ensv2":   `registry` is the parent's ENSv2 subname registry; findOwner(label) is zero while a label is free.
 *  kind "wrapper": the parent is a wrapped ENSv1 name; `registry` is the ENS registry, owner(namehash) is zero while a
 *                  name is free, and `desk` is the NameDesk contract that registers (ens/contracts/src/name_desk.sol). */
/** An offer paid through the NameEscrow contract (ens/contracts/src/name_escrow.sol) instead of x402: the buyer pays
 *  `prices` in the token, the request is pending, and the approver accepts it or rejects it with a full refund. */
export type NameEscrow = { chainId: number; network: string; address: string; token: string; symbol: string; decimals: number; approver: string; prices: { maxLength?: number; amount: string }[];
    /** mintPAI (ens/contracts/src/mint_pai.sol): takes USDC or the chain's coin, turns it into PAI and pays the escrow. */
    mint?: { address: string; usdc: string; weth: string; quoter: string; poolFee: number; rpc: string; coin: string } };
export type NameOffer = { parent: string; network: string; chainId: number; kind: "ensv2" | "wrapper"; registry: string; desk?: string; enabled: boolean; note?: string; minLength?: number; term?: string; escrow?: NameEscrow };
export type NamesConfig = {
    enabled: boolean;
    offers: NameOffer[]; // the first enabled offer is the default parent
    minLength: number;
    tiers: NameTier[];
    reserved: string[]; // labels the desk never sells
};
export type NameOrder = { v: 1; name: string; label: string; owner: string; product: string; payer?: string; tx?: string; network?: string; amount?: string; asset?: string; ts: number };

export class NameRefused extends Error {
    constructor(public code: "label" | "reserved" | "taken" | "owner" | "tier" | "disabled" | "parent", message: string) {
        super(message);
    }
}

/** The label rule: lowercase a-z, 0-9 and hyphen, no hyphen first or last, within the length limits. This subset of
 *  ENS names needs no Unicode normalisation; anything outside it is refused. */
export function checkLabel(raw: string, cfg: NamesConfig, offer?: NameOffer): string {
    const min = offer?.minLength ?? cfg.minLength;
    const label = String(raw ?? "").trim();
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) throw new NameRefused("label", "a name is lowercase a-z, 0-9 and hyphens, and does not start or end with a hyphen");
    if (label.length < min) throw new NameRefused("label", `a name has at least ${min} character${min === 1 ? "" : "s"}`);
    if (label.length > 63) throw new NameRefused("label", "a name has at most 63 characters");
    if (cfg.reserved.includes(label)) throw new NameRefused("reserved", `${label} is kept back and is not for sale`);
    return label;
}

/** The product (and so the price) for a label: shorter names cost more. */
export function tierFor(label: string, cfg: NamesConfig): NameTier {
    const t = cfg.tiers.find((x) => x.maxLength === undefined || label.length <= x.maxLength);
    if (!t) throw new NameRefused("tier", "no price is set for a name of this length");
    return t;
}

export function checkOwner(raw: string): string {
    const owner = String(raw ?? "").trim();
    if (!/^0x[0-9a-fA-F]{40}$/.test(owner) || /^0x0{40}$/.test(owner)) throw new NameRefused("owner", "the owner is a 0x address, and not the zero address");
    return owner;
}

/** The order book: one JSON line per paid order, appended and never rewritten. */
export class OrderBook {
    constructor(private file: string) {}
    all(): NameOrder[] {
        if (!existsSync(this.file)) return [];
        return readFileSync(this.file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as NameOrder);
    }
    has(name: string): boolean {
        return this.all().some((o) => o.name === name);
    }
    add(o: NameOrder): void {
        if (this.has(o.name)) throw new NameRefused("taken", `${o.name} is already ordered`);
        mkdirSync(dirname(this.file), { recursive: true });
        appendFileSync(this.file, JSON.stringify(o) + "\n", { mode: 0o600 });
    }
}

/** Everything the desk checks before it takes money for a name. `registered` says whether the name already exists on
 *  chain; when it cannot be read the desk refuses, so nobody pays for a name that may be taken. */
export function offerFor(cfg: NamesConfig, parent?: string): NameOffer {
    const open = cfg.offers.filter((o) => o.enabled);
    if (parent === undefined || parent === "") { if (open[0]) return open[0]; throw new NameRefused("disabled", "the name desk is closed"); }
    const o = cfg.offers.find((x) => x.parent === parent.trim().toLowerCase());
    if (!o) throw new NameRefused("parent", `this desk does not sell names under ${parent}`);
    if (!o.enabled) throw new NameRefused("disabled", `names under ${o.parent} are not on sale yet`);
    return o;
}

export async function vet(rawLabel: string, rawOwner: string | undefined, product: string | undefined, cfg: NamesConfig, book: OrderBook, registered: (name: string, offer: NameOffer) => Promise<boolean>, parent?: string) {
    if (!cfg.enabled) throw new NameRefused("disabled", "the name desk is closed");
    const offer = offerFor(cfg, parent);
    const label = checkLabel(rawLabel, cfg, offer);
    if (offer.escrow && product !== undefined) throw new NameRefused("tier", `names under ${offer.parent} are paid through the escrow, not at this address: ask for a quote`);
    const tier = offer.escrow ? { product: "escrow" } : tierFor(label, cfg);
    if (product !== undefined && product !== tier.product) throw new NameRefused("tier", `${label} is sold as ${tier.product}, not ${product}`);
    const owner = rawOwner === undefined ? undefined : checkOwner(rawOwner);
    const name = `${label}.${offer.parent}`;
    if (book.has(name)) throw new NameRefused("taken", `${name} is already ordered`);
    if (await registered(name, offer)) throw new NameRefused("taken", `${name} is already registered`);
    return { label, name, owner, tier, offer };
}

/** The escrow price of a label, in whole tokens: the first price whose maxLength fits. */
export function escrowPrice(label: string, e: NameEscrow): string {
    const p = e.prices.find((x) => x.maxLength === undefined || label.length <= x.maxLength);
    if (!p) throw new NameRefused("tier", "no price is set for a name of this length");
    return p.amount;
}

/** Names to look at when searching for `q`: the query itself, then near variants. Only valid labels, no duplicates. */
export function suggest(q: string, max = 8): string[] {
    const base = String(q ?? "").trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
    if (!base) return [];
    const out = [base, `${base}-ai`, `agent-${base}`, `${base}-agent`, `the${base}`, `${base}1`, `${base}-x`, `my${base}`, `${base}-eth`, `${base}0`];
    return [...new Set(out)].filter((l) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l) && l.length <= 63).slice(0, max);
}

/** The records file the ENS script takes to register an ordered name to its owner (ens/scripts/agentens.sh agent). */
export function recordsFor(o: NameOrder): object {
    return {
        label: o.label, owner: o.owner, signer: o.owner, tokenRoleBitmap: "0x0", endpoints: {}, registrations: [],
        addresses: [{ coinType: 60, address: o.owner }], accounts: [], publishAccountChains: false, paymentPreference: [],
        delegate: { text: [], data: [] },
    };
}
