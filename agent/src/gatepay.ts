// gatepay.ts: the mindx.eth desk. A name is paid for on one chain and minted on another, with no right over the parent.
//
// Two halves, named for the direction the money moves:
//   paygate   the client pays at the gate. A quote names the price of <label>.mindx.eth in USDC (1 PAI = 1 USDC); the
//             client sends that to payTo on Base and signs a claim naming the label, the owner and the payment. The
//             desk reads the payment from Base itself: the claim is only a pointer to it.
//   gatepay   the gate pays onward. The float wallet, an ordinary account holding a little ETH, calls the registrar's
//             public mint(label, owner) on Ethereum with the exact price. It has no role on mindx.eth: what it can do,
//             anyone can do. Broken into, it loses its float and nothing else.
// pay2play charges per request for an answer; this charges once for one outcome on a chain, and delivers it.
//
//   GATEPAY_KEY_FILE=/etc/gatepay/float.key GATEPAY_SECRET=... node --import tsx src/gatepay.ts
//
//   GET  /                 what the desk is, whether it is selling, the float wallet and its balance
//   GET  /quote?label=&owner=    the price now, where to pay, until when; signed by the desk (mac)
//   POST /claim  {quote, mac, tx, signature}   the payment's transaction on Base and the payer's signature over the claim
//   GET  /order?tx=        one order;   GET /orders   every order (labels, addresses, transactions: all public)
//
// What it refuses: a quote it did not sign or that has run out; a payment it cannot find, too small, to another
// address, or made before the quote; a payment already used; a claim not signed by the wallet that paid; a name over
// the caps. What it cannot do: refund. The payment goes to payTo (bankon.eth), not to the desk, so an order that is
// paid and cannot be minted (the name was taken first) is listed as "refund" for payTo's holder to return. A mint that
// fails on the chain is tried once more and then marked "stuck": the desk never repeats a failing transaction.
// State is one append-only file, read back at start: a stopped desk goes on where it was.
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, parseAbi, parseAbiItem, parseEther, parseGwei, formatEther, formatUnits, getAddress, isAddress, isHex, recoverMessageAddress, decodeEventLog, BaseError, ContractFunctionRevertedError, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const HERE = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const C = JSON.parse(readFileSync(env.GATEPAY_CONFIG ?? join(HERE, "..", "gatepay.json"), "utf8"));
const PORT = Number(env.GATEPAY_PORT ?? 8412), BIND = env.GATEPAY_BIND ?? "127.0.0.1";
const BOOK = env.GATEPAY_BOOK ?? join(HERE, "..", "state", "gatepay-orders.jsonl");
const SECRET = env.GATEPAY_SECRET ?? "";
if (SECRET.length < 32) throw new Error("GATEPAY_SECRET is missing or shorter than 32 characters");
if (!env.GATEPAY_KEY_FILE) throw new Error("GATEPAY_KEY_FILE names the file that holds the float wallet's key");
// the key is read once, never logged, and never leaves this process
const float = privateKeyToAccount(readFileSync(env.GATEPAY_KEY_FILE, "utf8").trim() as Hex);

const REGISTRAR = parseAbi([
    "function quote(string label) view returns (bool canMint, uint256 price, bool isValid, bool isFree, bool isReserved, bool isOpen)",
    "function mint(string label, address owner) payable returns (uint256 tokenId, address resolver)",
    "function locked() view returns (bool)",
    "function serviceFee() view returns (uint256)",
    "error Closed()", "error Taken()", "error BadLabel()", "error BadOwner()", "error IsReserved()", "error NoPrice()", "error WrongPayment()", "error NotLocked()",
]);
const REGISTRY = parseAbi(["function findOwner(string label) view returns (address)"]);
const FEED = parseAbi(["function latestRoundData() view returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80)"]);
const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

