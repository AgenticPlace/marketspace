// The OVERLORD gate (src/login-wire.ts gate): the operator's open items are answered only for a session this server
// issued whose wallet is recognised at the OVERLORD rung or above. Offline: a fake recogniser, real sessions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { createLogin333 } from "../src/login333.js";
import { gate } from "../src/login-wire.js";

const dir = mkdtempSync(join(tmpdir(), "gate-"));
const FILE = join(dir, "todo.json");
writeFileSync(FILE, JSON.stringify({ items: [{ section: "s", html: "secret item", yours: true }] }));
const lord = privateKeyToAccount(generatePrivateKey()), other = privateKeyToAccount(generatePrivateKey());
let down = false;
const recognize = async (evm: string) => {
    if (down) throw new Error("RPC down");
    return evm.toLowerCase() === lord.address.toLowerCase() ? { rung: { rank: 7, label: "OVERLORD" }, recognized: [{ id: "bankon-owner", rung: "overlord", chain: 1 }] }
        : { rung: { rank: 8, label: "MASTERMIND" }, recognized: [{ id: "mastermind", rung: "mastermind", chain: 137 }] }; // ranks above OVERLORD, and is not it
};
function build(file = FILE) {
    const L = createLogin333({ domain: "agenticplace.pythai.net", secret: "test-secret", origins: ["https://agenticplace.pythai.net"],
        chains: [{ id: "eip155:1", name: "Ethereum", module: "evm" }] as any, recognize: recognize as any });
    gate(L as any, recognize as any, file);
    return L;
}
async function signIn(L: ReturnType<typeof build>, a: typeof lord) {
    const ch: any = L.challenge("eip155:1", a.address);
    const v: any = await L.verify({ nonce: ch.nonce, signature: await a.signMessage({ message: ch.message }) });
    return v.token as string;
}
const ask = (L: ReturnType<typeof build>, token?: string) => L.app.request("/overlord/todo", { headers: { origin: "https://agenticplace.pythai.net", ...(token ? { authorization: `Bearer ${token}` } : {}) } });

test("no session: 401, and nothing of the list", async () => {
    const r = await ask(build());
    assert.equal(r.status, 401);
    assert.ok(!(await r.text()).includes("secret item"));
});

test("a forged or foreign token: 401", async () => {
    const L = build();
    const token = await signIn(L, lord);
    const [b] = token.split(".");
    assert.equal((await ask(L, `${b}.AAAA`)).status, 401);
    const elsewhere = createLogin333({ domain: "agenticplace.pythai.net", secret: "another-secret", chains: [{ id: "eip155:1", name: "Ethereum", module: "evm" }] as any });
    const ch: any = elsewhere.challenge("eip155:1", lord.address);
    const v: any = await elsewhere.verify({ nonce: ch.nonce, signature: await lord.signMessage({ message: ch.message }) });
    assert.equal((await ask(L, v.token)).status, 401);
});

test("a signed-in wallet that is not bankon.eth, MASTERMIND included: 403, and nothing of the list", async () => {
    const L = build();
    const r = await ask(L, await signIn(L, other));
    assert.equal(r.status, 403);
    assert.ok(!(await r.text()).includes("secret item"));
});

test("the OVERLORD's session: the list, readable from the site's origin, never cached", async () => {
    const L = build();
    const r = await ask(L, await signIn(L, lord));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("access-control-allow-origin"), "https://agenticplace.pythai.net");
    assert.equal(r.headers.get("cache-control"), "no-store");
    assert.equal(((await r.json()) as any).items[0].html, "secret item");
});

test("recognition cannot be read: refused, not let through", async () => {
    const L = build();
    const token = await signIn(L, lord);
    down = true;
    try { assert.equal((await ask(L, token)).status, 403); } finally { down = false; }
});

test("no file on the server: 404 for the OVERLORD, still 401 for everyone else", async () => {
    const L = build(join(dir, "missing.json"));
    assert.equal((await ask(L, await signIn(L, lord))).status, 404);
    assert.equal((await ask(L)).status, 401);
});
