// Base rail, offline: seller offers, ledger mapping, and the guarded EIP-3009 signer driven by the real x402 EVM client.
// A throwaway key generated per run; nothing is sent anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { x402Client } from "@x402/core/client";
import { ExactEvmScheme as EvmClient } from "@x402/evm/exact/client";
import { ExactEvmScheme as EvmServer } from "@x402/evm/exact/server";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { verifyTypedData } from "viem";
import { BASE_SEPOLIA, BASE_SEPOLIA_USDC, earnFromSettlement, offersFor, type Market } from "../src/rails.js";
import { guardedEvmSigner, type TypedData } from "../src/keyed.js";
import { SpendPolicy } from "../src/policy.js";

const market: Market = { agent: "agent-test", prices: { signal: "5000000", research: "20000000" }, base: { enabled: true, prices: { signal: "10000", research: "50000" } } };
const HEDERA = "hedera:testnet";
const USDC = BASE_SEPOLIA_USDC.address.toLowerCase();
const SELLER = "0x1111111111111111111111111111111111111111";

test("offers: Hedera first, then Base USDC with the EIP-712 domain; Base off means Hedera only", () => {
    const o = offersFor("research", market, HEDERA, "0.0.1234", "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0");
    assert.equal(o.length, 2);
    assert.deepEqual([o[0].network, o[0].payTo, o[0].price.asset, o[0].price.amount], [HEDERA, "0.0.1234", "0.0.0", "20000000"]);
    assert.deepEqual([o[1].network, o[1].price.asset, o[1].price.amount], [BASE_SEPOLIA, BASE_SEPOLIA_USDC.address, "50000"]);
    assert.deepEqual(o[1].price.extra, { name: "USDC", version: "2" });
    assert.equal(offersFor("research", { ...market, base: { enabled: false, prices: {} } }, HEDERA, "0.0.1234").length, 1);
    assert.throws(() => offersFor("research", market, HEDERA, "0.0.1234", undefined), /no EVM address/);
    assert.throws(() => offersFor("signal", { ...market, prices: { signal: "0" } }, HEDERA, "0.0.1"), /positive integer/);
});

test("offers: x402's EVM server passes our AssetAmount through unchanged", async () => {
    const o = offersFor("signal", market, HEDERA, "0.0.1", SELLER)[1];
    const parsed = await new EvmServer().parsePrice(o.price as any, BASE_SEPOLIA as any);
    assert.deepEqual(parsed, { amount: "10000", asset: BASE_SEPOLIA_USDC.address, extra: { name: "USDC", version: "2" } });
});

test("ledger: the rail is the network the facilitator settled on", () => {
    assert.deepEqual(earnFromSettlement("signal", HEDERA, market, HEDERA), { rail: "hedera", amount: "5000000", asset: "0.0.0" });
    assert.deepEqual(earnFromSettlement("signal", BASE_SEPOLIA, market, HEDERA), { rail: "base", amount: "10000", asset: `${BASE_SEPOLIA}/${BASE_SEPOLIA_USDC.address}` });
    assert.throws(() => earnFromSettlement("signal", "eip155:1", market, HEDERA), /unknown network/);
    assert.throws(() => earnFromSettlement("signal", BASE_SEPOLIA, { ...market, base: undefined }, HEDERA), /not sold there/);
});

function setup(caps = { per: 250_000n, day: 1_000_000n }) {
    const account = privateKeyToAccount(generatePrivateKey());
    const policy = new SpendPolicy(
        { network: BASE_SEPOLIA, assets: [USDC], maxPerPayment: caps.per, maxPerDay: caps.day, denyPayTo: [account.address.toLowerCase()] },
        join(mkdtempSync(join(tmpdir(), "rails-")), "spend-base.jsonl"),
    );
    const signed: unknown[] = [];
    const signer = guardedEvmSigner(account.address, (td) => account.signTypedData(td as any), policy, { maxValiditySec: 600 }, (r) => signed.push(r));
    const client = new x402Client().register(BASE_SEPOLIA as any, new EvmClient(signer as any));
    return { account, policy, signer, client, signed };
}

