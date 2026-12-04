// login333's hedera module (src/login333-modules/hedera.ts), offline. The mirror node is stubbed; keys are throwaway:
// an ed25519 pair generated here, and anvil's public test key #0 for ECDSA. Checks the wallet-standard form (base64
// protobuf SignatureMap over "\x19Hedera Signed Message:\n"+len+msg) and the bare 64-byte form over the plain text,
// for both key types; and that a wrong key, a key-list account and a SignatureMap pair for another key are refused.
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { keccak256, toHex } from "viem";
import { privateKeyToAccount, sign } from "viem/accounts";
import { createLogin333 } from "../src/login333.js";
import { hederaPrefixed } from "../src/login333-modules/hedera.js";

const ED = crypto.generateKeyPairSync("ed25519");
const edPub = ED.publicKey.export({ format: "der", type: "spki" }).subarray(12); // the 32-byte key after the SPKI prefix
const ANVIL0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as const;
const ec = privateKeyToAccount(ANVIL0);
const full = Buffer.from(ec.publicKey.slice(2), "hex");
const ecPub = Buffer.concat([Buffer.from([full[64]! & 1 ? 3 : 2]), full.subarray(1, 33)]);
const ACCOUNTS: Record<string, unknown> = {
    "0.0.1001": { account: "0.0.1001", key: { _type: "ED25519", key: edPub.toString("hex") }, evm_address: "0x00000000000000000000000000000000000003e9" },
    "0.0.1002": { account: "0.0.1002", key: { _type: "ECDSA_SECP256K1", key: ecPub.toString("hex") }, evm_address: ec.address.toLowerCase() },
    "0.0.1003": { account: "0.0.1003", key: { _type: "ProtobufEncoded", key: "2a0a" }, evm_address: "0x00000000000000000000000000000000000003eb" },
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: any, init?: any) => {
    const m = /^http:\/\/mirror\.test\/api\/v1\/accounts\/(.+)$/.exec(String(u));
    if (!m) return realFetch(u, init);
    const a = ACCOUNTS[m[1]!];
    return new Response(JSON.stringify(a ?? { _status: { messages: [{ message: "Not found" }] } }), { status: a ? 200 : 404 });
}) as typeof fetch;

const seen: string[] = [];
const L = createLogin333({
    domain: "agenticplace.pythai.net", secret: "t", chains: [{ id: "hedera:testnet", name: "Hedera testnet", module: "hedera", mirror: "http://mirror.test" }],
    recognize: async (evm) => { seen.push(evm); return { address: evm, recognized: [] }; },
});
// protobuf writer for the test: SignatureMap { sigPair(1): SignaturePair { pubKeyPrefix(1), ed25519(3) | ECDSASecp256k1(6) } }
const ld = (no: number, b: Buffer) => Buffer.concat([Buffer.from([(no << 3) | 2, b.length]), b]);
const sigMap = (prefix: Buffer, field: 3 | 6, sig: Buffer) => ld(1, Buffer.concat([ld(1, prefix), ld(field, sig)])).toString("base64");
const edSign = (text: string) => crypto.sign(null, Buffer.from(text, "utf8"), ED.privateKey);
const ecSign = async (text: string) => { const s = await sign({ hash: keccak256(toHex(Buffer.from(text, "utf8"))), privateKey: ANVIL0 }); return Buffer.from((s.r.slice(2).padStart(64, "0") + s.s.slice(2).padStart(64, "0")), "hex"); };
const go = async (acct: string, sign: (msg: string) => Promise<string> | string) => {
    const ch = L.challenge("hedera:testnet", acct);
    try { return { ch, r: await L.verify({ nonce: ch.nonce, signature: await sign(ch.message) }) as any }; }
    catch (e: any) { return { ch, e }; }
};

