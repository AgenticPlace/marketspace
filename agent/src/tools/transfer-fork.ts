// transfer-fork.ts: rehearse the agent's programmable transfers (src/transfer.ts) against the real deployed contracts on a
// local anvil fork of Base Sepolia with agent-8004 impersonated (anvil_impersonateAccount). Keyless; refuses any non-local RPC.
//   cd agent && RPC_URL=http://127.0.0.1:8555 node --import tsx src/tools/transfer-fork.ts
// New work, 2026-12-04. Log: test/logs/2026-12-04/drawbridge-transfers-fork.log
import { createPublicClient, http, getAddress, keccak256, toBytes } from "viem";
import { baseSepolia } from "viem/chains";
import { buildTransfer, inspectTransfer, transferPolicyFrom } from "../transfer.js";
import { bridgeGas } from "../bridge.js";
const R = process.env.RPC_URL ?? "http://127.0.0.1:8555";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(R)) throw new Error("transfer-fork: a local fork RPC only");
const A = "0x80040C8C06B886654bCc48fFf648514b7A2dC9F0", F = "0x000000000000000000000000000000000000bEEF", E = 10n ** 18n;
const p = transferPolicyFrom({ enabled: true, payees: [F], maxPerTransferPai: "20000000000000000000", maxPerDayPai: "50000000000000000000", lzReceiveGas: "1000000",
  chains: { base: { chainId: 84532, rpc: R, drawbridge: "0xEA9a955071335A5aC47fe72af4B5BF117fFdcA39", token: "0x619882F4E3cf0293c39B00Cb3E15Cb5b80b425a3", tokenDecimals: 18, well: "0xA41aBA836Cfe3967f10e2bF185A7FAbB4217201d", dstEids: [40285], maxNativeWire: "20000000000000000" } } })!;
const pub = createPublicClient({ chain: baseSepolia, transport: http(R) });
const rpc = async (method: string, params: any[]) => (await (await fetch(R, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json());
const GATE = keccak256(toBytes("GateOpened(bytes32,address,uint32,address,uint256)"));
let spent = 0n;
for (const i of [
  { kind: "send", chain: "base", to: F, amountPai: 1n * E }, // sent before the lane check above passes too
  { kind: "cross", chain: "base", dstEid: 40285, to: A, amountPai: 1n * E },
  { kind: "redeem", chain: "base", amountPai: 1n * E },
] as any[]) {
  const txs = buildTransfer(i, p, A); inspectTransfer(txs, i, p, A, spent); spent += i.amountPai;
  const [t] = txs; const gasPrice = await pub.getGasPrice();
  const est = await pub.estimateGas({ account: A, to: t.to, data: t.data, value: t.value, gasPrice });
  const r = await rpc("eth_sendTransaction", [{ from: A, to: t.to, data: t.data, value: "0x" + t.value.toString(16), gas: "0x" + bridgeGas(est).toString(16) }]);
  const rc = await pub.waitForTransactionReceipt({ hash: r.result });
  const gate = rc.logs.find((l) => l.topics[0] === GATE)?.topics[1];
  console.log(`${i.kind.padEnd(6)} ${rc.status} gas ${rc.gasUsed}${gate ? ` crossing ${gate}` : ""}`);
}
try { inspectTransfer(buildTransfer({ kind: "send", chain: "base", to: "0x000000000000000000000000000000000000dEaD", amountPai: E }, p, A), { kind: "send", chain: "base", to: "0x000000000000000000000000000000000000dEaD", amountPai: E } as any, p, A, spent); } catch (e: any) { console.log("stranger refused:", e.message); }
