// serve-mindx-requests.ts: the request routes of src/mindx-requests.ts on a local port, for ens/test/mindx-page-fork.mjs.
// A session token is the wallet address itself (test only); the holder rule is "is HOLDER"; the registry is read from
// the fork. Prints the port on stdout and serves until killed.
//   RPC=http://127.0.0.1:8578 HOLDER=0x… BOOK=/tmp/x.json npx tsx test/serve-mindx-requests.ts
import { readFileSync } from "node:fs";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { createPublicClient, getAddress, http, isAddress, parseAbi, type Address } from "viem";
import { mountRequests, RequestBook, requests, type RequestConfig } from "../src/mindx-requests.js";

const cfg = JSON.parse(readFileSync(new URL("../mindx-requests.json", import.meta.url), "utf8")) as RequestConfig;
const pub = createPublicClient({ transport: http(process.env.RPC!) }), abi = parseAbi(["function findOwner(string) view returns (address)"]);
const ownerOf = async (l: string): Promise<Address | null> => { try { if (((await pub.getCode({ address: cfg.registry })) ?? "0x") === "0x") return null; return await pub.readContract({ address: cfg.registry, abi, functionName: "findOwner", args: [l] }); } catch { return null; } };
const app = new Hono();
app.use("*", async (c, next) => { c.header("Access-Control-Allow-Origin", "*"); c.header("Access-Control-Allow-Headers", "content-type, authorization"); if (c.req.method === "OPTIONS") return c.body(null, 204); await next(); });
const session = (t: string | undefined | null) => { const a = String(t ?? "").replace(/^Bearer\s+/, ""); return isAddress(a) ? { evm: getAddress(a) } : null; };
const recognise = async (evm: string) => ({ recognized: evm.toLowerCase() === process.env.HOLDER!.toLowerCase() ? [{ id: "mindx-owner" }] : [] });
app.get("/recognize", async (c) => { const s = session(c.req.header("authorization")); return s ? c.json(await recognise(s.evm)) : c.json({ error: "Sign in first." }, 401); });
mountRequests({ app: app as any, session }, requests(cfg, new RequestBook(process.env.BOOK!), recognise, ownerOf));
const s = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, (i) => console.log(String(i.port)));
process.on("SIGTERM", () => s.close());
