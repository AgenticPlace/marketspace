// registration.ts: the agent's ERC-8004 registration file (EIP-8004 "registration-v1"). Pure. New work, 2026-12-03.
// Structure from ERC8004SPEC.md (erc-8004/erc-8004-contracts, mirrored in ~/ethglobal-refs): type, name, description,
// image, services[{name, endpoint, version?}], x402Support, active, registrations[{agentId, agentRegistry}],
// supportedTrust. agentRegistry = "{namespace}:{chainId}:{identityRegistry}". The agentURI may be https:// or a base64
// data: URI ("for fully on-chain metadata"), which keeps the registry entry independent of where the agent is hosted.

export const IDENTITY_REGISTRY_HEDERA_TESTNET = "0x8004A818BFB912233c491871b3d84c89A494BD9e"; // official, chain 296
export const REGISTRATION_TYPE = "https://eips.ethereum.org/EIPS/eip-8004#registration-v1";

export type RegistrationInput = {
    name: string;
    description: string;
    image: string;
    publicUrl: string; // where the agent serves HTTP, /mcp and the A2A card
    ens: string;
    evm: string; // the agent's address, the same on Hedera, Base and 0G
    hederaAccount?: string; // 0.0.N once funded
    agentId?: number | string; // known only after IdentityRegistry.register(agentURI)
    chainId?: number;
    identityRegistry?: string;
};

export function registrationFile(i: RegistrationInput) {
    const base = i.publicUrl.replace(/\/$/, "");
    if (!/^https?:\/\//.test(base)) throw new Error(`publicUrl must be http(s): ${i.publicUrl}`);
    if (!/^0x[0-9a-fA-F]{40}$/.test(i.evm)) throw new Error(`evm must be an address: ${i.evm}`);
    const chainId = i.chainId ?? 296;
    const registry = i.identityRegistry ?? IDENTITY_REGISTRY_HEDERA_TESTNET;
    const services: { name: string; endpoint: string; version?: string }[] = [
        { name: "web", endpoint: `${base}/` },
        { name: "A2A", endpoint: `${base}/.well-known/agent-card.json`, version: "1.0" },
        { name: "MCP", endpoint: `${base}/mcp`, version: "2025-06-18" },
        { name: "ENS", endpoint: i.ens, version: "v1" },
        { name: "agentWallet", endpoint: `eip155:${chainId}:${i.evm}` },
        { name: "agentWallet", endpoint: `eip155:84532:${i.evm}` },
    ];
    if (i.hederaAccount) services.push({ name: "agentWallet", endpoint: `hedera:testnet:${i.hederaAccount}` });
    return {
        type: REGISTRATION_TYPE,
        name: i.name,
        description: i.description,
        image: i.image,
        services,
        x402Support: true,
        active: true,
        registrations: i.agentId === undefined ? [] : [{ agentId: Number(i.agentId), agentRegistry: `eip155:${chainId}:${registry}` }],
        supportedTrust: ["reputation"],
    };
}

/** The agentURI for register()/setAgentURI(): the whole file on chain, as the spec's base64 data: URI. */
export const toDataUri = (file: object) => `data:application/json;base64,${Buffer.from(JSON.stringify(file)).toString("base64")}`;
