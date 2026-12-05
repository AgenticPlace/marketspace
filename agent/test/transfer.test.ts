// Programmable transfers (send / cross / redeem on Base and Hedera): the intent checks and the guard on the exact bytes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeFunctionData } from "viem";
import { buildTransfer, checkIntent, inspectTransfer, intentFrom, TRANSFER_ABI, transferPolicyFrom, type TransferPolicy } from "../src/transfer.js";
import { lzReceiveOptions } from "../src/bridge.js";

const AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const FRIEND = "0x000000000000000000000000000000000000bEEF";
const STRANGER = "0x000000000000000000000000000000000000dEaD";
const DRAW = "0xA3c0B8D9d9f4F68f3b62739E47b282c5208CDFaa";
const BASE_PAI = "0xeD02b6f99C2BA04EDf4A5c947B3D468B47De59aE";
const HTOKEN = "0x0000000000000000000000000000000000abcdef";
const WELL = "0xBD9d33b95F1998e2B6dabAd873f9067cE85ab979";
const E = 10n ** 18n;
const p: TransferPolicy = {
    chains: {
        base: { chainId: 84532, rpc: "", drawbridge: DRAW, token: BASE_PAI, tokenDecimals: 18, well: WELL, dstEids: [40285], maxNativeWire: 2n * 10n ** 16n },
        hedera: { chainId: 296, rpc: "", drawbridge: DRAW, token: HTOKEN, tokenDecimals: 6, dstEids: [40245], maxNativeWire: 20n * E },
    },
    payees: [FRIEND],
    maxPerTransferPai: 20n * E,
    maxPerDayPai: 50n * E,
    lzReceiveGas: 1_000_000n,
};

test("send: PAI on Base moves 18-dp units; hbarPAI on Hedera moves 6-dp units", () => {
    const b = buildTransfer({ kind: "send", chain: "base", to: FRIEND, amountPai: 3n * E }, p, AGENT);
    assert.equal(b[0].to, BASE_PAI);
    assert.equal(b[0].data, encodeFunctionData({ abi: TRANSFER_ABI, functionName: "transfer", args: [FRIEND, 3n * E] }));
    const h = buildTransfer({ kind: "send", chain: "hedera", to: FRIEND, amountPai: 3n * E }, p, AGENT);
    assert.equal(h[0].to.toLowerCase(), HTOKEN);
    assert.equal(h[0].data, encodeFunctionData({ abi: TRANSFER_ABI, functionName: "transfer", args: [FRIEND, 3_000_000n] }));
    for (const [i, t] of [[{ kind: "send", chain: "base", to: FRIEND, amountPai: 3n * E }, b], [{ kind: "send", chain: "hedera", to: FRIEND, amountPai: 3n * E }, h]] as const)
        assert.doesNotThrow(() => inspectTransfer(t as any, i as any, p, AGENT, 0n));
});

test("cross: both directions build one raise with the configured options and the chain's fee ceiling", () => {
    const up = { kind: "cross", chain: "base", dstEid: 40285, to: AGENT, amountPai: 5n * E } as const;
    const down = { kind: "cross", chain: "hedera", dstEid: 40245, to: AGENT, amountPai: 5n * E } as const;
    const tu = buildTransfer(up, p, AGENT), td = buildTransfer(down, p, AGENT);
    assert.equal(tu[0].value, 2n * 10n ** 16n);
    assert.equal(td[0].value, 20n * E, "Hedera ceiling in weibars");
    assert.doesNotThrow(() => inspectTransfer(tu, up, p, AGENT, 0n));
    assert.doesNotThrow(() => inspectTransfer(td, down, p, AGENT, 0n));
});

test("redeem: Base only, always back to the agent", () => {
    const i = { kind: "redeem", chain: "base", amountPai: 2n * E } as const;
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(i, p, AGENT), i, p, AGENT, 0n));
    assert.throws(() => checkIntent({ kind: "redeem", chain: "hedera" as any, amountPai: E }, p, AGENT, 0n), /Base only/);
});

