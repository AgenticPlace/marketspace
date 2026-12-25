// signed-mint-rehearsal.mjs: SignedMint and the pages' own code on a local copy of Ethereum. Nothing is sent to a real chain.
//   cd agent && node test/run/signed-mint-rehearsal.mjs        (needs anvil, and ens/contracts built: forge build)
// On the copy: mindx.eth moves to a throwaway key (by impersonation, which only a local copy allows), so that key IS the
// holder and its signature is a real holder signature. The contract is deployed. Then the typed data and the call data
// are built by www/main/signed-mint.js, the file the signing tool and the client page load, and a name is minted for
// ETH and for USDC; after it, what must be refused.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPublicClient, createTestClient, createWalletClient, http, parseAbi, parseEther, keccak256, encodeAbiParameters, encodeFunctionData, stringToHex, getAddress, numberToHex, hashTypedData } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "..", "..", "..");
const SM = await import(pathToFileURL(join(ROOT, "www", "main", "signed-mint.js")).href);
const C = JSON.parse(readFileSync(join(ROOT, "www", "main", "signed-mint.json"), "utf8")), M = JSON.parse(readFileSync(join(ROOT, "deploy", "mindx-names.json"), "utf8"));
const ART = JSON.parse(readFileSync(join(ROOT, "ens", "contracts", "out", "signed_mint.sol", "SignedMint.json"), "utf8"));
const PORT = 8561, E = `http://127.0.0.1:${PORT}`, USDC = C.tokens.find((t) => t.symbol === "USDC");
const kids = []; const stop = () => { for (const k of kids) k.kill(); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0; const check = (what, ok, note = "") => { ok ? pass++ : fail++; console.log(`${ok ? "ok  " : "FAIL"} ${what}${note ? "  (" + note + ")" : ""}`); };
try {
    const k = spawn("anvil", ["--fork-url", C.rpc, "--port", String(PORT), "--silent"], { stdio: "ignore" }); kids.push(k);
    for (let i = 0; ; i++) { try { await SM.rpc(E, "eth_chainId", []); break; } catch (e) { if (i > 120) throw new Error("anvil did not start"); await sleep(500); } }
    const eth = createPublicClient({ transport: http(E) }), te = createTestClient({ mode: "anvil", transport: http(E) });
    const chain = { id: 1, name: "copy", nativeCurrency: { name: "E", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [E] } } };
    const holder = privateKeyToAccount(generatePrivateKey()), client = privateKeyToAccount(generatePrivateKey()), stranger = privateKeyToAccount(generatePrivateKey());
    for (const a of [holder, client, stranger]) await te.setBalance({ address: a.address, value: parseEther("1") });
    const wallet = (a) => createWalletClient({ account: a, chain, transport: http(E) });
    // mindx.eth to the throwaway holder
    const REG = parseAbi(["function findOwner(string) view returns (address)", "function getTokenId(uint256) view returns (uint256)", "function safeTransferFrom(address,address,uint256,uint256,bytes)"]);
    const real = getAddress(await eth.readContract({ address: M.ethRegistry, abi: REG, functionName: "findOwner", args: [M.label] }));
    const id = await eth.readContract({ address: M.ethRegistry, abi: REG, functionName: "getTokenId", args: [BigInt(keccak256(stringToHex(M.label)))] });
    await te.impersonateAccount({ address: real }); await te.setBalance({ address: real, value: parseEther("1") });
    await eth.waitForTransactionReceipt({ hash: await te.request({ method: "eth_sendTransaction", params: [{ from: real, to: M.ethRegistry, gas: numberToHex(400000), data: encodeFunctionData({ abi: REG, functionName: "safeTransferFrom", args: [real, holder.address, id, 1n, "0x"] }) }] }) });
    await te.stopImpersonatingAccount({ address: real });
    check("on the copy, the registrar names the throwaway key as holder", SM.same("0x" + (await SM.call(E, C.registrar, SM.SEL.holder)).slice(-40), holder.address));
    // the contract
    const dep = await wallet(stranger).deployContract({ abi: ART.abi, bytecode: ART.bytecode.object, args: [C.registrar] });
    const gate = getAddress((await eth.waitForTransactionReceipt({ hash: dep })).contractAddress);
    check("SignedMint is deployed on the copy", (await eth.getCode({ address: gate })).length > 2, gate);

    const now = async () => Number((await eth.getBlock()).timestamp);
    let salt = 1n;
    const quoteFor = async (label, owner, token, amount, sovereign = false) => ({ label, owner, sovereign, token, amount: String(amount), deadline: String(await now() + 900), salt: String(salt++) });
    const signIt = (q, by = holder) => by.signTypedData(SM.typedData(1, gate, q));
    const send = async (from, q, sig, value = 0n) => { const hash = await wallet(from).sendTransaction({ to: gate, data: SM.mintData(q, sig), value, gas: 1_500_000n }); return eth.waitForTransactionReceipt({ hash }); };
    const refused = async (from, q, sig, value = 0n) => { try { await SM.call(E, gate, SM.mintData(q, sig), { from: from.address, value: numberToHex(value) }); return "it went through"; } catch (e) { return SM.reason(e); } };
    const ownerOf = async (label) => getAddress(await eth.readContract({ address: C.registry, abi: REG, functionName: "findOwner", args: [label] }));

    // the pages' typed data hashes to what the contract hashes
    const priceOf = async (label) => BigInt(await SM.call(E, C.registrar, SM.withString(SM.SEL.priceOf, label)));
    const price = await priceOf("rehearsal");   // the price goes by the length of the name
    const q1 = await quoteFor("rehearsal", client.address, SM.ZERO, price + parseEther("0.0004"));
    check("the page's typed data hashes as the contract does", hashTypedData(SM.typedData(1, gate, q1)) === (await SM.call(E, gate, SM.hashOfData(q1))));
    check("a quote survives the link", JSON.stringify(SM.unpack("https://x/signed.html#q=" + SM.pack({ chainId: 1, gate, quote: q1, signature: await signIt(q1) })).quote) === JSON.stringify(q1));

    // a priced name for ETH, with a margin
    const payee = getAddress("0x" + (await SM.call(E, C.registrar, SM.SEL.payee)).slice(-40));
    const [held0, payee0] = [await eth.getBalance({ address: C.registrar }), await eth.getBalance({ address: payee })];
    const sig1 = await signIt(q1);
    check("before sending, the dry run passes", (await refused(client, q1, sig1, BigInt(q1.amount))) === "it went through");
    const rc1 = await send(client, q1, sig1, BigInt(q1.amount));
    check("a priced name is minted for ETH", rc1.status === "success" && (await ownerOf("rehearsal")) === client.address, `${rc1.gasUsed} gas`);
    check("the registrar holds exactly the price", (await eth.getBalance({ address: C.registrar })) - held0 === price);
    check("the payee has the margin", (await eth.getBalance({ address: payee })) - payee0 === parseEther("0.0004"));
    check("the quote now reads as used", BigInt(await SM.call(E, gate, SM.SEL.used + hashTypedData(SM.typedData(1, gate, q1)).slice(2))) === 1n);

    // a name for USDC: the contract's ETH pays the registrar
    const ERC = parseAbi(["function balanceOf(address) view returns (uint256)"]);
    await te.setStorageAt({ address: USDC.address, index: keccak256(encodeAbiParameters([{ type: "address" }, { type: "uint256" }], [client.address, 9n])), value: numberToHex(100_000000n, { size: 32 }) });
    check("the client holds USDC on the copy", (await eth.readContract({ address: USDC.address, abi: ERC, functionName: "balanceOf", args: [client.address] })) === 100_000000n);
    const q2 = await quoteFor("paid-in-usdc", stranger.address, USDC.address, 3_500000n), sig2 = await signIt(q2);
    check("USDC without an approval is refused", /token transfer was refused|too little ETH/.test(await refused(client, q2, sig2)), await refused(client, q2, sig2));
    await eth.waitForTransactionReceipt({ hash: await wallet(client).sendTransaction({ to: USDC.address, data: SM.approveData(gate, 3_500000n) }) });
    check("the page reads the approval", BigInt(await SM.call(E, USDC.address, SM.withAddrs(SM.SEL.allowance, client.address, gate))) === 3_500000n);
    check("with no ETH in the contract it is refused", /too little ETH/.test(await refused(client, q2, sig2)), await refused(client, q2, sig2));
    await eth.waitForTransactionReceipt({ hash: await wallet(holder).sendTransaction({ to: gate, value: parseEther("0.01") }) });
    const payeeUsdc0 = await eth.readContract({ address: USDC.address, abi: ERC, functionName: "balanceOf", args: [payee] });
    const rc2 = await send(client, q2, sig2);
    check("a name is minted for USDC, to the owner in the quote", rc2.status === "success" && (await ownerOf("paid-in-usdc")) === stranger.address, `${rc2.gasUsed} gas`);
    check("the payee has the whole USDC fee", (await eth.readContract({ address: USDC.address, abi: ERC, functionName: "balanceOf", args: [payee] })) - payeeUsdc0 === 3_500000n);
    check("the contract's ETH fell by the price", (await eth.getBalance({ address: gate })) === parseEther("0.01") - (await priceOf("paid-in-usdc")));

    // what must be refused, each with the sentence the client page shows
    const q3 = await quoteFor("refused-one", client.address, SM.ZERO, price), sig3 = await signIt(q3);
    const said = async (what, from, q, sig, value, want) => { const r = await refused(from, q, sig, value); check(what, want.test(r), r); };
    await said("a stranger's signature", client, q3, await signIt(q3, stranger), price, /not the mindx\.eth holder/);
    await said("a changed owner", client, { ...q3, owner: stranger.address }, sig3, price, /not the mindx\.eth holder/);
    await said("a changed amount", client, { ...q3, amount: String(price - 1n) }, sig3, price - 1n, /not the mindx\.eth holder/);
    await said("less ETH than the quote", client, q3, sig3, price - 1n, /not the amount in the quote/);
    await said("a used quote", client, q1, sig1, BigInt(q1.amount), /already used/);
    const under = (await priceOf("refused-two")) - 1n, low = await quoteFor("refused-two", client.address, SM.ZERO, under); await said("a quote under the price", client, low, await signIt(low), under, /below the least fee/);
    const took = await quoteFor("rehearsal", client.address, SM.ZERO, price * 2n); await said("a name already taken", client, took, await signIt(took), price * 2n, /already taken/);
    const res = await quoteFor(M.reserved[0], client.address, SM.ZERO, parseEther("0.2")); await said("a reserved name (" + M.reserved[0] + ")", client, res, await signIt(res), parseEther("0.2"), /reserved|already taken/);

    // ---- the fee on gas: the price alone is refused even with the holder's signature ----
    const least = async (label) => BigInt(await SM.call(E, gate, SM.leastData(label, false)));
    const lp = await priceOf("phi-on-gas"), ll = await least("phi-on-gas");
    check("the least fee is the price and the PHIfee on the gas", ll > lp && ll - lp === BigInt(await SM.call(E, gate, SM.SEL.phiFee)), `${ll - lp} wei on gas`);
    const bare = await quoteFor("phi-on-gas", client.address, SM.ZERO, lp); await said("the price alone, without the PHIfee", client, bare, await signIt(bare), lp, /below the least fee/);

    // ---- the delegated quote key: the holder signs once, the key signs the quotes ----
    console.log("\nthe delegated quote key");
    const hot = privateKeyToAccount(generatePrivateKey());   // needs no ETH: it only signs
    const D = SM.cleanDelegation({ key: hot.address, until: String(await now() + 30 * 86400), epoch: "0", token: USDC.address, tokenPerEth: String(2000_000000n), markupBps: "1618" });
    check("the page's delegation hashes as the contract does", hashTypedData(SM.delegationTyped(1, gate, D)) === (await SM.call(E, gate, SM.hashOfDelegationData(D))));
    const grant = await holder.signTypedData(SM.delegationTyped(1, gate, D));
    const P = async (q, by = hot, d = D, g = grant) => ({ chainId: 1, gate, quote: q, signature: await signIt(q, by), delegation: d, grant: g });
    const tryP = async (from, p, value = 0n) => { try { await SM.call(E, gate, SM.mintCall(p), { from: from.address, value: numberToHex(value) }); return "it went through"; } catch (e) { return SM.reason(e); } };
    const saidP = async (what, p, value, want) => { const r = await tryP(client, p, value); check(what, want.test(r), r); };
    const dp = await priceOf("deleg-one"), dl = await least("deleg-one"), floor = SM.floorEth(D, dl, dp);
    check("the floor is price, PHIfee on gas and 16.18% markup", floor === dl + dp * 1618n / 10000n, `${floor} wei for a price of ${dp}`);
    const p1 = await P(await quoteFor("deleg-one", client.address, SM.ZERO, floor));
    check("a delegated quote survives the link", JSON.stringify(SM.unpack("x#q=" + SM.pack(p1))) === JSON.stringify(p1));
    await saidP("one wei under the floor", await P(await quoteFor("deleg-one", client.address, SM.ZERO, floor - 1n)), floor - 1n, /below the floor/);
    await saidP("a key the holder did not delegate", await P(await quoteFor("deleg-one", client.address, SM.ZERO, floor), stranger), floor, /not the mindx\.eth holder/);
    await saidP("a delegation someone changed", await P(await quoteFor("deleg-one", client.address, SM.ZERO, floor), hot, { ...D, markupBps: "0" }), floor, /not signed by the holder/);
    await saidP("a delegation the key signed for itself", await P(await quoteFor("deleg-one", client.address, SM.ZERO, floor), hot, D, await hot.signTypedData(SM.delegationTyped(1, gate, D))), floor, /not signed by the holder/);
    const pay0 = await eth.getBalance({ address: payee });
    const who = { holder: holder.address, "quote key": hot.address, contract: gate, client: client.address }, bal0 = {}; for (const k in who) bal0[k] = await eth.getBalance({ address: who[k] });
    const rcD = await eth.waitForTransactionReceipt({ hash: await wallet(client).sendTransaction({ to: gate, data: SM.mintCall(p1), value: floor, gas: 1_500_000n }) });
    check("the delegated key's quote mints, paid in ETH", rcD.status === "success" && (await ownerOf("deleg-one")) === client.address, `${rcD.gasUsed} gas`);
    check("the payee has the PHIfee on gas and the markup", (await eth.getBalance({ address: payee })) - pay0 === floor - dp);
    // who paid: the client sent the transaction, so the client paid its gas; mindx.eth gave a signature and paid nothing
    const gasCost = rcD.gasUsed * rcD.effectiveGasPrice, moved = {}; for (const k in who) moved[k] = (await eth.getBalance({ address: who[k] })) - bal0[k];
    check("the client sent the transaction and paid the fee and the gas", getAddress(rcD.from) === client.address && moved.client === -(floor + gasCost), `fee ${floor} + gas ${gasCost} wei`);
    check("the holder, the quote key and the contract paid nothing", moved.holder === 0n && moved["quote key"] === 0n && moved.contract === 0n);
    // in USDC: the floor holds, so the contract's ETH cannot be given away
    const up = await priceOf("deleg-usd"), ul = await least("deleg-usd"), uf = SM.floorToken(D, ul, up);
    await eth.waitForTransactionReceipt({ hash: await wallet(client).sendTransaction({ to: USDC.address, data: SM.approveData(gate, uf) }) });
    await saidP("a USDC quote of nothing", await P(await quoteFor("deleg-usd", client.address, USDC.address, 0n)), 0n, /below the floor/);
    await saidP("a USDC quote one unit under the floor", await P(await quoteFor("deleg-usd", client.address, USDC.address, uf - 1n)), 0n, /below the floor/);
    const p2 = await P(await quoteFor("deleg-usd", client.address, USDC.address, uf)), usd0 = await eth.readContract({ address: USDC.address, abi: ERC, functionName: "balanceOf", args: [payee] });
    const rcU = await eth.waitForTransactionReceipt({ hash: await wallet(client).sendTransaction({ to: gate, data: SM.mintCall(p2), gas: 1_500_000n }) });
    check("the delegated key's quote mints, paid in USDC at the floor", rcU.status === "success" && (await ownerOf("deleg-usd")) === client.address && (await eth.readContract({ address: USDC.address, abi: ERC, functionName: "balanceOf", args: [payee] })) - usd0 === uf, `${SM.formatUnits(uf, 6)} USDC, ${rcU.gasUsed} gas`);
    // the holder ends it: one transaction, and every delegation is over while the holder's own signature still works
    const p3 = await P(await quoteFor("deleg-end", client.address, SM.ZERO, floor * 2n));
    try { await SM.call(E, gate, SM.SEL.revokeAll, { from: stranger.address }); check("a stranger cannot revoke", false); } catch (e) { check("a stranger cannot revoke", /Only the holder/.test(SM.reason(e)), SM.reason(e)); }
    await eth.waitForTransactionReceipt({ hash: await wallet(holder).sendTransaction({ to: gate, data: SM.SEL.revokeAll }) });
    check("the page reads the revocation", BigInt(await SM.call(E, gate, SM.withAddrs(SM.SEL.epochOf, holder.address))) === 1n);
    await saidP("after the holder revokes, the key's quotes are dead", p3, floor * 2n, /ended or was revoked/);
    const own = await quoteFor("deleg-end", client.address, SM.ZERO, floor * 2n); check("the holder's own signature still works", (await refused(client, own, await signIt(own), floor * 2n)) === "it went through");
    console.log("");
    await te.increaseTime({ seconds: 1000 }); await te.mine({ blocks: 1 });
    await said("an expired quote", client, q3, sig3, price, /expired/);

    console.log(`\n${pass} passed, ${fail} failed`);
} catch (e) { console.error("the rehearsal stopped:", e.shortMessage || e.message); fail++; } finally { stop(); }
process.exit(fail ? 1 : 0);
