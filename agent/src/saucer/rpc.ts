// rpc.ts: read-only access to Hedera testnet: eth_call through the JSON-RPC relay, and the mirror node REST API.
// No key here: anything that signs lives in signerd.
import { encodeCall, encodePath, firstWord, SEL, t } from "./abi.js";
import type { ExchangeRate } from "./math.js";

export async function ethCall(rpc: string, to: string, data: string, from?: string, value?: bigint, gas?: number): Promise<string> {
    const call: Record<string, string> = { to, data };
    if (from) call.from = from;
    if (value !== undefined) call.value = "0x" + value.toString(16); // weibars on the wire (1 tinybar = 1e10)
    if (gas !== undefined) call.gas = "0x" + gas.toString(16); // the relay's default is too low for pool creation
    const r = await fetch(rpc, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [call, "latest"] }),
    });
    const j = (await r.json()) as { result?: string; error?: { message: string; data?: string } };
    if (j.error) throw new Error(`eth_call ${to}: ${j.error.message}${j.error.data ? ` (${j.error.data})` : ""}`);
    return j.result ?? "0x";
}

export async function exchangeRate(mirror: string): Promise<ExchangeRate> {
    const r = await fetch(`${mirror}/api/v1/network/exchangerate`);
    if (!r.ok) throw new Error(`mirror exchangerate: HTTP ${r.status}`);
    const j = (await r.json()) as { current_rate: ExchangeRate };
    return j.current_rate;
}

/** QuoterV2.quoteExactInput: amountOut for amountIn along the path (no gas, no key). */
export async function quoteExactInput(rpc: string, quoter: string, tokens: string[], fees: number[], amountIn: bigint): Promise<bigint> {
    const data = encodeCall(SEL.quoteExactInput, [t.bytes, t.uint], [encodePath(tokens, fees), amountIn]);
    return firstWord(await ethCall(rpc, quoter, data));
}

export async function getPool(rpc: string, factory: string, a: string, b: string, fee: number): Promise<string> {
    const ret = await ethCall(rpc, factory, encodeCall(SEL.getPool, [t.address, t.address, t.uint], [a, b, fee]));
    return "0x" + firstWord(ret).toString(16).padStart(40, "0");
}

export async function readUint(rpc: string, to: string, selector: string, types: Parameters<typeof encodeCall>[1] = [], args: unknown[] = []): Promise<bigint> {
    return firstWord(await ethCall(rpc, to, encodeCall(selector, types, args)));
}

/** Mirror node: the account behind an EVM address, its auto-association setting, and whether it holds a token. */
export async function accountInfo(mirror: string, idOrEvm: string): Promise<{ account: string; maxAuto: number; balance: bigint } | undefined> {
    const r = await fetch(`${mirror}/api/v1/accounts/${idOrEvm}`);
    if (r.status === 404) return undefined;
    if (!r.ok) throw new Error(`mirror accounts: HTTP ${r.status}`);
    const j = (await r.json()) as { account: string; max_automatic_token_associations: number; balance: { balance: number } };
    return { account: j.account, maxAuto: j.max_automatic_token_associations, balance: BigInt(j.balance.balance) };
}

export async function tokenBalance(mirror: string, account: string, tokenId: string): Promise<bigint | undefined> {
    const r = await fetch(`${mirror}/api/v1/accounts/${account}/tokens?token.id=${tokenId}`);
    if (!r.ok) throw new Error(`mirror tokens: HTTP ${r.status}`);
    const j = (await r.json()) as { tokens: { token_id: string; balance: number }[] };
    const row = j.tokens.find((x) => x.token_id === tokenId);
    return row ? BigInt(row.balance) : undefined; // undefined = not associated
}
