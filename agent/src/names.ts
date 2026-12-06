// names.ts: the name desk. The agent sells subnames of its parent ENS name, paid over x402.
//   quote    free: is the label valid, is it free, what does it cost, where to pay
//   claim    paid: the buyer pays the price for the label's length; the desk records a paid order
//   fulfil   the desk's account, which holds the register role on the parent's subname registry, registers the name
// This module is pure: label rules, tiers and the order book. The server wires it to x402; a tool fulfils orders.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type NameTier = { maxLength?: number; product: string }; // the first tier whose maxLength fits; the last has none
export type NamesConfig = {
    enabled: boolean;
    parent: string; // the ENS name subnames are sold under
    network: string; // where the parent's registry lives, for the reader: "sepolia"
    chainId: number;
    registry: string; // the parent's subname registry: findOwner(label) is the zero address while a label is free
    minLength: number;
    tiers: NameTier[];
    reserved: string[]; // labels the desk never sells
};
export type NameOrder = { v: 1; name: string; label: string; owner: string; product: string; payer?: string; tx?: string; network?: string; amount?: string; asset?: string; ts: number };

export class NameRefused extends Error {
    constructor(public code: "label" | "reserved" | "taken" | "owner" | "tier" | "disabled", message: string) {
        super(message);
    }
}

/** The label rule: lowercase a-z, 0-9 and hyphen, no hyphen first or last, within the length limits. This subset of
 *  ENS names needs no Unicode normalisation; anything outside it is refused. */
export function checkLabel(raw: string, cfg: NamesConfig): string {
    const label = String(raw ?? "").trim();
    if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(label)) throw new NameRefused("label", "a name is lowercase a-z, 0-9 and hyphens, and does not start or end with a hyphen");
    if (label.length < cfg.minLength) throw new NameRefused("label", `a name has at least ${cfg.minLength} characters`);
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
    has(label: string): boolean {
        return this.all().some((o) => o.label === label);
    }
    add(o: NameOrder): void {
        if (this.has(o.label)) throw new NameRefused("taken", `${o.name} is already ordered`);
        mkdirSync(dirname(this.file), { recursive: true });
        appendFileSync(this.file, JSON.stringify(o) + "\n", { mode: 0o600 });
    }
}

/** Everything the desk checks before it takes money for a name. `registered` says whether the name already exists on
 *  chain; when it cannot be read the desk refuses, so nobody pays for a name that may be taken. */
export async function vet(rawLabel: string, rawOwner: string | undefined, product: string | undefined, cfg: NamesConfig, book: OrderBook, registered: (name: string) => Promise<boolean>) {
    if (!cfg.enabled) throw new NameRefused("disabled", "the name desk is closed");
    const label = checkLabel(rawLabel, cfg);
    const tier = tierFor(label, cfg);
    if (product !== undefined && product !== tier.product) throw new NameRefused("tier", `${label} is sold as ${tier.product}, not ${product}`);
    const owner = rawOwner === undefined ? undefined : checkOwner(rawOwner);
    const name = `${label}.${cfg.parent}`;
    if (book.has(label)) throw new NameRefused("taken", `${name} is already ordered`);
    if (await registered(name)) throw new NameRefused("taken", `${name} is already registered`);
    return { label, name, owner, tier };
}

/** The records file the ENS script takes to register an ordered name to its owner (ens/scripts/agentens.sh agent). */
export function recordsFor(o: NameOrder): object {
    return {
        label: o.label, owner: o.owner, signer: o.owner, tokenRoleBitmap: "0x0", endpoints: {}, registrations: [],
        addresses: [{ coinType: 60, address: o.owner }], accounts: [], publishAccountChains: false, paymentPreference: [],
        delegate: { text: [], data: [] },
    };
}
