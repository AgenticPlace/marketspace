// agent/policy.json against the bridge's deployment record (bridge/drawbridge/deployments/testnet.json): every address,
// endpoint id and token the signer would use is the one deployed. A redeployment that is not carried into the policy
// fails here. Offline: both sides are files in the repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TokenId } from "@hiero-ledger/sdk";
import { bridgePolicyFrom, buildBridgeTxs, inspectBridgeTxs } from "../src/bridge.js";
import { buildTransfer, CHAIN_EID, inspectTransfer, transferPolicyFrom } from "../src/transfer.js";

const read = (rel: string) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const policy = read("../policy.json");
const dep = read("../../bridge/drawbridge/deployments/testnet.json");
const base = dep.chains["84532"], hedera = dep.chains["296"];
const AGENT = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0";
const same = (a: string, b: string, what: string) => assert.equal(a.toLowerCase(), b.toLowerCase(), what);

test("policy.bridge names the deployed CreditWell, Drawbridge and USDC on Base, and Hedera as the destination", () => {
    const b = policy.bridge;
    assert.equal(b.chainId, 84532);
    same(b.well, base.contracts.CreditWell.address, "well");
    same(b.drawbridge, base.contracts.Drawbridge.address, "drawbridge");
    same(b.usdc, base.usdc, "usdc");
    assert.equal(b.dstEid, hedera.eid);
    assert.ok(String(base.lanes[String(b.dstEid)]).startsWith("active"), "the lane the policy uses is active in the record");
});

test("policy.transfer names the deployed token, bridge and Troll on each chain, with each chain's own decimals", () => {
    const t = policy.transfer.chains;
    assert.deepEqual([base.eid, hedera.eid], [CHAIN_EID.base, CHAIN_EID.hedera]);
    same(t.base.drawbridge, base.contracts.Drawbridge.address, "Base drawbridge");
    same(t.base.token, base.contracts.PAI.address, "basePAI");
    same(t.base.well, base.contracts.CreditWell.address, "well");
    assert.deepEqual([t.base.tokenDecimals, base.token.decimals, base.token.symbol], [18, 18, "basePAI"]);
    assert.deepEqual(t.base.dstEids, [hedera.eid]);
    same(t.hedera.drawbridge, hedera.contracts.Drawbridge.address, "Hedera drawbridge");
    same(t.hedera.token, hedera.hbarPAI.evm, "the hbarPAI HTS token");
    assert.deepEqual([t.hedera.tokenDecimals, hedera.hbarPAI.decimals, hedera.hbarPAI.symbol], [6, 6, "hbarPAI"]);
    assert.deepEqual(t.hedera.dstEids, [base.eid]);
    same(t.hedera.prepayReturn.troll, base.contracts.Troll.address, "the return fare is dropped into Base's Troll");
});

test("policy.defi swaps the same hbarPAI token the bridge mints", () => {
    assert.equal(policy.defi.tokenIn, hedera.hbarPAI.id);
    same("0x" + TokenId.fromString(policy.defi.tokenIn).toSolidityAddress(), policy.transfer.chains.hedera.token, "token id and EVM address agree");
});

test("the committed policy keeps the bridge and transfers off, and builds transactions the guards accept once enabled", () => {
    assert.equal(policy.bridge.enabled, false);
    assert.equal(policy.transfer.enabled, false);
    assert.equal(transferPolicyFrom(policy.transfer), undefined);
    const b = bridgePolicyFrom(policy.bridge);
    assert.doesNotThrow(() => inspectBridgeTxs(buildBridgeTxs(b, AGENT, 5_000_000n), b, AGENT, 5_000_000n, 0n));
    const t = transferPolicyFrom({ ...policy.transfer, enabled: true })!;
    assert.deepEqual(Object.keys(t.chains), ["base", "hedera"]);
    const up = { kind: "cross", chain: "base", dstEid: 40285, to: AGENT, amountPai: 10n ** 18n } as const;
    const down = { kind: "cross", chain: "hedera", dstEid: 40245, to: AGENT, amountPai: 10n ** 18n } as const;
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(up, t, AGENT), up, t, AGENT, 0n));
    const drop = BigInt(policy.transfer.chains.hedera.prepayReturn.maxDrop);
    assert.doesNotThrow(() => inspectTransfer(buildTransfer(down, t, AGENT, drop), down, t, AGENT, 0n, drop));
    assert.throws(() => buildTransfer(down, t, AGENT, drop + 1n), /maxDrop/);
});