const N = C.names, P = C.pay;
const names = createPublicClient({ transport: http(env.GATEPAY_NAMES_RPC ?? N.rpc) });
const pay = createPublicClient({ transport: http(env.GATEPAY_PAY_RPC ?? P.rpc) });
const wallet = createWalletClient({ account: float, transport: http(env.GATEPAY_NAMES_RPC ?? N.rpc) });
const MAX_TRIES = 2;
const MAX_PRICE = parseEther(C.caps.maxPriceEth), MAX_FEE = parseGwei(C.caps.maxFeeGwei), PER_DAY = parseEther(C.caps.perDayEth);
const now = () => Math.floor(Date.now() / 1000);
/** What the registrar must be sent: the exact price, or for a name of a free length (price 0) the exact service fee of the block. */
const due = async (price: bigint) => price !== 0n ? price : names.readContract({ address: N.registrar, abi: REGISTRAR, functionName: "serviceFee" });

// ---- the order book: one JSON line per change, the last line for a payment is its state
type Status = "paid" | "sent" | "minted" | "refund" | "stuck";
type Order = { tx: Hex; label: string; owner: Address; payer: Address; usdc: string; status: Status; at: number; mintTx?: Hex; nonce?: number; tries?: number; valueWei?: string; reason?: string; waiting?: string };
const orders = new Map<string, Order>();
if (existsSync(BOOK)) for (const l of readFileSync(BOOK, "utf8").split("\n")) if (l.trim()) { const o = JSON.parse(l) as Order; orders.set(o.tx, o); }
const save = (o: Order) => { orders.set(o.tx, o); mkdirSync(dirname(BOOK), { recursive: true }); appendFileSync(BOOK, JSON.stringify(o) + "\n"); };
const spentToday = () => [...orders.values()].filter((o) => o.valueWei && o.status !== "refund" && o.at > now() - 86400).reduce((s, o) => s + BigInt(o.valueWei!), 0n);

class Refused extends Error { constructor(public code: number, m: string) { super(m); } }
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const mac = (q: Quote) => createHmac("sha256", SECRET).update([q.label, q.owner, q.usdc, q.iat, q.exp, P.chainId, P.payTo].join("|")).digest("hex");
type Quote = { label: string; owner: Address; usdc: string; iat: number; exp: number };
export const claimText = (label: string, owner: string, tx: string) => `gatepay claim\nName: ${label}.${C.parent}\nOwner: ${getAddress(owner)}\nPayment: ${tx.toLowerCase()}\nChain: ${P.chainId}`;

