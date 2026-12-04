// Recognition (src/recognition.ts), offline with fake chain clients: each rule kind grants its rung only when the
// chain says so, the highest rung wins, a failing RPC grants nothing and is reported, and wrapped ENS names are read
// through the NameWrapper.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namehash } from "viem";
import { createRecognizer, type RecognitionConfig } from "../src/recognition.js";

const ME = "0x10f7Ee226B16bea7f365Dc1eDEF159Fc1957D169";
const OTHER = "0x54165AdA93FA752cfec95F3f3bAE2676D3752A99";
const WRAPPER = "0xD4416b13d2b3a9aBae7AcD5D6C2BbDBE25686401", REGISTRY = "0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e";
const ACCT = "0x2B18f33EcA6C6ca7C7871309dEBefF689Ea9cBa2", NFT = "0x00000000000000000000000000000000000c0ffe";

function fake(state: { ensOwner: string; primary: string | null; recovery: string; nft: bigint; down?: boolean }) {
    return {
        async readContract({ address, functionName, args }: any) {
            if (state.down) throw new Error("RPC down");
            if (functionName === "owner" && address === REGISTRY) { assert.equal(args[0], namehash("bankon.eth")); return WRAPPER; }
            if (functionName === "ownerOf" && address === WRAPPER) return state.ensOwner;
            if (functionName === "getRecovery" && address === ACCT) return state.recovery;
            if (functionName === "balanceOf" && address === NFT) return state.nft;
            throw new Error(`unexpected ${functionName} on ${address}`);
        },
        async getEnsName() { return state.primary; },
    } as any;
}
const cfg: RecognitionConfig = {
    rungs: [{ id: "member", rank: 1, label: "Member" }, { id: "player", rank: 3, label: "Player" }, { id: "owner", rank: 5, label: "Owner" }, { id: "overlord", rank: 7, label: "OVERLORD" }],
    chains: {}, ens: { registry: REGISTRY, nameWrapper: WRAPPER },
    rules: [
        { id: "bankon-owner", label: "owns bankon.eth", rung: "overlord", chain: 1, kind: "ens-owner", name: "bankon.eth" },
        { id: "bankon-primary", label: "named bankon.eth", rung: "overlord", chain: 1, kind: "ens-primary", name: "bankon.eth" },
        { id: "recovery", label: "governed-account recovery", rung: "owner", chain: 11155111, kind: "role", contract: ACCT, fn: "getRecovery()" },
        { id: "inft", label: "iNFT holder", rung: "player", chain: 296, kind: "erc721", contract: NFT },
    ],
};

test("bankon.eth by primary name, recovery role and an NFT: every hit listed, the top rung wins", async () => {
    const f = fake({ ensOwner: OTHER, primary: "bankon.eth", recovery: ME, nft: 1n });
    const r = await createRecognizer(cfg, { 1: f, 11155111: f, 296: f }).recognize(ME.toLowerCase());
    assert.deepEqual(r.recognized.map((h) => h.id).sort(), ["bankon-primary", "inft", "recovery"]);
    assert.equal(r.rung.id, "overlord");
    assert.deepEqual(r.errors, []);
});

test("the wrapped-name owner is read through the NameWrapper", async () => {
    const f = fake({ ensOwner: ME, primary: null, recovery: OTHER, nft: 0n });
    const r = await createRecognizer(cfg, { 1: f, 11155111: f, 296: f }).recognize(ME);
    assert.deepEqual(r.recognized.map((h) => [h.id, h.detail]), [["bankon-owner", "owns bankon.eth (wrapped)"]]);
});

test("nothing held: the configured base rung (member); a failing chain grants nothing and is reported", async () => {
    const none = fake({ ensOwner: OTHER, primary: "someone.eth", recovery: OTHER, nft: 0n });
    const down = fake({ ensOwner: ME, primary: null, recovery: ME, nft: 5n, down: true });
    const r = await createRecognizer({ ...cfg, base: "member" }, { 1: none, 11155111: down, 296: none }).recognize(ME);
    assert.equal(r.rung.id, "member");
    assert.deepEqual(r.recognized, []);
    assert.deepEqual(r.errors.map((e) => e.id), ["recovery"]);
});
