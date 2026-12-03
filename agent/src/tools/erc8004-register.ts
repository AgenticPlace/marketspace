// erc8004-register.ts (tool): register agent-8004 in the ERC-8004 IdentityRegistry on Hedera testnet. New work, 2026-12-03.
//
//   node --import tsx src/tools/erc8004-register.ts            # dry run: status, the file, the calldata, a gas estimate
//   node --import tsx src/tools/erc8004-register.ts --send     # through signerd (the only holder of the key):
//        1. POST /erc8004/register {agentURI}  -> agentId    (file without registrations: the id does not exist yet)
//        2. POST /erc8004/set-uri  {agentId, agentURI}       (the same file, now naming its own registration)
//      then writes agent/registration/agent-8004.json and hedera/deployments/296-erc8004.json, and adds both transactions to
//      testnet/proof.json. Already registered: step 2 only, to bring the on-chain file up to date.
// signerd must be running: cd agent && ../vault/.venv/bin/python ../vault/agentvault.py run-with-key --agent agent-8004 -- node --import tsx src/signerd.ts
// The same status and file are shown in the browser at www/register.html.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http } from "viem";
import { hederaTestnet } from "viem/chains";
import { agentRegistrationInput, registrationFile, toDataUri } from "../registration.js";
import { checkAgentUri, REGISTRY, REGISTRY_ABI, registerData } from "../erc8004.js";
import { uds } from "../uds.js";

const AGENT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = join(AGENT_DIR, "..");
const SOCK = process.env.SIGNERD_SOCKET ?? join(ROOT, "bankon-vault", "run", "hedera-signerd.sock");
const MIRROR = process.env.HEDERA_MIRROR ?? "https://testnet.mirrornode.hedera.com";
const RPC = process.env.HEDERA_RPC_URL ?? "https://testnet.hashio.io/api";
const send = process.argv.includes("--send");

const market = JSON.parse(readFileSync(join(AGENT_DIR, "market.json"), "utf8"));
const input = agentRegistrationInput(market, process.env);
const evm = input.evm as `0x${string}`;
const pub = createPublicClient({ chain: hederaTestnet, transport: http(RPC) });

async function mirrorTxId(hash: string): Promise<string | undefined> {
    for (let i = 0; i < 20; i++) {
        const r = await fetch(`${MIRROR}/api/v1/contracts/results/${hash}`);
        if (r.ok) {
            const c: any = await r.json();
            const t: any = await (await fetch(`${MIRROR}/api/v1/transactions?timestamp=${c.timestamp}`)).json();
            const [acct, s, n] = t.transactions[0].transaction_id.split("-");
            return `${acct}@${s}.${n}`;
        }
        await new Promise((ok) => setTimeout(ok, 3000));
    }
}

function proofAdd(id: string | undefined, what: string) {
    if (!id) return console.log(`warning: no mirror id yet for "${what}": add it to testnet/proof.json by hand`);
    const p = join(ROOT, "testnet", "proof.json");
    const proof = JSON.parse(readFileSync(p, "utf8"));
    if (proof.transactions.some((t: any) => t.id === id)) return;
    proof.transactions.push({ network: "hedera-testnet", id, what, expect: "ETHEREUMTRANSACTION", evidence: "hedera/deployments/296-erc8004.json" });
    writeFileSync(p, JSON.stringify(proof, null, 2) + "\n");
}

const held = await pub.readContract({ address: REGISTRY, abi: REGISTRY_ABI, functionName: "balanceOf", args: [evm] });
const version = await pub.readContract({ address: REGISTRY, abi: REGISTRY_ABI, functionName: "getVersion" });
const stateFile = join(ROOT, "hedera", "deployments", "296-erc8004.json"); // committed: the proof map points here
const known = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : undefined;
const agentId = process.env.AGENT_ID ?? known?.agentId;
console.log(`registry      ${REGISTRY} (IdentityRegistry ${version}) on Hedera testnet`);
console.log(`agent         ${input.name} ${evm}; owns ${held} agentId(s)${agentId ? `; agentId ${agentId}` : ""}`);

const first = registrationFile({ ...input, agentId: undefined });
const uri0 = toDataUri(first);
checkAgentUri(uri0, evm);
console.log(`file          ${first.services.length} services; agentURI ${Buffer.byteLength(uri0)} bytes (data:, the whole file on chain)`);
if (!process.env.PUBLIC_URL) console.log("note          PUBLIC_URL not set: endpoints use the planned host; setAgentURI updates them once hosted");

if (!send) {
    if (held === 0n) {
        const gas = await pub.estimateGas({ account: evm, to: REGISTRY, data: registerData(uri0) });
        const price = await pub.getGasPrice();
        console.log(`register      ${gas} gas, at most ${(Number(gas * price) / 1e18).toFixed(4)} HBAR (Hedera charges gas used)`);
    }
    console.log("dry run       nothing sent. Start signerd, then re-run with --send.");
    process.exit(0);
}
if (!existsSync(SOCK)) throw new Error(`signerd socket ${SOCK} not found: start signerd under the vault first`);
const out: any = { registry: REGISTRY, chainId: 296, evm, txs: [] as any[] };
let id: string | undefined = agentId;
if (held === 0n) {
    const r = await uds(SOCK, "POST", "/erc8004/register", { agentURI: uri0 });
    if (r.status !== 200) throw new Error(`register refused: ${JSON.stringify(r.json)}`);
    id = r.json.agentId;
    const hid = await mirrorTxId(r.json.transactionHash);
    out.txs.push({ call: "register", evmHash: r.json.transactionHash, hederaTxId: hid, gasUsed: r.json.gasUsed });
    console.log(`registered    agentId ${id}; tx ${r.json.transactionHash} (${hid})`);
    proofAdd(hid, `ERC-8004 register: agent-8004 is agentId ${id} in IdentityRegistry 0x8004A818…BD9e`);
} else if (!id) throw new Error(`the agent owns an agentId but it is not known here: set AGENT_ID`);
const full = registrationFile({ ...input, agentId: id });
const uri1 = toDataUri(full);
const r2 = await uds(SOCK, "POST", "/erc8004/set-uri", { agentId: id, agentURI: uri1 });
if (r2.status !== 200) throw new Error(`setAgentURI refused: ${JSON.stringify(r2.json)}`);
const hid2 = await mirrorTxId(r2.json.transactionHash);
out.txs.push({ call: "setAgentURI", evmHash: r2.json.transactionHash, hederaTxId: hid2, gasUsed: r2.json.gasUsed });
console.log(`updated       the on-chain file now names agentId ${id}; tx ${r2.json.transactionHash} (${hid2})`);
proofAdd(hid2, `ERC-8004 setAgentURI: agentId ${id}'s file names its own registration`);
out.agentId = id;
out.at = new Date().toISOString();
mkdirSync(dirname(stateFile), { recursive: true });
writeFileSync(stateFile, JSON.stringify(out, null, 2) + "\n");
writeFileSync(join(AGENT_DIR, "registration", `${input.name}.json`), JSON.stringify(full, null, 2) + "\n");
console.log(`wrote         hedera/deployments/296-erc8004.json, agent/registration/${input.name}.json; testnet/proof.json updated`);
