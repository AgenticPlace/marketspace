// transfer.ts: programmable PAI transfers for agents (new work, 2026-12-04, operator's request: "ensure programmable
// transfer for agency"). Pure: build and inspect. Only signerd signs, and only what inspectTransfer accepts.
//
// An agent (or any program that drives one) states an INTENT; this module turns it into the exact transactions and
// re-decodes them against policy. Three kinds, on either chain:
//
//   send    { kind: "send",   chain, to, amountPai }          PAI on Base (ERC-20 transfer), hbarPAI on Hedera (the HTS token's
//                                                             ERC-20 facade, 6 decimals: amountPai / 1e12 units)
//   cross   { kind: "cross",  chain, dstEid, to, amountPai }  Drawbridge.raise from the PAI the agent holds; burns it on
//                                                             this chain, mints it on dstEid (Base 40245 <-> Hedera 40285)
//   redeem  { kind: "redeem", chain: "base", amountPai }      CreditWell.redeem: PAI -> USDC 1:1, to the agent itself
//
// Amounts are always 18-decimal PAI units and must be whole 1e12 multiples (the bridge and hbarPAI refuse dust).
// Guard (all enforced here, again in signerd's SpendPolicy for the rolling cap):
//   - the recipient is the agent itself or on policy.payees (a closed list: an injected prompt can't add a payee);
//   - per-transfer and per-24 h caps in PAI;
//   - cross: only the destinations policy allows from that chain; value <= that chain's maxNativeWire (fee + toll,
//     refunded above cost); the LayerZero options are exactly the configured ones;
//   - every transaction's target, selector and arguments are decoded back and compared; anything else is refused.
// Hedera units (FINDINGS.md 20): `value` here is in JSON-RPC wire units (weibars on Hedera, wei on Base).
import { decodeFunctionData, encodeFunctionData, getAddress, isAddress, parseAbi } from "viem";
import { lzReceiveOptions, nativeDropOption } from "./bridge.js";

export const TRANSFER_ABI = parseAbi([
    "function transfer(address to, uint256 amount) returns (bool)",
    "function raise(uint32 dstEid, address to, uint128 amt, bytes options) payable returns (bytes32)",
    "function redeem(uint256 paiIn, address to) returns (uint256)",
]);
export const PAI_DUST = 10n ** 12n; // 18-dp PAI units per hbarPAI / USDC unit
const TYPE3 = "0x0003"; // the LayerZero type-3 options header, for a native drop sent with no added delivery gas

export type ChainKey = "base" | "hedera";
export const CHAIN_EID: Record<ChainKey, number> = { base: 40245, hedera: 40285 }; // LayerZero V2 testnet endpoint ids
export type ChainCfg = {
    chainId: number;
    rpc: string;
    drawbridge: string;
    token: string; // basePAI (contract PAI) on Base; the hbarPAI HTS token (its EVM address, from hbarPAI.token()) on Hedera
    tokenDecimals: 18 | 6;
    well?: string; // Base only
    dstEids: number[]; // where a crossing from this chain may go
    maxNativeWire: bigint;
    // prepay the return fare (FINDINGS 31): a native drop to the destination's Troll, read live as the far ackFee + 10 %,
    // never more than maxDrop (the destination's unit). Only where LayerZero's executor allows it (Hedera -> Base).
    prepayReturn?: { troll: string; maxDrop: bigint };
};
export type TransferPolicy = {
    chains: Partial<Record<ChainKey, ChainCfg>>;
    payees: string[]; // besides the agent itself
    maxPerTransferPai: bigint;
    maxPerDayPai: bigint;
    lzReceiveGas: bigint; // executor gas added on top of the lane's enforced minimum; 0 adds none
};
export type TransferIntent =
    | { kind: "send"; chain: ChainKey; to: string; amountPai: bigint }
    | { kind: "cross"; chain: ChainKey; dstEid: number; to: string; amountPai: bigint }
    | { kind: "redeem"; chain: "base"; amountPai: bigint };
