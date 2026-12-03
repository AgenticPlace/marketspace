// abi.ts: the minimal ABI coding the SaucerSwap tools need (new work, 2026-12-03).
// A generic head/tail encoder for address, uint, int, bool, bytes, T[] and tuples, plus decoders for exactly the calls
// signerd must inspect before it signs. No new dependency: viem is only a transitive package here. Every selector and
// every encoding is checked against Foundry's `cast calldata` in test/fixtures/saucer-abi.json.

export type AbiType =
    | { k: "address" }
    | { k: "uint" }
    | { k: "int" }
    | { k: "bool" }
    | { k: "bytes" }
    | { k: "array"; of: AbiType }
    | { k: "tuple"; of: AbiType[] };

export const t = {
    address: { k: "address" } as AbiType,
    uint: { k: "uint" } as AbiType,
    int: { k: "int" } as AbiType,
    bool: { k: "bool" } as AbiType,
    bytes: { k: "bytes" } as AbiType,
    array: (of: AbiType): AbiType => ({ k: "array", of }),
    tuple: (...of: AbiType[]): AbiType => ({ k: "tuple", of }),
};

const TWO256 = 1n << 256n;
const strip = (h: string) => (h.startsWith("0x") ? h.slice(2) : h).toLowerCase();
const word = (n: bigint) => {
    if (n < 0n) n += TWO256;
    if (n < 0n || n >= TWO256) throw new Error("abi: value out of 256-bit range");
    return n.toString(16).padStart(64, "0");
};
const padRight = (h: string) => h + "0".repeat((64 - (h.length % 64)) % 64);

function isDynamic(ty: AbiType): boolean {
    return ty.k === "bytes" || ty.k === "array" || (ty.k === "tuple" && ty.of.some(isDynamic));
}

function encodeOne(ty: AbiType, v: unknown): string {
    switch (ty.k) {
        case "address": {
            const h = strip(String(v));
            if (!/^[0-9a-f]{40}$/.test(h)) throw new Error(`abi: bad address ${v}`);
            return h.padStart(64, "0");
        }
        case "uint": {
            const n = BigInt(v as bigint);
            if (n < 0n) throw new Error("abi: negative uint");
            return word(n);
        }
        case "int":
            return word(BigInt(v as bigint));
        case "bool":
            return word(v ? 1n : 0n);
        case "bytes": {
            const h = strip(String(v));
            if (!/^([0-9a-f]{2})*$/.test(h)) throw new Error("abi: bytes must be even-length hex");
            return word(BigInt(h.length / 2)) + padRight(h);
        }
        case "array": {
            const arr = v as unknown[];
            return word(BigInt(arr.length)) + encodeSeq(arr.map(() => ty.of), arr);
        }
        case "tuple":
            return encodeSeq(ty.of, v as unknown[]);
    }
}

function encodeSeq(types: AbiType[], values: unknown[]): string {
    if (types.length !== values.length) throw new Error("abi: arity");
    const heads: string[] = [];
    const tails: string[] = [];
    const headSize = types.reduce((a, ty) => a + (isDynamic(ty) ? 32 : staticSize(ty)), 0);
    let tailOffset = headSize;
    types.forEach((ty, i) => {
        const enc = encodeOne(ty, values[i]);
        if (isDynamic(ty)) {
            heads.push(word(BigInt(tailOffset)));
            tails.push(enc);
            tailOffset += enc.length / 2;
        } else heads.push(enc);
    });
    return heads.join("") + tails.join("");
}

function staticSize(ty: AbiType): number {
    return ty.k === "tuple" ? ty.of.reduce((a, x) => a + staticSize(x), 0) : 32;
}

export function encodeCall(selector: string, types: AbiType[], values: unknown[]): string {
    const s = strip(selector);
    if (!/^[0-9a-f]{8}$/.test(s)) throw new Error("abi: selector must be 4 bytes");
    return "0x" + s + encodeSeq(types, values);
}

// ── selectors (verified with `cast sig`; see the fixture) ─────────────────────────────────────────────────────────
export const SEL = {
    quoteExactInput: "cdca1753", // quoteExactInput(bytes,uint256)
    exactInput: "c04b8d59", // exactInput((bytes,address,uint256,uint256,uint256))
    unwrapWHBAR: "5fb043af", // unwrapWHBAR(uint256,address)
    multicall: "ac9650d8", // multicall(bytes[])
    refundETH: "12210e8a", // refundETH()
    createAndInitializePoolIfNecessary: "13ead562", // (address,address,uint24,uint160)
    mint: "88316456", // mint((address,address,uint24,int24,int24,uint256,uint256,uint256,uint256,address,uint256))
    getPool: "1698ee82", // getPool(address,address,uint24)
    feeAmountTickSpacing: "22afcccb", // feeAmountTickSpacing(uint24)
    poolCreateFee: "84147984",
    mintFee: "13966db5",
    slot0: "3850c7bd",
} as const;

