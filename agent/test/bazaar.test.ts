// x402 Bazaar discovery blocks (src/bazaar.ts) against the spec's rules (specs/extensions/bazaar.md). Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bazaarGet, cleanServiceName, cleanTags, routeDiscovery } from "../src/bazaar.js";

test("serviceName: printable ASCII, 1-32 chars, else dropped", () => {
    assert.equal(cleanServiceName("AgenticPlace agent-8004"), "AgenticPlace agent-8004");
    assert.equal(cleanServiceName(""), undefined);
    assert.equal(cleanServiceName("x".repeat(33)), undefined);
    assert.equal(cleanServiceName("agent\u0007"), undefined, "control character");
    assert.equal(cleanServiceName("agenté"), undefined, "non-ASCII");
});

test("tags: at most 5, each printable ASCII ≤ 32, deduplicated case-insensitively, first wins", () => {
    assert.deepEqual(cleanTags(["Hedera", "hedera", "", "x".repeat(33), "a\u0001", "b", "c", "d", "e", "f"]), ["Hedera", "b", "c", "d", "e"]);
});

test("each route's info matches its own schema: method in the enum, query params declared, required keys present", () => {
    for (const p of ["signal", "research"] as const) {
        const d = routeDiscovery(p);
        const { info, schema } = d.extensions.bazaar as any;
        const inS = schema.properties.input;
        assert.deepEqual(schema.required, ["input"]);
        for (const k of inS.required) assert.ok(k in info.input, `${p}: input.${k}`);
        assert.ok(inS.properties.method.enum.includes(info.input.method));
        assert.equal(inS.properties.type.const, info.input.type);
        const qp = Object.keys(info.input.queryParams ?? {});
        assert.deepEqual(qp, Object.keys(inS.properties.queryParams?.properties ?? {}), `${p}: query params declared`);
        for (const k of Object.keys(info.input)) assert.ok(k in inS.properties, `${p}: no undeclared input key ${k} (additionalProperties false)`);
        for (const k of info.output ? (schema.properties.output.properties.example.required ?? []) : []) assert.ok(k in info.output.example, `${p}: example has ${k}`);
        assert.ok(d.tags.length <= 5 && d.serviceName);
    }
    assert.equal("queryParams" in bazaarGet({}, {}, {}).info.input, false, "no params, no queryParams key");
});
