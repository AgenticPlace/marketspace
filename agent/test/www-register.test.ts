// www/register.js (the ERC-8004 registration page) against the agent's own modules: the page must build the same
// file, the same calldata, and read the same agentId as agent/src. Plus the signerd guards in src/erc8004.ts. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { encodeAbiParameters, encodeEventTopics, pad, toHex } from "viem";
import { agentRegistrationInput, registrationFile, toDataUri } from "../src/registration.js";
import { agentIdFromLogs, checkAgentUri, inspectRegistryTx, REGISTRY, REGISTRY_ABI, registerData, setUriData } from "../src/erc8004.js";

createRequire(import.meta.url)("../../www/register.js");
const R = (globalThis as any).Register;
const AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const input = agentRegistrationInput({ agent: "agent-8004" }, {});

test("the page and agent/src build the same file and the same data: URI", () => {
    assert.deepEqual(R.registrationFile(R.C.agent), registrationFile(input));
    assert.equal(R.toDataUri(R.registrationFile(R.C.agent)), toDataUri(registrationFile(input)));
    assert.deepEqual(R.registrationFile({ ...R.C.agent, agentId: 7 }), registrationFile({ ...input, agentId: 7 }));
    assert.deepEqual(R.fromDataUri(toDataUri(registrationFile(input))), registrationFile(input));
});

test("the page's hand-written ABI encoding equals viem's", () => {
    for (const uri of ["", "a", "x".repeat(32), "é✓ unicode", toDataUri(registrationFile(input))]) {
        assert.equal(R.encodeRegister(uri), registerData(uri));
        assert.equal(R.encodeSetAgentURI(220, uri), setUriData(220n, uri));
        assert.equal(R.decodeString(encodeAbiParameters([{ type: "string" }], [uri])), uri);
    }
});

test("both read the agentId from a Registered event owned by the agent, and ignore others", () => {
    const ev = (id: bigint, owner: string, address = REGISTRY) => ({ address, topics: encodeEventTopics({ abi: REGISTRY_ABI, eventName: "Registered", args: { agentId: id, owner: owner as `0x${string}` } }) as string[] });
    const other = "0x000000000000000000000000000000000000dEaD";
    const logs = [ev(5n, other), ev(9n, AGENT, other), ev(221n, AGENT)];
    assert.equal(agentIdFromLogs(logs, AGENT), 221n);
    assert.equal(R.agentIdFromLogs(logs, AGENT), 221n);
    assert.equal(R.agentIdFromLogs([ev(5n, other)], AGENT), null);
    assert.throws(() => agentIdFromLogs([ev(5n, other)], AGENT), /no Registered event/);
});

test("signerd's URI check: only a data: registration-v1 file about this agent", () => {
    const good = toDataUri(registrationFile(input));
    assert.equal(checkAgentUri(good, AGENT).name, "agent-8004");
    const enc = (o: unknown) => "data:application/json;base64," + Buffer.from(JSON.stringify(o)).toString("base64");
    const f = registrationFile(input);
    assert.throws(() => checkAgentUri("https://evil.example/agent.json", AGENT), /data:application\/json;base64/);
    assert.throws(() => checkAgentUri("data:application/json;base64,!!!", AGENT), /JSON|type/);
    assert.throws(() => checkAgentUri(enc({ ...f, type: "x" }), AGENT), /type is x/);
    assert.throws(() => checkAgentUri(enc({ ...f, services: f.services.filter((s) => s.name !== "agentWallet") }), AGENT), /no agentWallet/);
    assert.throws(() => checkAgentUri(good, "0x000000000000000000000000000000000000dEaD"), /no agentWallet/);
    assert.throws(() => checkAgentUri(enc({ ...f, description: "x".repeat(9000) }), AGENT), /cap/);
    const withId = toDataUri(registrationFile({ ...input, agentId: 221 }));
    assert.throws(() => checkAgentUri(withId, AGENT), /without registrations/); // register(): the id does not exist yet
    assert.equal(checkAgentUri(withId, AGENT, 221n).registrations[0].agentId, 221);
    assert.throws(() => checkAgentUri(withId, AGENT, 5n), /is not 5/);
    assert.throws(() => checkAgentUri(enc({ ...f, registrations: [{ agentId: 221, agentRegistry: "eip155:1:0x8004A818BFB912233c491871b3d84c89A494BD9e" }] }), AGENT, 221n), /not this registry/);
});