export type Tx = { to: `0x${string}`; data: `0x${string}`; value: bigint };

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function chainOf(p: TransferPolicy, k: ChainKey): ChainCfg {
    const c = p.chains[k];
    if (!c || !c.drawbridge || !c.token) throw new Error(`transfer guard: chain ${k} is not configured (deploy first, then fill policy.transfer.chains.${k})`);
    return c;
}
function tokenUnits(c: ChainCfg, amountPai: bigint): bigint {
    return c.tokenDecimals === 18 ? amountPai : amountPai / PAI_DUST;
}

/** The checks that need no transaction: amount, caps, recipient, route. Throws with the reason. */
export function checkIntent(i: TransferIntent, p: TransferPolicy, agent: string, spent24h: bigint): void {
    if (i.amountPai <= 0n) throw new Error("transfer guard: amount must be positive");
    if (i.amountPai % PAI_DUST !== 0n) throw new Error("transfer guard: amount must be a whole multiple of 1e12 PAI units (6 decimals)");
    if (i.amountPai > p.maxPerTransferPai) throw new Error(`transfer guard: ${i.amountPai} exceeds the per-transfer cap ${p.maxPerTransferPai}`);
    if (spent24h + i.amountPai > p.maxPerDayPai) throw new Error(`transfer guard: ${spent24h} moved in 24 h + ${i.amountPai} exceeds the daily cap ${p.maxPerDayPai}`);
    const c = chainOf(p, i.chain);
    if (i.kind === "redeem") {
        if (i.chain !== "base" || !c.well) throw new Error("transfer guard: redeem is on Base only (the CreditWell)");
        return;
    }
    if (!isAddress(i.to)) throw new Error("transfer guard: recipient must be a 0x address");
    if (!eq(i.to, agent) && !p.payees.some((x) => eq(x, i.to))) throw new Error(`transfer guard: ${i.to} is not the agent and not on policy.transfer.payees`);
    if (i.kind === "cross" && !c.dstEids.includes(i.dstEid)) throw new Error(`transfer guard: crossing from ${i.chain} to eid ${i.dstEid} is not allowed (allowed: ${c.dstEids.join(", ")})`);
}

/** The exact options a crossing from chain c carries: the delivery gas, plus the return-fare drop where configured. */
export function crossOptions(c: ChainCfg, p: TransferPolicy, drop?: bigint): `0x${string}` {
    const base = lzReceiveOptions(p.lzReceiveGas);
    if (!c.prepayReturn) return base;
    if (!drop || drop <= 0n) throw new Error("transfer guard: this route prepays the return fare; read the far ackFee first");
    if (drop > c.prepayReturn.maxDrop) throw new Error(`transfer guard: return-fare drop ${drop} exceeds maxDrop ${c.prepayReturn.maxDrop}`);
    return `${base === "0x" ? TYPE3 : base}${nativeDropOption(drop, c.prepayReturn.troll)}`;
}

/** The chain a LayerZero endpoint id names, among the two the agent is wired for. */
export function chainOfEid(eid: number): ChainKey | undefined {
    return (Object.keys(CHAIN_EID) as ChainKey[]).find((k) => CHAIN_EID[k] === eid);
}

/** The return fare a crossing prepays: the far chain's ackFee for answering, plus 10 % for a price move in flight. */
export function returnFareDrop(farAckFee: bigint): bigint {
    if (farAckFee <= 0n) throw new Error("transfer guard: the far chain quoted no return fare");
    return farAckFee + farAckFee / 10n;
}

export function buildTransfer(i: TransferIntent, p: TransferPolicy, agent: string, drop?: bigint): Tx[] {
    const c = chainOf(p, i.chain);
    if (i.kind === "send") {
        return [{ to: getAddress(c.token), data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "transfer", args: [getAddress(i.to), tokenUnits(c, i.amountPai)] }), value: 0n }];
    }
    if (i.kind === "cross") {
        return [{ to: getAddress(c.drawbridge), data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "raise", args: [i.dstEid, getAddress(i.to), i.amountPai, crossOptions(c, p, drop)] }), value: c.maxNativeWire }];
    }
    return [{ to: getAddress(c.well!), data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "redeem", args: [i.amountPai, getAddress(agent)] }), value: 0n }];
}