// ---- paygate
async function state() {
    const code = await names.getCode({ address: N.registrar });
    if (!code || code === "0x") return { selling: false, reason: `The ${C.parent} registrar is not deployed yet.` };
    const locked = await names.readContract({ address: N.registrar, abi: REGISTRAR, functionName: "locked" });
    return { selling: true, locked };
}
async function ethUsd() {
    const [, answer, , updatedAt] = await names.readContract({ address: C.feed.address, abi: FEED, functionName: "latestRoundData" });
    if (answer <= 0n || Number(updatedAt) < now() - C.feed.maxAgeSeconds) throw new Refused(503, "The ETH price is stale: no quote can be given just now.");
    return answer;
}
async function quote(rawLabel: string, rawOwner: string) {
    const label = String(rawLabel ?? "").trim().toLowerCase().replace(new RegExp(`\\.${C.parent.replace(".", "\\.")}$`), "");
    if (!LABEL.test(label)) throw new Refused(400, "A name is lowercase a-z, 0-9 and hyphens, 1 to 63 characters, with no hyphen first or last.");
    if (!isAddress(rawOwner ?? "") || /^0x0{40}$/i.test(rawOwner)) throw new Refused(400, "The owner is a 0x address, and not the zero address.");
    const owner = getAddress(rawOwner);
    const s = await state(); if (!s.selling) throw new Refused(503, s.reason!);
    const [canMint, price, isValid, isFree, isReserved, isOpen] = await names.readContract({ address: N.registrar, abi: REGISTRAR, functionName: "quote", args: [label] });
    if (!canMint) throw new Refused(409, !isValid ? "The registrar does not accept this name." : !isFree ? `${label}.${C.parent} is taken.` : isReserved ? `${label}.${C.parent} is kept back.` : !isOpen ? "Minting is not open yet." : "The registrar is not selling this name yet (the parent is not locked).");
    if (price > MAX_PRICE) throw new Refused(409, `This name costs ${formatEther(price)} ETH, over what this desk sells (${C.caps.maxPriceEth} ETH). Mint it on the names page.`);
    const [usd, fees, value] = await Promise.all([ethUsd(), names.estimateFeesPerGas(), due(price)]);
    const gasWei = BigInt(N.mintGas) * (fees.maxFeePerGas ?? 0n);
    // wei -> token units, rounded up to a whole cent: (wei * usd / 10^feedDecimals) / 10^18 * 10^tokenDecimals
    const exact = (value + gasWei) * usd * (10000n + BigInt(C.quote.marginBps)) / 10000n;
    const unit = 10n ** BigInt(18 + C.feed.decimals - P.decimals), cent = 10n ** BigInt(P.decimals - 2);
    const usdc = ((exact / unit) / cent + 1n) * cent;
    const q: Quote = { label, owner, usdc: usdc.toString(), iat: now(), exp: now() + C.quote.ttlSeconds };
    return { quote: q, mac: mac(q), name: `${label}.${C.parent}`, price: { eth: formatEther(value), kind: price !== 0n ? "the price of a name of this length" : "a name of this length has no price: this is the registrar's service fee", gasEth: formatEther(gasWei), ethUsd: formatUnits(usd, C.feed.decimals), [P.symbol]: formatUnits(usdc, P.decimals), PAI: formatUnits(usdc, P.decimals) },
        pay: { chainId: P.chainId, network: P.network, token: P.token, symbol: P.symbol, decimals: P.decimals, to: P.payTo, amount: usdc.toString() },
        then: "Send exactly this amount of the token to `to` from your own wallet, then POST /claim with {quote, mac, tx, signature}: signature is your wallet's personal_sign over `claim` with the payment's hash in place of <tx>.",
        claim: claimText(label, owner, "<tx>") };
}
async function claim(b: { quote?: Quote; mac?: string; tx?: string; signature?: string }) {
    const q = b.quote;
    if (!q || typeof b.mac !== "string" || !isHex(b.tx) || b.tx.length !== 66 || !isHex(b.signature)) throw new Refused(400, "A claim is {quote, mac, tx, signature}.");
    const good = Buffer.from(mac(q)), got = Buffer.from(b.mac);
    if (good.length !== got.length || !timingSafeEqual(good, got)) throw new Refused(400, "This quote was not given by this desk.");
    const tx = b.tx.toLowerCase() as Hex;
    const had = orders.get(tx); if (had) { if (had.label === q.label && had.owner === q.owner) return had; throw new Refused(409, "This payment has already been used for another name."); }
    const rc = await pay.getTransactionReceipt({ hash: tx }).catch(() => null);
    if (!rc) throw new Refused(404, `That transaction is not on ${P.network} yet. Try again when it is confirmed.`);
    if (rc.status !== "success") throw new Refused(400, "That transaction failed: nothing was paid.");
    const head = await pay.getBlockNumber({ cacheTime: 0 });
    if (head - rc.blockNumber + 1n < BigInt(P.confirmations)) throw new Refused(425, `The payment has ${head - rc.blockNumber + 1n} of ${P.confirmations} confirmations. Try again in a few seconds.`);
    const block = await pay.getBlock({ blockNumber: rc.blockNumber });
    if (Number(block.timestamp) < q.iat - 60) throw new Refused(400, "That payment was made before this quote.");
    if (Number(block.timestamp) > q.exp + C.quote.graceSeconds) throw new Refused(400, `That payment was made after the quote ran out. It is with ${P.payTo}: ask its holder to return it.`);
    const signer = await recoverMessageAddress({ message: claimText(q.label, q.owner, tx), signature: b.signature }).catch(() => null);
    if (!signer) throw new Refused(400, "The signature cannot be read.");
    let paid = 0n;
    for (const l of rc.logs) {
        if (l.address.toLowerCase() !== P.token.toLowerCase()) continue;
        try { const e = decodeEventLog({ abi: [TRANSFER], data: l.data, topics: l.topics }); if (getAddress(e.args.to) === getAddress(P.payTo) && getAddress(e.args.from) === signer) paid += e.args.value; } catch { /* another event of the token */ }
    }
    if (paid === 0n) throw new Refused(400, `That transaction holds no ${P.symbol} payment from the wallet that signed (${signer}) to ${P.payTo}.`);
    if (paid < BigInt(q.usdc)) throw new Refused(400, `The payment is ${formatUnits(paid, P.decimals)} ${P.symbol}; the quote was ${formatUnits(BigInt(q.usdc), P.decimals)}.`);
    if (orders.has(tx)) return orders.get(tx)!; // a second claim arrived while this one was being read
    const o: Order = { tx, label: q.label, owner: q.owner, payer: signer, usdc: paid.toString(), status: "paid", at: now() };
    save(o); void work();
    return o;
}