test("intent checks: recipient list, caps, dust, routes", () => {
    const ok = { kind: "send", chain: "base", to: FRIEND, amountPai: E } as const;
    assert.doesNotThrow(() => checkIntent(ok, p, AGENT, 0n));
    assert.throws(() => checkIntent({ ...ok, to: STRANGER }, p, AGENT, 0n), /not on policy.transfer.payees/);
    assert.throws(() => checkIntent({ ...ok, amountPai: 21n * E }, p, AGENT, 0n), /per-transfer cap/);
    assert.throws(() => checkIntent(ok, p, AGENT, 50n * E), /daily cap/);
    assert.throws(() => checkIntent({ ...ok, amountPai: E + 1n }, p, AGENT, 0n), /1e12/);
    assert.throws(() => checkIntent({ ...ok, amountPai: 0n }, p, AGENT, 0n), /positive/);
    assert.throws(() => checkIntent({ kind: "cross", chain: "base", dstEid: 40428, to: AGENT, amountPai: E }, p, AGENT, 0n), /not allowed/);
    assert.throws(() => checkIntent({ ...ok, chain: "hedera" }, { ...p, chains: { base: p.chains.base } }, AGENT, 0n), /not configured/);
});

test("guard: refuses each tampered field", () => {
    const send = { kind: "send", chain: "base", to: FRIEND, amountPai: E } as const;
    const cross = { kind: "cross", chain: "base", dstEid: 40285, to: AGENT, amountPai: E } as const;
    const t = (i: any) => buildTransfer(i, p, AGENT);
    assert.throws(() => inspectTransfer([{ ...t(send)[0], to: STRANGER as any }], send, p, AGENT, 0n), /PAI token/);
    assert.throws(() => inspectTransfer([{ ...t(send)[0], data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "transfer", args: [STRANGER, E] }) }], send, p, AGENT, 0n), /exactly the amount/);
    assert.throws(() => inspectTransfer([{ ...t(send)[0], value: 1n }], send, p, AGENT, 0n), /zero-value/);
    assert.throws(() => inspectTransfer([...t(send), ...t(send)], send, p, AGENT, 0n), /expected 1/);
    assert.throws(() => inspectTransfer([{ ...t(cross)[0], value: 10n ** 17n }], cross, p, AGENT, 0n), /maxNativeWire/);
    assert.throws(() => inspectTransfer([{ ...t(cross)[0], data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "raise", args: [40285, FRIEND, E, lzReceiveOptions(1_000_000n)] }) }], cross, p, AGENT, 0n), /differ from the intent/);
    assert.throws(() => inspectTransfer([{ ...t(cross)[0], data: encodeFunctionData({ abi: TRANSFER_ABI, functionName: "raise", args: [40285, AGENT, E, lzReceiveOptions(50_000n)] }) }], cross, p, AGENT, 0n), /options/);
    assert.throws(() => inspectTransfer([{ ...t(cross)[0], to: BASE_PAI as any }], cross, p, AGENT, 0n), /Drawbridge/);
});

test("JSON: intents parse; the policy is off unless enabled and per-chain addresses are filled", () => {
    assert.deepEqual(intentFrom({ kind: "cross", chain: "hedera", dstEid: "40245", to: AGENT, amountPai: "1000000000000000000" }), { kind: "cross", chain: "hedera", dstEid: 40245, to: AGENT, amountPai: E });
    assert.throws(() => intentFrom({ kind: "steal" }), /kind/);
    assert.equal(transferPolicyFrom({ enabled: false }), undefined);
    const tp = transferPolicyFrom({ enabled: true, payees: [], maxPerTransferPai: "1", maxPerDayPai: "2", lzReceiveGas: "1000000", chains: { base: { chainId: 84532, drawbridge: DRAW, token: "", dstEids: [40285], maxNativeWire: "1" } } })!;
    assert.deepEqual(Object.keys(tp.chains), [], "a chain without its token address is not configured");
});

