// module: hedera, native Hedera accounts (0.0.N), CAIP-2 "hedera:testnet" / "hedera:mainnet". New work, 2026-12-03.
//
// Read from source before writing (RTFM):
//   - the wallet standard signs prefixMessageToSign(m) = "\x19Hedera Signed Message:\n" + m.length + m and returns a
//     base64 protobuf SignatureMap (hashgraph/hedera-wallet-connect src/lib/shared/utils.ts:206-241);
//   - an ED25519 key verifies the raw bytes; an ECDSA_SECP256K1 key verifies secp256k1 over keccak256(bytes) with the
//     64-byte r||s, a 65-byte r||s||v being cut to 64 (hiero-sdk-js packages/cryptography/src/primitive/ecdsa.js:99-108);
//   - the account's current key and EVM address come from the mirror node: GET /api/v1/accounts/{id} → key._type
//     ("ED25519" | "ECDSA_SECP256K1" | "ProtobufEncoded"), key.key (hex), evm_address.
// Accepted signatures: the base64 SignatureMap a Hedera wallet returns, or a bare 64-byte signature (hex or base64)
// from a tool that signs the text itself (Parsec, a CLI). Both the prefixed and the plain text are tried, and the
// mode says which matched. Threshold and key-list accounts (ProtobufEncoded) are refused, with a reason.
import crypto from "node:crypto";
import { keccak256, recoverPublicKey, toHex, type Hex } from "viem";
import type { LoginModule } from "./types.js";

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
export const hederaPrefixed = (m: string) => "\x19Hedera Signed Message:\n" + m.length + m;

// protobuf, the two messages we need: SignatureMap { repeated SignaturePair sigPair = 1 }
// SignaturePair { bytes pubKeyPrefix = 1; oneof { bytes contract = 2; bytes ed25519 = 3; …; bytes ECDSASecp256k1 = 6 } }
function fields(buf: Buffer): { no: number; bytes: Buffer }[] {
    const out: { no: number; bytes: Buffer }[] = [];
    let i = 0;
    const varint = () => { let x = 0, s = 0, b: number; do { if (i >= buf.length) throw new Error("truncated"); b = buf[i++]!; x += (b & 0x7f) * 2 ** s; s += 7; } while (b & 0x80 && s < 50); return x; };
    while (i < buf.length) {
        const tag = varint(), no = Math.floor(tag / 8), wt = tag & 7;
        if (wt !== 2) throw new Error("unexpected wire type");
        const len = varint(); if (i + len > buf.length) throw new Error("truncated");
        out.push({ no, bytes: buf.subarray(i, i + len) }); i += len;
    }
    return out;
}
export function parseSignatureMap(b64: string): { prefix: Buffer; ed25519?: Buffer; ecdsa?: Buffer }[] {
    return fields(Buffer.from(b64, "base64")).filter((f) => f.no === 1).map((p) => {
        const f = fields(p.bytes);
        return { prefix: f.find((x) => x.no === 1)?.bytes ?? Buffer.alloc(0), ed25519: f.find((x) => x.no === 3)?.bytes, ecdsa: f.find((x) => x.no === 6)?.bytes };
    });
}
function rawSig(s: string): Buffer | null {
    const t = s.trim();
    if (/^(0x)?[0-9a-fA-F]{128,130}$/.test(t)) return Buffer.from(t.replace(/^0x/, ""), "hex");
    try { const b = Buffer.from(t, "base64"); if (b.length === 64 || b.length === 65) return b; } catch { /* not base64 */ }
    return null;
}
export function verifyEd25519(pub: Buffer, msg: Buffer, sig: Buffer): boolean {
    if (pub.length !== 32 || sig.length !== 64) return false;
    try { return crypto.verify(null, msg, crypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, pub]), format: "der", type: "spki" }), sig); }
    catch { return false; }
}
export async function verifyEcdsaKeccak(pub33: Buffer, msg: Buffer, sig: Buffer): Promise<boolean> {
    if (pub33.length !== 33 || (sig.length !== 64 && sig.length !== 65)) return false;
    const hash = keccak256(toHex(msg));
    const r = toHex(sig.subarray(0, 32)), s = toHex(sig.subarray(32, 64));
    for (const yParity of [0, 1]) {
        try {
            const full = Buffer.from((await recoverPublicKey({ hash, signature: { r, s, yParity } })).slice(2), "hex"); // 04 || x || y
            const compressed = Buffer.concat([Buffer.from([full[64]! & 1 ? 3 : 2]), full.subarray(1, 33)]);
            if (compressed.equals(pub33)) return true;
        } catch { /* not recoverable with this parity */ }
    }
    return false;
}