test("signerd's transaction guard: exactly the checked call to the registry", () => {
    const uri = toDataUri(registrationFile(input));
    inspectRegistryTx({ to: REGISTRY, data: registerData(uri), value: 0n }, { fn: "register", uri });
    inspectRegistryTx({ to: REGISTRY, data: setUriData(3n, uri) }, { fn: "setAgentURI", uri, agentId: 3n });
    assert.throws(() => inspectRegistryTx({ to: AGENT, data: registerData(uri) }, { fn: "register", uri }), /not the IdentityRegistry/);
    assert.throws(() => inspectRegistryTx({ to: REGISTRY, data: registerData(uri), value: 1n }, { fn: "register", uri }), /value/);
    assert.throws(() => inspectRegistryTx({ to: REGISTRY, data: registerData(uri + " ") }, { fn: "register", uri }), /not the checked/);
    assert.throws(() => inspectRegistryTx({ to: REGISTRY, data: setUriData(3n, uri) }, { fn: "register", uri }), /expected register/);
    assert.throws(() => inspectRegistryTx({ to: REGISTRY, data: setUriData(4n, uri) }, { fn: "setAgentURI", uri, agentId: 3n }), /not the checked/);
});

test("the page's lookup: not registered, then registered with the file on chain (fake RPC + mirror)", async () => {
    const uri = toDataUri(registrationFile({ ...input, agentId: 221 }));
    const word = (n: bigint) => pad(toHex(n), { size: 32 });
    const rcLogs = [{ address: REGISTRY.toLowerCase(), topics: encodeEventTopics({ abi: REGISTRY_ABI, eventName: "Registered", args: { agentId: 221n, owner: AGENT } }) }];
    const fake = (held: bigint) => async (url: string, init?: any) => {
        const ok = (j: unknown) => ({ ok: true, status: 200, json: async () => j });
        if (url.includes("/results?from=0.0.11711769")) return ok({ results: [{ function_parameters: registerData(uri), result: "SUCCESS", hash: "0xabc", timestamp: "1.2" }] });
        if (url.endsWith("/contracts/results/0xabc")) return ok({ logs: rcLogs });
        const { params } = JSON.parse(init.body);
        const d: string = params[0].data;
        if (d.startsWith("0x70a08231")) return ok({ result: word(held) });
        if (d.startsWith("0x6352211e") || d.startsWith("0x00339509")) return ok({ result: pad(AGENT.toLowerCase() as `0x${string}`, { size: 32 }) });
        if (d.startsWith("0xc87b56dd")) return ok({ result: encodeAbiParameters([{ type: "string" }], [uri]) });
        throw new Error("unexpected " + d);
    };
    assert.equal((await R.lookup(AGENT, "0.0.11711769", fake(0n))).held, 0n);
    const s = await R.lookup(AGENT, "0.0.11711769", fake(1n));
    assert.equal(s.agentId, 221n);
    assert.equal(s.owner.toLowerCase(), AGENT.toLowerCase());
    assert.equal(s.wallet.toLowerCase(), AGENT.toLowerCase());
    assert.deepEqual(s.file, registrationFile({ ...input, agentId: 221 }));
});

test("the 'your agent' file names the connected account and passes the same shape check", () => {
    const acct = "0x1111111111111111111111111111111111111111";
    const f = R.ownFile({ name: "other", description: "d", endpoint: "https://o.example/", x402: true }, acct);
    assert.equal(checkAgentUri(R.toDataUri(f), acct).name, "other");
    assert.throws(() => checkAgentUri(R.toDataUri(f), AGENT), /no agentWallet/);
});
