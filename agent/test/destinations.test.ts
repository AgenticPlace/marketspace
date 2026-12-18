// Destinations (src/destinations.ts), offline: the default, the first matching row, the OVERLORD staying, nobody moved
// while an OVERLORD row could not be read, and bad rows refused at start. The shipped files are loaded too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRouter, type DestinationConfig, type Recognition } from "../src/destinations.js";

const rungs = [{ id: "member", rank: 2, label: "Member" }, { id: "player", rank: 3, label: "Player" }, { id: "overlord", rank: 7, label: "OVERLORD" }, { id: "mastermind", rank: 8, label: "MASTERMIND" }];
const rule = (id: string, rung: string) => ({ id, rung, label: `holds ${id}`, chain: 1, kind: "erc20" as const });
const known = { rungs, rules: [rule("bankon-owner", "overlord"), rule("mastermind", "mastermind"), rule("patron", "player"), rule("thot", "member")] };
const place = (id: string) => ({ id, label: id, url: `https://deltaverse.pythai.net/${id}` });
const cfg: DestinationConfig = { hosts: ["deltaverse.pythai.net"], routes: [], default: place("home") };
const who = (rung: string, holds: string[] = [], down: string[] = []): Recognition => ({
    rung: rungs.find((r) => r.id === rung)!, recognized: holds.map((id) => ({ id, label: `holds ${id}`, rung, chain: 1 })), errors: down.map((id) => ({ id, error: "RPC down" })),
});

test("no route matches: the default, and it may move on its own", () => {
    assert.deepEqual(createRouter(cfg, known)(who("member")), { ...place("home"), why: "Member", auto: true });
});

test("the first matching row wins, by holding or by rung", () => {
    const go = createRouter({ ...cfg, routes: [{ ...place("thot"), holds: "thot" }, { ...place("luv"), holds: "patron" }, { ...place("m"), rung: "member" }] }, known);
    assert.deepEqual(go(who("player", ["patron", "thot"])), { ...place("thot"), why: "holds thot", auto: true });
    assert.equal(go(who("player", ["patron"])).id, "luv");
    assert.equal(go(who("member")).id, "m");
    assert.equal(go(who("player")).id, "home");
});

test("bankon.eth stays, whatever else it holds; MASTERMIND ranks above it and goes to its own door", () => {
    const go = createRouter({ ...cfg, routes: [{ ...place("mm"), holds: ["thot", "mastermind"] }] }, known);
    const lord = who("overlord", ["mastermind"]); lord.recognized.push({ id: "bankon-owner", label: "owns bankon.eth", rung: "overlord", chain: 1 });
    assert.deepEqual(go(lord), { id: "overlord", stay: true });
    assert.equal(go(who("mastermind", ["mastermind"])).id, "mm");
});

test("an OVERLORD row that could not be read: shown, never moved; any other unread row does not matter", () => {
    const go = createRouter(cfg, known);
    assert.equal((go(who("member", [], ["bankon-owner"])) as any).auto, false);
    assert.equal((go(who("member", [], ["patron"])) as any).auto, true);
});

test("bad rows are refused at start", () => {
    const bad = (r: object, d = cfg.default) => () => createRouter({ ...cfg, routes: [{ ...place("x"), rung: "member", ...r }] as any, default: d }, known);
    for (const url of ["http://deltaverse.pythai.net/", "https://evil.example/", "javascript:alert(1)", "https://deltaverse.pythai.net@evil.example/", "https://u:p@deltaverse.pythai.net/"]) {
        assert.throws(bad({ url }), /not https on a listed host/);
        assert.throws(bad({}, { id: "d", label: "d", url }), /not https on a listed host/);
    }
    assert.throws(bad({ rung: "nobody" }), /no rung/);
    assert.throws(bad({ rung: undefined, holds: "nothing" }), /no rule/);
    assert.throws(bad({ holds: "patron" }), /one of the two/);
    assert.throws(bad({ rung: undefined }), /one of the two/);
});

test("the shipped destinations.json fits the shipped recognition.json", () => {
    const read = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
    const rec = read("recognition.json");
    const d = createRouter(read("destinations.json"), rec)({ rung: rec.rungs.find((r: any) => r.id === "member"), recognized: [], errors: [] });
    assert.deepEqual(d, { id: "marketspace", label: "Marketspace", url: "https://agenticplace.pythai.net/marketspace/", why: "Member", auto: true });
});
