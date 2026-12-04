// login333 modules: the chain-specific half of login333, one module per signature family. New work, 2026-12-03.
// The shape follows login333's own families (~/login333 server/families/*.mjs: id, describe, normalize, verify), so a
// module written here can go upstream unchanged in spirit. The core (../login333.ts) never knows a chain's details:
// a chain row names its module, the module says what an address is, how the message names the account, and whether a
// signature is good.
export type ChainRow = {
    id: string; // CAIP-2: "eip155:11155111", "hedera:testnet"
    name: string;
    module: string; // "evm" | "hedera" | …
    rpc?: string; // evm: the JSON-RPC used for ERC-1271 / ERC-6492 smart-wallet checks
    mirror?: string; // hedera, and evm rows on Hedera's EVM: the mirror node REST base, e.g. https://testnet.mirrornode.hedera.com
    testnet?: boolean;
};
export type VerifyResult =
    | { ok: true; mode: string; evm?: `0x${string}` } // evm: the account's EVM address, used for recognition
    | { ok: false; reason: string };
export type LoginModule = {
    id: string;
    describe: string;
    accountKind: string; // the word in "sign in with your <accountKind> account"
    chainLine: (chain: ChainRow) => string; // the "Chain ID:" value (EIP-4361 wants the bare number for EVM)
    normalize: (address: string, chain: ChainRow) => string | null;
    verify: (a: { chain: ChainRow; address: string; message: string; signature: string }) => Promise<VerifyResult>;
};
