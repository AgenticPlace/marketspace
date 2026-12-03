// erc8004.ts: what signerd checks before agent-8004 writes to the ERC-8004 IdentityRegistry. Pure. New work, 2026-12-03.
//
// The registry (erc-8004/erc-8004-contracts, contracts/IdentityRegistryUpgradeable.sol, mirrored in ~/ethglobal-refs):
//   register(string agentURI) -> agentId       :69-77   mints agentId to msg.sender, sets agentWallet = msg.sender,
//                                                        emits Registered(agentId indexed, agentURI, owner indexed) :39
//   setAgentURI(uint256 agentId, string uri)   :114-124 owner or approved only; emits URIUpdated :41
//   getVersion() == "2.0.0"                    :210     (read live on Hedera testnet 2026-12-03)
// Hedera testnet address 0x8004A818…BD9e (README.md:175-177 of that repo).
//
// What the agent may write: only a registration file about itself. The agentURI must be a data:application/json;base64
// URI (the whole file on chain: no host can change it later) of type registration-v1, naming this agent's own wallet
// on chain 296, under a size cap. A registrations[] entry may only point at this registry on 296. One identity per
// agent: register() is refused once the agent owns an agentId (setAgentURI updates it instead).
import { decodeFunctionData, encodeFunctionData, getAddress, parseAbi } from "viem";
import { IDENTITY_REGISTRY_HEDERA_TESTNET, REGISTRATION_TYPE } from "./registration.js";

export const REGISTRY = IDENTITY_REGISTRY_HEDERA_TESTNET;
export const CHAIN_ID = 296;
export const MAX_URI_BYTES = 8192;
export const REGISTRY_ABI = parseAbi([
    "function register(string agentURI) returns (uint256 agentId)",
    "function setAgentURI(uint256 agentId, string newURI)",
    "function balanceOf(address owner) view returns (uint256)",
    "function ownerOf(uint256 agentId) view returns (address)",
    "function tokenURI(uint256 agentId) view returns (string)",
    "function getAgentWallet(uint256 agentId) view returns (address)",
    "function getVersion() pure returns (string)",
    "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
export const REGISTERED_TOPIC = "0xca52e62c367d81bb2e328eb795f7c7ba24afb478408a26c0e201d155c449bc4a"; // keccak("Registered(uint256,string,address)")

const PREFIX = "data:application/json;base64,";

/** Decode and check an agentURI for this agent. Returns the registration file. Throws with the reason. */
export function checkAgentUri(uri: string, evm: string, agentId?: bigint): any {
    if (typeof uri !== "string" || !uri.startsWith(PREFIX)) throw new Error("erc8004: agentURI must be a data:application/json;base64 URI (the file on chain)");
    if (Buffer.byteLength(uri) > MAX_URI_BYTES) throw new Error(`erc8004: agentURI is ${Buffer.byteLength(uri)} bytes, over the ${MAX_URI_BYTES}-byte cap`);
    let file: any;
    try {
        file = JSON.parse(Buffer.from(uri.slice(PREFIX.length), "base64").toString("utf8"));
    } catch {
        throw new Error("erc8004: agentURI does not decode to JSON");
    }
    if (file?.type !== REGISTRATION_TYPE) throw new Error(`erc8004: type is ${file?.type}, not ${REGISTRATION_TYPE}`);
    if (typeof file.name !== "string" || !file.name) throw new Error("erc8004: name missing");
    const wallets = (Array.isArray(file.services) ? file.services : []).filter((s: any) => s?.name === "agentWallet").map((s: any) => String(s.endpoint).toLowerCase());
    if (!wallets.includes(`eip155:${CHAIN_ID}:${evm}`.toLowerCase())) throw new Error(`erc8004: no agentWallet eip155:${CHAIN_ID}:${evm}: the file must describe this agent`);
    const regs = Array.isArray(file.registrations) ? file.registrations : [];
    for (const r of regs) {
        if (String(r?.agentRegistry).toLowerCase() !== `eip155:${CHAIN_ID}:${REGISTRY}`.toLowerCase()) throw new Error(`erc8004: registrations entry points at ${r?.agentRegistry}, not this registry`);
        if (agentId === undefined) throw new Error("erc8004: register() takes a file without registrations (the agentId does not exist yet)");
        if (BigInt(r.agentId) !== agentId) throw new Error(`erc8004: registrations agentId ${r.agentId} is not ${agentId}`);
    }
    return file;
}

export const registerData = (uri: string) => encodeFunctionData({ abi: REGISTRY_ABI, functionName: "register", args: [uri] });
export const setUriData = (agentId: bigint, uri: string) => encodeFunctionData({ abi: REGISTRY_ABI, functionName: "setAgentURI", args: [agentId, uri] });

/** The exact transaction, decoded back: to the registry, no value, the expected call with the expected arguments. */
export function inspectRegistryTx(tx: { to?: string; data?: string; value?: bigint }, want: { fn: "register" | "setAgentURI"; uri: string; agentId?: bigint }): void {
    if (!tx.to || getAddress(tx.to) !== getAddress(REGISTRY)) throw new Error(`erc8004 guard: to ${tx.to} is not the IdentityRegistry`);
    if ((tx.value ?? 0n) !== 0n) throw new Error("erc8004 guard: value must be 0");
    const d = decodeFunctionData({ abi: REGISTRY_ABI, data: tx.data as `0x${string}` });
    if (d.functionName !== want.fn) throw new Error(`erc8004 guard: call is ${d.functionName}, expected ${want.fn}`);
    const args = d.args as readonly unknown[];
    if (want.fn === "register" && args[0] !== want.uri) throw new Error("erc8004 guard: register argument is not the checked agentURI");
    if (want.fn === "setAgentURI" && (args[0] !== want.agentId || args[1] !== want.uri)) throw new Error("erc8004 guard: setAgentURI arguments are not the checked ones");
}

/** agentId from a register() receipt's logs: the Registered event from the registry, owned by this agent. */
export function agentIdFromLogs(logs: { address: string; topics: string[] }[], evm: string): bigint {
    const owner = "0x" + evm.toLowerCase().replace(/^0x/, "").padStart(64, "0");
    const l = logs.find((x) => x.address.toLowerCase() === REGISTRY.toLowerCase() && x.topics[0] === REGISTERED_TOPIC && x.topics[2]?.toLowerCase() === owner);
    if (!l) throw new Error("erc8004: no Registered event for this agent in the receipt");
    return BigInt(l.topics[1]);
}
