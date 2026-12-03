// rails.ts: what the agent accepts, per product, on each payment rail. Pure: no network, no key. New work, 2026-12-03.
//
// Two rails, one x402ResourceServer (x402 v2 picks the facilitator per network: the first listed that supports it):
//   hedera  HBAR on hedera:testnet, settled by Blocky402            (asset "0.0.0", tinybars, payTo 0.0.N)
//   base    USDC on eip155:84532 (Base Sepolia), settled by x402.org (asset 0x036C…CF7e, 6 decimals, payTo 0x8004…)
// Read 2026-12-03 from GET /supported: Blocky402 lists exact on hedera:testnet (not Base Sepolia); x402.org lists
// exact on eip155:84532 and on hedera:testnet, so it is also a Hedera fallback if Blocky402 is down at startup.
// Base USDC revenue reaches Hedera through the bridge (bridge/DESIGN.md, D1(b)): USDC -> PAI -> hPAI -> HBAR.

export const BASE_SEPOLIA = "eip155:84532";
// x402's own default asset for eip155:84532 (@x402/evm 2.16.0), and the EIP-712 domain the exact scheme signs.
export const BASE_SEPOLIA_USDC = { address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", name: "USDC", version: "2", decimals: 6 };

export type Market = {
    agent: string;
    prices: Record<string, string>; // tinybars on Hedera
    base?: { enabled: boolean; prices: Record<string, string> }; // USDC units (6 dp) on Base Sepolia
    facilitators?: string[];
};

export type Rail = "hedera" | "base";
export type Offer = {
    scheme: "exact";
    network: string;
    payTo: string;
    price: { amount: string; asset: string; extra?: Record<string, unknown> };
    maxTimeoutSeconds: number;
};

export const DEFAULT_FACILITATORS = ["https://api.testnet.blocky402.com", "https://x402.org/facilitator"];

const units = (s: string, what: string) => {
    if (!/^[1-9][0-9]*$/.test(s)) throw new Error(`${what}: price must be a positive integer of smallest units, got "${s}"`);
    return s;
};

/** Every rail on which a product is sold, in preference order (Hedera first: it is the agent's home). */
export function offersFor(product: string, m: Market, hederaNetwork: string, hederaAccount: string, evm?: string): Offer[] {
    const out: Offer[] = [];
    const hbar = m.prices[product];
    if (hbar === undefined) throw new Error(`no Hedera price for ${product}`);
    out.push({ scheme: "exact", network: hederaNetwork, payTo: hederaAccount, price: { amount: units(hbar, product), asset: "0.0.0" }, maxTimeoutSeconds: 180 });
    if (m.base?.enabled) {
        if (!evm || !/^0x[0-9a-fA-F]{40}$/.test(evm)) throw new Error("base rail enabled, but the signer reports no EVM address");
        const usdc = m.base.prices[product];
        if (usdc !== undefined) {
            out.push({
                scheme: "exact", network: BASE_SEPOLIA, payTo: evm,
                price: { amount: units(usdc, `${product} (base)`), asset: BASE_SEPOLIA_USDC.address, extra: { name: BASE_SEPOLIA_USDC.name, version: BASE_SEPOLIA_USDC.version } },
                maxTimeoutSeconds: 180,
            });
        }
    }
    return out;
}

/** What to write in the ledger for a settled payment: the rail is the network the facilitator settled on. */
export function earnFromSettlement(product: string, settledNetwork: string | undefined, m: Market, hederaNetwork: string): { rail: Rail; amount: string; asset: string } {
    if (settledNetwork === BASE_SEPOLIA) {
        const amount = m.base?.prices[product];
        if (!m.base?.enabled || amount === undefined) throw new Error(`settled on ${BASE_SEPOLIA}, but ${product} is not sold there`);
        return { rail: "base", amount, asset: `${BASE_SEPOLIA}/${BASE_SEPOLIA_USDC.address}` };
    }
    if (settledNetwork !== undefined && settledNetwork !== hederaNetwork) throw new Error(`settled on an unknown network ${settledNetwork}`);
    return { rail: "hedera", amount: m.prices[product], asset: "0.0.0" };
}
