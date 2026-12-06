// The name desk's rules: which labels are sold, at which price tier, and what is refused before any payment.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkLabel, checkOwner, NameRefused, OrderBook, recordsFor, tierFor, vet, type NamesConfig } from "../src/names.js";

const cfg: NamesConfig = { enabled: true, parent: "agenticplace.eth", network: "sepolia", chainId: 11155111, registry: "0x4191e5AbE53c9d8f93276c7834e3b37A3AD0eCa2", minLength: 3,
    tiers: [{ maxLength: 3, product: "name3" }, { maxLength: 4, product: "name4" }, { product: "name5" }], reserved: ["admin", "agent-8004"] };
const OWNER = "0x00000000000000000000000000000000000000A1";
const book = () => new OrderBook(join(mkdtempSync(join(tmpdir(), "names-")), "orders.jsonl"));
const free = async () => false, taken = async () => true;
const code = async (p: Promise<unknown>) => { try { await p; return "ok"; } catch (e) { return e instanceof NameRefused ? e.code : `other: ${e}`; } };

test("the label rule: lowercase a-z 0-9 and hyphen, no hyphen at either end, 3 to 63 characters", () => {
    for (const ok of ["abc", "a-b", "agent-9", "a".repeat(63), "007"]) assert.equal(checkLabel(ok, cfg), ok);
    for (const bad of ["", "ab", "Abc", "a_b", "-ab", "ab-", "a.b", "a b", "ñam", "a".repeat(64)]) assert.throws(() => checkLabel(bad, cfg), NameRefused, bad);
    assert.equal(checkLabel("  abc  ", cfg), "abc"); // surrounding spaces are not part of a name
});

test("reserved labels are never sold", () => {
    assert.throws(() => checkLabel("admin", cfg), (e: any) => e.code === "reserved");
    assert.throws(() => checkLabel("agent-8004", cfg), (e: any) => e.code === "reserved");
});

test("shorter names are a dearer product", () => {
    assert.equal(tierFor("abc", cfg).product, "name3");
    assert.equal(tierFor("abcd", cfg).product, "name4");
    assert.equal(tierFor("abcde", cfg).product, "name5");
    assert.equal(tierFor("a".repeat(63), cfg).product, "name5");
});

test("the owner is a 0x address and not the zero address", () => {
    assert.equal(checkOwner(OWNER), OWNER);
    for (const bad of ["", "0x1", "0x" + "0".repeat(40), "agent.eth", OWNER + "00"]) assert.throws(() => checkOwner(bad), NameRefused, bad);
});

test("before any payment: a name in the wrong tier, already ordered, already registered, or with the desk closed is refused", async () => {
    const b = book();
    assert.equal((await vet("abcde", OWNER, "name5", cfg, b, free)).name, "abcde.agenticplace.eth");
    assert.equal(await code(vet("abc", OWNER, "name5", cfg, b, free)), "tier"); // a 3-character name cannot be bought at the cheap price
    assert.equal(await code(vet("abcde", OWNER, "name3", cfg, b, free)), "tier");
    assert.equal(await code(vet("abcde", OWNER, "name5", cfg, b, taken)), "taken");
    assert.equal(await code(vet("abcde", "nobody", "name5", cfg, b, free)), "owner");
    assert.equal(await code(vet("abcde", OWNER, "name5", { ...cfg, enabled: false }, b, free)), "disabled");
    b.add({ v: 1, name: "abcde.agenticplace.eth", label: "abcde", owner: OWNER, product: "name5", ts: 1 });
    assert.equal(await code(vet("abcde", OWNER, "name5", cfg, b, free)), "taken");
});

test("when the registry cannot be read the desk refuses, so nobody pays for a name that may be taken", async () => {
    await assert.rejects(vet("abcde", OWNER, "name5", cfg, book(), async () => { throw new Error("rpc down"); }), /rpc down/);
});

test("the order book appends one line per order and refuses a second order for the same label", () => {
    const dir = mkdtempSync(join(tmpdir(), "names-")), file = join(dir, "orders.jsonl"), b = new OrderBook(file);
    b.add({ v: 1, name: "one.agenticplace.eth", label: "one", owner: OWNER, product: "name3", payer: "0.0.5", tx: "0.0.5@1.2", ts: 1 });
    b.add({ v: 1, name: "three.agenticplace.eth", label: "three", owner: OWNER, product: "name5", ts: 2 });
    assert.throws(() => b.add({ v: 1, name: "one.agenticplace.eth", label: "one", owner: OWNER, product: "name3", ts: 3 }), (e: any) => e.code === "taken");
    assert.equal(readFileSync(file, "utf8").trim().split("\n").length, 2);
    assert.deepEqual(b.all().map((o) => o.label), ["one", "three"]);
});

test("the records file for a paid order registers the name to its owner and nothing else", () => {
    const r = recordsFor({ v: 1, name: "one.agenticplace.eth", label: "one", owner: OWNER, product: "name3", ts: 1 }) as any;
    assert.equal(r.label, "one"); assert.equal(r.owner, OWNER); assert.equal(r.signer, OWNER);
    assert.deepEqual(r.addresses, [{ coinType: 60, address: OWNER }]);
    assert.deepEqual([r.registrations, r.accounts, r.paymentPreference], [[], [], []]);
});
