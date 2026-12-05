// config.ts: SaucerSwap V2 on Hedera testnet. Every value below was verified on 2026-12-03 (bridge/SAUCERSWAP.md):
// IDs from docs.saucerswap.finance/developers/contracts.md, each confirmed live on the mirror node, and the WHBAR
// token confirmed by factory.getPool (0x3ad2 finds the SAUCE/HBAR pool; the wrapper contract 0x3ad1 finds none).
// The BlockyDevs plugin's testnet config is wrong in three places (router 0x0, V1 factory, wrapper as WHBAR): don't use it.

const longZero = (num: number) => "0x" + num.toString(16).padStart(40, "0");

export const SAUCER_TESTNET = {
    chainId: 296,
    rpc: "https://testnet.hashio.io/api",
    mirror: "https://testnet.mirrornode.hedera.com",
    factory: { id: "0.0.1197038", evm: longZero(1197038) },
    router: { id: "0.0.1414040", evm: longZero(1414040) },
    quoter: { id: "0.0.1390002", evm: longZero(1390002) },
    positionManager: { id: "0.0.1308184", evm: longZero(1308184) },
    lpNft: { id: "0.0.1310436" }, // the LP NFT collection; the position recipient must be able to hold it
    whbarToken: { id: "0.0.15058", evm: longZero(15058), decimals: 8 }, // goes in paths and pool keys
    whbarContract: { id: "0.0.15057", evm: longZero(15057) }, // what router.WHBAR() returns: the wrapper, not the token
    feeTier: 3000, // tick spacing 60 (factory.feeAmountTickSpacing(3000), read on chain)
    gas: {
        createPool: 7_000_000, // a real testnet createAndInitializePoolIfNecessary used 5,723,950
        mint: 2_400_000 /* first mint into a new pool ran out at 1,200,000 on 2026-12-05 (INSUFFICIENT_GAS at the position NFT transfer after token associations) */, // SaucerSwap docs: recommended gas limit for mint
        swap: 1_000_000,
    },
} as const;

export const HBARPAI_DECIMALS = 6;
export const longZeroAddress = longZero;
