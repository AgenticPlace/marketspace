// The /markets/ page's crossings view and multi-asset ledger (markets/app.js), against a fake JSON-RPC that serves
// logs encoded with viem exactly as DrawbridgeV2 emits them. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { encodeAbiParameters, encodeEventTopics, parseAbi, pad, toHex } from "viem";

createRequire(import.meta.url)("../../markets/app.js");
const M = (globalThis as any).Markets;
const ABI = parseAbi([
    "event GateOpened(bytes32 indexed id, address from, uint32 dstEid, address to, uint256 amt)",
    "event GateClosed(bytes32 indexed id, uint256 inFlightAfter)",
    "event Slammed(bytes32 indexed id, address to, uint256 amt)",
    "event ReclaimRequested(bytes32 indexed id)",
]);
const BRIDGE = "0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39";
const AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const id = (n: number) => pad(toHex(n), { size: 32 });
const tx = (n: number) => pad(toHex(1000 + n), { size: 32 });
const NOW = 1_800_000_000, DAY = 86400;
let li = 0;
function log(block: number, ev: "GateOpened" | "GateClosed" | "Slammed" | "ReclaimRequested", cid: `0x${string}`, data: `0x${string}` = "0x") {
    return { address: BRIDGE.toLowerCase(), blockNumber: toHex(block), logIndex: toHex(li++), transactionHash: tx(block), topics: encodeEventTopics({ abi: ABI, eventName: ev, args: { id: cid } } as any), data };
}
const opened = (block: number, cid: `0x${string}`, amt: bigint) => log(block, "GateOpened", cid, encodeAbiParameters([{ type: "address" }, { type: "uint32" }, { type: "address" }, { type: "uint256" }], [AGENT, 40285, AGENT, amt]));

const LOGS = [
    log(400, "GateClosed", id(9)), // outside the scanned window: never seen
    opened(600, id(1), 7n * 10n ** 18n), log(610, "GateClosed", id(1), encodeAbiParameters([{ type: "uint256" }], [0n])),
    opened(620, id(2), 1n * 10n ** 18n), log(630, "Slammed", id(2), encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [AGENT, 10n ** 18n])),
    opened(700, id(3), 5n * 10n ** 17n), // fresh, open
    opened(710, id(4), 2n * 10n ** 18n), // 31 days old, open
    opened(720, id(5), 3n * 10n ** 18n), log(900, "ReclaimRequested", id(5)),
    log(950, "GateClosed", id(6)), // opened before the window, closed inside it
    opened(960, id(7), 4n * 10n ** 18n), // record gone, no closing event seen
];
const ONCHAIN: Record<string, [number, number]> = { [id(3)]: [1, NOW - 3600], [id(4)]: [1, NOW - 31 * DAY], [id(5)]: [1, NOW - 40 * DAY], [id(7)]: [0, 0] };
const LANDED: Record<string, number> = { [id(1)]: 1, [id(2)]: 2, [id(3)]: 0 };
const calls: any[] = [];
(globalThis as any).fetch = async (_url: string, init: any) => {
    const body = JSON.parse(init.body), batch = Array.isArray(body);
    if (batch) assert.ok(!body.some((c: any) => c.method === "eth_getLogs"), "eth_getLogs is never batched");
    const out = (batch ? body : [body]).map((c: any) => {
        calls.push(c);
        const r = (result: unknown) => ({ jsonrpc: "2.0", id: c.id, result });
        if (c.method === "eth_blockNumber") return r(toHex(1000));
        if (c.method === "eth_getLogs") {
            const { fromBlock, toBlock, topics } = c.params[0];
            assert.equal(topics[0].length, 4, "one query for all four events");
            return r(LOGS.filter((l) => Number(l.blockNumber) >= Number(fromBlock) && Number(l.blockNumber) <= Number(toBlock)));
        }
        if (c.method === "eth_call") {
            const data: string = c.params[0].data, sel = data.slice(2, 10), arg = `0x${data.slice(10)}`;
            if (sel === M.CSEL.RECLAIM_DELAY) return r(pad(toHex(30 * DAY), { size: 32 }));
            if (sel === M.CSEL.crossings) {
                const [gate, at] = ONCHAIN[arg] ?? [0, 0];
                return r(encodeAbiParameters([{ type: "address" }, { type: "address" }, { type: "uint32" }, { type: "uint128" }, { type: "uint64" }, { type: "uint8" }], [gate ? AGENT : "0x0000000000000000000000000000000000000000", gate ? AGENT : "0x0000000000000000000000000000000000000000", gate ? 40285 : 0, 0n, BigInt(at), gate]));
            }
            if (sel === M.CSEL.landed) return r(pad(toHex(LANDED[arg] ?? 0), { size: 32 }));
        }
        return { jsonrpc: "2.0", id: c.id, error: { code: -32601, message: "no" } };
    });
    return new Response(JSON.stringify(batch ? out : out[0]));
};

