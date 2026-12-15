// Fixes from the x402 audit (AgenticPlace/x402 AUDIT.md, 2026-12-14): the admin port refuses browsers, and signerd's
// spending routes run one at a time. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adminRefusal } from "../src/admin-guard.js";
import { serial } from "../src/serial.js";

const H = (o: Record<string, string>) => new Headers(o);

test("admin guard: curl passes; browsers, foreign hosts and missing tokens are refused", () => {
    assert.equal(adminRefusal(H({ host: "127.0.0.1:8403" }), 8403), undefined, "curl");
    assert.equal(adminRefusal(H({ host: "localhost:8403", "sec-fetch-site": "none" }), 8403), undefined, "typed in the address bar");
    assert.match(adminRefusal(H({ host: "127.0.0.1:8403", origin: "https://evil.example" }), 8403)!, /browser/);
    assert.match(adminRefusal(H({ host: "127.0.0.1:8403", origin: "null" }), 8403)!, /browser/, "sandboxed iframe");
    assert.match(adminRefusal(H({ host: "127.0.0.1:8403", "sec-fetch-site": "cross-site" }), 8403)!, /browser/);
    assert.match(adminRefusal(H({ host: "rebind.evil.example:8403" }), 8403)!, /loopback/, "DNS rebinding");
    assert.match(adminRefusal(H({ host: "127.0.0.1:9999" }), 8403)!, /loopback/);
    assert.match(adminRefusal(H({ host: "127.0.0.1:8403" }), 8403, "s3cret")!, /token/);
    assert.match(adminRefusal(H({ host: "127.0.0.1:8403", authorization: "Bearer nope" }), 8403, "s3cret")!, /token/);
    assert.equal(adminRefusal(H({ host: "127.0.0.1:8403", authorization: "Bearer s3cret" }), 8403, "s3cret"), undefined);
});

test("serial: two spends at once cannot both read the same 24 h total", async () => {
    const lane = serial();
    let spent = 0n;
    const cap = 100n;
    const spend = (n: bigint) => lane(async () => {
        const seen = spent;                                  // read the total
        await new Promise((r) => setTimeout(r, 20));         // the network call in between
        if (seen + n > cap) throw new Error("daily cap");
        spent = seen + n;                                    // record
    });
    const r = await Promise.allSettled([spend(60n), spend(60n), spend(30n)]);
    assert.deepEqual(r.map((x) => x.status), ["fulfilled", "rejected", "fulfilled"]);
    assert.equal(spent, 90n);
    // A failed job does not stop the lane.
    await assert.rejects(lane(async () => { throw new Error("boom"); }), /boom/);
    assert.equal(await lane(async () => 1), 1);
});
