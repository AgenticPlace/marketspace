// The two ENSv2 rules behind mindX's identity and the VIP door (src/recognition.ts), offline: who holds mindx.eth, and
// who holds a live name under it. A claimed name is only where to look; the registry's answer decides.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRecognizer, type RecognitionConfig } from "../src/recognition.js";
const isOverlord = (r: { recognized: { rung: string }[] }) => r.recognized.some((h) => h.rung === "overlord");

const all = JSON.parse(readFileSync(new URL("../recognition.json", import.meta.url), "utf8")) as RecognitionConfig;
const cfg: RecognitionConfig = { ...all, rules: all.rules.filter((r) => r.id.startsWith("mindx-")) };
const HOLDER = "0x92d7795EF1e654543b15a3945ABe9a6B620b4871", ALICE = "0x00000000000000000000000000000000000B0b01", BOB = "0x00000000000000000000000000000000000B0B02";
const HOME = "0xD5821d21e2cF4d1B1819aCED75114d195eFb8335", ZERO = "0x0000000000000000000000000000000000000000";

function fake(o: { home?: string; names?: Record<string, string>; primary?: string | null; reverseDown?: boolean; asked?: string[] }) {
    return {
        async readContract({ address, functionName, args }: any) {
            if (address === all.ens!.ethRegistry) {
                assert.equal(args[0], "mindx");
                return functionName === "findOwner" ? HOLDER : (o.home ?? HOME);
            }
            assert.equal(address, HOME); assert.equal(functionName, "findOwner");
            o.asked?.push(args[0]);
            return o.names?.[args[0]] ?? ZERO;
        },
        async getEnsName() { if (o.reverseDown) throw new Error("reverse down"); return o.primary ?? null; },
    } as any;
}
const ids = async (f: any, me: string, names?: string[]) => (await createRecognizer(cfg, { 1: f }).recognize(me, names));

test("mindx.eth's holder is mindX, and is not OVERLORD", async () => {
    const r = await ids(fake({}), HOLDER);
    assert.deepEqual(r.recognized.map((h) => h.id), ["mindx-owner"]);
    assert.equal(r.rung.id, "owner"); assert.equal(isOverlord(r), false);
});
test("a held name opens VIP through the primary name or a claim", async () => {
    const names = { trader7: ALICE };
    for (const [o, claim] of [[{ names, primary: "trader7.mindx.eth" }, []], [{ names }, ["Trader7.mindx.eth"]], [{ names, reverseDown: true }, ["trader7.mindx.eth"]]] as const) {
        const r = await ids(fake(o), ALICE, [...claim]);
        assert.deepEqual(r.recognized.map((h) => [h.id, h.detail]), [["mindx-subname", "owns trader7.mindx.eth"]]);
        assert.equal(isOverlord(r), false);
    }
});
test("claiming a name that is someone else's, or no name at all, opens nothing", async () => {
    const f = fake({ names: { trader7: ALICE } });
    for (const claim of [["trader7.mindx.eth"], ["nobody.mindx.eth"], [], ["bankon.eth"], ["trader7.bankon.eth"]]) assert.deepEqual((await ids(f, BOB, claim)).recognized, [], String(claim));
});
test("odd claims never reach the chain", async () => {
    const asked: string[] = [];
    await ids(fake({ asked }), BOB, ["a.b.mindx.eth", "-x.mindx.eth", ".mindx.eth"]);
    await ids(fake({ asked }), BOB, ["xn_.mindx.eth", "mindx.eth", "evilmindx.eth"]);
    assert.deepEqual(asked, []);
});
test("at most three claims are read", async () => {
    const asked: string[] = []; await ids(fake({ asked }), BOB, ["a1", "a2", "a3", "a4"].map((l) => l + ".mindx.eth"));
    assert.deepEqual(asked, ["a1", "a2", "a3"]);
});
test("before mindx.eth has its registry nobody is VIP, and it is not an error", async () => {
    const r = await ids(fake({ home: ZERO, names: { trader7: ALICE } }), ALICE, ["trader7.mindx.eth"]);
    assert.deepEqual(r.recognized, []); assert.deepEqual(r.errors, []);
});

test("one OVERLORD: the other wallet that holds bankon.eth on chain is not it", async () => {
    const ME = "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169", OTHER = "0x54165AdA93FA752cfec95F3f3bAE2676D3752A99";
    const two: RecognitionConfig = { ...all, rules: all.rules.filter((r) => r.id.startsWith("bankon-")) };
    const chain = { async readContract({ functionName }: any) { return functionName === "ownerOf" ? OTHER : all.ens!.nameWrapper; }, async getEnsName() { return "bankon.eth"; } } as any;
    const at = async (a: string) => (await createRecognizer(two, { 1: chain }).recognize(a)).recognized.map((h) => h.id);
    assert.deepEqual(await at(OTHER), []); assert.deepEqual(await at(ME), ["bankon-primary"]);
});
