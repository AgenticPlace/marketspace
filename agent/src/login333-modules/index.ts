// The modules this server knows. Add a chain family by adding a module here and rows in login333-chains.json.
import { evm } from "./evm.js";
import { hedera } from "./hedera.js";
import type { LoginModule } from "./types.js";
export const MODULES: Record<string, LoginModule> = { evm, hedera };
export type { ChainRow, LoginModule, VerifyResult } from "./types.js";