// ---- gatepay: one order at a time, in the order they were paid
let busy = false;
const revertName = (e: unknown) => (e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null)?.data?.errorName : undefined);
async function mintOne(o: Order) {
    const ownerNow = await names.readContract({ address: N.registry, abi: REGISTRY, functionName: "findOwner", args: [o.label] }).catch(() => null);
    if (ownerNow && getAddress(ownerNow) === o.owner) return save({ ...o, status: "minted", waiting: undefined });
    if (o.status === "sent" && o.mintTx) {
        const rc = await names.getTransactionReceipt({ hash: o.mintTx }).catch(() => null);
        if (rc?.status === "success") return save({ ...o, status: "minted", waiting: undefined });
        // a mint that was mined and failed is never sent again by itself: each try costs the float wallet gas
        if (rc && (o.tries ?? 1) >= MAX_TRIES) return save({ ...o, status: "stuck", reason: `The mint failed ${o.tries ?? 1} times on Ethereum (last: ${o.mintTx}). The desk has stopped trying; the operator looks at it.`, waiting: undefined });
        if (!rc && (await names.getTransactionCount({ address: float.address, blockTag: "latest" })) <= (o.nonce ?? 0) && now() - o.at < 900) return; // still on its way
    }
    const [canMint, price, , isFree] = await names.readContract({ address: N.registrar, abi: REGISTRAR, functionName: "quote", args: [o.label] });
    if (!isFree) return save({ ...o, status: "refund", reason: "The name was taken before the desk could mint it.", waiting: undefined });
    if (!canMint) return save({ ...o, status: o.status, at: o.at, waiting: "The registrar is not selling this name just now." });
    if (price > MAX_PRICE) return save({ ...o, status: "refund", reason: "The price rose over what this desk pays.", waiting: undefined });
    const value = await due(price);
    if (spentToday() + value > PER_DAY) return save({ ...o, waiting: "The desk has reached what it spends in a day. It goes on when 24 hours have passed." });
    const fees = await names.estimateFeesPerGas();
    if ((fees.maxFeePerGas ?? 0n) > MAX_FEE) return save({ ...o, waiting: `Ethereum's fee is over ${C.caps.maxFeeGwei} gwei. The desk waits for it to fall.` });
    const bal = await names.getBalance({ address: float.address });
    if (bal < value + BigInt(N.maxMintGas) * (fees.maxFeePerGas ?? 0n)) return save({ ...o, waiting: "The float wallet is short of ETH. The desk goes on when it is topped up." });
    try {
        await names.simulateContract({ account: float, address: N.registrar, abi: REGISTRAR, functionName: "mint", args: [o.label, o.owner], value }); // a refusal stops here, before any gas is spent
        // the gas the mint needs now, with a third over; never more than the cap
        const gas = (await names.estimateContractGas({ account: float, address: N.registrar, abi: REGISTRAR, functionName: "mint", args: [o.label, o.owner], value })) * 4n / 3n;
        if (gas > BigInt(N.maxMintGas)) return save({ ...o, status: "stuck", reason: `The mint needs ${gas} gas, over this desk's limit.`, waiting: undefined });
        const nonce = await names.getTransactionCount({ address: float.address, blockTag: "latest" });
        const chain = { id: N.chainId, name: "names", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [N.rpc] } } };
        const mintTx = await wallet.writeContract({ address: N.registrar, abi: REGISTRAR, functionName: "mint", args: [o.label, o.owner], value, chain, nonce, gas, maxFeePerGas: fees.maxFeePerGas!, maxPriorityFeePerGas: fees.maxPriorityFeePerGas! });
        o = { ...o, status: "sent", mintTx, nonce, tries: (o.tries ?? 0) + 1, valueWei: value.toString(), at: now(), waiting: undefined }; save(o);
        const rc = await names.waitForTransactionReceipt({ hash: mintTx, timeout: 600_000 });
        if (rc.status === "success") save({ ...o, status: "minted" });
    } catch (e) {
        const name = revertName(e);
        if (name === "Taken") return save({ ...o, status: "refund", reason: "The name was taken before the desk could mint it.", waiting: undefined });
        save({ ...o, waiting: name ? `The registrar answered ${name}.` : "Ethereum could not be reached. The desk tries again." });
    }
}
async function work() {
    if (busy) return; busy = true;
    try { for (const o of [...orders.values()].filter((x) => x.status === "paid" || x.status === "sent").sort((a, b) => a.at - b.at)) await mintOne(orders.get(o.tx)!).catch(() => {}); } finally { busy = false; }
}

