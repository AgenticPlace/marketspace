// module: evm, for every eip155 chain. EIP-191 personal_sign over the server-written EIP-4361 message.
// An EOA signature is recovered locally (no network). Otherwise the chain row's RPC checks a smart wallet:
// ERC-1271 when deployed, ERC-6492 when not yet (viem publicClient.verifyMessage). Same rule as login333's
// server/families/evm.mjs. A new EVM chain is a new row, never new code.
import { createPublicClient, getAddress, http, isAddress, recoverMessageAddress, type Hex } from "viem";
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
        try { if (getAddress(await recoverMessageAddress({ message, signature: sig })) === addr) return { ok: true, mode: "eoa", evm: addr }; }
        catch { /* not a 65-byte EOA signature */ }
        if (!chain.rpc) return { ok: false, reason: "the signature does not match this address" };
        const pub = createPublicClient({ transport: http(chain.rpc, { timeout: 10_000, retryCount: 0 }) });
        const ok = await pub.verifyMessage({ address: addr, message, signature: sig }).catch(() => false);
        return ok ? { ok: true, mode: "contract", evm: addr } : { ok: false, reason: "the signature does not match this address" };
    },
};