test("prepaid return fare (FINDINGS 31): Hedera -> Base carries exactly one native drop to Base's Troll, capped", async () => {
    const { nativeDropOption } = await import("../src/bridge.js");
    const { crossOptions } = await import("../src/transfer.js");
    const TROLL = "0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0";
    const pp: TransferPolicy = { ...p, chains: { ...p.chains, hedera: { ...p.chains.hedera!, prepayReturn: { troll: TROLL, maxDrop: 5n * 10n ** 14n } } } };
    const i = { kind: "cross", chain: "hedera", dstEid: 40245, to: AGENT, amountPai: E } as const;
    const fare = 113736257319719n, drop = fare + fare / 10n; // Base's live ackFee(40285), 2026-12-04
    const t = buildTransfer(i, pp, AGENT, drop);
    assert.equal(crossOptions(pp.chains.hedera!, pp, drop), `${lzReceiveOptions(1_000_000n)}${nativeDropOption(drop, TROLL)}`);
    assert.doesNotThrow(() => inspectTransfer(t, i, pp, AGENT, 0n, drop));
    // the drop in the options is the one the signer read: a different amount, a missing drop, or an over-cap drop is refused
    assert.throws(() => inspectTransfer(t, i, pp, AGENT, 0n, drop + 1n), /options/);
    assert.throws(() => buildTransfer(i, pp, AGENT), /read the far ackFee/);
    assert.throws(() => buildTransfer(i, pp, AGENT, 6n * 10n ** 14n), /maxDrop/);
    const evil = encodeFunctionData({ abi: TRANSFER_ABI, functionName: "raise", args: [40245, AGENT, E, `${lzReceiveOptions(1_000_000n)}${nativeDropOption(drop, STRANGER)}`] });
    assert.throws(() => inspectTransfer([{ ...t[0], data: evil }], i, pp, AGENT, 0n, drop), /options/, "a drop to anyone but the Troll is refused");
    // Base -> Hedera is unchanged (no prepay configured there)
    const up = { kind: "cross", chain: "base", dstEid: 40285, to: AGENT, amountPai: E } as const;
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(up, pp, AGENT), up, pp, AGENT, 0n));
    assert.equal(nativeDropOption(1000000n, TROLL).length, 2 + 4 + 2 + 32 + 64);
});

test("no added gas: a crossing carries empty options, and a prepaid return fare is a type-3 header plus the drop alone", async () => {
    const { nativeDropOption } = await import("../src/bridge.js");
    const { crossOptions } = await import("../src/transfer.js");
    const TROLL = "0x8C82CB82eE72B1d1bfFb7347EC1604978f9D9fc0";
    const z: TransferPolicy = { ...p, lzReceiveGas: 0n, chains: { ...p.chains, hedera: { ...p.chains.hedera!, prepayReturn: { troll: TROLL, maxDrop: 5n * 10n ** 14n } } } };
    const drop = 125109883051690n;
    assert.equal(crossOptions(z.chains.base!, z), "0x");
    assert.equal(crossOptions(z.chains.hedera!, z, drop), `0x0003${nativeDropOption(drop, TROLL)}`);
    const up = { kind: "cross", chain: "base", dstEid: 40285, to: AGENT, amountPai: E } as const;
    const down = { kind: "cross", chain: "hedera", dstEid: 40245, to: AGENT, amountPai: E } as const;
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(up, z, AGENT), up, z, AGENT, 0n));
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(down, z, AGENT, drop), down, z, AGENT, 0n, drop));
    // options built for one setting never pass the guard of the other
    assert.throws(() => inspectTransfer(buildTransfer(up, p, AGENT), up, z, AGENT, 0n), /options/);
    assert.throws(() => inspectTransfer(buildTransfer(up, z, AGENT), up, p, AGENT, 0n), /options/);
});

test("routes and the return fare: endpoint ids name the two chains; the fare is the far ackFee plus 10 %", async () => {
    const { CHAIN_EID, chainOfEid, returnFareDrop } = await import("../src/transfer.js");
    assert.deepEqual(CHAIN_EID, { base: 40245, hedera: 40285 });
    assert.deepEqual([chainOfEid(40245), chainOfEid(40285), chainOfEid(40428)], ["base", "hedera", undefined]);
    assert.equal(returnFareDrop(113736257319719n), 125109883051690n, "the drop recorded for the first return-fare crossing");
    assert.equal(returnFareDrop(9n), 9n, "integer division: under 10 units the margin rounds to nothing");
    assert.throws(() => returnFareDrop(0n), /no return fare/);
});
