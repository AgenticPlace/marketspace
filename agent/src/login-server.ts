// login-server.ts: login333 on its own, without the Hedera signer: wallet sign-in + holdings recognition for the
// AgenticPlace pages (www/). The agent server mounts the same routes at /login333.
//   cd agent && LOGIN333_DOMAIN=127.0.0.1:8090 npx tsx src/login-server.ts      → http://127.0.0.1:8333/login333/health
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { loginFromEnv } from "./login-wire.js";

const { login, ladder } = loginFromEnv();
const app = new Hono();
app.route("/login333", login.app);
app.get("/login333/ladder", (c) => c.json({ rungs: ladder }));
const port = Number(process.env.LOGIN_PORT ?? 8333);
serve({ fetch: app.fetch, port, hostname: process.env.LOGIN_HOST ?? "127.0.0.1" });
console.log(`login333 on http://${process.env.LOGIN_HOST ?? "127.0.0.1"}:${port}/login333`);