const required = (amount: string, payTo = SELLER, asset = BASE_SEPOLIA_USDC.address, network = BASE_SEPOLIA, timeout = 180) => ({
    x402Version: 2,
    resource: { url: "https://seller.example/data", description: "test", mimeType: "application/json" },
    accepts: [{ scheme: "exact", network, asset, amount, payTo, maxTimeoutSeconds: timeout, extra: { name: "USDC", version: "2" } }],
});

test("guard: an in-policy Base payment is signed by the agent, recorded, and verifies as EIP-3009", async () => {
    const { account, client, policy, signed } = setup();
    const p = await client.createPaymentPayload(required("50000") as any);
    assert.equal(p.accepted.network, BASE_SEPOLIA);
    const auth = (p.payload as any).authorization;
    assert.equal(auth.from.toLowerCase(), account.address.toLowerCase());
    assert.equal(auth.to.toLowerCase(), SELLER);
    assert.equal(auth.value, "50000");
    const ok = await verifyTypedData({
        address: account.address,
        domain: { name: "USDC", version: "2", chainId: 84532, verifyingContract: BASE_SEPOLIA_USDC.address as `0x${string}` },
        types: { TransferWithAuthorization: [
            { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
            { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
        primaryType: "TransferWithAuthorization",
        message: { from: auth.from, to: auth.to, value: BigInt(auth.value), validAfter: BigInt(auth.validAfter), validBefore: BigInt(auth.validBefore), nonce: auth.nonce },
        signature: (p.payload as any).signature,
    });
    assert.ok(ok, "signature verifies for the agent");
    assert.equal(policy.spentLast24h(USDC), 50000n);
    assert.equal(signed.length, 1);
});

test("guard: refuses over the per-payment cap, past the daily cap, another asset, another chain, and paying itself", async () => {
    const { client, policy } = setup();
    await assert.rejects(client.createPaymentPayload(required("250001") as any), /per-payment cap/);
    for (let i = 0; i < 4; i++) await client.createPaymentPayload(required("250000") as any);
    await assert.rejects(client.createPaymentPayload(required("1") as any), /daily cap/);
    assert.equal(policy.spentLast24h(USDC), 1_000_000n);
    const fresh = setup();
    await assert.rejects(fresh.client.createPaymentPayload(required("1000", SELLER, "0x0000000000000000000000000000000000000bad") as any), /asset .* not allowed/);
    await assert.rejects(fresh.client.createPaymentPayload(required("1000", fresh.account.address) as any), /payee .* is denied/);
    const eth = new x402Client().register("eip155:1" as any, new EvmClient(fresh.signer as any));
    await assert.rejects(eth.createPaymentPayload(required("1000", SELLER, BASE_SEPOLIA_USDC.address, "eip155:1") as any), /network eip155:1/);
    assert.equal(fresh.policy.spentLast24h(USDC), 0n);
});

test("guard: refuses typed data that isn't a TransferWithAuthorization from the agent, or that lives too long", async () => {
    const { signer, account } = setup();
    const now = Math.floor(Date.now() / 1000);
    const td = (over: Partial<TypedData> & { message?: Record<string, unknown> } = {}): TypedData => ({
        domain: { name: "USDC", version: "2", chainId: 84532, verifyingContract: BASE_SEPOLIA_USDC.address },
        types: { TransferWithAuthorization: [
            { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
            { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
        primaryType: "TransferWithAuthorization",
        message: { from: account.address, to: SELLER, value: 1000n, validAfter: 0n, validBefore: BigInt(now + 120), nonce: "0x" + "00".repeat(32) },
        ...over,
    });
    await assert.rejects(signer.signTypedData(td({ primaryType: "PermitWitnessTransferFrom" })), /refusing to sign PermitWitnessTransferFrom/);
    await assert.rejects(signer.signTypedData(td({ primaryType: "Permit" })), /refusing to sign Permit/);
    await assert.rejects(signer.signTypedData(td({ message: { ...td().message, from: SELLER } })), /is not the agent/);
    await assert.rejects(signer.signTypedData(td({ message: { ...td().message, validBefore: BigInt(now + 3600) } })), /more than 600s/);
    await assert.rejects(signer.signTypedData(td({ message: { ...td().message, validBefore: BigInt(now - 1) } })), /expired/);
    await assert.rejects(signer.signTypedData(td({ domain: { verifyingContract: BASE_SEPOLIA_USDC.address } })), /no chainId/);
    assert.match(await signer.signTypedData(td()), /^0x[0-9a-f]{130}$/);
});