test("crossings: every outcome reads as OPEN or CLOSED, from the events plus the crossings(id) record", async () => {
    const r = await M.readCrossings({ rpc: "http://fake" }, { address: BRIDGE, fromBlock: "TODO", logChunk: 100, maxChunks: 5 });
    assert.equal(r.ok, true);
    assert.deepEqual([r.from, r.head, r.delay, r.missed], [501, 1000, 30 * DAY, 0], "newest 5 x 100 blocks");
    assert.equal(calls.filter((c) => c.method === "eth_getLogs").length, 5, "one getLogs per chunk");
    const st = Object.fromEntries(r.crossings.map((c: any) => [Number(c.id), { ...M.crossingState(c, c.onchain, NOW, r.delay), c }]));
    assert.equal(st[9], undefined, "a log before the window is not read");
    assert.deepEqual([st[1].state, st[1].detail], ["CLOSED", "minted on the destination and confirmed back"]);
    assert.equal(st[1].c.amt, 7n * 10n ** 18n);
    assert.equal(st[1].c.to.toLowerCase(), AGENT.toLowerCase());
    assert.equal(st[1].c.dstEid, 40285);
    assert.deepEqual([st[2].state, st[2].cls], ["CLOSED", "warn"], "bounced and refunded");
    assert.deepEqual([st[3].state, st[3].detail], ["OPEN", "in flight"]);
    assert.deepEqual([st[4].state, st[4].detail], ["OPEN", "late: anyone may call slam() to settle it"]);
    assert.equal(st[4].due, NOW - DAY);
    assert.match(st[5].detail, /reclaim requested/);
    assert.equal(st[6].state, "CLOSED");
    assert.equal(st[6].c.openTx, undefined, "opened before the scanned blocks");
    assert.match(st[7].detail, /closing event is before the scanned blocks/);
    assert.deepEqual(r.crossings.map((c: any) => Number(c.id)), [7, 6, 5, 4, 3, 2, 1], "newest first");
    assert.equal(calls.filter((c) => c.method === "eth_call" && c.params[0].data.startsWith(`0x${M.CSEL.crossings}`)).length, 4, "the record is read only for crossings with no closing event");
});

test("crossings: an unreachable node is not a verdict; the destination's landed(id) is read", async () => {
    assert.equal(M.crossingState({ id: "0x1" }, { down: true }, NOW, 30 * DAY).state, "?");
    assert.deepEqual(await M.readLanded({ rpc: "http://fake" }, BRIDGE, [id(1), id(2), id(3)]), [1, 2, 0]);
});

test("ledger: HBAR and Base USDC totalled apart; bridge and fund lines are neither revenue nor cost; unknown assets not totalled", () => {
    const msg = (o: object, n: number) => ({ sequence_number: n, consensus_timestamp: "1800000000.0", message: Buffer.from(JSON.stringify(o)).toString("base64") });
    const lines = [
        msg({ kind: "earn", amount: "7500000", asset: "0.0.0" }, 1),
        msg({ kind: "earn", amount: "15000", rail: "base", asset: "eip155:84532/0x036CbD53842c5426634e7929541eC2318f3dCF7e" }, 2),
        msg({ kind: "spend", amount: "2975862", asset: "0.0.0", resource: "hedera:fees" }, 3),
        msg({ kind: "bridge", amount: "7000000", rail: "base", asset: "eip155:84532/0x036CbD53842c5426634e7929541eC2318f3dCF7e" }, 4),
        msg({ kind: "earn", amount: "5", asset: "0.0.999" }, 5),
        msg({ kind: "earn", amount: "100000000" }, 6), // no asset: HBAR, as before
        msg({ kind: "mint", amount: "1" }, 7),
        msg({ kind: "fund", amount: "6000000000", asset: "0.0.0", resource: "allowance:draw" }, 8),
    ].map((m) => M.ledgerLine(m)) as any[];
    assert.deepEqual(lines.map((l: any) => l.unit ?? l.bad), ["hbar", "usdc", "hbar", "usdc", "raw", "hbar", "no kind earn|test|spend|bridge|fund|decision", "hbar"]);
    assert.equal(lines[1].rail, "base");
    const t = M.ledgerTotals(lines);
    assert.deepEqual([t.hbar.earned, t.hbar.spent, t.usdc.earned, t.usdc.spent, t.bridged, t.raw], [107500000n, 2975862n, 15000n, 0n, 1, 1]);
    assert.equal(t.funded, 6000000000n, "an owner top-up is counted apart: never earned");
    assert.equal(M.fixed(15000n, 6, "USDC"), "0.015 USDC");
    assert.equal(M.fixed(7n * 10n ** 18n, 18, "PAI"), "7 PAI");
    assert.equal(M.fixed(-1234567890n, 6, "USDC"), "−1,234.56789 USDC");
});
