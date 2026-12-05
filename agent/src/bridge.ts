// bridge.ts: move Base USDC revenue to Hedera (USDC -> PAI in the CreditWell -> Drawbridge.raise -> hbarPAI on Hedera).
// New work, 2026-12-03. Pure: decide, build and inspect. Only signerd signs, and only what inspectBridgeTxs accepts.
//
//   decideBridge   keyless: bridge when the Base USDC balance >= threshold; amount = balance - keep, capped per
//                  crossing and by what is left of the rolling 24 h cap; hold below minCrossing
//   buildBridgeTxs exactly three transactions on Base Sepolia, in order:
//                    1. USDC.approve(well, amount)                       (exactly the amount, never unlimited)
//                    2. CreditWell.deposit(amount, agent)                (PAI 1:1, SCALE 1e12)
//                    3. Drawbridge.raise(dstEid, agent, amount*1e12, options)  value <= maxNativeWei, excess refunded
//   inspectBridgeTxs the guard: re-decodes all three and refuses any other target, selector, amount, recipient, eid or value
import { decodeFunctionData, encodeFunctionData, getAddress, parseAbi } from "viem";

export const BRIDGE_ABI = parseAbi([
    "function approve(address spender, uint256 amount) returns (bool)",
    "function deposit(uint256 usdcIn, address to) returns (uint256)",
    "function raise(uint32 dstEid, address to, uint128 amt, bytes options) payable returns (bytes32)",
]);
export const SCALE = 10n ** 12n; // CreditWell: 1 USDC unit (6 dp) = 1e12 PAI units (18 dp)

export type BridgePolicy = {
    chainId: number;
    usdc: string;
    well: string;
    drawbridge: string;
    dstEid: number; // Hedera testnet 40285: the only destination
    thresholdUsdc: bigint; // bridge only when the balance reaches this
    keepUsdc: bigint; // left on Base
    minCrossingUsdc: bigint;
    maxPerCrossingUsdc: bigint;
    maxPerDayUsdc: bigint;
    maxNativeWei: bigint; // LayerZero fee + toll ceiling; raise() refunds the excess
    lzReceiveGas: bigint; // executor gas the agent adds on top of the lane's enforced minimum; 0 adds none
};

export type BridgeTx = { to: `0x${string}`; data: `0x${string}`; value: bigint };

/** Gas limit for a bridge step from an estimate made at the live gas price: +30% and +50,000 (FINDINGS.md 25). */
export function bridgeGas(estimate: bigint): bigint {
    return (estimate * 13n) / 10n + 50_000n;
}

/** LayerZero executor native-drop option (worker 1, size 49, type 2: uint128 amount, bytes32 receiver), to append to a type-3
 *  options string. The executor sends `amount` (the destination's own unit) to `receiver` before lzReceive. Used to prepay a
 *  crossing's return fare into the destination Troll's moat (2026-12-04, bridge/drawbridge/FINDINGS.md 31). */
export function nativeDropOption(amount: bigint, receiver: string): string {
    if (amount <= 0n || amount >= 2n ** 128n) throw new Error("native drop amount out of range");
    if (!/^0x[0-9a-fA-F]{40}$/.test(receiver)) throw new Error("native drop receiver must be an address");
    return `01003102${amount.toString(16).padStart(32, "0")}${receiver.slice(2).toLowerCase().padStart(64, "0")}`;
}

/** The caller's LayerZero options for a crossing: type-3 options with one executor lzReceive option
 *  (OptionsBuilder.addExecutorLzReceiveOption(gas, 0)). Drawbridge.raise adds them to the minimum the owner enforces for
 *  the lane (OAppOptionsType3.combineOptions), and the executor charges for the sum. Gas 0 returns empty options: the
 *  crossing is then delivered on the lane's enforced minimum alone. */
export function lzReceiveOptions(gas: bigint): `0x${string}` {
    if (gas < 0n || gas >= 2n ** 128n) throw new Error("lzReceive gas out of range");
    if (gas === 0n) return "0x";
    return `0x0003010011${"01"}${gas.toString(16).padStart(32, "0")}`;
}

export function decideBridge(balanceUsdc: bigint, spent24h: bigint, p: BridgePolicy): { action: "hold" | "bridge"; amountUsdc: bigint; reason: string } {
    if (balanceUsdc < p.thresholdUsdc) return { action: "hold", amountUsdc: 0n, reason: `balance ${balanceUsdc} under threshold ${p.thresholdUsdc}` };
    let amt = balanceUsdc - p.keepUsdc;
    if (amt > p.maxPerCrossingUsdc) amt = p.maxPerCrossingUsdc;
    const left = p.maxPerDayUsdc - spent24h;
    if (amt > left) amt = left;
    if (amt < p.minCrossingUsdc) return { action: "hold", amountUsdc: 0n, reason: `amount ${amt > 0n ? amt : 0n} under minCrossing ${p.minCrossingUsdc} (daily cap left ${left > 0n ? left : 0n})` };
    return { action: "bridge", amountUsdc: amt, reason: `balance ${balanceUsdc} >= threshold ${p.thresholdUsdc}: bridge ${amt}` };
}