type Account = { key?: { _type: string; key: string } | null; evm_address?: string; deleted?: boolean };
export const hedera: LoginModule = {
    id: "hedera",
    describe: "native Hedera account: ED25519 or ECDSA (keccak) signature over the HIP-style prefixed message, key from the mirror node",
    accountKind: "Hedera",
    chainLine: (chain) => chain.id,
    normalize: (a) => { const m = /^0\.0\.(\d{1,19})(-[a-z]{5})?$/.exec(String(a ?? "").trim()); return m ? `0.0.${BigInt(m[1]!)}` : null; },
    async verify({ chain, address, message, signature }) {
        if (!chain.mirror) return { ok: false, reason: "this Hedera network has no mirror node configured" };
        const res = await fetch(`${chain.mirror}/api/v1/accounts/${address}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
        if (!res || !res.ok) return { ok: false, reason: res?.status === 404 ? "no such Hedera account" : "the mirror node did not answer" };
        const acct = (await res.json()) as Account;
        if (acct.deleted) return { ok: false, reason: "this Hedera account is deleted" };
        const type = acct.key?._type, key = Buffer.from(acct.key?.key ?? "", "hex");
        if (type !== "ED25519" && type !== "ECDSA_SECP256K1") return { ok: false, reason: `accounts with a ${type ?? "missing"} key (threshold or key list) cannot sign in yet` };
        let sigs: Buffer[] = [];
        const raw = rawSig(signature);
        if (raw) sigs = [raw];
        else {
            try {
                for (const p of parseSignatureMap(signature)) {
                    if (p.prefix.length && !key.subarray(0, p.prefix.length).equals(p.prefix)) continue; // a pair for another key
                    const s = type === "ED25519" ? p.ed25519 : p.ecdsa; if (s) sigs.push(s);
                }
            } catch { return { ok: false, reason: "the signature is neither a Hedera SignatureMap nor a 64-byte signature" }; }
        }
        if (!sigs.length) return { ok: false, reason: `no ${type} signature for this account's key` };
        const evm = (acct.evm_address ?? undefined) as `0x${string}` | undefined;
        // the Hedera Wallet Snap signs ECDSA accounts as EIP-191 personal_sign and ED25519 over the plain text
        // (drafts/wallet-providers-review.md §6), so ECDSA also tries the "\x19Ethereum Signed Message:\n" form
        const forms: [string, string][] = [["hedera-prefixed", hederaPrefixed(message)], ["plain", message]];
        if (type === "ECDSA_SECP256K1") forms.push(["eip191", "\x19Ethereum Signed Message:\n" + Buffer.byteLength(message, "utf8") + message]);
        for (const [label, text] of forms) {
            const bytes = Buffer.from(text, "utf8");
            for (const s of sigs) {
                const ok = type === "ED25519" ? verifyEd25519(key, bytes, s) : await verifyEcdsaKeccak(key, bytes, s);
                if (ok) return { ok: true, mode: `${type === "ED25519" ? "ed25519" : "ecdsa"}-${label}`, evm };
            }
        }
        return { ok: false, reason: "the signature does not match this account's key" };
    },
};
