// keyed.ts: everything that touches the agent's key. Only the process started by
//   vault/agentvault.py run-with-key --agent <id> -- ...
// ever holds it: it arrives once on the inherited pipe in AGENT_KEY_FD, and lives only in this process's memory.
import { closeSync, readSync } from "node:fs";
import type { PaymentRequirements } from "@x402/core/types";
import {
    createClientHederaSigner,
    getNetForAccount,
    inspectHederaTransaction,
    PrivateKey,
    type ClientHederaSigner,
} from "@x402/hedera";
import type { SpendPolicy } from "./policy.js";

/** Read the key from the pipe once, then close the fd so no child process can inherit it. */
export function readKeyFromVaultPipe(): PrivateKey {
    const fd = Number(process.env.AGENT_KEY_FD);
    if (!Number.isInteger(fd) || fd < 3) {
        throw new Error("no AGENT_KEY_FD: start this under `vault/agentvault.py run-with-key --agent <id> -- ...`");
    }
    const buf = Buffer.alloc(256);
    const n = readSync(fd, buf, 0, buf.length, null);
    closeSync(fd);
    delete process.env.AGENT_KEY_FD;
    const hex = buf.subarray(0, n).toString("utf8").trim().replace(/^0x/, "");
    buf.fill(0);
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("vault pipe did not carry a 32-byte hex key");
    return PrivateKey.fromStringECDSA(hex);
}

/** The Hedera account id (0.0.x) behind an EVM address, from the public mirror node. */
export async function resolveAccountId(evmAddress: string, mirror: string): Promise<string> {
    const r = await fetch(`${mirror}/api/v1/accounts/${evmAddress}`);
    if (!r.ok) throw new Error(`mirror node: no Hedera account for ${evmAddress} (HTTP ${r.status}). Fund it first.`);
    const j = (await r.json()) as { account?: string };
    if (!j.account) throw new Error(`mirror node: no account id for ${evmAddress}`);
    return j.account;
}

/**
 * A ClientHederaSigner that will not sign outside policy. Before signing it checks the asked payment; after signing it
 * decodes the transaction it is about to release and confirms the agent's net outflow is exactly the asked amount and
 * that nothing but a transfer is inside. The signed bytes leave this process only if both hold.
 */
export function guardedSigner(
    accountId: string,
    key: PrivateKey,
    network: string,
    policy: SpendPolicy,
    onSigned: (r: { amount: string; asset: string; payTo: string; tx: string }) => void,
): ClientHederaSigner {
    const inner = createClientHederaSigner(accountId, key, { network });
    return {
        accountId,
        async createPartiallySignedTransferTransaction(req: PaymentRequirements): Promise<string> {
            const ask = { network: req.network, asset: req.asset, amount: req.amount, payTo: req.payTo };
            policy.check(ask);
            const b64 = await inner.createPartiallySignedTransferTransaction(req);
            const t = inspectHederaTransaction(b64);
            if (t.hasNonTransferOperations) throw new Error("guard: signed transaction carries non-transfer operations");
            const transfers = ask.asset === "0.0.0" ? t.hbarTransfers : (t.tokenTransfers[ask.asset] ?? []);
            const net = getNetForAccount(transfers, accountId);
            if (net !== -BigInt(ask.amount)) throw new Error(`guard: net outflow ${-net} != asked ${ask.amount}`);
            policy.record({ ts: Date.now(), amount: ask.amount, asset: ask.asset, payTo: ask.payTo, tx: t.transactionId });
            onSigned({ ...ask, tx: t.transactionId });
            return b64;
        },
    };
}
