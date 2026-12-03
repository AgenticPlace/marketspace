// agent-account status against a fake mirror node. Offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agentAccountStatus } from "../src/tools/agent-account.js";

const fake = (accounts: Record<string, any>, allowances: Record<string, any[]> = {}) => (async (url: string) => {
    const u = new URL(url), m = u.pathname.match(/\/accounts\/([^/]+)(\/allowances\/crypto)?$/)!;
    if (m[2]) return new Response(JSON.stringify({ allowances: (allowances[decodeURIComponent(m[1])] ?? []).filter((a) => a.spender === u.searchParams.get("spender.id")) }));
    const a = accounts[decodeURIComponent(m[1])];
    return a ? new Response(JSON.stringify(a)) : new Response("{}", { status: 404 });
}) as typeof fetch;

const hollow = { account: "0.0.11711769", evm_address: "0x80040c8c06b886654bcc48fff648514b7a2dc9f0", key: null, balance: { balance: 99896496637 }, max_automatic_token_associations: -1, memo: "", created_timestamp: "1796290062.6" };

test("status: a hollow account (key null) is reported as hollow, with its balance", async () => {
    const s = await agentAccountStatus("0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", undefined, fake({ "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0": hollow }));
    assert.deepEqual([s.account, s.state, s.keyType, s.balanceTinybar, s.maxAutoAssociations], ["0.0.11711769", "hollow", null, "99896496637", -1]);
});

test("status: complete once a key is set; the owner's allowance to the agent is read; a missing account says how to create it", async () => {
    const done = { ...hollow, key: { _type: "ECDSA_SECP256K1", key: "02ab" } };
    const f = fake({ "0.0.11711769": done }, { "0.0.42": [{ spender: "0.0.11711769", amount_granted: 20000000000, amount: 15000000000 }] });
    const s = await agentAccountStatus("0.0.11711769", "0.0.42", f);
    assert.deepEqual([s.state, s.keyType], ["complete", "ECDSA_SECP256K1"]);
    assert.deepEqual(s.allowance, { owner: "0.0.42", amountGrantedTinybar: "20000000000", amountLeftTinybar: "15000000000" });
    assert.equal((await agentAccountStatus("0.0.11711769", "0.0.43", f)).allowance, null);
    await assert.rejects(agentAccountStatus("0.0.999", undefined, f), /send it HBAR to create it/);
});
