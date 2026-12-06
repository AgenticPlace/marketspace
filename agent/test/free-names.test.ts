import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { decodeAbiParameters, encodeFunctionData, namehash, parseAbi, recoverAddress, keccak256, encodePacked, type Hex } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { FreeBook, FreeRefused, answerLookup, freeLabel, type FreeConfig } from "../src/free-names.js";

const RESOLVER = "0x00000000000000000000000000000000000000f1";
const cfg: FreeConfig = { enabled: true, parent: "bankon.eth", chainId: 11155111, resolver: RESOLVER, minLength: 10, reserved: ["administrator"] };
const ABI = parseAbi(["function resolve(bytes name, bytes data) view returns (bytes)", "function addr(bytes32 node) view returns (address)", "function text(bytes32 node, string key) view returns (string)"]);
const dns = (n: string) => ("0x" + n.split(".").map((l) => l.length.toString(16).padStart(2, "0") + Buffer.from(l).toString("hex")).join("") + "00") as Hex;
const OWNER = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";

test("a free label has 10 or more letters and digits", () => {
    assert.equal(freeLabel("FreeAgent01", cfg), "freeagent01");
    for (const bad of ["shortname", "with-hyphen1", "has space 12", "administrator", "x".repeat(64)]) assert.throws(() => freeLabel(bad, cfg), FreeRefused);
});

test("the book claims, edits and removes", () => {
    const book = new FreeBook(join(mkdtempSync(join(tmpdir(), "free-")), "b.json"));
    book.claim("freeagent01", OWNER, "t");
    assert.throws(() => book.claim("freeagent01", OWNER, "t"), FreeRefused);
    assert.throws(() => book.claim("freeagent02", "0x80040c8c06b886654bcc48fff648514b7a2dc9F0", "t"), FreeRefused);
    assert.equal(book.edit("freeagent01", { texts: { url: "https://example.org" } }, "t").texts.url, "https://example.org");
    book.remove("freeagent01"); assert.equal(book.get("freeagent01"), undefined);
});

test("an answer is signed for this resolver and chain, and unknown or short names get an empty answer", async () => {
    const key = generatePrivateKey(); const book = new FreeBook(join(mkdtempSync(join(tmpdir(), "free-")), "b.json"));
    book.claim("freeagent01", OWNER, "t");
    const d = { cfg, book, signerKey: key, now: () => 1_000_000_000_000 };
    const ask = async (name: string) => {
        const call = encodeFunctionData({ abi: ABI, functionName: "resolve", args: [dns(name), encodeFunctionData({ abi: ABI, functionName: "addr", args: [namehash(name)] })] });
        const [result, expires, sig] = decodeAbiParameters([{ type: "bytes" }, { type: "uint64" }, { type: "bytes" }], await answerLookup(d, RESOLVER, call));
        const hash = keccak256(encodePacked(["bytes2", "address", "uint256", "uint64", "bytes32", "bytes32"], ["0x1900", RESOLVER, 11155111n, expires, keccak256(call), keccak256(result)]));
        assert.equal(await recoverAddress({ hash, signature: sig }), privateKeyToAccount(key).address);
        assert.equal(expires, 1_000_000_300n);
        return decodeAbiParameters([{ type: "address" }], result)[0];
    };
    assert.equal(await ask("freeagent01.bankon.eth"), OWNER);
    const ZERO = "0x0000000000000000000000000000000000000000";
    assert.equal(await ask("nobodyclaimed.bankon.eth"), ZERO);
    assert.equal(await ask("freeagent01.example.eth"), ZERO);
    assert.equal(await ask("deeper.freeagent01.bankon.eth"), ZERO);
    await assert.rejects(answerLookup(d, "0x00000000000000000000000000000000000000f2", "0x"), FreeRefused);
});
