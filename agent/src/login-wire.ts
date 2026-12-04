// login-wire.ts: builds AgenticPlace's login333 from the environment and agent/recognition.json, for both the agent
// server (mounted at /login333) and the standalone login-server.ts.
//   LOGIN333_DOMAIN   the host the wallet shows in the message (the page's real host)    default agenticplace.pythai.net
//   LOGIN333_URI      the URI line                                                          default https://<domain>
//   LOGIN333_SECRET   HMAC key for sessions; unset = random, sessions end at restart
//   LOGIN333_ORIGINS  comma-separated pages allowed to call cross-origin                  default the site + localhost:8090
//   LOGIN333_CHAINS   the chain rows signed in on                                         default agent/login333-chains.json
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLogin333, type ChainRow } from "./login333.js";
import { createRecognizer, type RecognitionConfig } from "./recognition.js";

const HERE = dirname(fileURLToPath(import.meta.url));

export function loginFromEnv(env: NodeJS.ProcessEnv = process.env) {
    const cfg = JSON.parse(readFileSync(env.RECOGNITION_FILE ?? join(HERE, "..", "recognition.json"), "utf8")) as RecognitionConfig;
    // the chains AgenticPlace services (login333-chains.json); LOGIN333_CHAINS points elsewhere
    const signIn = (JSON.parse(readFileSync(env.LOGIN333_CHAINS ?? join(HERE, "..", "login333-chains.json"), "utf8")) as { chains: ChainRow[] }).chains;
    const domain = env.LOGIN333_DOMAIN ?? "agenticplace.pythai.net";
    const login = createLogin333({
        domain, uri: env.LOGIN333_URI, secret: env.LOGIN333_SECRET, chains: signIn,
        origins: (env.LOGIN333_ORIGINS ?? `https://${domain},http://127.0.0.1:8090,http://localhost:8090`).split(",").map((s) => s.trim()).filter(Boolean),
        recognize: createRecognizer(cfg).recognize,
    });
    return { login, ladder: cfg.rungs };
}
