// Bridge policy (Base USDC -> PAI -> raise to Hedera): decision, LayerZero options, and the guard on the exact bytes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData } from "viem";
import { BRIDGE_ABI, buildBridgeTxs, decideBridge, inspectBridgeTxs, lzReceiveOptions, SCALE, type BridgePolicy } from "../src/bridge.js";

const AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const p: BridgePolicy = {
    chainId: 84532, usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", well: "0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979",
    drawbridge: "0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa", dstEid: 40285, thresholdUsdc: 5_000_000n, keepUsdc: 0n,
    minCrossingUsdc: 1_000_000n, maxPerCrossingUsdc: 20_000_000n, maxPerDayUsdc: 50_000_000n, maxNativeWei: 2n * 10n ** 16n, lzReceiveGas: 1_000_000n,
};

test("options: LayerZero type-3 executor lzReceive, equal to OptionsBuilder's known encoding", () => {
    assert.equal(lzReceiveOptions(200_000n), "0x00030100110100000000000000000000000000030d40");
    assert.equal(lzReceiveOptions(1_000_000n), "0x000301001101000000000000000000000000000f4240");
    assert.equal(lzReceiveOptions(0n), "0x", "no added gas: empty options, the lane's enforced minimum alone");
    assert.throws(() => lzReceiveOptions(-1n), /range/);
    assert.throws(() => lzReceiveOptions(2n ** 128n), /range/);
});

test("no added gas: the raise carries empty options, and the guard refuses any that are slipped in", () => {
    const q = { ...p, lzReceiveGas: 0n };
    const txs = buildBridgeTxs(q, AGENT, 7_000_000n);
    assert.equal(txs[2].data, encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [40285, AGENT, 7_000_000n * SCALE, "0x"] }));
    assert.doesNotThrow(() => inspectBridgeTxs(txs, q, AGENT, 7_000_000n, 0n));
    assert.throws(() => inspectBridgeTxs(buildBridgeTxs(p, AGENT, 7_000_000n), q, AGENT, 7_000_000n, 0n), /options/);
    assert.throws(() => inspectBridgeTxs(txs, p, AGENT, 7_000_000n, 0n), /options/);
});

test("decide: hold under the threshold; bridge balance - keep, capped per crossing and by the daily cap left", () => {
    assert.equal(decideBridge(4_999_999n, 0n, p).action, "hold");
    assert.deepEqual([decideBridge(7_000_000n, 0n, p).action, decideBridge(7_000_000n, 0n, p).amountUsdc], ["bridge", 7_000_000n]);
    assert.equal(decideBridge(90_000_000n, 0n, p).amountUsdc, 20_000_000n, "per-crossing cap");
    assert.equal(decideBridge(90_000_000n, 45_000_000n, p).amountUsdc, 5_000_000n, "what is left of the day");
    assert.equal(decideBridge(90_000_000n, 49_500_000n, p).action, "hold", "less than minCrossing left");
    assert.equal(decideBridge(6_000_000n, 0n, { ...p, keepUsdc: 5_500_000n }).action, "hold", "keep leaves too little");
});

test("guard: the built three-step bridge passes, with amounts linked by SCALE", () => {
    const txs = buildBridgeTxs(p, AGENT, 7_000_000n);
    assert.doesNotThrow(() => inspectBridgeTxs(txs, p, AGENT, 7_000_000n, 0n));
    assert.equal(txs[2].value, p.maxNativeWei);
    assert.equal(SCALE, 10n ** 12n);
});

test("guard: refuses each tampered field, and the caps", () => {
    const amt = 7_000_000n;
    const good = () => buildBridgeTxs(p, AGENT, amt);
    const bad = (mut: (t: ReturnType<typeof good>) => void, re: RegExp, spent = 0n, a = amt) => {
        const t = good(); mut(t);
        assert.throws(() => inspectBridgeTxs(t, p, AGENT, a, spent), re);
    };
    const STRANGER = "0x000000000000000000000000000000000000dEaD";
    bad((t) => { t[0].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "approve", args: [p.well as `0x${string}`, 2n ** 256n - 1n] }); }, /approve exactly/);
    bad((t) => { t[0].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "approve", args: [STRANGER, amt] }); }, /approve exactly/);
    bad((t) => { t[0].to = STRANGER; }, /step 1/);
    bad((t) => { t[1].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "deposit", args: [amt, STRANGER] }); }, /to the agent/);
    bad((t) => { t[1].value = 1n; }, /step 2/);
    bad((t) => { t[2].to = STRANGER; }, /Drawbridge/);
    bad((t) => { t[2].value = p.maxNativeWei + 1n; }, /maxNativeWei/);
    bad((t) => { t[2].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [40419, AGENT, amt * SCALE, lzReceiveOptions(p.lzReceiveGas)] }); }, /eid 40419/);
    bad((t) => { t[2].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [40285, STRANGER, amt * SCALE, lzReceiveOptions(p.lzReceiveGas)] }); }, /agent itself/);
    bad((t) => { t[2].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [40285, AGENT, amt * SCALE + 1n, lzReceiveOptions(p.lzReceiveGas)] }); }, /x 1e12/);
    bad((t) => { t[2].data = encodeFunctionData({ abi: BRIDGE_ABI, functionName: "raise", args: [40285, AGENT, amt * SCALE, lzReceiveOptions(10n)] }); }, /options/);
    bad((t) => { t.push(t[0]); }, /expected 3/);
    bad(() => {}, /per-crossing cap/, 0n, 20_000_001n);
    bad(() => {}, /daily cap/, 45_000_000n);
});
