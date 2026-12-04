// module: evm, for every eip155 chain. EIP-191 personal_sign over the server-written EIP-4361 message.
// An EOA signature is recovered locally (no network). Otherwise the chain row's RPC checks a smart wallet:
// ERC-1271 when deployed, ERC-6492 when not yet (viem publicClient.verifyMessage). Same rule as login333's
// server/families/evm.mjs. A new EVM chain is a new row, never new code.
//
// Hedera's EVM (a row with `mirror`): an account's EVM alias is fixed for life, but its key can be rotated
// (docs.hedera.com/learn/core-concepts/accounts/account-properties: the alias "does not change when the key is
// rotated"; docs.hedera.com/evm/hedera-services/system-contracts/account-service: ecrecover keeps passing for the old
// key, isAuthorized checks the current one). So on Hedera an ecrecover match alone is not proof of control: the
// recovered key must also be the account's current key on the mirror node. An address with no Hedera account (404)
// holds nothing there and signs in as a plain EOA.
import { createPublicClient, getAddress, hashMessage, http, isAddress, recoverMessageAddress, recoverPublicKey, type Hex } from "viem";
import type { LoginModule } from "./types.js";

export const evm: LoginModule = {
    id: "evm",
    describe: "EIP-191 personal_sign; EOA recovered locally, ERC-1271 / ERC-6492 smart wallets over the chain's RPC",
    accountKind: "Ethereum",
    chainLine: (chain) => chain.id.split(":")[1]!,
    normalize: (a) => (isAddress(a, { strict: false }) ? getAddress(a) : null),
    async verify({ chain, address, message, signature }) {
        const sig = signature.trim() as Hex;
        if (!/^0x[0-9a-fA-F]+$/.test(sig)) return { ok: false, reason: "the signature is not hex" };
        const addr = getAddress(address);
        let eoa = false;
        try { eoa = getAddress(await recoverMessageAddress({ message, signature: sig })) === addr; } catch { /* not a 65-byte EOA signature */ }
        if (eoa) {
            if (!chain.mirror) return { ok: true, mode: "eoa", evm: addr };
            const res = await fetch(`${chain.mirror}/api/v1/accounts/${addr}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
            if (res?.status === 404) return { ok: true, mode: "eoa", evm: addr };
            if (!res || !res.ok) return { ok: false, reason: "the Hedera mirror node did not answer, so the account's current key could not be checked" };
            const acct = (await res.json()) as { key?: { _type?: string; key?: string } | null };
            const full = Buffer.from((await recoverPublicKey({ hash: hashMessage(message), signature: sig })).slice(2), "hex");
            const compressed = Buffer.concat([Buffer.from([full[64]! & 1 ? 3 : 2]), full.subarray(1, 33)]).toString("hex");
            if (acct.key?._type === "ECDSA_SECP256K1" && acct.key.key?.toLowerCase() === compressed) return { ok: true, mode: "eoa-hedera-current-key", evm: addr };
            return { ok: false, reason: "this Hedera account's key has changed since its EVM address was set, so this signature no longer proves control: sign in with the native Hedera account (hedera:testnet) instead" };
        }
        if (!chain.rpc) return { ok: false, reason: "the signature does not match this address" };
        const pub = createPublicClient({ transport: http(chain.rpc, { timeout: 10_000, retryCount: 0 }) });
        const ok = await pub.verifyMessage({ address: addr, message, signature: sig }).catch(() => false);
        return ok ? { ok: true, mode: "contract", evm: addr } : { ok: false, reason: "the signature does not match this address" };
    },
};
