// The holder doors (src/access.ts), offline with real sessions and a fake recogniser: what is inside a door is sent only
// to a wallet whose door is open, the public list never carries it, and an unread chain opens nothing.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { access } from "../src/access.js";
import { createRouter } from "../src/destinations.js";
import { createLogin333 } from "../src/login333.js";

const read = (f: string) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const rec = read("recognition.json"), doors = read("access.json").doors;
const me = privateKeyToAccount(generatePrivateKey());
const hit = (id: string, more = {}) => { const r = rec.rules.find((x: any) => x.id === id); return { id, label: r.label, rung: r.rung, chain: r.chain, ...more }; };
async function ask(recognized: any[], errors: any[] = [], signed = true) {
    const recognize: any = async () => ({ rung: rec.rungs[1], recognized, errors });
    const L = createLogin333({ domain: "agenticplace.pythai.net", secret: "s", chains: [{ id: "eip155:1", name: "Ethereum", module: "evm" }] as any, recognize });
    access(L as any, recognize, doors, rec);
    const ch = L.challenge("eip155:1", me.address), v: any = await L.verify({ nonce: ch.nonce, signature: await me.signMessage({ message: ch.message }) });
    const r = await L.app.request("/access/mine", { headers: signed ? { authorization: `Bearer ${v.token}` } : {} }), text = await r.text();
    return { status: r.status, text, body: JSON.parse(text), list: await (await L.app.request("/access")).text() };
}
const states = (b: any) => Object.fromEntries(b.doors.map((d: any) => [d.id, d.door]));

test("no session: 401; the public list says what a door needs and nothing of what is inside", async () => {
    const r = await ask([], [], false);
    assert.equal(r.status, 401);
    assert.match(r.list, /1,000,000 LUV/);
    for (const d of doors) assert.ok(!r.list.includes(d.inside.say) && !r.list.includes('"inside"'));
});
test("a wallet that holds none: every door closed, nothing inside is sent", async () => {
    const r = await ask([]);
    assert.deepEqual(states(r.body), { mastermind: "closed", scientific: "closed", luv: "closed", vip: "closed" });
    for (const d of doors) assert.ok(!r.text.includes(d.inside.say));
});
test("each holding opens its own door only, with the amount or the ids held", async () => {
    const luv = await ask([hit("patron", { amount: "1000000000000000000000000" })]);
    assert.deepEqual(states(luv.body), { mastermind: "closed", scientific: "closed", luv: "open", vip: "closed" });
    assert.equal(luv.body.doors[2].held[0].amount, "1000000000000000000000000");
    const sci = await ask([hit("scientist-10", { amount: "5" }), hit("scientist-8453", { amount: "7" })]);
    assert.deepEqual(sci.body.doors[1].held.map((h: any) => h.chain), ["Optimism", "Base"]);
    const mm = await ask([hit("mastermind", { ids: ["1", "23"] })]);
    assert.deepEqual(states(mm.body), { mastermind: "open", scientific: "closed", luv: "closed", vip: "closed" });
    assert.deepEqual(mm.body.doors[0].held[0].ids, ["1", "23"]);
    const vip = await ask([hit("mindx-subname")]);
    assert.deepEqual(states(vip.body), { mastermind: "closed", scientific: "closed", luv: "closed", vip: "open" });
});
test("bankon.eth opens every door; a chain that could not be read opens none and says so", async () => {
    assert.deepEqual(Object.values(states((await ask([hit("bankon-owner")])).body)), ["open", "open", "open", "open"]);
    const r = await ask([], [{ id: "patron", error: "RPC down" }]);
    assert.equal(states(r.body).luv, "unread"); assert.ok(!r.text.includes(doors[2].inside.say));
});
test("the shipped routes send each holder to the door that opens for them", () => {
    const go = createRouter(read("destinations.json"), rec), to = (...ids: string[]) => (go({ rung: rec.rungs[1], recognized: ids.map((i) => hit(i)), errors: [] }) as any).url;
    const at = (id: string) => `https://agenticplace.pythai.net/marketspace/access/#${id}`;
    assert.equal(to("mindz"), at("mastermind")); assert.equal(to("scientist-42161"), at("scientific")); assert.equal(to("patron"), at("luv"));
    assert.equal(to("patron", "mastermind"), at("mastermind")); assert.equal(to("thot"), "https://agenticplace.pythai.net/marketspace/");
});
