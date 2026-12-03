// UCP business profile (src/ucp.ts) against release v2026-08-25's rules: required members, the YYYY-MM-DD version
// pattern, reverse-domain registry keys outside the reserved dev.ucp.*, business service bindings (version,
// transport, endpoint for mcp/a2a; a2a = Agent Card URL), payment handlers (version, id). Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ucpProfile, UCP_VERSION } from "../src/ucp.js";

// source/schemas/common/types/reverse_domain_name.json and ucp.json#/$defs/version at tag v2026-08-25
const REVERSE_DOMAIN = /^[a-z](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9_-]*[a-z0-9_])?)+$/;
const VERSION = /^\d{4}-\d{2}-\d{2}$/;

const p = ucpProfile({
    publicUrl: "https://agents.agenticplace.pythai.net/",
    rails: [{ id: "x402-hedera-testnet", network: "hedera:testnet", payTo: "0.0.11711769", asset: "0.0.0", facilitators: ["https://api.testnet.blocky402.com"] }],
}).ucp as any;

test("required members are present, and the registries exist", () => {
    assert.equal(p.version, UCP_VERSION);
    assert.match(p.version, VERSION);
    assert.equal(typeof p.services, "object");
    assert.equal(typeof p.payment_handlers, "object");
});

test("registry keys are reverse-domain names in our own namespace, never the reserved dev.ucp.*", () => {
    for (const k of [...Object.keys(p.services), ...Object.keys(p.payment_handlers)]) {
        assert.match(k, REVERSE_DOMAIN, k);
        assert.ok(!k.startsWith("dev.ucp."), k);
    }
});

test("service bindings: version, transport in the enum, endpoint https without a trailing slash; a2a points at the Agent Card", () => {
    const bindings = Object.values(p.services).flat() as any[];
    assert.deepEqual(bindings.map((b) => b.transport).sort(), ["a2a", "mcp"]);
    for (const b of bindings) {
        assert.match(b.version, VERSION);
        assert.ok(["rest", "mcp", "a2a", "embedded"].includes(b.transport));
        assert.match(b.endpoint, /^https:\/\/[^ ]+[^/]$/);
    }
    assert.equal(bindings.find((b) => b.transport === "a2a").endpoint, "https://agents.agenticplace.pythai.net/.well-known/agent-card.json");
    assert.equal(bindings.find((b) => b.transport === "mcp").endpoint, "https://agents.agenticplace.pythai.net/mcp");
});

test("payment handlers: version and id on each, with the x402 terms of each rail", () => {
    const hs = Object.values(p.payment_handlers).flat() as any[];
    assert.equal(hs.length, 1);
    assert.equal(hs[0].id, "x402-hedera-testnet");
    assert.match(hs[0].version, VERSION);
    assert.deepEqual(hs[0].config, { scheme: "exact", network: "hedera:testnet", payTo: "0.0.11711769", asset: "0.0.0", facilitators: ["https://api.testnet.blocky402.com"] });
});