/** Throws unless txs are exactly the transaction for this intent, within policy. */
export function inspectTransfer(txs: Tx[], i: TransferIntent, p: TransferPolicy, agent: string, spent24h: bigint, drop?: bigint): void {
    checkIntent(i, p, agent, spent24h);
    const c = chainOf(p, i.chain);
    if (txs.length !== 1) throw new Error(`transfer guard: expected 1 transaction, got ${txs.length}`);
    const [t] = txs;
    const d = decodeFunctionData({ abi: TRANSFER_ABI, data: t.data });
    if (i.kind === "send") {
        if (!eq(t.to, c.token) || t.value !== 0n) throw new Error("transfer guard: a send must be a zero-value call to the PAI token");
        if (d.functionName !== "transfer" || !eq(d.args[0] as string, i.to) || d.args[1] !== tokenUnits(c, i.amountPai)) throw new Error("transfer guard: the send must transfer exactly the amount to the recipient");
        return;
    }
    if (i.kind === "cross") {
        if (!eq(t.to, c.drawbridge)) throw new Error("transfer guard: a crossing must call the Drawbridge");
        if (t.value > c.maxNativeWire) throw new Error(`transfer guard: value ${t.value} exceeds maxNativeWire ${c.maxNativeWire}`);
        if (d.functionName !== "raise") throw new Error("transfer guard: a crossing must be raise()");
        const [eid, to, amt, options] = d.args as readonly [number, string, bigint, string];
        if (eid !== i.dstEid || !eq(to, i.to) || amt !== i.amountPai) throw new Error("transfer guard: raise arguments differ from the intent");
        if (options.toLowerCase() !== crossOptions(c, p, drop).toLowerCase()) throw new Error("transfer guard: unexpected LayerZero options");
        return;
    }
    if (!eq(t.to, c.well!) || t.value !== 0n) throw new Error("transfer guard: a redeem must be a zero-value call to the CreditWell");
    if (d.functionName !== "redeem" || d.args[0] !== i.amountPai || !eq(d.args[1] as string, agent)) throw new Error("transfer guard: redeem must return exactly the amount to the agent");
}

/** Parse an intent from JSON (amounts as decimal strings of 18-dp PAI units). */
export function intentFrom(j: any): TransferIntent {
    const amountPai = BigInt(String(j?.amountPai ?? "0"));
    if (j?.kind === "send") return { kind: "send", chain: j.chain, to: String(j.to), amountPai };
    if (j?.kind === "cross") return { kind: "cross", chain: j.chain, dstEid: Number(j.dstEid), to: String(j.to), amountPai };
    if (j?.kind === "redeem") return { kind: "redeem", chain: "base", amountPai };
    throw new Error('transfer: kind must be "send", "cross" or "redeem"');
}

export function transferPolicyFrom(cfg: any): TransferPolicy | undefined {
    if (!cfg?.enabled) return undefined;
    const chains: Partial<Record<ChainKey, ChainCfg>> = {};
    for (const k of ["base", "hedera"] as ChainKey[]) {
        const c = cfg.chains?.[k];
        if (!c?.drawbridge || !c?.token) continue;
        chains[k] = { chainId: Number(c.chainId), rpc: c.rpc, drawbridge: c.drawbridge, token: c.token, tokenDecimals: Number(c.tokenDecimals) === 6 ? 6 : 18, well: c.well || undefined, dstEids: (c.dstEids ?? []).map(Number), maxNativeWire: BigInt(c.maxNativeWire),
            prepayReturn: c.prepayReturn?.troll ? { troll: c.prepayReturn.troll, maxDrop: BigInt(c.prepayReturn.maxDrop) } : undefined };
    }
    return { chains, payees: cfg.payees ?? [], maxPerTransferPai: BigInt(cfg.maxPerTransferPai), maxPerDayPai: BigInt(cfg.maxPerDayPai), lzReceiveGas: BigInt(cfg.lzReceiveGas) };
}
