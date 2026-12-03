// Builder payments are tests, not revenue: the agent's booking (src/books.ts) and the /markets/ page (markets/app.js)
// apply the same rule. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { earnKind } from "../src/books.js";

const market = JSON.parse(readFileSync(new URL("../market.json", import.meta.url), "utf8"));
const pageCfg = JSON.parse(readFileSync(new URL("../../markets/config.json", import.meta.url), "utf8"));
createRequire(import.meta.url)("../../markets/app.js");
const M = (globalThis as any).Markets;
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
const msg = (seq: number, o: unknown) => ({ sequence_number: seq, consensus_timestamp: `1800000000.${seq}`, message: b64(o) });

test("earnKind: a payer on the builder list is a test; anyone else, or an unknown payer, earns", () => {
    const B = market.builderAccounts as string[];
    assert.equal(earnKind("0.0.11597507", B), "test", "operator testnet account");
    assert.equal(earnKind("0x10f7ee226b16bea7f365dc1edef159fc1957d169", B), "test", "EVM address, any case");
    assert.equal(earnKind("0.0.11716440", B), "earn", "another team (oracle7.lien.eth payTo)");
    assert.equal(earnKind(undefined, B), "earn");
    assert.equal(earnKind("0.0.11597507", []), "earn", "no list, no reclassification");
    assert.equal(earnKind("0.0.115975070", B), "earn", "exact match only, no prefix match");
});

test("market.json and markets/config.json carry the same builder list", () => {
    assert.deepEqual(market.builderAccounts, pageCfg.builderAccounts);
});

test("page: an earn line from a builder account shows as a test and leaves revenue alone; decisions are counted, not totalled", () => {
    M.setConfigForTest(pageCfg);
    const lines = [
        msg(1, { v: 1, kind: "earn", amount: "5000000", asset: "0.0.0", counterparty: "0.0.11716440", resource: "/signal" }),
        msg(2, { v: 1, kind: "earn", amount: "9000000", asset: "0.0.0", counterparty: "0.0.11597507", resource: "/signal" }),
        msg(3, { v: 1, kind: "test", amount: "1000000", asset: "0.0.0", counterparty: "0x10F7EE226B16BEA7F365DC1EDEF159FC1957D169", resource: "/research" }),
        msg(4, { v: 1, kind: "spend", amount: "1000000", asset: "0.0.0", counterparty: "0.0.11716440", resource: "data:oracle7" }),
        msg(5, { v: 1, kind: "decision", verdict: "block", rule: "maxPerDay", action: "swap" }),
        msg(6, { v: 1, kind: "defi.decision", action: "hold" }),
        msg(7, { v: 1, kind: "gift", amount: "1" }),
    ].map((m) => M.ledgerLine(m)) as any[];
    assert.equal(lines[0].kind, "earn");
    assert.equal(lines[1].kind, "test"); assert.equal(lines[1].reclassified, true);
    assert.equal(lines[2].kind, "test");
    assert.equal(lines[4].kind, "decision"); assert.match(lines[4].resource, /block · swap · maxPerDay/);
    assert.equal(lines[5].kind, "decision", "sweep.ts's existing defi.decision lines are no longer shown as bad");
    assert.ok(lines[6].bad);
    const t = M.ledgerTotals(lines);
    assert.equal(t.hbar.earned, 5000000n, "only the third party's payment is revenue");
    assert.equal(t.hbar.spent, 1000000n);
    assert.equal(t.tests, 2);
    assert.equal(t.decisions, 2);
});
