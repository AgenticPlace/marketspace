// Requests for <label>.mindx.eth (src/mindx-requests.ts), offline: a wallet asks, only the holder of mindx.eth confirms,
// and a request is marked issued only when the registry shows the asker as the owner. Also over HTTP through login333's
// own sessions, so the routes are tested as the page calls them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { mountRequests, RequestBook, requests, type RequestConfig } from "../src/mindx-requests.js";

const cfg = JSON.parse(readFileSync(new URL("../mindx-requests.json", import.meta.url), "utf8")) as RequestConfig;
const HOLDER = "0x92d7795EF1e654543b15a3945ABe9a6B620b4871", BANKON = "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", ALICE = "0x00000000000000000000000000000000000B0b01";
const ZERO = "0x0000000000000000000000000000000000000000", TX = "0x" + "ab".repeat(32);
const recognise = async (evm: string) => ({ recognized: evm.toLowerCase() === HOLDER.toLowerCase() ? [{ id: "mindx-owner" }] : [] });
function setup(chain: Record<string, string> = {}, readable = true) {
    const path = join(mkdtempSync(join(tmpdir(), "mxr-")), "book.json"), book = new RequestBook(path);
    const r = requests(cfg, book, recognise, async (l) => (readable ? (chain[l] ?? ZERO) : null) as any, () => "2026-12-14T00:00:00.000Z");
    return { r, path, chain };
}
const refused = async (p: Promise<unknown>, code: number) => { await assert.rejects(p, (e: any) => { assert.equal(e.code, code, e.message); return true; }); };

test("the reserved list is the one the registrar reserves", () => {
    const deploy = JSON.parse(readFileSync(new URL("../../deploy/mindx-names.config.json", import.meta.url), "utf8"));
    assert.deepEqual(cfg.reserved, deploy.reserved);
});
test("bankon.eth asks; the request waits; only mindx.eth's holder confirms it", async () => {
    const { r } = setup();
    const q = await r.ask(BANKON as any, "Client-One.mindx.eth", "for the agent");
    assert.equal(q.label, "client-one"); assert.equal(q.status, "pending"); assert.equal(q.owner, BANKON);
    await refused(r.decide(BANKON as any, "client-one", "confirm"), 403);
    await refused(r.decide(ALICE as any, "client-one", "confirm"), 403);
    const c = await r.decide(HOLDER as any, "client-one", "confirm");
    assert.equal(c.status, "confirmed"); assert.equal(c.decidedBy, HOLDER);
    assert.deepEqual(c.history.map((h) => h.status), ["pending", "confirmed"]);
});
test("issued only when the registry shows the asker", async () => {
    const { r, chain } = setup();
    await r.ask(BANKON as any, "client-one"); await r.decide(HOLDER as any, "client-one", "confirm");
    await refused(r.issued(HOLDER as any, "client-one", TX), 409);          // not on chain yet
    chain["client-one"] = ALICE; await refused(r.issued(HOLDER as any, "client-one", TX), 409);   // someone else holds it
    chain["client-one"] = BANKON;
    await refused(r.issued(BANKON as any, "client-one", TX), 403);          // only the holder reports it
    await refused(r.issued(HOLDER as any, "client-one", "0x12"), 400);
    const done = await r.issued(HOLDER as any, "client-one", TX);
    assert.equal(done.status, "issued"); assert.equal(done.tx, TX);
    await refused(r.ask(ALICE as any, "client-one"), 409);                   // an issued label stays taken
});
test("refusals: bad, reserved, taken, twice, too many", async () => {
    const { r, chain } = setup({ taken: ALICE });
    await refused(r.ask(ALICE as any, "-bad"), 400);
    await refused(r.ask(ALICE as any, "mastermind"), 409);
    await refused(r.ask(ALICE as any, "taken"), 409);
    await r.ask(ALICE as any, "one"); await refused(r.ask(ALICE as any, "one"), 409); await refused(r.ask(BANKON as any, "one"), 409);
    await r.ask(ALICE as any, "two"); await r.ask(ALICE as any, "three"); await refused(r.ask(ALICE as any, "four"), 429);
    await refused(r.ask(ALICE as any, "x", "y".repeat(cfg.noteMax + 1)), 400);
    void chain;
});
test("withdraw and decline free the label; a confirmed request cannot be withdrawn", async () => {
    const { r } = setup();
    await r.ask(ALICE as any, "one"); await refused(r.withdraw(BANKON as any, "one"), 404);
    assert.equal((await r.withdraw(ALICE as any, "one")).status, "withdrawn");
    await r.ask(BANKON as any, "one"); assert.equal((await r.decide(HOLDER as any, "one", "decline")).status, "declined");
    await r.ask(ALICE as any, "one"); await r.decide(HOLDER as any, "one", "confirm");
    await refused(r.withdraw(ALICE as any, "one"), 409);
});
test("asking works before mindx.eth has its registry; issuing waits for it", async () => {
    const { r } = setup({}, false);
    await r.ask(ALICE as any, "early"); await r.decide(HOLDER as any, "early", "confirm");
    await refused(r.issued(HOLDER as any, "early", TX), 503);
});
test("the book survives a restart", async () => {
    const { r, path } = setup();
    await r.ask(ALICE as any, "kept");
    assert.equal(new RequestBook(path).open("kept")!.owner, ALICE);
});
test("over HTTP: sessions decide who may do what; the list is public", async () => {
    const { r } = setup();
    const app = new Hono(), tokens: Record<string, string> = { a: ALICE, b: BANKON, h: HOLDER };
    mountRequests({ app: app as any, session: (t) => { const k = String(t ?? "").replace(/^Bearer\s+/, ""); return tokens[k] ? { evm: tokens[k] as any } : null; } }, r);
    const post = (path: string, tok: string | null, b: unknown) => app.request(path, { method: "POST", headers: { "content-type": "application/json", ...(tok ? { authorization: "Bearer " + tok } : {}) }, body: JSON.stringify(b) });
    assert.equal((await post("/mindx/request", null, { label: "web" })).status, 401);
    assert.equal((await post("/mindx/request", "b", { label: "web" })).status, 200);
    assert.equal((await post("/mindx/decide", "b", { label: "web", decision: "confirm" })).status, 403);
    const ok = await post("/mindx/decide", "h", { label: "web", decision: "confirm" });
    assert.equal(ok.status, 200); assert.equal((await ok.json()).request.status, "confirmed");
    const list = await (await app.request("/mindx/requests")).json();
    assert.deepEqual(list.requests.map((x: any) => [x.label, x.owner, x.status]), [["web", BANKON, "confirmed"]]);
    assert.equal(list.requests[0].history, undefined);
    assert.equal((await app.request("/mindx/request", { method: "POST", headers: { authorization: "Bearer a" }, body: "{not json" })).status, 400);
});