test("the message names the Hedera account and the CAIP-2 chain", () => {
    const ch = L.challenge("hedera:testnet", "0.0.1001-abcde"); // a checksum suffix is accepted and dropped
    assert.match(ch.message, /^agenticplace\.pythai\.net wants you to sign in with your Hedera account:\n0\.0\.1001\n/);
    assert.match(ch.message, /\nChain ID: hedera:testnet\n/);
    assert.throws(() => L.challenge("hedera:testnet", "0x8004"), /not a Hedera testnet address/);
});
test("ED25519: a wallet's SignatureMap over the prefixed message signs in", async () => {
    const { r } = await go("0.0.1001", (m) => sigMap(edPub.subarray(0, 4), 3, edSign(hederaPrefixed(m))));
    assert.equal(r.sub, "hedera:testnet:0.0.1001");
    assert.equal(r.mode, "ed25519-hedera-prefixed");
    assert.equal(r.evm, "0x00000000000000000000000000000000000003e9");
});
test("ED25519: a bare signature over the plain message (Parsec, a CLI) signs in", async () => {
    const { r } = await go("0.0.1001", (m) => edSign(m).toString("hex"));
    assert.equal(r.mode, "ed25519-plain");
});
test("ECDSA (keccak): SignatureMap and bare forms sign in, and holdings are read for the EVM alias", async () => {
    const a = await go("0.0.1002", async (m) => sigMap(Buffer.alloc(0), 6, await ecSign(hederaPrefixed(m))));
    assert.equal(a.r.mode, "ecdsa-hedera-prefixed");
    const b = await go("0.0.1002", async (m) => (await ecSign(m)).toString("base64"));
    assert.equal(b.r.mode, "ecdsa-plain");
    assert.ok(seen.includes(ec.address.toLowerCase()));
    const s = L.session(b.r.token)!;
    assert.equal(s.address, "0.0.1002"); assert.equal(s.evm, ec.address.toLowerCase());
});
test("refused: another key's signature, a key-list account, a pair for another key, an unknown account", async () => {
    const other = crypto.generateKeyPairSync("ed25519");
    let x = await go("0.0.1001", (m) => crypto.sign(null, Buffer.from(hederaPrefixed(m)), other.privateKey).toString("hex"));
    assert.equal(x.e.code, 401); assert.match(x.e.message, /does not match this account's key/);
    x = await go("0.0.1003", (m) => edSign(m).toString("hex"));
    assert.match(x.e.message, /ProtobufEncoded key \(threshold or key list\) cannot sign in yet/);
    x = await go("0.0.1001", (m) => sigMap(Buffer.from("ffff", "hex"), 3, edSign(hederaPrefixed(m))));
    assert.match(x.e.message, /no ED25519 signature for this account's key/);
    x = await go("0.0.9999", (m) => edSign(m).toString("hex"));
    assert.match(x.e.message, /no such Hedera account/);
});

// ── Hedera's EVM: the key must still be the account's (an alias outlives a key rotation) ──────────────────────────
test("eip155:296: the alias's current key signs in; after a rotation the old key is refused; a non-account is a plain EOA", async () => {
    const H = createLogin333({ domain: "agenticplace.pythai.net", secret: "t", chains: [{ id: "eip155:296", name: "Hedera EVM", module: "evm", rpc: "http://127.0.0.1:9", mirror: "http://mirror.test" }] });
    ACCOUNTS[ec.address] = ACCOUNTS["0.0.1002"]; // the mirror answers by EVM address too; current key = anvil #0
    let ch = H.challenge("296", ec.address);
    let r = await H.verify({ nonce: ch.nonce, signature: await ec.signMessage({ message: ch.message }) }) as any;
    assert.equal(r.mode, "eoa-hedera-current-key");
    ACCOUNTS[ec.address] = { key: { _type: "ED25519", key: edPub.toString("hex") }, evm_address: ec.address.toLowerCase() }; // rotated
    ch = H.challenge("296", ec.address);
    await assert.rejects(H.verify({ nonce: ch.nonce, signature: await ec.signMessage({ message: ch.message }) }), /key has changed/);
    const stranger = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a7d8cff6dfb3a3c2b2d"); // anvil #1, no Hedera account
    ch = H.challenge("296", stranger.address);
    r = await H.verify({ nonce: ch.nonce, signature: await stranger.signMessage({ message: ch.message }) }) as any;
    assert.equal(r.mode, "eoa");
});
test("hedera ECDSA: the Hedera Wallet Snap's EIP-191 form signs in", async () => {
    const { r } = await go("0.0.1002", (m) => ec.signMessage({ message: m }));
    assert.equal(r.mode, "ecdsa-eip191");
});