export function buildBridgeTxs(p: BridgePolicy, agent: string, amountUsdc: bigint): BridgeTx[] {
    const to = getAddress(agent);
    return [
        { to: getAddress(p.usdc), data: encodeFunctionData({ abi: BRIDGE_ABI, functionName: "approve", args: [getAddress(p.well), amountUsdc] }), value: 0n },
        { to: getAddress(p.well), data: encodeFunctionData({ abi: BRIDGE_ABI, functionName: "deposit", args: [amountUsdc, to] }), value: 0n },
        { to: getAddress(p.drawbridge), data: encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [p.dstEid, to, amountUsdc * SCALE, lzReceiveOptions(p.lzReceiveGas)] }), value: p.maxNativeWei },
    ];
}

/** Throws unless txs are exactly the three-step bridge of `amountUsdc` to the agent itself, within policy. */
export function inspectBridgeTxs(txs: BridgeTx[], p: BridgePolicy, agent: string, amountUsdc: bigint, spent24h: bigint): void {
    const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
    if (amountUsdc <= 0n) throw new Error("bridge guard: amount must be positive");
    if (amountUsdc > p.maxPerCrossingUsdc) throw new Error(`bridge guard: ${amountUsdc} exceeds the per-crossing cap ${p.maxPerCrossingUsdc}`);
    if (spent24h + amountUsdc > p.maxPerDayUsdc) throw new Error(`bridge guard: ${spent24h} bridged in 24 h + ${amountUsdc} exceeds the daily cap ${p.maxPerDayUsdc}`);
    if (txs.length !== 3) throw new Error(`bridge guard: expected 3 transactions, got ${txs.length}`);
    const [ap, dep, rs] = txs;

    if (!eq(ap.to, p.usdc) || ap.value !== 0n) throw new Error("bridge guard: step 1 must be a zero-value call to USDC");
    const a = decodeFunctionData({ abi: BRIDGE_ABI, data: ap.data });
    if (a.functionName !== "approve" || !eq(a.args[0] as string, p.well) || a.args[1] !== amountUsdc) throw new Error("bridge guard: step 1 must approve exactly the amount to the CreditWell");

    if (!eq(dep.to, p.well) || dep.value !== 0n) throw new Error("bridge guard: step 2 must be a zero-value call to the CreditWell");
    const d = decodeFunctionData({ abi: BRIDGE_ABI, data: dep.data });
    if (d.functionName !== "deposit" || d.args[0] !== amountUsdc || !eq(d.args[1] as string, agent)) throw new Error("bridge guard: step 2 must deposit exactly the amount, to the agent");

    if (!eq(rs.to, p.drawbridge)) throw new Error("bridge guard: step 3 must call the Drawbridge");
    if (rs.value > p.maxNativeWei) throw new Error(`bridge guard: value ${rs.value} exceeds maxNativeWei ${p.maxNativeWei}`);
    const r = decodeFunctionData({ abi: BRIDGE_ABI, data: rs.data });
    if (r.functionName !== "raise") throw new Error("bridge guard: step 3 must be raise()");
    const [eid, to, amt, options] = r.args as [number, string, bigint, string];
    if (eid !== p.dstEid) throw new Error(`bridge guard: destination eid ${eid} is not ${p.dstEid}`);
    if (!eq(to, agent)) throw new Error("bridge guard: the crossing must pay the agent itself on the destination");
    if (amt !== amountUsdc * SCALE) throw new Error("bridge guard: raise amount must equal the deposit x 1e12");
    if (options.toLowerCase() !== lzReceiveOptions(p.lzReceiveGas)) throw new Error("bridge guard: unexpected LayerZero options");
}

export function bridgePolicyFrom(cfg: any): BridgePolicy {
    const big = (k: string) => BigInt(cfg[k]);
    return {
        chainId: Number(cfg.chainId), usdc: cfg.usdc, well: cfg.well, drawbridge: cfg.drawbridge, dstEid: Number(cfg.dstEid),
        thresholdUsdc: big("thresholdUsdc"), keepUsdc: big("keepUsdc"), minCrossingUsdc: big("minCrossingUsdc"),
        maxPerCrossingUsdc: big("maxPerCrossingUsdc"), maxPerDayUsdc: big("maxPerDayUsdc"), maxNativeWei: big("maxNativeWei"), lzReceiveGas: big("lzReceiveGas"),
    };
}
