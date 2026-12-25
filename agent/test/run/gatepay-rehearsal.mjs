// gatepay-rehearsal.mjs: the whole desk on local copies of Ethereum and Base. Nothing is sent to a real chain.
//   cd agent && node test/run/gatepay-rehearsal.mjs
// On the copy of Ethereum: mindx.eth moves to the plan's holder and the nine recorded steps run (both by impersonation,
// which only a local copy allows). On the copy of Base a throwaway buyer is given USDC. Then the real desk process
// runs against both, and a name is quoted, paid, claimed and minted; after it, the claims the desk must refuse.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, parseEther, keccak256, encodeAbiParameters, stringToHex, getAddress, numberToHex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const HERE = dirname(fileURLToPath(import.meta.url)), AGENT = join(HERE, "..", "..");
const C = JSON.parse(readFileSync(join(AGENT, "gatepay.json"), "utf8")), M = JSON.parse(readFileSync(join(AGENT, "..", "deploy", "docroot", "overlord", "src", "mindx.json"), "utf8"));
const EP = 8551, BP = 8552, DP = 8553, E = `http://127.0.0.1:${EP}`, B = `http://127.0.0.1:${BP}`, D = `http://127.0.0.1:${DP}`;
const dir = mkdtempSync(join(tmpdir(), "gatepay-")); const kids = [];
const run = (cmd, args, env = {}) => { const k = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] }); kids.push(k); k.stderr.on("data", (d) => process.env.VERBOSE && process.stderr.write(d)); return k; };
const stop = () => { for (const k of kids) k.kill(); rmSync(dir, { recursive: true, force: true }); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const up = async (url, body) => { for (let i = 0; i < 120; i++) { try { const r = await fetch(url, body ? { method: "POST", headers: { "content-type": "application/json" }, body } : {}); if (r.status < 500) return; } catch {} await sleep(500); } throw new Error("did not start: " + url); };
let pass = 0, fail = 0; const check = (what, ok, note = "") => { ok ? pass++ : fail++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${note ? "  (" + note + ")" : ""}`); };
const ping = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] });
try {
    run("anvil", ["--fork-url", C.names.rpc, "--port", String(EP), "--silent"]); run("anvil", ["--fork-url", C.pay.rpc, "--port", String(BP), "--silent"]);
    await up(E, ping); await up(B, ping);
    const eth = createPublicClient({ transport: http(E) }), base = createPublicClient({ transport: http(B) });
    const te = createTestClient({ mode: "anvil", transport: http(E) }), tb = createTestClient({ mode: "anvil", transport: http(B) });
    const as = async (rpc, from, tx) => { const t = createTestClient({ mode: "anvil", transport: http(rpc) }), p = createPublicClient({ transport: http(rpc) }); await t.impersonateAccount({ address: from }); await t.setBalance({ address: from, value: parseEther("1") });
        const hash = await t.request({ method: "eth_sendTransaction", params: [{ from, to: tx.to, data: tx.data, value: tx.value ?? "0x0", gas: numberToHex(tx.gas) }] }); const rc = await p.waitForTransactionReceipt({ hash }); await t.stopImpersonatingAccount({ address: from }); return rc; };
    // mindx.eth to the plan's holder, then the nine steps
    const REG = parseAbi(["function findOwner(string) view returns (address)", "function getTokenId(uint256) view returns (uint256)", "function safeTransferFrom(address,address,uint256,uint256,bytes)"]);
    const holderNow = getAddress(await eth.readContract({ address: M.ethRegistry, abi: REG, functionName: "findOwner", args: [M.label] })), planned = getAddress(M.holder);
    if (holderNow !== planned) {
        const id = await eth.readContract({ address: M.ethRegistry, abi: REG, functionName: "getTokenId", args: [BigInt(keccak256(stringToHex(M.label)))] });
        const { encodeFunctionData } = await import("viem");
        await as(E, holderNow, { to: M.ethRegistry, data: encodeFunctionData({ abi: REG, functionName: "safeTransferFrom", args: [holderNow, planned, id, 1n, "0x"] }), gas: 300000 });
    }
    check("mindx.eth is with the plan's holder", getAddress(await eth.readContract({ address: M.ethRegistry, abi: REG, functionName: "findOwner", args: [M.label] })) === planned);
    for (const s of M.steps) { const rc = await as(E, planned, { to: s.to, data: s.data, value: s.value, gas: Math.ceil(s.gas * 1.5) }); check(`step ${s.n ?? ""} ${s.id}`, rc.status === "success", `${rc.gasUsed} gas`); }
    // the float wallet and the buyer: throwaway keys that exist only for this run
    const floatKey = generatePrivateKey(), float = privateKeyToAccount(floatKey), buyer = privateKeyToAccount(generatePrivateKey()), other = privateKeyToAccount(generatePrivateKey());
    writeFileSync(join(dir, "float.key"), floatKey, { mode: 0o600 });
    await te.setBalance({ address: float.address, value: parseEther("0.05") });
    const USDC = parseAbi(["function balanceOf(address) view returns (uint256)", "function transfer(address,uint256) returns (bool)"]);
    for (const a of [buyer, other]) { await tb.setBalance({ address: a.address, value: parseEther("1") }); await tb.setStorageAt({ address: C.pay.token, index: keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [a.address, 9n])), value: numberToHex(500_000000n, { size: 32 }) }); }
    check("the buyer holds USDC on the copy of Base", (await base.readContract({ address: C.pay.token, abi: USDC, functionName: "balanceOf", args: [buyer.address] })) === 500_000000n);
    // the desk itself
    const desk = run("node", ["--import", "tsx", "src/gatepay.ts"], { GATEPAY_KEY_FILE: join(dir, "float.key"), GATEPAY_SECRET: "rehearsal-secret-".padEnd(40, "x"), GATEPAY_PORT: String(DP), GATEPAY_BOOK: join(dir, "orders.jsonl"), GATEPAY_NAMES_RPC: E, GATEPAY_PAY_RPC: B, GATEPAY_TICK_MS: "2000" });
    desk.on("exit", (c) => c && console.log("desk exited", c)); process.chdir(AGENT); await up(D + "/");
    const get = async (p) => { const r = await fetch(D + p); return { code: r.status, ...(await r.json()) }; };
    const post = async (b) => { const r = await fetch(D + "/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }); return { code: r.status, ...(await r.json()) }; };
    const st = await get("/"); check("the desk is selling", st.selling === true && st.locked === true, `float ${st.float.eth} ETH`);
    const payAs = async (acct, amount) => { const w = createWalletClient({ account: acct, transport: http(B) }); const chain = { id: C.pay.chainId, name: "b", nativeCurrency: { name: "E", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [B] } } };
        const hash = await w.writeContract({ chain, address: C.pay.token, abi: USDC, functionName: "transfer", args: [C.pay.payTo, amount] }); await base.waitForTransactionReceipt({ hash }); await tb.mine({ blocks: 3 }); return hash; };
    const settle = async (tx) => { for (let i = 0; i < 60; i++) { const o = await get("/order?tx=" + tx); if (["minted", "refund", "stuck"].includes(o.status)) return o; await sleep(1000); } return get("/order?tx=" + tx); };
    const label = "gatepay-rehearsal", owner = other.address; // the buyer gives the name to another wallet
    const q = await get(`/quote?label=${label}&owner=${owner}`); check("a quote", q.code === 200, q.code === 200 ? `${q.price.eth} ETH + ${q.price.gasEth} gas at ${q.price.ethUsd} = ${q.price.USDC} USDC` : q.error);
    const before = await base.readContract({ address: C.pay.token, abi: USDC, functionName: "balanceOf", args: [C.pay.payTo] });
    const tx = await payAs(buyer, BigInt(q.pay.amount));
    const sig = (acct, l, o, t) => acct.signMessage({ message: q.claim.replace(`${label}.`, `${l}.`).replace(getAddress(owner), getAddress(o)).replace("<tx>", t.toLowerCase()) });
    // refusals first, on the real payment
    check("refused: a quote the desk did not sign", (await post({ quote: { ...q.quote, usdc: "1" }, mac: q.mac, tx, signature: await sig(buyer, label, owner, tx) })).code === 400);
    check("refused: a claim signed by a wallet that did not pay", (await post({ quote: q.quote, mac: q.mac, tx, signature: await sig(other, label, owner, tx) })).code === 400);
    const q2 = await get(`/quote?label=someone-elses-name&owner=${owner}`);
    const r = await post({ quote: q.quote, mac: q.mac, tx, signature: await sig(buyer, label, owner, tx) }); check("the claim is taken", r.code === 200 && r.status === "paid", r.error ?? r.status);
    const done = await settle(tx); if (done.mint) { const mr = await eth.getTransactionReceipt({ hash: done.mint }); console.log(`     the mint used ${mr.gasUsed} gas`); } check("the name is minted", done.status === "minted", done.waiting ?? done.reason ?? done.mint);
    const R2 = parseAbi(["function findOwner(string) view returns (address)"]);
    check("the registry shows the owner the buyer named", getAddress(await eth.readContract({ address: C.names.registry, abi: R2, functionName: "findOwner", args: [label] })) === getAddress(owner));
    check("the payee received the payment", (await base.readContract({ address: C.pay.token, abi: USDC, functionName: "balanceOf", args: [C.pay.payTo] })) - before === BigInt(q.pay.amount));
    check("refused: the same payment for another name", (await post({ quote: q2.quote, mac: q2.mac, tx, signature: await buyer.signMessage({ message: q2.claim.replace("<tx>", tx.toLowerCase()) }) })).code === 409);
    check("the same claim again answers the same order", (await post({ quote: q.quote, mac: q.mac, tx, signature: await sig(buyer, label, owner, tx) })).status === "minted");
    check("refused: a taken name", (await get(`/quote?label=${label}&owner=${owner}`)).code === 409);
    const q3 = await get(`/quote?label=underpaid-name-x&owner=${buyer.address}`); const tx3 = await payAs(buyer, BigInt(q3.pay.amount) - 1n);
    const r3 = await post({ quote: q3.quote, mac: q3.mac, tx: tx3, signature: await buyer.signMessage({ message: q3.claim.replace("<tx>", tx3.toLowerCase()) }) });
    check("refused: a payment under the quote", r3.code === 400 && /quote was/.test(r3.error ?? ""), `${r3.code} ${r3.error ?? r3.status}`);
    check("refused: a name over the cap", (await get(`/quote?label=abc&owner=${owner}`)).code === 409);
    check("refused: a bad label", (await get(`/quote?label=Bad_Name&owner=${owner}`)).code === 400);
    // a restart reads the book back
    desk.kill(); await sleep(800);
    const again = run("node", ["--import", "tsx", "src/gatepay.ts"], { GATEPAY_KEY_FILE: join(dir, "float.key"), GATEPAY_SECRET: "rehearsal-secret-".padEnd(40, "x"), GATEPAY_PORT: String(DP), GATEPAY_BOOK: join(dir, "orders.jsonl"), GATEPAY_NAMES_RPC: E, GATEPAY_PAY_RPC: B });
    await up(D + "/"); check("after a restart the order is still there", (await get("/order?tx=" + tx)).status === "minted"); again.kill();
    const spent = parseEther("0.05") - (await eth.getBalance({ address: float.address })); console.log(`the float wallet spent ${Number(spent) / 1e18} ETH on the copy`);
} catch (e) { fail++; console.error("stopped:", e.shortMessage ?? e.message); } finally { stop(); }
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
