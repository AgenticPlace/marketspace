// ens-lookup.ts: resolve names the way the agent does (viem, Universal Resolver, CCIP-Read).
//   node --import tsx src/tools/ens-lookup.ts <network> <name>[@coinType] ...     ENS_RPC_1 / ENS_RPC_11155111 override the RPC
import { createResolver, ensNetwork } from "../ens-resolve.js";
const [net, ...names] = process.argv.slice(2);
const r = createResolver({ mainnet: process.env.ENS_RPC_1, sepolia: process.env.ENS_RPC_11155111 });
(async () => {
    for (const n of names) {
        const [name, coin] = n.split("@");
        try { console.log(`${n} ${(await r.resolve(name, ensNetwork(net), coin ? BigInt(coin) : undefined)).address ?? "none"}`); }
        catch (e) { console.log(`${n} error ${String((e as Error).message).split("\n")[0].slice(0, 140)}`); }
    }
})();
