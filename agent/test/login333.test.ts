// login333 sign-in (src/login333.ts): the login333 fundamentals, offline, with anvil's public test key #0.
// Server-kept message, single-use nonce, expiry, HMAC session (tamper and expiry refused), wrong signer refused,
// CORS only for listed origins, recognition attached on verify.
import { test } from "node:test";
import assert from "node:assert/strict";
import { privateKeyToAccount } from "viem/accounts";
import { createLogin333 } from "../src/login333.js";

// anvil / hardhat default account #0 and #1: public test keys, never funded on a real network by us
const A = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const B = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a7d8cff6dfb3a3c2b2d");
let clock = Date.parse("2026-12-03T12:00:00Z");
const L = createLogin333({
    domain: "agenticplace.pythai.net", secret: "test-secret", now: () => clock,
    chains: [{ id: "eip155:11155111", name: "Sepolia", module: "evm", rpc: "http://127.0.0.1:9" }], origins: ["https://agenticplace.pythai.net"],
    recognize: async (a) => ({ address: a, recognized: [{ id: "probe" }] }),
});
const req = (path: string, init?: RequestInit) => L.app.request(path, init);
const post = (body: unknown) => req("/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("the server writes the EIP-4361 message and a good EOA signature signs in", async () => {
    const ch = await (await req(`/challenge?chain=eip155:11155111&address=${A.address.toLowerCase()}`)).json() as any;
    assert.equal(ch.address, A.address); // checksummed by the server
    assert.match(ch.message, /^agenticplace\.pythai\.net wants you to sign in with your Ethereum account:\n0xf39F/);
    assert.match(ch.message, /\nChain ID: 11155111\n/);
    const r = await post({ nonce: ch.nonce, signature: await A.signMessage({ message: ch.message }) });
    const j = await r.json() as any;
    assert.equal(r.status, 200);
    assert.equal(j.sub, `eip155:11155111:${A.address}`);
    assert.equal(j.mode, "eoa");
    assert.deepEqual(j.recognition.recognized, [{ id: "probe" }]);
    const s = await (await req("/session", { headers: { authorization: `Bearer ${j.token}` } })).json() as any;
    assert.equal(s.address, A.address);
});

test("a nonce works once, right or wrong", async () => {
    const ch = await (await req(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    const sig = await A.signMessage({ message: ch.message });
    assert.equal((await post({ nonce: ch.nonce, signature: sig })).status, 200);
    assert.equal((await post({ nonce: ch.nonce, signature: sig })).status, 400);
});

test("another key's signature is refused, and burns the nonce", async () => {
    const ch = await (await req(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    const r = await post({ nonce: ch.nonce, signature: await B.signMessage({ message: ch.message }) });
    assert.equal(r.status, 401); // EOA recovery fails; the contract check finds no RPC (port 9) and answers false
    assert.equal((await post({ nonce: ch.nonce, signature: await A.signMessage({ message: ch.message }) })).status, 400);
});

test("a signature over a different text is refused: the client cannot swap the message", async () => {
    const ch = await (await req(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    const r = await post({ nonce: ch.nonce, signature: await A.signMessage({ message: ch.message.replace("Version: 1", "Version: 2") }) });
    assert.equal(r.status, 401);
});

test("an expired challenge and an expired or tampered session are refused", async () => {
    const ch = await (await req(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    const sig = await A.signMessage({ message: ch.message });
    clock += 11 * 60e3;
    assert.equal((await post({ nonce: ch.nonce, signature: sig })).status, 400);
    const ch2 = await (await req(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    const { token } = await (await post({ nonce: ch2.nonce, signature: await A.signMessage({ message: ch2.message }) })).json() as any;
    const [b, s] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ sub: `eip155:11155111:${B.address}`, exp: clock + 1e9 })).toString("base64url");
    assert.equal(L.session(`${forged}.${s}`), null);
    assert.ok(L.session(`${b}.${s}`));
    clock += 13 * 3600e3;
    assert.equal(L.session(token), null);
});

test("unknown chains and non-addresses are 4xx; CORS answers only listed origins", async () => {
    assert.equal((await req(`/challenge?chain=1&address=${A.address}`)).status, 404);
    assert.equal((await req(`/challenge?chain=11155111&address=bankon.eth`)).status, 400);
    const ok = await req("/health", { headers: { origin: "https://agenticplace.pythai.net" } });
    assert.equal(ok.headers.get("access-control-allow-origin"), "https://agenticplace.pythai.net");
    const no = await req("/health", { headers: { origin: "https://evil.example" } });
    assert.equal(no.headers.get("access-control-allow-origin"), null);
    assert.equal((await req("/recognize")).status, 401);
});

test("a local server answers a page on any local port and names that page; a public server does not", async () => {
    // public domain: a local page is not let in
    const pub = await req("/health", { headers: { origin: "http://127.0.0.1:8790" } });
    assert.equal(pub.headers.get("access-control-allow-origin"), null);
    // local domain: any loopback port is let in, nothing else
    const D = createLogin333({ domain: "127.0.0.1:8090", uri: "http://127.0.0.1:8090", secret: "s", now: () => clock,
        chains: [{ id: "eip155:11155111", name: "Sepolia", module: "evm", rpc: "http://127.0.0.1:9" }], origins: ["http://127.0.0.1:8090"] });
    const dreq = (path: string, origin?: string) => D.app.request(path, origin ? { headers: { origin } } : {});
    assert.equal((await dreq("/health", "http://127.0.0.1:8790")).headers.get("access-control-allow-origin"), "http://127.0.0.1:8790");
    assert.equal((await dreq("/health", "http://localhost:5173")).headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal((await dreq("/health", "https://evil.example")).headers.get("access-control-allow-origin"), null);
    assert.equal((await dreq("/health", "http://127.0.0.1.evil.example")).headers.get("access-control-allow-origin"), null);
    // the message names the page the user is on, and still verifies
    const ch = await (await dreq(`/challenge?chain=11155111&address=${A.address}`, "http://127.0.0.1:8790")).json() as any;
    assert.match(ch.message, /^127\.0\.0\.1:8790 wants you to sign in/);
    assert.match(ch.message, /URI: http:\/\/127\.0\.0\.1:8790\n/);
    const v = await D.verify({ nonce: ch.nonce, signature: await A.signMessage({ message: ch.message }) });
    assert.equal(v.ok, true);
    // no origin (curl, the paste-a-signature path): the configured domain
    const ch0 = await (await dreq(`/challenge?chain=11155111&address=${A.address}`)).json() as any;
    assert.match(ch0.message, /^127\.0\.0\.1:8090 wants you to sign in/);
});