export const EXACT_INPUT = t.tuple(t.bytes, t.address, t.uint, t.uint, t.uint);
export const MINT_PARAMS = t.tuple(t.address, t.address, t.uint, t.int, t.int, t.uint, t.uint, t.uint, t.uint, t.address, t.uint);

/** V3 path: token ‖ fee(3 bytes) ‖ token ... */
export function encodePath(tokens: string[], fees: number[]): string {
    if (tokens.length !== fees.length + 1) throw new Error("path: tokens = fees + 1");
    let h = "";
    tokens.forEach((tk, i) => {
        const a = strip(tk);
        if (!/^[0-9a-f]{40}$/.test(a)) throw new Error(`path: bad token ${tk}`);
        h += a;
        if (i < fees.length) {
            if (!Number.isInteger(fees[i]) || fees[i] < 0 || fees[i] >= 1 << 24) throw new Error("path: bad fee");
            h += fees[i].toString(16).padStart(6, "0");
        }
    });
    return "0x" + h;
}

export function decodePath(path: string): { tokens: string[]; fees: number[] } {
    const h = strip(path);
    if ((h.length - 40) % 46 !== 0 || h.length < 86) throw new Error("path: malformed");
    const tokens = ["0x" + h.slice(0, 40)];
    const fees: number[] = [];
    for (let i = 40; i < h.length; i += 46) {
        fees.push(parseInt(h.slice(i, i + 6), 16));
        tokens.push("0x" + h.slice(i + 6, i + 46));
    }
    return { tokens, fees };
}

// ── decoding (only what the guard needs) ─────────────────────────────────────────────────────────────────────────
const readWord = (h: string, byteOff: number) => {
    const w = h.slice(byteOff * 2, byteOff * 2 + 64);
    if (w.length !== 64) throw new Error("abi: short data");
    return BigInt("0x" + w);
};
const readAddr = (h: string, byteOff: number) => {
    const w = readWord(h, byteOff);
    if (w >> 160n) throw new Error("abi: dirty address");
    return "0x" + w.toString(16).padStart(40, "0");
};
const readBytes = (h: string, byteOff: number) => {
    const len = Number(readWord(h, byteOff));
    const s = h.slice((byteOff + 32) * 2, (byteOff + 32 + len) * 2);
    if (s.length !== len * 2) throw new Error("abi: short bytes");
    return "0x" + s;
};

export function splitSelector(data: string): { selector: string; body: string } {
    const h = strip(data);
    if (h.length < 8) throw new Error("abi: no selector");
    return { selector: h.slice(0, 8), body: h.slice(8) };
}

export function decodeMulticall(data: string): string[] {
    const { selector, body } = splitSelector(data);
    if (selector !== SEL.multicall) throw new Error("abi: not multicall");
    const arr = Number(readWord(body, 0));
    const n = Number(readWord(body, arr));
    if (n > 16) throw new Error("abi: too many calls");
    const out: string[] = [];
    for (let i = 0; i < n; i++) out.push(readBytes(body, arr + 32 + Number(readWord(body, arr + 32 + i * 32))));
    return out;
}

export type ExactInputParams = { path: string; recipient: string; deadline: bigint; amountIn: bigint; amountOutMinimum: bigint };

export function decodeExactInput(data: string): ExactInputParams {
    const { selector, body } = splitSelector(data);
    if (selector !== SEL.exactInput) throw new Error("abi: not exactInput");
    const tup = Number(readWord(body, 0));
    return {
        path: readBytes(body, tup + Number(readWord(body, tup))),
        recipient: readAddr(body, tup + 32),
        deadline: readWord(body, tup + 64),
        amountIn: readWord(body, tup + 96),
        amountOutMinimum: readWord(body, tup + 128),
    };
}

export function decodeUnwrap(data: string): { amountMinimum: bigint; recipient: string } {
    const { selector, body } = splitSelector(data);
    if (selector !== SEL.unwrapWHBAR) throw new Error("abi: not unwrapWHBAR");
    return { amountMinimum: readWord(body, 0), recipient: readAddr(body, 32) };
}

/** First return word of an eth_call (e.g. quoteExactInput's amountOut, getPool's address, a fee). */
export function firstWord(ret: string): bigint {
    return readWord(strip(ret), 0);
}
