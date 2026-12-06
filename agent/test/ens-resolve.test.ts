// ENS input handling: what is accepted as a name before anything is hashed or sent. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EnsInputError, ensName, ensNetwork } from "../src/ens-resolve.js";

test("a name is normalised before it is used", () => {
    assert.equal(ensName("  BANKON.eth "), "bankon.eth");
    assert.equal(ensName("Agent-8004.AgenticPlace.eth"), "agent-8004.agenticplace.eth");
    assert.equal(ensName("example.com"), "example.com"); // any dot-separated name may be an ENS name
});

test("input that is not a name is refused", () => {
    for (const bad of ["", "nodots", "bad..name.eth", "a b.eth", "under_score.eth".replace("_", "\u200d"), "x".repeat(300) + ".eth"]) assert.throws(() => ensName(bad), EnsInputError, bad);
});

test("names resolve on mainnet by default, or on sepolia", () => {
    assert.equal(ensNetwork(undefined), "mainnet"); assert.equal(ensNetwork("1"), "mainnet"); assert.equal(ensNetwork("Sepolia"), "sepolia");
    assert.throws(() => ensNetwork("base"), EnsInputError);
});
