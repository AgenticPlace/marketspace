// ERC-8004 registration file: the spec's required structure, before and after registration. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDENTITY_REGISTRY_HEDERA_TESTNET, REGISTRATION_TYPE, registrationFile, toDataUri } from "../src/registration.js";

const base = { name: "agent-8004", description: "d", image: "https://x/i.png", publicUrl: "https://agent.example/", ens: "agent-8004.agenticplace.eth", evm: "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0" };

test("registration-v1: required fields; services point at the A2A card, MCP, ENS and wallets", () => {
    const f = registrationFile(base);
    assert.equal(f.type, REGISTRATION_TYPE);
    for (const k of ["type", "name", "description", "image", "services", "x402Support", "active", "registrations"]) assert.ok(k in f, k);
    const by = (n: string) => f.services.filter((s) => s.name === n).map((s) => s.endpoint);
    assert.deepEqual(by("A2A"), ["https://agent.example/.well-known/agent-card.json"]);
    assert.deepEqual(by("MCP"), ["https://agent.example/mcp"]);
    assert.deepEqual(by("ENS"), ["agent-8004.agenticplace.eth"]);
    assert.deepEqual(by("agentWallet"), ["eip155:296:0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", "eip155:84532:0x80040C8C06B886654bCc48fFf648514b7A2dC9F0"]);
    assert.equal(f.x402Support, true);
    assert.deepEqual(f.registrations, [], "no agentId before register()");
});

test("registration-v1: after register(), one entry with agentRegistry = eip155:296:<IdentityRegistry>", () => {
    const f = registrationFile({ ...base, agentId: "17", hederaAccount: "0.0.5005" });
    assert.deepEqual(f.registrations, [{ agentId: 17, agentRegistry: `eip155:296:${IDENTITY_REGISTRY_HEDERA_TESTNET}` }]);
    assert.ok(f.services.some((s) => s.endpoint === "hedera:testnet:0.0.5005"));
    const uri = toDataUri(f);
    assert.ok(uri.startsWith("data:application/json;base64,"));
    assert.deepEqual(JSON.parse(Buffer.from(uri.split(",")[1], "base64").toString()), f, "the data: URI round-trips");
    assert.throws(() => registrationFile({ ...base, publicUrl: "ftp://x" }), /http/);
    assert.throws(() => registrationFile({ ...base, evm: "0x123" }), /address/);
});
