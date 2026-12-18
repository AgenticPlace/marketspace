// login-wire.ts: builds AgenticPlace's login333 from the environment and agent/recognition.json, for both the agent
// server (mounted at /login333) and the standalone login-server.ts.
//   LOGIN333_DOMAIN   the host the wallet shows in the message (the page's real host)    default agenticplace.pythai.net
//   LOGIN333_URI      the URI line                                                          default https://<domain>
//   LOGIN333_SECRET   HMAC key for sessions; unset = random, sessions end at restart
//   LOGIN333_ORIGINS  comma-separated pages allowed to call cross-origin                  default the site + localhost:8090
//   LOGIN333_CHAINS   the chain rows signed in on                                         default agent/login333-chains.json
//   DESTINATIONS_FILE where each recognised wallet goes next (destinations.ts)            default agent/destinations.json
//   ACCESS_FILE       the doors that open for holders (access.ts)                         default agent/access.json
//   OVERLORD_TODO     the operator's open items, served only to an OVERLORD session       default agent/overlord-todo.json
//   MINDX_REQUESTS    requests for <label>.mindx.eth (mindx-requests.ts)                  default agent/state/mindx-requests.json
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLogin333, type ChainRow } from "./login333.js";
import { access, type Door } from "./access.js";
import { createRouter, isOverlord, type DestinationConfig } from "./destinations.js";
import { createRecognizer, type RecognitionConfig } from "./recognition.js";
import { mountRequests, RequestBook, requests, type RequestConfig } from "./mindx-requests.js";
import { createPublicClient, http, parseAbi, type Address } from "viem";

const HERE = dirname(fileURLToPath(import.meta.url));

export function loginFromEnv(env: NodeJS.ProcessEnv = process.env) {
    const cfg = JSON.parse(readFileSync(env.RECOGNITION_FILE ?? join(HERE, "..", "recognition.json"), "utf8")) as RecognitionConfig;
    // the chains AgenticPlace services (login333-chains.json); LOGIN333_CHAINS points elsewhere
    const signIn = (JSON.parse(readFileSync(env.LOGIN333_CHAINS ?? join(HERE, "..", "login333-chains.json"), "utf8")) as { chains: ChainRow[] }).chains;
    const domain = env.LOGIN333_DOMAIN ?? "agenticplace.pythai.net";
    const read = createRecognizer(cfg).recognize;
    const route = createRouter(JSON.parse(readFileSync(env.DESTINATIONS_FILE ?? join(HERE, "..", "destinations.json"), "utf8")) as DestinationConfig, cfg);
    const recognize = async (evm: string, names?: string[]) => { const r = await read(evm, names); return { ...r, destination: route(r) }; };
    const login = createLogin333({
        domain, uri: env.LOGIN333_URI, secret: env.LOGIN333_SECRET, chains: signIn,
        origins: (env.LOGIN333_ORIGINS ?? `https://${domain},http://127.0.0.1:8090,http://localhost:8090`).split(",").map((s) => s.trim()).filter(Boolean),
        recognize,
    });
    gate(login, recognize, env.OVERLORD_TODO ?? join(HERE, "..", "overlord-todo.json"));
    mindxRequests(login, recognize, cfg, env);
    access(login, recognize, (JSON.parse(readFileSync(env.ACCESS_FILE ?? join(HERE, "..", "access.json"), "utf8")) as { doors: Door[] }).doors, cfg);
    return { login, ladder: cfg.rungs };
}

/** GET /login333/overlord/todo: the operator's open items (docs/review/build.py writes the file from the roadmap).
 *  Answered only for a session this server issued whose wallet is bankon.eth, read from ENS now.
 *  401 without a session, 403 for any other wallet or when recognition could not be read, 404 when there is no file. */
export function gate(
    login: { app: { get: (path: string, h: (c: any) => any) => unknown }; session: (t: string | undefined | null) => { evm?: `0x${string}` } | null },
    recognize: (evm: `0x${string}`) => Promise<{ rung: { label: string }; recognized: { id: string; rung: string; chain: number }[] }>,
    file: string,
) {
    login.app.get("/overlord/todo", async (c: any) => {
        const s = login.session(c.req.header("authorization"));
        if (!s) return c.json({ error: "Sign in first." }, 401);
        if (!s.evm) return c.json({ error: "This sign-in has no EVM address to recognise." }, 403);
        let who: Awaited<ReturnType<typeof recognize>>;
        try { who = await recognize(s.evm); } catch { return c.json({ error: "Recognition could not be read. Try again." }, 403); }
        if (!isOverlord(who)) return c.json({ error: "OVERLORD only.", rung: who?.rung?.label ?? null }, 403);
        try { return c.json(JSON.parse(readFileSync(file, "utf8"))); } catch { return c.json({ error: "No list on this server." }, 404); }
    });
}

/** Requests for <label>.mindx.eth, confirmed by the holder of mindx.eth (mindx-requests.ts). */
export function mindxRequests(login: Parameters<typeof mountRequests>[0], recognize: (evm: `0x${string}`) => Promise<{ recognized: { id: string }[] }>, cfg: RecognitionConfig, env: NodeJS.ProcessEnv) {
    const rc = JSON.parse(readFileSync(join(HERE, "..", "mindx-requests.json"), "utf8")) as RequestConfig;
    const pub = createPublicClient({ transport: http((cfg.chains as Record<string, { rpc: string }>)[String(rc.chainId)].rpc, { timeout: 15000 }) });
    const abi = parseAbi(["function findOwner(string label) view returns (address)"]);
    const ownerOf = async (label: string): Promise<Address | null> => {
        try { if (((await pub.getCode({ address: rc.registry })) ?? "0x") === "0x") return null; return await pub.readContract({ address: rc.registry, abi, functionName: "findOwner", args: [label] }); }
        catch { return null; }
    };
    mountRequests(login, requests(rc, new RequestBook(env.MINDX_REQUESTS ?? join(HERE, "..", "state", "mindx-requests.json")), recognize, ownerOf));
}