// ---- http
const pub = (o: Order) => ({ name: `${o.label}.${C.parent}`, owner: o.owner, payer: o.payer, paid: `${formatUnits(BigInt(o.usdc), P.decimals)} ${P.symbol}`, payment: o.tx, status: o.status, mint: o.mintTx, reason: o.reason, waiting: o.status === "paid" || o.status === "sent" ? o.waiting : undefined });
const body = (req: IncomingMessage) => new Promise<string>((ok, no) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > 8192) { no(new Refused(413, "Too large.")); req.destroy(); } }); req.on("end", () => ok(s)); req.on("error", no); });
async function route(req: IncomingMessage, url: URL) {
    if (req.method === "GET" && url.pathname === "/") {
        const s = await state().catch(() => ({ selling: false, reason: "Ethereum could not be read." }));
        const bal = await names.getBalance({ address: float.address }).catch(() => null);
        return { desk: `${C.parent} desk`, ...s, parent: C.parent, registrar: N.registrar, pay: { network: P.network, chainId: P.chainId, token: P.token, symbol: P.symbol, to: P.payTo }, float: { address: float.address, eth: bal === null ? null : formatEther(bal), rights: "none: it calls the registrar's public mint" }, caps: C.caps, orders: { all: orders.size, waiting: [...orders.values()].filter((o) => o.status === "paid" || o.status === "sent").length, refund: [...orders.values()].filter((o) => o.status === "refund").length, stuck: [...orders.values()].filter((o) => o.status === "stuck").length } };
    }
    if (req.method === "GET" && url.pathname === "/quote") return quote(url.searchParams.get("label") ?? "", url.searchParams.get("owner") ?? "");
    if (req.method === "POST" && url.pathname === "/claim") { let b; try { b = JSON.parse(await body(req)); } catch (e) { if (e instanceof Refused) throw e; throw new Refused(400, "The body is not JSON."); } return pub(await claim(b)); }
    if (req.method === "GET" && url.pathname === "/order") { const o = orders.get((url.searchParams.get("tx") ?? "").toLowerCase()); if (!o) throw new Refused(404, "No order for that payment."); return pub(o); }
    if (req.method === "GET" && url.pathname === "/orders") return { orders: [...orders.values()].sort((a, b) => b.at - a.at).slice(0, 500).map(pub) };
    throw new Refused(404, "Not here.");
}
const send = (res: ServerResponse, code: number, o: unknown) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "GET, POST, OPTIONS", "cache-control": "no-store" }); res.end(JSON.stringify(o, null, 1)); };
createServer((req, res) => {
    if (req.method === "OPTIONS") return send(res, 204, {});
    route(req, new URL(req.url ?? "/", "http://desk")).then((o) => send(res, 200, o), (e) => send(res, e instanceof Refused ? e.code : 500, { error: e instanceof Refused ? e.message : "The desk could not answer just now." }));
}).listen(PORT, BIND, () => console.log(`gatepay: ${C.parent} desk on ${BIND}:${PORT}, float wallet ${float.address}`));
setInterval(() => void work(), Number(env.GATEPAY_TICK_MS ?? 60_000));
void work();
